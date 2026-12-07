// Crawler trial, static part: reads one TypeScript repo and writes plain-JSON facts.
//
//   node tools/crawler-trial/static.mjs <repo> <outDir>
//
// Two tools are tried side by side:
//   - the TypeScript compiler API (the `ts` that ts-morph bundles; TypeScript 7 no longer
//     ships this JS API), for modules, imports and exports;
//   - ts-morph, for the call graph, the types at the public boundary and the tests' names.
//
// Every fact carries a citation: a repo-relative file and a line.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Node, Project, SyntaxKind, ts } from "ts-morph";

const [repoArg, outArg] = process.argv.slice(2);
if (!repoArg || !outArg) {
  console.error("usage: static.mjs <repo> <outDir>");
  process.exit(2);
}
const repo = path.resolve(repoArg);
const out = path.resolve(outArg);
mkdirSync(out, { recursive: true });

const timings = {};
const time = (label, fn) => {
  const t = performance.now();
  const result = fn();
  timings[label] = Math.round(performance.now() - t);
  return result;
};

const rel = (file) => path.relative(repo, file).split(path.sep).join("/");
const isSrc = (file) => rel(file).startsWith("src/");
const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortBy = (list, key) => list.sort((a, b) => byKey(key(a), key(b)));
const written = {};
const write = (name, data) => {
  // Source text copied into the output (written types, defaults) keeps the checkout's line
  // endings; a Windows checkout has CRLF. Normalise so the output is the same on any OS.
  const text = JSON.stringify(data, null, 2).replaceAll("\\r\\n", "\\n") + "\n";
  writeFileSync(path.join(out, name), text);
  written[name] = createHash("sha256").update(text).digest("hex").slice(0, 16);
};

// ---------------------------------------------------------------------------
// 1. Compiler API: modules, imports, exports
// ---------------------------------------------------------------------------
// ts-morph loads the repo's tsconfig, plus the test files, which the tsconfig leaves out.
// Its program is a plain compiler-API program (`compilerObject`) with the standard
// library already wired in; a bare ts.createProgram from the bundled `ts` cannot find
// lib.*.d.ts and resolves nothing on String, Array or JSON.
const project = time("load", () => {
  const p = new Project({ tsConfigFilePath: path.join(repo, "tsconfig.json") });
  p.addSourceFilesAtPaths(path.join(repo, "test", "**", "*.ts").split(path.sep).join("/"));
  return p;
});

const modules = time("compilerApi", () => {
  const program = project.getProgram().compilerObject;
  const config = { options: program.getCompilerOptions() };
  const checker = program.getTypeChecker();
  const line = (sf, pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const kindOf = (symbol) => {
    const f = symbol.flags;
    if (f & ts.SymbolFlags.Function) return "function";
    if (f & ts.SymbolFlags.Class) return "class";
    if (f & ts.SymbolFlags.Interface) return "interface";
    if (f & ts.SymbolFlags.TypeAlias) return "type";
    if (f & ts.SymbolFlags.Enum) return "enum";
    if (f & ts.SymbolFlags.Variable) return "variable";
    return "other";
  };

  const result = [];
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || !sf.fileName.startsWith(repo.split(path.sep).join("/"))) continue;
    const imports = [];
    for (const st of sf.statements) {
      if (!(ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) || !st.moduleSpecifier) continue;
      const specifier = st.moduleSpecifier.text;
      const resolved = ts.resolveModuleName(specifier, sf.fileName, config.options, ts.sys).resolvedModule;
      const names = [];
      const clause = ts.isImportDeclaration(st) ? st.importClause : st.exportClause;
      if (clause) {
        const bindings = ts.isImportDeclaration(st) ? clause.namedBindings : clause;
        if (bindings && ts.isNamedImports(bindings)) names.push(...bindings.elements.map((e) => e.name.text));
        else if (bindings && ts.isNamedExports(bindings)) names.push(...bindings.elements.map((e) => e.name.text));
        else if (bindings) names.push("* as " + bindings.name.text);
      } else if (ts.isExportDeclaration(st)) {
        names.push("*");
      }
      imports.push({
        kind: ts.isImportDeclaration(st) ? "import" : "re-export",
        specifier,
        resolved: resolved && !resolved.isExternalLibraryImport ? rel(resolved.resolvedFileName) : null,
        external: resolved ? !!resolved.isExternalLibraryImport : true,
        names,
        typeOnly: !!(ts.isImportDeclaration(st) ? st.importClause?.isTypeOnly : st.isTypeOnly),
        at: `${rel(sf.fileName)}:${line(sf, st.getStart(sf))}`,
      });
    }
    const exports = [];
    const moduleSymbol = checker.getSymbolAtLocation(sf);
    for (const exp of moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : []) {
      const target = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
      const decl = target.declarations?.[0];
      const declSf = decl?.getSourceFile();
      exports.push({
        name: exp.name,
        kind: kindOf(target),
        declaredAt: decl ? `${rel(declSf.fileName)}:${line(declSf, decl.getStart(declSf))}` : null,
        reExported: !!decl && declSf !== sf,
      });
    }
    result.push({
      file: rel(sf.fileName),
      lines: sf.getLineAndCharacterOfPosition(sf.end).line + 1,
      imports,
      exports: sortBy(exports, (e) => e.name),
    });
  }
  const diagnostics = ts.getPreEmitDiagnostics(program).map((d) => ({
    at: d.file ? `${rel(d.file.fileName)}:${line(d.file, d.start ?? 0)}` : null,
    message: ts.flattenDiagnosticMessageText(d.messageText, " "),
  }));
  return { files: sortBy(result, (m) => m.file), diagnostics };
});
write("modules.json", { tool: `TypeScript compiler API ${ts.version} (bundled in ts-morph)`, ...modules });

// ---------------------------------------------------------------------------
// 2. ts-morph: declarations and call graph
// ---------------------------------------------------------------------------
const fileOf = (node) => rel(node.getSourceFile().getFilePath());
const at = (node) => `${fileOf(node)}:${node.getStartLineNumber()}`;

// A stable key for a declaration: "src/file.ts#name" or "src/file.ts#Class.member".
function declKey(decl) {
  const file = fileOf(decl);
  if (Node.isFunctionDeclaration(decl)) return `${file}#${decl.getName() ?? "default"}`;
  if (Node.isVariableDeclaration(decl)) return `${file}#${decl.getName()}`;
  if (Node.isClassDeclaration(decl)) return `${file}#${decl.getName()}`;
  if (Node.isConstructorDeclaration(decl)) return `${file}#${decl.getParent().getName()}.constructor`;
  if (
    Node.isMethodDeclaration(decl) ||
    Node.isGetAccessorDeclaration(decl) ||
    Node.isSetAccessorDeclaration(decl) ||
    Node.isPropertyDeclaration(decl)
  ) {
    const owner = decl.getParent();
    return `${file}#${Node.isClassDeclaration(owner) ? owner.getName() : "?"}.${decl.getName()}`;
  }
  return null;
}

const isFunctionLike = (decl) =>
  Node.isFunctionDeclaration(decl) ||
  Node.isConstructorDeclaration(decl) ||
  Node.isMethodDeclaration(decl) ||
  Node.isGetAccessorDeclaration(decl) ||
  Node.isSetAccessorDeclaration(decl) ||
  (Node.isVariableDeclaration(decl) &&
    !!decl.getInitializer() &&
    (Node.isArrowFunction(decl.getInitializer()) || Node.isFunctionExpression(decl.getInitializer())));

// Only module-level functions and members of module-level classes are graph nodes;
// functions nested inside them are folded into their owner.
function isOwner(n) {
  if (!isFunctionLike(n)) return false;
  // Overload signatures have no body; the implementation is the node.
  if ((Node.isFunctionDeclaration(n) || Node.isMethodDeclaration(n) || Node.isConstructorDeclaration(n)) && !n.hasBody()) return false;
  if (Node.isFunctionDeclaration(n)) return !!n.getName() && Node.isSourceFile(n.getParent());
  if (Node.isVariableDeclaration(n)) return Node.isSourceFile(n.getVariableStatement()?.getParent());
  const cls = n.getParent();
  return Node.isClassDeclaration(cls) && Node.isSourceFile(cls.getParent());
}

// The named declaration a node sits in, or the module's top level.
function ownerKey(node) {
  for (let n = node.getParent(); n; n = n.getParent()) if (isOwner(n)) return declKey(n);
  return `${fileOf(node)}#<module>`;
}

function targetOf(expr) {
  let symbol = Node.isPropertyAccessExpression(expr) ? expr.getNameNode().getSymbol() : expr.getSymbol();
  if (!symbol) {
    const text = expr.getText().replace(/\s+/g, " ");
    return { key: `unresolved:${text.length > 60 ? text.slice(0, 57) + "..." : text}`, internal: false, resolved: false };
  }
  if (symbol.isAlias()) symbol = symbol.getAliasedSymbol() ?? symbol;
  const decl = symbol.getDeclarations()[0];
  if (decl && isSrc(decl.getSourceFile().getFilePath())) {
    const key = Node.isClassDeclaration(decl)
      ? `${declKey(decl)}.constructor`
      : declKey(decl) ?? `${fileOf(decl)}#${symbol.getName()}<${decl.getKindName()}:${decl.getStartLineNumber()}>`;
    return { key, internal: true, resolved: true, decl };
  }
  return { key: `lib:${symbol.getFullyQualifiedName().replace(/^".*"\./, "")}`, internal: false, resolved: true };
}

const graph = time("callGraph", () => {
  const nodes = [];
  const edges = [];
  for (const sf of project.getSourceFiles().filter((f) => isSrc(f.getFilePath()))) {
    sf.forEachDescendant((node) => {
      if (isOwner(node)) {
        nodes.push({
          key: declKey(node),
          kind: node.getKindName(),
          exported: Node.isVariableDeclaration(node)
            ? node.getVariableStatement()?.isExported() ?? false
            : Node.isFunctionDeclaration(node)
              ? node.isExported()
              : node.getParent()?.isExported?.() ?? false,
          lines: [node.getStartLineNumber(), node.getEndLineNumber()],
        });
      }
      if (Node.isCallExpression(node) || Node.isNewExpression(node)) {
        const callee = node.getExpression();
        const target = targetOf(callee);
        // In a chain a.b().c().d() every call starts on a's line; cite the method name's line.
        const site = Node.isPropertyAccessExpression(callee) ? callee.getNameNode() : node;
        edges.push({ from: ownerKey(node), to: target.key, kind: Node.isNewExpression(node) ? "new" : "call", at: at(site) });
        return;
      }
      // A src function used as a value (passed as a callback, stored), not called here.
      if (Node.isIdentifier(node)) {
        const parent = node.getParent();
        if ((Node.isCallExpression(parent) || Node.isNewExpression(parent)) && parent.getExpression() === node) return;
        if (Node.isImportSpecifier(parent) || Node.isExportSpecifier(parent)) return;
        if (parent.getNameNode?.() === node) return;
        if (Node.isPropertyAccessExpression(parent) && parent.getNameNode() === node) return;
        const target = targetOf(node);
        if (target.internal && target.decl && isFunctionLike(target.decl)) {
          edges.push({ from: ownerKey(node), to: target.key, kind: "reference", at: at(node) });
        }
        return;
      }
      // Reading a property that is a getter runs code: the compiler can tell.
      if (Node.isPropertyAccessExpression(node)) {
        const parent = node.getParent();
        if (Node.isCallExpression(parent) && parent.getExpression() === node) return;
        const target = targetOf(node);
        if (target.internal && target.decl && Node.isGetAccessorDeclaration(target.decl)) {
          edges.push({ from: ownerKey(node), to: target.key, kind: "getter", at: at(node) });
        }
      }
    });
  }
  sortBy(nodes, (n) => n.key);
  sortBy(edges, (e) => `${e.from} ${e.to} ${e.at.padStart(40)}`);
  const internal = edges.filter((e) => !e.to.startsWith("lib:") && !e.to.startsWith("unresolved:"));
  // Internal edges whose target is not a function declaration: a const holding a library
  // function (`const e = Math.floor`) or a callback parameter. The crawler can't say what runs.
  const nodeKeys = new Set(nodes.map((n) => n.key));
  const toNonDeclarations = internal.filter((e) => !nodeKeys.has(e.to));
  return {
    nodes,
    edges,
    counts: {
      declarations: nodes.length,
      edges: edges.length,
      internalEdges: internal.length,
      distinctInternalPairs: new Set(internal.map((e) => `${e.from}>${e.to}`)).size,
      libraryEdges: edges.filter((e) => e.to.startsWith("lib:")).length,
      unresolvedEdges: edges.filter((e) => e.to.startsWith("unresolved:")).length,
      internalEdgesToNonDeclarations: toNonDeclarations.length,
      nonDeclarationTargets: [...new Set(toNonDeclarations.map((e) => e.to))].sort(),
      byKind: Object.fromEntries(
        ["call", "new", "reference", "getter"].map((k) => [k, internal.filter((e) => e.kind === k).length]),
      ),
    },
  };
});
write("call-graph.json", { tool: "ts-morph (type checker resolves each callee to its declaration)", ...graph });

// ---------------------------------------------------------------------------
// 3. ts-morph: types at the public boundary (what src/index.ts exports)
// ---------------------------------------------------------------------------
const typeText = (type, node) =>
  type.getText(node, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope);
const docOf = (decl) => {
  const holder = Node.isVariableDeclaration(decl) ? decl.getVariableStatement() : decl;
  const docs = holder?.getJsDocs?.() ?? [];
  const last = docs.at(-1);
  if (!last) return { summary: null, tags: [] };
  return {
    summary: (last.getDescription().trim().split(/\n\s*\n/)[0] || "").replace(/\s+/g, " ") || null,
    tags: last.getTags().map((t) => t.getTagName()),
  };
};
const throwsIn = (fn) =>
  fn
    .getDescendantsOfKind(SyntaxKind.ThrowStatement)
    .map((t) => ({ what: t.getExpression()?.getText().split("(")[0].trim() ?? "?", at: at(t) }));
const signature = (fn) => ({
  ...(docOf(fn).tags.includes("deprecated") ? { deprecated: true } : {}),
  params: fn.getParameters().map((p) => ({
    name: p.getName(),
    declared: p.getTypeNode()?.getText() ?? null,
    type: typeText(p.getType(), p),
    optional: p.isOptional() || p.hasInitializer(),
    rest: p.isRestParameter(),
    default: p.getInitializer()?.getText() ?? null,
  })),
  returns: {
    declared: fn.getReturnTypeNode?.()?.getText() ?? null,
    type: typeText(fn.getReturnType(), fn),
  },
  typeParameters: fn.getTypeParameters?.().map((t) => t.getText()) ?? [],
});

const boundary = time("boundaryTypes", () => {
  const entry = project.getSourceFileOrThrow(path.join(repo, "src", "index.ts"));
  const items = [];
  for (const [name, decls] of entry.getExportedDeclarations()) {
    // For an overloaded function the first declaration is a bodiless overload: the docs
    // and the body (and so any `throw`) are on the implementation.
    const decl = Node.isFunctionDeclaration(decls[0]) ? decls[0].getImplementation() ?? decls[0] : decls[0];
    const base = { name, declaredAt: at(decl), ...docOf(decl) };
    if (Node.isFunctionDeclaration(decl)) {
      const overloads = decl.getOverloads();
      items.push({
        ...base,
        kind: "function",
        signatures: (overloads.length ? overloads : [decl]).map(signature),
        throws: throwsIn(decl),
      });
    } else if (Node.isVariableDeclaration(decl) && isFunctionLike(decl)) {
      const fn = decl.getInitializer();
      items.push({ ...base, kind: "function (const)", signatures: [signature(fn)], throws: throwsIn(fn) });
    } else if (Node.isClassDeclaration(decl)) {
      items.push({
        ...base,
        kind: "class",
        implements: decl.getImplements().map((i) => i.getText()),
        constructor: decl.getConstructors().map(signature),
        members: decl.getMembers().map((m) => ({
          name: m.getName?.() ?? "constructor",
          kind: m.getKindName(),
          type: Node.isGetAccessorDeclaration(m) || Node.isMethodDeclaration(m)
            ? typeText(m.getReturnType(), m)
            : Node.isPropertyDeclaration(m)
              ? typeText(m.getType(), m)
              : null,
        })),
        throws: throwsIn(decl),
      });
    } else if (Node.isTypeAliasDeclaration(decl) || Node.isInterfaceDeclaration(decl)) {
      items.push({
        ...base,
        kind: Node.isTypeAliasDeclaration(decl) ? "type" : "interface",
        written: Node.isTypeAliasDeclaration(decl) ? decl.getTypeNode()?.getText() : null,
        properties: Node.isInterfaceDeclaration(decl)
          ? decl.getProperties().map((p) => ({ name: p.getName(), type: typeText(p.getType(), p), optional: p.hasQuestionToken() }))
          : [],
      });
    } else {
      items.push({ ...base, kind: decl.getKindName(), type: typeText(decl.getType(), decl) });
    }
  }
  const schemaLibraries = ["zod", "valibot", "yup", "joi", "superstruct", "@sinclair/typebox", "arktype"];
  const schemaImports = project
    .getSourceFiles()
    .filter((f) => isSrc(f.getFilePath()))
    .flatMap((f) => f.getImportDeclarations().filter((d) => schemaLibraries.includes(d.getModuleSpecifierValue())).map(at));
  return { entry: "src/index.ts", exports: sortBy(items, (i) => i.name), runtimeSchemas: schemaImports };
});
write("boundary.json", { tool: "ts-morph", ...boundary });

// ---------------------------------------------------------------------------
// 4. ts-morph: tests as written (names, nesting, what each test file imports)
// ---------------------------------------------------------------------------
const TEST_FNS = new Set(["describe", "test", "it", "suite"]);
const tests = time("testsStatic", () => {
  const files = [];
  for (const sf of project.getSourceFiles().filter((f) => rel(f.getFilePath()).startsWith("test/"))) {
    const calls = [];
    sf.forEachDescendant((node) => {
      if (!Node.isCallExpression(node)) return;
      const callee = node.getExpression();
      const root = callee.getText().split(/[.(]/)[0];
      if (!TEST_FNS.has(root)) return;
      // `test.each([...])("name", fn)`: the name is on the outer call.
      if (Node.isCallExpression(node.getParent()) && node.getParent().getExpression() === node) return;
      const nameArg = node.getArguments()[0];
      const literal = nameArg && (Node.isStringLiteral(nameArg) || Node.isNoSubstitutionTemplateLiteral(nameArg));
      const chain = [];
      for (let n = node.getParent(); n; n = n.getParent()) {
        if (Node.isCallExpression(n) && TEST_FNS.has(n.getExpression().getText().split(/[.(]/)[0]) && n.getExpression().getText().startsWith("describe")) {
          const a = n.getArguments()[0];
          chain.unshift(a && Node.isStringLiteral(a) ? a.getLiteralValue() : `<${a?.getText()}>`);
        }
      }
      const inLoop = !!node.getFirstAncestor(
        (a) =>
          Node.isForOfStatement(a) ||
          Node.isForInStatement(a) ||
          Node.isForStatement(a) ||
          (Node.isCallExpression(a) && /\.(forEach|map)$/.test(a.getExpression().getText())),
      );
      calls.push({
        fn: callee.getText().replace(/\(.*$/s, ""),
        name: literal ? nameArg.getLiteralValue() : null,
        nameExpression: literal ? null : nameArg?.getText() ?? null,
        describe: chain,
        generated: inLoop || /\.each/.test(callee.getText()),
        at: at(node),
      });
    });
    const imports = sf
      .getImportDeclarations()
      .filter((d) => d.getModuleSpecifierValue().startsWith("."))
      .map((d) => ({
        specifier: d.getModuleSpecifierValue(),
        names: d.getNamedImports().map((n) => n.getName()),
        default: d.getDefaultImport()?.getText() ?? null,
      }));
    files.push({
      file: rel(sf.getFilePath()),
      imports,
      suites: calls.filter((c) => c.fn.startsWith("describe")).length,
      testCallSites: calls.filter((c) => !c.fn.startsWith("describe")).length,
      calls,
    });
  }
  return { files: sortBy(files, (f) => f.file) };
});
write("tests-static.json", { tool: "ts-morph", ...tests });

const summary = {
  repo: path.basename(repo),
  srcFiles: modules.files.filter((f) => f.file.startsWith("src/")).length,
  srcLines: modules.files.filter((f) => f.file.startsWith("src/")).reduce((s, f) => s + f.lines, 0),
  publicExports: boundary.exports.length,
  callGraph: graph.counts,
  testFiles: tests.files.length,
  testCallSites: tests.files.reduce((s, f) => s + f.testCallSites, 0),
  compilerDiagnostics: modules.diagnostics.length,
  timingsMs: timings,
  outputHashes: written,
};
writeFileSync(path.join(out, "static-summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
