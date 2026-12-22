// Where a .NET solution is entered: the HTTP endpoints it serves (controller actions with route
// attributes, and minimal-API `Map{Get,Post,Put,Delete,Patch}` with a constant route) and the public
// boundary of its class libraries (public types and members, with signatures, doc summaries and the
// `throw`s in their own bodies). Syntax plus the semantic model; nothing is run.
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;

namespace Glassbox.Dotnet;

/// <summary>An HTTP endpoint. `Handler` is the evidence ref of the method that handles it (of the method that registers it, or of its file, for a lambda).</summary>
public sealed record EntryPointFact(string Kind, string Method, string Path, string Handler);

public sealed record ThrowFact(string What, int Line);

public sealed record BoundaryMember(string Name, string Kind, string? Type, bool Optional, string Signature, string? Summary, int Line, string? Ref, List<ThrowFact> Throws);

public sealed record BoundaryExport(string Entry, string Name, string Kind, string File, int Line, string Ref, string? Summary, string Signature,
    List<string> Extends, List<string> Implements, List<BoundaryMember> Members, List<ThrowFact> Throws);

public sealed record BoundaryFact(List<string> Entries, List<BoundaryExport> Exports);

public sealed class EntryReader
{
    static readonly string[] Verbs = { "Get", "Post", "Put", "Delete", "Patch" };
    static readonly Regex Space = new(@"\s+", RegexOptions.Compiled);

    readonly Dictionary<(string, int, int), DeclarationFact> declarations = new();
    readonly List<SourceUnit> units;

    public EntryReader(List<SourceUnit> units)
    {
        this.units = units;
        foreach (var u in units)
            foreach (var (node, fact) in u.Declarations) declarations[Id(node)] = fact;
    }

    static (string, int, int) Id(SyntaxNode n) => (n.SyntaxTree.FilePath, n.Span.Start, n.Span.Length);

    static string Norm(string s) => Space.Replace(s, " ").Trim();

    // ---- endpoints ------------------------------------------------------------------------------

    public List<EntryPointFact> ReadEntryPoints(Dictionary<string, FileFact> files)
    {
        var found = new List<EntryPointFact>();
        foreach (var u in units)
        {
            foreach (var cls in u.Root.DescendantNodes().OfType<ClassDeclarationSyntax>()) Controller(u, cls, found);
            foreach (var inv in u.Root.DescendantNodes().OfType<InvocationExpressionSyntax>()) Minimal(u, inv, files, found);
        }
        var o = StringComparer.Ordinal;
        return found.Distinct().OrderBy(e => e.Path, o).ThenBy(e => e.Method, o).ThenBy(e => e.Handler, o).ToList();
    }

    static string? Constant(SemanticModel model, ExpressionSyntax e) => model.GetConstantValue(e).Value as string;

    static string AttributeName(AttributeSyntax a)
    {
        var n = a.Name.ToString();
        n = n[(n.LastIndexOf('.') + 1)..];
        return n.EndsWith("Attribute", StringComparison.Ordinal) ? n[..^9] : n;
    }

    /// <summary>The first positional argument of an attribute as a constant string; "" when it has none; null when it is not constant.</summary>
    static string? Template(SemanticModel model, AttributeSyntax a)
    {
        var arg = a.ArgumentList?.Arguments.FirstOrDefault(x => x.NameEquals is null && (x.NameColon is null || x.NameColon.Name.Identifier.Text.Equals("template", StringComparison.OrdinalIgnoreCase)));
        return arg is null ? "" : Constant(model, arg.Expression);
    }

    static bool IsController(SourceUnit u, ClassDeclarationSyntax cls)
    {
        if (cls.Modifiers.Any(SyntaxKind.AbstractKeyword) || !cls.Modifiers.Any(SyntaxKind.PublicKeyword)) return false;
        if (cls.AttributeLists.SelectMany(l => l.Attributes).Any(a => AttributeName(a) == "ApiController")) return true;
        if (cls.Identifier.Text.EndsWith("Controller", StringComparison.Ordinal)) return true;
        if (u.Model.GetDeclaredSymbol(cls) is INamedTypeSymbol s)
            for (var b = s.BaseType; b is not null; b = b.BaseType)
                if (b.Name is "ControllerBase" or "Controller") return true;
        return false;
    }

    void Controller(SourceUnit u, ClassDeclarationSyntax cls, List<EntryPointFact> found)
    {
        if (!IsController(u, cls)) return;
        var name = cls.Identifier.Text;
        var controller = name.EndsWith("Controller", StringComparison.Ordinal) && name.Length > 10 ? name[..^10] : name;
        var classTemplate = cls.AttributeLists.SelectMany(l => l.Attributes).Where(a => AttributeName(a) == "Route").Select(a => Template(u.Model, a)).FirstOrDefault() ?? "";

        foreach (var m in cls.Members.OfType<MethodDeclarationSyntax>())
        {
            if (!m.Modifiers.Any(SyntaxKind.PublicKeyword) || m.Modifiers.Any(SyntaxKind.StaticKeyword)) continue;
            var attrs = m.AttributeLists.SelectMany(l => l.Attributes).ToList();
            if (attrs.Any(a => AttributeName(a) == "NonAction")) continue;
            var routeOnMethod = attrs.Where(a => AttributeName(a) == "Route").Select(a => Template(u.Model, a)).FirstOrDefault();
            if (!declarations.TryGetValue(Id(m), out var handler)) continue;

            foreach (var a in attrs)
            {
                var an = AttributeName(a);
                if (!an.StartsWith("Http", StringComparison.Ordinal)) continue;
                var verb = an[4..];
                if (!Verbs.Contains(verb)) continue;
                var own = Template(u.Model, a);
                if (own is null) continue;
                var template = own.Length > 0 ? own : routeOnMethod ?? "";
                var cT = classTemplate.Replace("[controller]", controller, StringComparison.OrdinalIgnoreCase).Replace("[action]", m.Identifier.Text, StringComparison.OrdinalIgnoreCase);
                var mT = template.Replace("[controller]", controller, StringComparison.OrdinalIgnoreCase).Replace("[action]", m.Identifier.Text, StringComparison.OrdinalIgnoreCase);
                var path = mT.StartsWith('/') || mT.StartsWith("~/", StringComparison.Ordinal) ? Join("", mT.TrimStart('~')) : Join(cT, mT);
                found.Add(new EntryPointFact("route", verb.ToUpperInvariant(), path, handler.Ref));
            }
        }
    }

    /// <summary>Joins route parts into one path that starts with `/` and has no empty segments or trailing `/`.</summary>
    static string Join(params string[] parts)
    {
        var segments = parts.SelectMany(p => p.Split('/', StringSplitOptions.RemoveEmptyEntries));
        return "/" + string.Join("/", segments);
    }

    void Minimal(SourceUnit u, InvocationExpressionSyntax inv, Dictionary<string, FileFact> files, List<EntryPointFact> found)
    {
        if (inv.Expression is not MemberAccessExpressionSyntax access) return;
        var name = access.Name.Identifier.Text;
        if (!name.StartsWith("Map", StringComparison.Ordinal) || !Verbs.Contains(name[3..])) return;
        var args = inv.ArgumentList.Arguments;
        if (args.Count < 2) return;
        // Our own `MapGet` is no endpoint: only the library's (or one that did not resolve) is.
        if (u.Model.GetSymbolInfo(inv).Symbol is IMethodSymbol { } method && method.DeclaringSyntaxReferences.Length > 0) return;
        var route = Constant(u.Model, args[0].Expression);
        if (route is null) return;

        var handler = HandlerOf(u, args[1].Expression, inv, files);
        foreach (var prefix in Prefixes(u.Model, access.Expression, 0, new HashSet<IMethodSymbol>(SymbolEqualityComparer.Default)))
            found.Add(new EntryPointFact("route", name[3..].ToUpperInvariant(), Join(prefix, route), handler));
    }

    List<(SourceUnit Unit, InvocationExpressionSyntax Call)>? allCalls;

    /// <summary>Every call in the solution whose target is `method`.</summary>
    IEnumerable<(SourceUnit Unit, InvocationExpressionSyntax Call)> CallsOf(IMethodSymbol method)
    {
        allCalls ??= units.SelectMany(u => u.Root.DescendantNodes().OfType<InvocationExpressionSyntax>().Select(c => (u, c))).ToList();
        foreach (var (u, c) in allCalls)
            if (u.Model.GetSymbolInfo(c).Symbol is IMethodSymbol m && SymbolEqualityComparer.Default.Equals(m.OriginalDefinition, method.OriginalDefinition)
                || u.Model.GetSymbolInfo(c).Symbol is IMethodSymbol { ReducedFrom: { } r } && SymbolEqualityComparer.Default.Equals(r.OriginalDefinition, method.OriginalDefinition))
                yield return (u, c);
    }

    /// <summary>The `MapGroup` prefixes in front of a route: `app.MapGroup("/api")`, directly, through a local variable,
    /// or through a parameter of a helper (`MapGoals(app.MapGroup("/goals"))`): one prefix per call site of the helper.</summary>
    List<string> Prefixes(SemanticModel model, ExpressionSyntax? e, int depth, HashSet<IMethodSymbol> seen)
    {
        var none = new List<string> { "" };
        if (e is null || depth > 10) return none;
        switch (e)
        {
            case ParenthesizedExpressionSyntax p:
                return Prefixes(model, p.Expression, depth + 1, seen);
            case InvocationExpressionSyntax { Expression: MemberAccessExpressionSyntax a } inv:
                var before = Prefixes(model, a.Expression, depth + 1, seen);
                if (a.Name.Identifier.Text == "MapGroup")
                {
                    // A prefix that is not a constant is unknown: list no route under it rather than one without its prefix.
                    if (inv.ArgumentList.Arguments.Count > 0 && Constant(model, inv.ArgumentList.Arguments[0].Expression) is { } g)
                        return before.Select(b => Join(b, g)).Distinct().ToList();
                    return new List<string>();
                }
                return before;
            case IdentifierNameSyntax id:
                var symbol = model.GetSymbolInfo(id).Symbol;
                if (symbol is ILocalSymbol local
                    && local.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax() is VariableDeclaratorSyntax { Initializer: { } init })
                    return Prefixes(model, init.Value, depth + 1, seen);
                if (symbol is IParameterSymbol { ContainingSymbol: IMethodSymbol owner } param && seen.Add(owner))
                {
                    var result = new List<string>();
                    var sites = 0;
                    foreach (var (cu, call) in CallsOf(owner))
                    {
                        sites++;
                        var site = cu.Model.GetSymbolInfo(call).Symbol as IMethodSymbol;
                        var reduced = site?.ReducedFrom is not null;
                        ExpressionSyntax? arg = null;
                        if (reduced && param.Ordinal == 0 && call.Expression is MemberAccessExpressionSyntax ma) arg = ma.Expression;
                        else
                        {
                            var args = call.ArgumentList.Arguments;
                            var named = args.FirstOrDefault(x => x.NameColon?.Name.Identifier.Text == param.Name);
                            var index = param.Ordinal - (reduced ? 1 : 0);
                            arg = named?.Expression ?? (index >= 0 && index < args.Count && args[index].NameColon is null ? args[index].Expression : null);
                        }
                        if (arg is not null) result.AddRange(Prefixes(cu.Model, arg, depth + 1, seen));
                    }
                    seen.Remove(owner);
                    return sites == 0 ? none : result.Distinct().ToList();
                }
                return none;
        }
        return none;
    }

    /// <summary>The ref of the method named as the handler, else of the declaration the endpoint is registered in, else of the file.</summary>
    string HandlerOf(SourceUnit u, ExpressionSyntax handler, SyntaxNode at, Dictionary<string, FileFact> files)
    {
        var info = u.Model.GetSymbolInfo(handler);
        var symbol = info.Symbol ?? info.CandidateSymbols.FirstOrDefault()
            ?? (u.Model.GetOperation(handler) is IMethodReferenceOperation or IDelegateCreationOperation { Target: IMethodReferenceOperation }
                ? (u.Model.GetOperation(handler) as IMethodReferenceOperation ?? (u.Model.GetOperation(handler) as IDelegateCreationOperation)?.Target as IMethodReferenceOperation)?.Method
                : null);
        if (symbol is IMethodSymbol m)
            foreach (var r in m.OriginalDefinition.DeclaringSyntaxReferences)
                if (declarations.TryGetValue(Id(r.GetSyntax()), out var d)) return d.Ref;
        for (var n = at; n is not null; n = n.Parent)
            if (declarations.TryGetValue(Id(n), out var d)) return d.Ref;
        return files[u.Rel].Ref;
    }

    // ---- boundary -------------------------------------------------------------------------------

    public BoundaryFact ReadBoundary()
    {
        var exports = new List<BoundaryExport>();
        foreach (var u in units.Where(u => !u.App))
        {
            foreach (var node in u.Root.DescendantNodes().Where(n => n is BaseTypeDeclarationSyntax or DelegateDeclarationSyntax))
            {
                if (!IsPublic(node)) continue;
                exports.Add(Export(u, node));
            }
        }
        var o = StringComparer.Ordinal;
        exports = exports.OrderBy(e => e.Entry, o).ThenBy(e => e.Name, o).ThenBy(e => e.Line).ToList();
        return new BoundaryFact(exports.Select(e => e.Entry).Distinct(o).ToList(), exports);
    }

    static SyntaxTokenList ModifiersOf(SyntaxNode n) => n switch
    {
        BaseTypeDeclarationSyntax t => t.Modifiers,
        DelegateDeclarationSyntax d => d.Modifiers,
        _ => default,
    };

    /// <summary>`public`, and so is every type that contains it.</summary>
    static bool IsPublic(SyntaxNode node)
    {
        for (SyntaxNode? n = node; n is not null; n = n.Parent)
            if ((n is BaseTypeDeclarationSyntax or DelegateDeclarationSyntax) && !ModifiersOf(n).Any(SyntaxKind.PublicKeyword)) return false;
        return true;
    }

    static string TypeName(SyntaxNode node)
    {
        var names = new List<string>();
        for (SyntaxNode? n = node; n is not null; n = n.Parent)
        {
            if (n is BaseTypeDeclarationSyntax t) names.Insert(0, t.Identifier.Text);
            else if (n is DelegateDeclarationSyntax d) names.Insert(0, d.Identifier.Text);
        }
        return string.Join(".", names);
    }

    BoundaryExport Export(SourceUnit u, SyntaxNode node)
    {
        var name = TypeName(node);
        var line = u.Tree.GetLineSpan(node.Span).StartLinePosition.Line + 1;
        var (kind, header) = node switch
        {
            DelegateDeclarationSyntax d => ("type", Header(node, d.SemicolonToken.SpanStart)),
            EnumDeclarationSyntax e => ("enum", Header(node, e.OpenBraceToken.SpanStart)),
            InterfaceDeclarationSyntax i => ("interface", Header(node, i.OpenBraceToken.IsMissing ? i.SemicolonToken.SpanStart : i.OpenBraceToken.SpanStart)),
            TypeDeclarationSyntax t => ("class", Header(node, t.OpenBraceToken.IsMissing ? t.SemicolonToken.SpanStart : t.OpenBraceToken.SpanStart)),
            _ => ("other", Norm(node.ToString())),
        };

        var extends = new List<string>();
        var implements = new List<string>();
        if (node is BaseTypeDeclarationSyntax { BaseList: { } list })
            foreach (var b in list.Types)
            {
                var text = Norm(b.Type.ToString());
                var isInterface = u.Model.GetTypeInfo(b.Type).Type?.TypeKind == TypeKind.Interface;
                if (node is InterfaceDeclarationSyntax || !isInterface) extends.Add(text);
                else implements.Add(text);
            }

        var members = new List<BoundaryMember>();
        if (node is TypeDeclarationSyntax td)
            foreach (var m in td.Members) members.AddRange(Members(u, m, td is InterfaceDeclarationSyntax));
        else if (node is EnumDeclarationSyntax en)
            foreach (var m in en.Members)
                members.Add(new BoundaryMember(m.Identifier.Text, "other", null, false, Norm(m.Identifier.Text + (m.EqualsValue is null ? "" : " " + m.EqualsValue)), Summary(m), LineOf(u, m), null, new List<ThrowFact>()));

        var reference = $"{u.Rel}#{name}@{Program.ContentHash(node.ToString())}";
        return new BoundaryExport(u.Rel, name, kind, u.Rel, line, reference, Summary(node), header, extends, implements, members, new List<ThrowFact>());
    }

    static int LineOf(SourceUnit u, SyntaxNode n) => u.Tree.GetLineSpan(n.Span).StartLinePosition.Line + 1;

    /// <summary>The source of `node` from after its attributes up to `end`, on one line.</summary>
    static string Header(SyntaxNode node, int end)
    {
        var lists = node switch
        {
            MemberDeclarationSyntax m => m.AttributeLists,
            _ => default,
        };
        var start = lists.Count > 0 ? lists.Last().Span.End : node.SpanStart;
        var text = node.SyntaxTree.GetText().ToString(Microsoft.CodeAnalysis.Text.TextSpan.FromBounds(start, Math.Max(start, end)));
        return Norm(text);
    }

    static int First(params int?[] positions) => positions.Where(p => p is not null).Select(p => p!.Value).DefaultIfEmpty(0).Min();

    static bool PublicMember(SyntaxTokenList modifiers, bool inInterface, ExplicitInterfaceSpecifierSyntax? explicitImpl) =>
        explicitImpl is null && (modifiers.Any(SyntaxKind.PublicKeyword)
            || (inInterface && !modifiers.Any(SyntaxKind.PrivateKeyword) && !modifiers.Any(SyntaxKind.ProtectedKeyword) && !modifiers.Any(SyntaxKind.InternalKeyword)));

    IEnumerable<BoundaryMember> Members(SourceUnit u, MemberDeclarationSyntax m, bool inInterface)
    {
        int? Pos(SyntaxNode? n) => n?.SpanStart;
        int? Semi(SyntaxToken t) => t.IsMissing || t.IsKind(SyntaxKind.None) ? null : t.SpanStart;
        switch (m)
        {
            case MethodDeclarationSyntax x when PublicMember(x.Modifiers, inInterface, x.ExplicitInterfaceSpecifier):
                yield return Member(u, x, x.Identifier.Text, "method", Norm(x.ReturnType.ToString()),
                    Header(x, First(Pos(x.Body), Pos(x.ExpressionBody), Semi(x.SemicolonToken))), x);
                break;
            case ConstructorDeclarationSyntax x when PublicMember(x.Modifiers, false, null):
                yield return Member(u, x, "constructor", "constructor", null,
                    Header(x, First(Pos(x.Initializer), Pos(x.Body), Pos(x.ExpressionBody), Semi(x.SemicolonToken))), x);
                break;
            case OperatorDeclarationSyntax x when PublicMember(x.Modifiers, inInterface, null):
                yield return Member(u, x, "operator " + x.OperatorToken.Text, "method", Norm(x.ReturnType.ToString()),
                    Header(x, First(Pos(x.Body), Pos(x.ExpressionBody), Semi(x.SemicolonToken))), x);
                break;
            case ConversionOperatorDeclarationSyntax x when PublicMember(x.Modifiers, inInterface, null):
                yield return Member(u, x, x.ImplicitOrExplicitKeyword.Text + " operator " + Norm(x.Type.ToString()), "method", Norm(x.Type.ToString()),
                    Header(x, First(Pos(x.Body), Pos(x.ExpressionBody), Semi(x.SemicolonToken))), x);
                break;
            case PropertyDeclarationSyntax x when PublicMember(x.Modifiers, inInterface, x.ExplicitInterfaceSpecifier):
                yield return Member(u, x, x.Identifier.Text, "property", Norm(x.Type.ToString()),
                    Header(x, First(Pos(x.AccessorList), Pos(x.ExpressionBody), Pos(x.Initializer), Semi(x.SemicolonToken))) + Accessors(x.AccessorList, x.ExpressionBody), x);
                break;
            case IndexerDeclarationSyntax x when PublicMember(x.Modifiers, inInterface, x.ExplicitInterfaceSpecifier):
                yield return Member(u, x, "this", "property", Norm(x.Type.ToString()),
                    Header(x, First(Pos(x.AccessorList), Pos(x.ExpressionBody), Semi(x.SemicolonToken))) + Accessors(x.AccessorList, x.ExpressionBody), x);
                break;
            case FieldDeclarationSyntax x when PublicMember(x.Modifiers, false, null):
                foreach (var v in x.Declaration.Variables)
                {
                    var constant = x.Modifiers.Any(SyntaxKind.ConstKeyword) && v.Initializer is not null ? " = " + Norm(v.Initializer.Value.ToString()) : "";
                    var sig = Norm($"{x.Modifiers} {x.Declaration.Type} {v.Identifier.Text}{constant}");
                    yield return new BoundaryMember(v.Identifier.Text, "other", Norm(x.Declaration.Type.ToString()), false, sig, Summary(x), LineOf(u, v), null, new List<ThrowFact>());
                }
                break;
            case EventFieldDeclarationSyntax x when PublicMember(x.Modifiers, inInterface, null):
                foreach (var v in x.Declaration.Variables)
                    yield return new BoundaryMember(v.Identifier.Text, "other", Norm(x.Declaration.Type.ToString()), false,
                        Norm($"{x.Modifiers} event {x.Declaration.Type} {v.Identifier.Text}"), Summary(x), LineOf(u, v), null, new List<ThrowFact>());
                break;
        }
    }

    /// <summary>` { get; set; }`: the accessors a caller can use, without their bodies.</summary>
    static string Accessors(AccessorListSyntax? list, ArrowExpressionClauseSyntax? expression)
    {
        if (expression is not null) return " { get; }";
        if (list is null) return "";
        var parts = new List<string>();
        foreach (var a in list.Accessors)
        {
            if (a.Modifiers.Any(SyntaxKind.PrivateKeyword) || a.Modifiers.Any(SyntaxKind.InternalKeyword)) continue;
            var mods = a.Modifiers.Count > 0 ? a.Modifiers.ToString() + " " : "";
            parts.Add(mods + a.Keyword.Text + ";");
        }
        return parts.Count == 0 ? "" : " { " + string.Join(" ", parts) + " }";
    }

    BoundaryMember Member(SourceUnit u, SyntaxNode node, string name, string kind, string? type, string signature, MemberDeclarationSyntax doc)
    {
        string? reference = null;
        if (declarations.TryGetValue(Id(node), out var d)) reference = d.Ref;
        else if (node is BasePropertyDeclarationSyntax p)
        {
            var acc = p.AccessorList?.Accessors.FirstOrDefault(a => a.IsKind(SyntaxKind.GetAccessorDeclaration)) ?? p.AccessorList?.Accessors.FirstOrDefault();
            if (acc is not null && declarations.TryGetValue(Id(acc), out d)) reference = d.Ref;
        }
        return new BoundaryMember(name, kind, type, false, signature, Summary(doc), LineOf(u, node), reference, Throws(u, node));
    }

    /// <summary>The `throw`s in a member's own body, in source order; ones in what it calls are not followed.</summary>
    static List<ThrowFact> Throws(SourceUnit u, SyntaxNode node)
    {
        var result = new List<ThrowFact>();
        foreach (var n in node.DescendantNodes())
        {
            ExpressionSyntax? thrown;
            if (n is ThrowStatementSyntax s) thrown = s.Expression;
            else if (n is ThrowExpressionSyntax e) thrown = e.Expression;
            else continue;
            var text = thrown is null ? "throw" : Norm(thrown.ToString());
            var paren = text.IndexOf('(');
            if (paren >= 0) text = text[..paren].TrimEnd();
            result.Add(new ThrowFact(text, LineOf(u, n)));
        }
        return result;
    }

    // ---- doc comments ---------------------------------------------------------------------------

    /// <summary>The first paragraph of the `&lt;summary&gt;` of a node's doc comment, on one line; null when there is none.</summary>
    static string? Summary(SyntaxNode node)
    {
        var doc = node.GetLeadingTrivia().Select(t => t.GetStructure()).OfType<DocumentationCommentTriviaSyntax>().LastOrDefault();
        var summary = doc?.Content.OfType<XmlElementSyntax>().FirstOrDefault(e => e.StartTag.Name.ToString() == "summary");
        if (summary is null) return null;
        var sb = new StringBuilder();
        Text(summary.Content, sb);
        var first = Regex.Split(sb.ToString().Replace("\r", "").Trim(), @"\n[ \t]*\n")[0];
        var text = Norm(first);
        return text.Length == 0 ? null : text;
    }

    static void Text(IEnumerable<XmlNodeSyntax> nodes, StringBuilder sb)
    {
        foreach (var n in nodes)
        {
            switch (n)
            {
                case XmlTextSyntax t:
                    foreach (var tok in t.TextTokens) sb.Append(tok.IsKind(SyntaxKind.XmlTextLiteralNewLineToken) ? "\n" : tok.ValueText);
                    break;
                case XmlElementSyntax e when e.StartTag.Name.ToString() == "para":
                    sb.Append("\n\n");
                    Text(e.Content, sb);
                    sb.Append("\n\n");
                    break;
                case XmlElementSyntax e:
                    Text(e.Content, sb);
                    break;
                case XmlEmptyElementSyntax e:
                    foreach (var a in e.Attributes)
                    {
                        if (a is XmlCrefAttributeSyntax c) { sb.Append(Norm(c.Cref.ToString())); break; }
                        if (a is XmlNameAttributeSyntax nm) { sb.Append(nm.Identifier.Identifier.Text); break; }
                        if (a is XmlTextAttributeSyntax ta && ta.Name.ToString() == "langword") { sb.Append(string.Concat(ta.TextTokens.Select(x => x.ValueText))); break; }
                    }
                    break;
                case XmlCDataSectionSyntax cd:
                    foreach (var tok in cd.TextTokens) sb.Append(tok.ValueText);
                    break;
            }
        }
    }
}
