// The call graph between a solution's methods, read with Roslyn's semantic model: every call, object
// creation, property read and method used as a value, and a `dispatch` edge from an interface or
// abstract member to each member that implements it. The shapes are those of the TypeScript reader's
// `calls` (packages/glassbox/src/calls.ts), so `clusters.ts` reads them unchanged.
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

namespace Glassbox.Dotnet;

/// <summary>One edge. `To` is a declaration's key, `lib:Type.Member` for a library, or `unresolved:<text>`.</summary>
public sealed record CallFact(string From, string FromRef, string To, string? ToRef, string Kind, string File, int Line, bool Loose);

/// <summary>A declaration uses a type: `file#Type` in the solution, `Namespace#Type` outside it.</summary>
public sealed record ImportFact(string From, string Name);

/// <summary>`App`: the file is in a web or executable project, whose public types are no library boundary.</summary>
public sealed record SourceUnit(string Rel, SyntaxTree Tree, SyntaxNode Root, SemanticModel Model, List<(SyntaxNode Node, DeclarationFact Fact)> Declarations, bool App = false);

public sealed class CallReader
{
    readonly string repo;
    readonly Dictionary<string, FileFact> files;
    readonly List<SourceUnit> units;
    readonly Dictionary<(string, int, int), DeclarationFact> declarations = new();
    readonly List<INamedTypeSymbol> types = new();
    readonly List<CallFact> calls = new();
    readonly HashSet<(string, string, string, string, int)> seen = new();

    public CallReader(string repo, Dictionary<string, FileFact> files, List<SourceUnit> units)
    {
        this.repo = repo;
        this.files = files;
        this.units = units;
    }

    static (string, int, int) Id(SyntaxNode n) => (n.SyntaxTree.FilePath, n.Span.Start, n.Span.Length);

    public (List<CallFact>, List<ImportFact>) Read()
    {
        foreach (var u in units)
            foreach (var (node, fact) in u.Declarations) declarations[Id(node)] = fact;

        var typeSet = new HashSet<INamedTypeSymbol>(SymbolEqualityComparer.Default);
        foreach (var u in units)
            foreach (var t in u.Root.DescendantNodes().OfType<TypeDeclarationSyntax>())
                if (u.Model.GetDeclaredSymbol(t) is INamedTypeSymbol s && typeSet.Add(s)) types.Add(s);

        var imports = new HashSet<(string, string)>();
        foreach (var u in units)
        {
            ReadCalls(u);
            foreach (var (node, fact) in u.Declarations) ReadImports(u, node, fact, imports);
        }
        foreach (var t in types) EmitDispatch(t);

        var ordinal = StringComparer.Ordinal;
        return (
            calls.OrderBy(c => c.From, ordinal).ThenBy(c => c.To, ordinal).ThenBy(c => c.File, ordinal).ThenBy(c => c.Line).ThenBy(c => c.Kind, ordinal).ToList(),
            imports.OrderBy(i => i.Item1, ordinal).ThenBy(i => i.Item2, ordinal).Select(i => new ImportFact(i.Item1, i.Item2)).ToList());
    }

    // ---- where a symbol is declared ------------------------------------------------------------

    string? FileOf(ISymbol s)
    {
        foreach (var r in s.DeclaringSyntaxReferences)
        {
            var rel = Program.RelativeTo(repo, r.SyntaxTree.FilePath);
            if (rel is not null && files.ContainsKey(rel)) return rel;
        }
        return null;
    }

    /// <summary>The declaration (a method, constructor, operator or a property's getter) that has code, or null.</summary>
    DeclarationFact? DeclOf(ISymbol s)
    {
        foreach (var r in s.DeclaringSyntaxReferences)
        {
            var n = r.GetSyntax();
            if (declarations.TryGetValue(Id(n), out var f)) return f;
            if (s is IPropertySymbol && n is BasePropertyDeclarationSyntax p)
            {
                var get = p.AccessorList?.Accessors.FirstOrDefault(a => a.IsKind(SyntaxKind.GetAccessorDeclaration));
                if (get is not null && declarations.TryGetValue(Id(get), out f)) return f;
            }
        }
        return null;
    }

    static string Chain(INamedTypeSymbol t) => t.ContainingType is null ? t.Name : Chain(t.ContainingType) + "." + t.Name;

    /// <summary>`file#Type` for a type declared in the solution.</summary>
    string? TypeKey(INamedTypeSymbol t)
    {
        var file = FileOf(t);
        return file is null ? null : $"{file}#{Chain(t)}";
    }

    string? TypeRef(INamedTypeSymbol t)
    {
        var key = TypeKey(t);
        var node = t.DeclaringSyntaxReferences.Select(r => r.GetSyntax()).FirstOrDefault(n => FileOf(t) == Program.RelativeTo(repo, n.SyntaxTree.FilePath));
        return key is null || node is null ? null : $"{key}@{Program.ContentHash(node.ToString())}";
    }

    /// <summary>The key of an interface or abstract member, which has no code and so is no declaration.</summary>
    string? MemberKey(ISymbol m)
    {
        var file = FileOf(m);
        if (file is null) return null;
        var name = m.Name;
        if (m is IMethodSymbol ms && m.ContainingType.GetMembers(m.Name).OfType<IMethodSymbol>().Count() > 1
            && ms.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax() is MethodDeclarationSyntax syntax)
            name += Program.TypeParametersOf(syntax.TypeParameterList) + Program.ParametersOf(syntax.ParameterList);
        return $"{file}#{Chain(m.ContainingType)}.{name}";
    }

    string FileRef(string rel) => files[rel].Ref;

    // ---- who implements an interface or abstract member -----------------------------------------

    static bool IsDispatching(ISymbol m) => m.ContainingType?.TypeKind == TypeKind.Interface || m.IsAbstract;

    static ISymbol? Overridden(ISymbol m) => m switch
    {
        IMethodSymbol ms => ms.OverriddenMethod,
        IPropertySymbol ps => ps.OverriddenProperty,
        _ => null,
    };

    IEnumerable<ISymbol> ImplementationsIn(INamedTypeSymbol t, ISymbol member)
    {
        var owner = member.ContainingType;
        if (owner.TypeKind == TypeKind.Interface)
        {
            if (t.TypeKind != TypeKind.Class && t.TypeKind != TypeKind.Struct) yield break;
            foreach (var i in t.AllInterfaces)
            {
                if (!SymbolEqualityComparer.Default.Equals(i.OriginalDefinition, owner)) continue;
                var im = i.GetMembers(member.Name).FirstOrDefault(x => SymbolEqualityComparer.Default.Equals(x.OriginalDefinition, member));
                if (im is null) continue;
                var impl = t.FindImplementationForInterfaceMember(im);
                if (impl is not null) yield return impl;
            }
        }
        else
        {
            foreach (var m in t.GetMembers(member.Name))
            {
                if (!m.IsOverride) continue;
                for (var o = Overridden(m); o is not null; o = Overridden(o))
                    if (SymbolEqualityComparer.Default.Equals(o.OriginalDefinition, member)) { yield return m; break; }
            }
        }
    }

    /// <summary>The declarations that run when `member` is called: itself if it has code, else each implementation or override in the solution.</summary>
    List<DeclarationFact> Targets(ISymbol member, HashSet<ISymbol> visited)
    {
        member = member.OriginalDefinition;
        var d = DeclOf(member);
        if (d is not null) return new List<DeclarationFact> { d };
        if (!IsDispatching(member) || !visited.Add(member)) return new List<DeclarationFact>();
        var found = new List<DeclarationFact>();
        foreach (var t in types)
            foreach (var impl in ImplementationsIn(t, member)) found.AddRange(Targets(impl, visited));
        return found.GroupBy(f => f.Key, StringComparer.Ordinal).Select(g => g.First()).OrderBy(f => f.Key, StringComparer.Ordinal).ToList();
    }

    HashSet<ISymbol> NewVisited() => new(SymbolEqualityComparer.Default);

    /// <summary>One `dispatch` edge from each interface or abstract member without code to each member that implements it.</summary>
    void EmitDispatch(INamedTypeSymbol t)
    {
        if (t.TypeKind != TypeKind.Interface && !t.IsAbstract) return;
        foreach (var m in t.GetMembers())
        {
            ISymbol? member = m switch
            {
                IMethodSymbol { MethodKind: MethodKind.Ordinary } => m,
                IPropertySymbol { GetMethod: not null } => m,
                _ => null,
            };
            if (member is null || !IsDispatching(member) || DeclOf(member) is not null) continue;
            var key = MemberKey(member);
            var reference = member.DeclaringSyntaxReferences.FirstOrDefault();
            if (key is null || reference is null) continue;
            var targets = Targets(member, NewVisited());
            var line = reference.SyntaxTree.GetLineSpan(reference.Span).StartLinePosition.Line + 1;
            var file = FileOf(member)!;
            foreach (var to in targets) Add(key, FileRef(file), to.Key, to.Ref, "dispatch", file, line, targets.Count > 1);
        }
    }

    void Add(string from, string fromRef, string to, string? toRef, string kind, string file, int line, bool loose)
    {
        if (seen.Add((from, to, kind, file, line))) calls.Add(new CallFact(from, fromRef, to, toRef, kind, file, line, loose));
    }

    // ---- calls ----------------------------------------------------------------------------------

    void ReadCalls(SourceUnit u)
    {
        foreach (var node in u.Root.DescendantNodes())
        {
            var op = u.Model.GetOperation(node);
            if (op is null || !ReferenceEquals(op.Syntax, node)) continue;
            switch (op)
            {
                case IInvocationOperation inv:
                    OnInvocation(u, node, inv);
                    break;
                case IObjectCreationOperation creation when creation.Constructor is not null:
                    OnCreation(u, node, creation.Constructor);
                    break;
                case IPropertyReferenceOperation prop when !IsPlainWrite(prop):
                    OnTarget(u, node, prop.Property, "getter", false);
                    break;
                case IMethodReferenceOperation reference:
                    OnTarget(u, node, reference.Method, "reference", false);
                    break;
                case IBinaryOperation { OperatorMethod: not null } binary:
                    OnTarget(u, node, binary.OperatorMethod, "call", false);
                    break;
                case ICompoundAssignmentOperation { OperatorMethod: not null } compound:
                    OnTarget(u, node, compound.OperatorMethod, "call", false);
                    break;
                case IUnaryOperation { OperatorMethod: not null } unary:
                    OnTarget(u, node, unary.OperatorMethod, "call", false);
                    break;
            }
        }
    }

    /// <summary>`x.P = v` only writes: no getter runs. `x.P += v` and `x.P++` read it too.</summary>
    static bool IsPlainWrite(IPropertyReferenceOperation p) =>
        p.Parent is ISimpleAssignmentOperation a && ReferenceEquals(a.Target, p);

    (string From, string FromRef)? Owner(SourceUnit u, SyntaxNode node)
    {
        for (var n = node; n is not null; n = n.Parent)
            if (declarations.TryGetValue(Id(n), out var d)) return (d.Key, d.Ref);
        return ($"{u.Rel}#<module>", FileRef(u.Rel));
    }

    /// <summary>The line of the name being called, so each call in a chain has its own line.</summary>
    static int LineOf(SourceUnit u, SyntaxNode node)
    {
        SyntaxNode at = node;
        while (true)
        {
            switch (at)
            {
                case InvocationExpressionSyntax i: at = i.Expression; continue;
                case MemberAccessExpressionSyntax m: at = m.Name; continue;
                case MemberBindingExpressionSyntax b: at = b.Name; continue;
                case ConditionalAccessExpressionSyntax c: at = c.WhenNotNull; continue;
            }
            break;
        }
        return u.Tree.GetLineSpan(at.Span).StartLinePosition.Line + 1;
    }

    void OnInvocation(SourceUnit u, SyntaxNode node, IInvocationOperation inv)
    {
        var method = inv.TargetMethod;
        if (method.MethodKind == MethodKind.LocalFunction) return; // folded into its owner
        if (method.MethodKind == MethodKind.DelegateInvoke)
        {
            var (from, fromRef) = Owner(u, node)!.Value;
            var text = node is InvocationExpressionSyntax ie ? ie.Expression.ToString() : node.ToString();
            Add(from, fromRef, "unresolved:" + text, null, "call", u.Rel, LineOf(u, node), true);
            return;
        }
        OnTarget(u, node, method.ReducedFrom ?? method, "call", true);
    }

    void OnCreation(SourceUnit u, SyntaxNode node, IMethodSymbol ctor)
    {
        var (from, fromRef) = Owner(u, node)!.Value;
        var line = LineOf(u, node);
        var d = DeclOf(ctor.OriginalDefinition);
        if (d is not null) { Add(from, fromRef, d.Key, d.Ref, "new", u.Rel, line, false); return; }
        var type = ctor.ContainingType.OriginalDefinition;
        var key = TypeKey(type);
        if (key is not null) Add(from, fromRef, key, TypeRef(type), "new", u.Rel, line, false); // a class with no constructor of its own
        else Add(from, fromRef, "lib:" + LibName(type), null, "new", u.Rel, line, false);
    }

    static string LibName(INamedTypeSymbol t) => Chain(t.OriginalDefinition);

    /// <summary>An edge to what `target` runs: its declaration, each implementation of an interface or abstract member (loose when several), or a library.</summary>
    void OnTarget(SourceUnit u, SyntaxNode node, ISymbol target, string kind, bool libraries)
    {
        target = target.OriginalDefinition;
        var (from, fromRef) = Owner(u, node)!.Value;
        var line = LineOf(u, node);
        var d = DeclOf(target);
        if (d is not null) { Add(from, fromRef, d.Key, d.Ref, kind, u.Rel, line, false); return; }

        if (FileOf(target) is not null)
        {
            if (!IsDispatching(target)) return; // in the solution but with no code: an auto-property, say
            var targets = Targets(target, NewVisited());
            if (targets.Count == 0)
            {
                var key = MemberKey(target);
                if (key is not null) Add(from, fromRef, key, null, kind, u.Rel, line, true);
                return;
            }
            foreach (var t in targets) Add(from, fromRef, t.Key, t.Ref, kind, u.Rel, line, targets.Count > 1);
            return;
        }
        if (libraries && target is IMethodSymbol m && m.ContainingType is not null)
            Add(from, fromRef, "lib:" + LibName(m.ContainingType) + "." + m.Name, null, kind, u.Rel, line, false);
    }

    // ---- types used -----------------------------------------------------------------------------

    /// <summary>Each type a declaration names in its signature or body, other than its own and the built-in ones.</summary>
    void ReadImports(SourceUnit u, SyntaxNode node, DeclarationFact fact, HashSet<(string, string)> imports)
    {
        var hash = fact.Key.IndexOf('#');
        var dot = fact.Key.IndexOf('.', hash);
        var own = dot < 0 ? fact.Key : fact.Key[..dot];
        foreach (var name in node.DescendantNodesAndSelf().OfType<SimpleNameSyntax>())
        {
            if (u.Model.GetSymbolInfo(name).Symbol is not INamedTypeSymbol t) continue;
            t = t.OriginalDefinition;
            if (t.SpecialType != SpecialType.None || t.TypeKind == TypeKind.TypeParameter) continue;
            var used = TypeKey(t) ?? $"{t.ContainingNamespace?.ToDisplayString() ?? ""}#{Chain(t)}";
            if (used != own) imports.Add((fact.Key, used));
        }
    }
}
