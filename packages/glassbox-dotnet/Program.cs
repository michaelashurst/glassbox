// glassbox-dotnet <repo> <solution-or-project>
//
// Opens a .NET solution (.sln, .slnx) or project (.csproj) with Roslyn and prints one line of JSON on
// stdout: the non-test C# files and every method, constructor and property accessor with code in
// them, each with its evidence ref. Facts only; `glassbox crawl` reads the line and writes facts.json.
//
// Everything here is deterministic: lists are sorted by ordinal comparison, and nothing in the
// output depends on the machine, the clock or the order MSBuild happens to list things in.
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Microsoft.Build.Locator;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.MSBuild;

namespace Glassbox.Dotnet;

/// <summary>A type (class, struct, interface, record, enum, delegate) a file declares, as the module's export: `Outer.Inner` for a nested one.</summary>
public sealed record TypeFact(string Name, string Kind, int Line, string Ref);

public sealed record FileFact(string File, int Lines, string Ref, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Generated,
    List<TypeFact>? Types = null);

public sealed record DeclarationFact(string Key, string Ref, string Kind, bool Exported, string File, int Line, int EndLine, int Column, int EndColumn);

public sealed record Output(string Roslyn, List<FileFact> Files, List<DeclarationFact> Declarations, List<CallFact> Calls, List<ImportFact> Imports,
    List<EntryPointFact> EntryPoints, BoundaryFact Boundary);

public static class Program
{
    static readonly JsonSerializerOptions Json = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = false };

    public static async Task<int> Main(string[] args)
    {
        // Some SDKs pass the `--` that ends `dotnet run`'s own options through; it is not an argument.
        if (args.Length > 0 && args[0] == "--") args = args[1..];
        if (args.Length >= 3 && args[0] == "--spans")
        {
            // glassbox-dotnet --spans <repo> <file>...: the viewer's question, "where is this ref now, and what does it hash to?".
            // Parses each file on its own (no MSBuild, no restore), so it answers fast; same facts as a crawl gives for the file.
            try
            {
                var output = Spans(Path.GetFullPath(args[1]), args[2..]);
                Console.OutputEncoding = new UTF8Encoding(false);
                Console.Out.Write(JsonSerializer.Serialize(output, Json));
                Console.Out.Write("\n");
                return 0;
            }
            catch (Exception e)
            {
                Console.Error.WriteLine($"glassbox-dotnet: {e.Message}");
                return 1;
            }
        }
        if (args.Length != 2)
        {
            Console.Error.WriteLine($"usage: glassbox-dotnet <repo> <solution-or-project> | --spans <repo> <file>...");
            return 2;
        }
        try
        {
            MSBuildLocator.RegisterDefaults();
            var output = await Crawl(Path.GetFullPath(args[0]), Path.GetFullPath(args[1]));
            Console.OutputEncoding = new UTF8Encoding(false);
            Console.Out.Write(JsonSerializer.Serialize(output, Json));
            Console.Out.Write("\n");
            return 0;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine($"glassbox-dotnet: {e.Message}");
            return 1;
        }
    }

    // Kept out of Main so that no Microsoft.Build type loads before the locator has run.
    [MethodImpl(MethodImplOptions.NoInlining)]
    static async Task<Output> Crawl(string repo, string entry)
    {
        using var workspace = MSBuildWorkspace.Create();
        workspace.WorkspaceFailed += (_, e) => Console.Error.WriteLine($"warning: {e.Diagnostic.Message}");

        var ext = Path.GetExtension(entry).ToLowerInvariant();
        if (ext == ".sln") await workspace.OpenSolutionAsync(entry);
        else if (ext == ".csproj") await workspace.OpenProjectAsync(entry);
        else if (ext == ".slnx")
        {
            // The .slnx format is a small XML list of projects; read it here so an older Roslyn needn't know it.
            var dir = Path.GetDirectoryName(entry)!;
            var paths = XDocument.Load(entry).Descendants().Where(x => x.Name.LocalName == "Project")
                .Select(x => (string?)x.Attribute("Path")).Where(p => p is not null && p.EndsWith(".csproj", StringComparison.OrdinalIgnoreCase))
                .Select(p => Path.GetFullPath(Path.Combine(dir, p!.Replace('\\', '/')))).OrderBy(p => p, StringComparer.Ordinal).ToList();
            foreach (var p in paths)
                if (!workspace.CurrentSolution.Projects.Any(x => string.Equals(x.FilePath, p, StringComparison.Ordinal)))
                    await workspace.OpenProjectAsync(p);
        }
        else throw new InvalidOperationException($"not a solution or project: {entry}");

        var projects = workspace.CurrentSolution.Projects
            .Where(p => p.Language == LanguageNames.CSharp && p.FilePath is not null)
            .OrderBy(p => p.FilePath, StringComparer.Ordinal).ThenBy(p => p.Name, StringComparer.Ordinal).ToList();
        if (projects.Count == 0) throw new InvalidOperationException($"no C# projects could be loaded from {entry}");

        var files = new Dictionary<string, FileFact>(StringComparer.Ordinal);
        var units = new List<SourceUnit>();
        var testProjects = new Dictionary<string, bool>(StringComparer.Ordinal);

        foreach (var project in projects)
        {
            if (!testProjects.TryGetValue(project.FilePath!, out var isTest))
                testProjects[project.FilePath!] = isTest = IsTestProject(project.FilePath!, repo);
            if (isTest) continue;
            foreach (var doc in project.Documents.OrderBy(d => d.FilePath, StringComparer.Ordinal))
            {
                if (doc.FilePath is null || !doc.FilePath.EndsWith(".cs", StringComparison.OrdinalIgnoreCase)) continue;
                var rel = RelativeTo(repo, doc.FilePath);
                // Outside the repo, or build output (obj/ holds AssemblyInfo and the like).
                if (rel is null || rel.Split('/').Any(s => s == "obj" || s == "bin")) continue;
                if (files.ContainsKey(rel)) continue; // one file in two projects, or one project built for two frameworks
                var text = (await doc.GetTextAsync()).ToString();
                var tree = await doc.GetSyntaxTreeAsync() ?? throw new InvalidOperationException($"no syntax tree for {rel}");
                var root = await tree.GetRootAsync();
                var generated = IsGenerated(rel, text);
                files[rel] = new FileFact(rel, tree.GetText().Lines.Count, $"{rel}#*@{ContentHash(text)}", generated ? true : null, ReadTypes(rel, tree, root));
                var model = await doc.GetSemanticModelAsync() ?? throw new InvalidOperationException($"no semantic model for {rel}");
                units.Add(new SourceUnit(rel, tree, root, model, ReadDeclarations(rel, tree, root), IsApp(project.FilePath!)));
            }
        }

        var declarations = units.SelectMany(u => u.Declarations.Select(d => d.Fact))
            .OrderBy(d => d.Key, StringComparer.Ordinal).ThenBy(d => d.Line).ToList();
        var reader = new CallReader(repo, files, units);
        var (calls, imports) = reader.Read();
        var entries = new EntryReader(units);

        return new Output(
            typeof(SyntaxNode).Assembly.GetName().Version?.ToString() ?? "unknown",
            files.Values.OrderBy(f => f.File, StringComparer.Ordinal).ToList(),
            declarations, calls, imports, entries.ReadEntryPoints(files), entries.ReadBoundary());
    }

    /// <summary>The files and declarations of the given repo-relative files as they are in the working copy now; a file that is not there is left out.</summary>
    static Output Spans(string repo, string[] relFiles)
    {
        var files = new List<FileFact>();
        var declarations = new List<DeclarationFact>();
        foreach (var rel in relFiles.Distinct(StringComparer.Ordinal).OrderBy(f => f, StringComparer.Ordinal))
        {
            var full = Path.GetFullPath(Path.Combine(repo, rel));
            if (RelativeTo(repo, full) is null || !File.Exists(full)) continue;
            var text = File.ReadAllText(full);
            var tree = CSharpSyntaxTree.ParseText(text);
            files.Add(new FileFact(rel, tree.GetText().Lines.Count, $"{rel}#*@{ContentHash(text)}", null));
            declarations.AddRange(ReadDeclarations(rel, tree, tree.GetRoot()).Select(d => d.Fact));
            // Types too (only here, not in the crawl's declarations): a library boundary export cites `file#Type@hash`.
            foreach (var node in tree.GetRoot().DescendantNodes().Where(n => n is BaseTypeDeclarationSyntax or DelegateDeclarationSyntax))
            {
                var names = new List<string>();
                for (SyntaxNode? n = node; n is not null; n = n.Parent)
                {
                    if (n is BaseTypeDeclarationSyntax t) names.Insert(0, t.Identifier.Text);
                    else if (n is DelegateDeclarationSyntax d) names.Insert(0, d.Identifier.Text);
                }
                var key = $"{rel}#{string.Join(".", names)}";
                var span = tree.GetLineSpan(node.Span);
                declarations.Add(new DeclarationFact(key, $"{key}@{ContentHash(node.ToString())}", "type", false, rel,
                    span.StartLinePosition.Line + 1, span.EndLinePosition.Line + 1, span.StartLinePosition.Character, span.EndLinePosition.Character));
            }
        }
        return new Output(typeof(SyntaxNode).Assembly.GetName().Version?.ToString() ?? "unknown", files, declarations,
            new List<CallFact>(), new List<ImportFact>(), new List<EntryPointFact>(), new BoundaryFact(new List<string>(), new List<BoundaryExport>()));
    }

    /// <summary>Every type the file declares, ordered by name then line; the ref hashes the type's own text, as `--spans` does.</summary>
    static List<TypeFact> ReadTypes(string rel, SyntaxTree tree, SyntaxNode root)
    {
        var types = new List<TypeFact>();
        foreach (var node in root.DescendantNodes().Where(n => n is BaseTypeDeclarationSyntax or DelegateDeclarationSyntax))
        {
            var names = new List<string>();
            for (SyntaxNode? n = node; n is not null; n = n.Parent)
            {
                if (n is BaseTypeDeclarationSyntax t) names.Insert(0, t.Identifier.Text);
                else if (n is DelegateDeclarationSyntax d) names.Insert(0, d.Identifier.Text);
            }
            var name = string.Join(".", names);
            var kind = node switch
            {
                InterfaceDeclarationSyntax => "interface",
                EnumDeclarationSyntax => "enum",
                DelegateDeclarationSyntax => "type",
                _ => "class",
            };
            types.Add(new TypeFact(name, kind, tree.GetLineSpan(node.Span).StartLinePosition.Line + 1, $"{rel}#{name}@{ContentHash(node.ToString())}"));
        }
        return types.OrderBy(t => t.Name, StringComparer.Ordinal).ThenBy(t => t.Line).ToList();
    }

    /// <summary>A web or executable project (`Microsoft.NET.Sdk.Web`, or an `Exe` output): an app, not a library. Read as text, like `IsTestProject`.</summary>
    static bool IsApp(string projectFile)
    {
        var text = File.ReadAllText(projectFile);
        return text.Contains("Microsoft.NET.Sdk.Web", StringComparison.OrdinalIgnoreCase)
            || Regex.IsMatch(text, @"<OutputType>\s*(Win)?Exe\s*</OutputType>", RegexOptions.IgnoreCase);
    }

    /// <summary>A path relative to `root` with `/` separators, or null when it is outside it.</summary>
    internal static string? RelativeTo(string root, string file)
    {
        var rel = Path.GetRelativePath(root, Path.GetFullPath(file));
        if (rel == "." || rel.StartsWith("..", StringComparison.Ordinal) || Path.IsPathRooted(rel)) return null;
        return rel.Replace('\\', '/');
    }

    /// <summary>
    /// A test project references the test SDK (in its .csproj or in a Directory.Build.props/targets above it).
    /// Read as text: the answer must not depend on a restore having run.
    /// </summary>
    static bool IsTestProject(string projectFile, string repo)
    {
        var dir = Path.GetDirectoryName(projectFile);
        var candidates = new List<string> { projectFile };
        while (dir is not null)
        {
            candidates.Add(Path.Combine(dir, "Directory.Build.props"));
            candidates.Add(Path.Combine(dir, "Directory.Build.targets"));
            if (string.Equals(Path.GetFullPath(dir), Path.GetFullPath(repo), StringComparison.Ordinal)) break;
            dir = Path.GetDirectoryName(dir);
        }
        foreach (var c in candidates)
        {
            if (!File.Exists(c)) continue;
            var text = File.ReadAllText(c);
            if (text.Contains("Microsoft.NET.Test.Sdk", StringComparison.OrdinalIgnoreCase)) return true;
            if (Regex.IsMatch(text, @"<IsTestProject>\s*true\s*</IsTestProject>", RegexOptions.IgnoreCase)) return true;
        }
        return false;
    }

    /// <summary>Generated: `*.g.cs`, `*.g.i.cs`, `*.Designer.cs`, a `Migrations` folder, or an auto-generated header in the first 5 lines.</summary>
    static bool IsGenerated(string rel, string text)
    {
        var name = rel[(rel.LastIndexOf('/') + 1)..];
        if (name.EndsWith(".g.cs", StringComparison.OrdinalIgnoreCase) || name.EndsWith(".g.i.cs", StringComparison.OrdinalIgnoreCase)
            || name.EndsWith(".Designer.cs", StringComparison.OrdinalIgnoreCase)) return true;
        if (rel.Split('/')[..^1].Contains("Migrations")) return true;
        var lines = text.Split('\n');
        foreach (var line in lines.Take(5))
            if (Regex.IsMatch(line, @"<auto-?generated", RegexOptions.IgnoreCase)) return true;
        return false;
    }

    // JavaScript's whitespace, so a hash here is the hash the TypeScript reader would give the same text.
    static readonly Regex Whitespace = new(@"[\f\n\r\t\v    -     　﻿]+", RegexOptions.Compiled);

    /// <summary>The first 6 hex characters of a SHA-256 of `text`, with every run of whitespace read as one space.</summary>
    internal static string ContentHash(string text)
    {
        var normalised = Whitespace.Replace(text, " ").Trim(' ');
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(normalised))).ToLowerInvariant()[..6];
    }

    sealed record Found(SyntaxNode Node, string Kind, string BaseKey, string TypeParameters, string Parameters, bool Exported);

    static List<(SyntaxNode Node, DeclarationFact Fact)> ReadDeclarations(string file, SyntaxTree tree, SyntaxNode root)
    {
        var result = new List<(SyntaxNode, DeclarationFact)>();
        var found = new List<Found>();
        foreach (var node in root.DescendantNodes().Where(n => n.Parent is TypeDeclarationSyntax))
        {
            var owner = (TypeDeclarationSyntax)node.Parent!;
            var chain = new List<TypeDeclarationSyntax>();
            for (SyntaxNode? t = owner; t is TypeDeclarationSyntax td; t = t.Parent) chain.Insert(0, td);
            var type = string.Join(".", chain.Select(t => t.Identifier.Text));
            var exported = chain.All(t => t.Modifiers.Any(SyntaxKind.PublicKeyword));
            string At(string member) => $"{file}#{type}.{member}";

            switch (node)
            {
                case MethodDeclarationSyntax m when HasCode(m.Body, m.ExpressionBody):
                    found.Add(new Found(m, "method", At(Strip((m.ExplicitInterfaceSpecifier?.ToString() ?? "") + m.Identifier.Text)),
                        TypeParametersOf(m.TypeParameterList), ParametersOf(m.ParameterList), exported));
                    break;
                case ConstructorDeclarationSyntax c when HasCode(c.Body, c.ExpressionBody):
                    found.Add(new Found(c, "constructor", At(c.Modifiers.Any(SyntaxKind.StaticKeyword) ? "static constructor" : "constructor"),
                        "", ParametersOf(c.ParameterList), exported));
                    break;
                case DestructorDeclarationSyntax d when HasCode(d.Body, d.ExpressionBody):
                    found.Add(new Found(d, "method", At("~" + d.Identifier.Text), "", "", exported));
                    break;
                case OperatorDeclarationSyntax o when HasCode(o.Body, o.ExpressionBody):
                    found.Add(new Found(o, "method", At("operator " + o.OperatorToken.Text), "", ParametersOf(o.ParameterList), exported));
                    break;
                case ConversionOperatorDeclarationSyntax o when HasCode(o.Body, o.ExpressionBody):
                    found.Add(new Found(o, "method", At(o.ImplicitOrExplicitKeyword.Text + " operator " + Strip(o.Type.ToString())),
                        "", ParametersOf(o.ParameterList), exported));
                    break;
                case PropertyDeclarationSyntax p:
                    AddAccessors(found, p, p.ExpressionBody, p.AccessorList, At(Strip((p.ExplicitInterfaceSpecifier?.ToString() ?? "") + p.Identifier.Text)), "", exported);
                    break;
                case IndexerDeclarationSyntax i:
                    AddAccessors(found, i, i.ExpressionBody, i.AccessorList, At("this"), ParametersOf(i.ParameterList), exported);
                    break;
            }
        }

        // A name used more than once in a file (overloads) gets its parameter types, `Type.Add(Money)`, so each stays its own declaration.
        var counts = found.GroupBy(f => f.BaseKey, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        foreach (var f in found)
        {
            var key = counts[f.BaseKey] > 1 ? f.BaseKey + f.TypeParameters + f.Parameters : f.BaseKey;
            var span = tree.GetLineSpan(f.Node.Span);
            result.Add((f.Node, new DeclarationFact(
                key, $"{key}@{ContentHash(f.Node.ToString())}", f.Kind, f.Exported, file,
                span.StartLinePosition.Line + 1, span.EndLinePosition.Line + 1, span.StartLinePosition.Character, span.EndLinePosition.Character)));
        }
        return result;
    }

    /// <summary>A property or indexer: an expression body is its getter; each accessor with a body is a getter or a setter. Auto accessors have no code.</summary>
    static void AddAccessors(List<Found> found, SyntaxNode member, ArrowExpressionClauseSyntax? expression, AccessorListSyntax? list, string baseKey, string parameters, bool exported)
    {
        if (expression is not null)
        {
            found.Add(new Found(member, "getter", baseKey, "", parameters, exported));
            return;
        }
        foreach (var a in list?.Accessors ?? default)
        {
            if (!HasCode(a.Body, a.ExpressionBody)) continue;
            if (a.IsKind(SyntaxKind.GetAccessorDeclaration)) found.Add(new Found(a, "getter", baseKey, "", parameters, exported));
            else if (a.IsKind(SyntaxKind.SetAccessorDeclaration) || a.IsKind(SyntaxKind.InitAccessorDeclaration))
                found.Add(new Found(a, "setter", baseKey + "(set)", "", parameters, exported));
        }
    }

    static bool HasCode(BlockSyntax? body, ArrowExpressionClauseSyntax? expression) => body is not null || expression is not null;

    internal static string Strip(string s) => Whitespace.Replace(s, "");

    internal static string TypeParametersOf(TypeParameterListSyntax? list) =>
        list is null ? "" : "<" + string.Join(",", list.Parameters.Select(p => p.Identifier.Text)) + ">";

    /// <summary>`(Money,ref int)`: each parameter's type as written, with spaces removed, after its modifiers.</summary>
    internal static string ParametersOf(BaseParameterListSyntax? list)
    {
        if (list is null) return "()";
        var parts = list.Parameters.Select(p =>
        {
            var modifiers = p.Modifiers.Where(m => !m.IsKind(SyntaxKind.ThisKeyword)).Select(m => m.Text + " ");
            return string.Concat(modifiers) + Strip(p.Type?.ToString() ?? "");
        });
        var open = list is BracketedParameterListSyntax ? "[" : "(";
        var close = list is BracketedParameterListSyntax ? "]" : ")";
        return open + string.Join(",", parts) + close;
    }
}
