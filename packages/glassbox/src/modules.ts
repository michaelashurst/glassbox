// Modules, imports and exports, read with the TypeScript compiler API that ts-morph bundles.
// (The `typescript` package's 7.x has no classic JavaScript API.)
import { isBuiltin } from "node:module";
import { ts } from "ts-morph";
import { inNodeModules, isTestFile, relativeTo } from "./files.ts";
import { generatedByAttributes, hasGeneratedHeader, inGeneratedFolder } from "./generated.ts";
import { declarationRef, fileRef } from "./refs.ts";

/** One name an import or re-export brings in: `name` as the other module exports it. */
export interface ImportedName {
  /** The exported name: `default` for a default import, `*` for a namespace or `export *`. */
  name: string;
  /** The local name, when it differs: `import { a as b }`, `import * as ns`, `import x from`. */
  as?: string;
  typeOnly: boolean;
}

export interface ImportFact {
  kind: "import" | "re-export";
  specifier: string;
  line: number;
  /** The repo file it resolves to, or null when it is external or does not resolve. */
  resolved: string | null;
  /** A package or a Node built-in: resolved outside the repo or in node_modules. */
  external: boolean;
  /** The whole statement is type-only: `import type …`, `export type … from`. */
  typeOnly: boolean;
  /** Empty for a side-effect import (`import "./x"`). */
  names: ImportedName[];
}

export interface ExportFact {
  name: string;
  kind: "function" | "class" | "interface" | "type" | "enum" | "variable" | "namespace" | "other";
  /** Exported only as a type: an interface or type alias, or `export type { … }`. */
  typeOnly: boolean;
  /** The repo file that declares it, after following re-exports and `export *`; null if external or unresolved. */
  file: string | null;
  line: number | null;
  /** Declared in another file and re-exported here. */
  reExported: boolean;
  /** Declared in a package, not in the repo. */
  external: boolean;
  /** The evidence ref of what it exports, `<file>#<name as declared>@<hash>`; null when `file` is null. */
  ref: string | null;
}

export interface ModuleFact {
  file: string;
  /** The evidence ref of the whole file, `<file>#*@<hash>`. */
  ref: string;
  /** The number of the file's last line. */
  lines: number;
  /** Generated code (a `generated` folder, a header comment, or `.gitattributes`): present only when true. */
  generated?: true;
  imports: ImportFact[];
  exports: ExportFact[];
}

export interface DiagnosticFact {
  file: string | null;
  line: number | null;
  code: number;
  message: string;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function kindOf(symbol: ts.Symbol): ExportFact["kind"] {
  const f = symbol.flags;
  if (f & ts.SymbolFlags.Function) return "function";
  if (f & ts.SymbolFlags.Class) return "class";
  if (f & ts.SymbolFlags.Interface) return "interface";
  if (f & ts.SymbolFlags.TypeAlias) return "type";
  if (f & ts.SymbolFlags.Enum) return "enum";
  if (f & ts.SymbolFlags.Variable) return "variable";
  if (f & ts.SymbolFlags.Module) return "namespace";
  return "other";
}

function namesOf(st: ts.ImportDeclaration | ts.ExportDeclaration | ts.ImportEqualsDeclaration): ImportedName[] {
  const named = (name: string, local: string | undefined, typeOnly: boolean): ImportedName =>
    local !== undefined && local !== name ? { name, as: local, typeOnly } : { name, typeOnly };

  if (ts.isImportEqualsDeclaration(st)) return [named("*", st.name.text, st.isTypeOnly)];
  if (ts.isImportDeclaration(st)) {
    const clause = st.importClause;
    if (!clause) return [];
    const names: ImportedName[] = [];
    if (clause.name) names.push(named("default", clause.name.text, clause.isTypeOnly));
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) names.push(named("*", bindings.name.text, clause.isTypeOnly));
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        names.push(named((el.propertyName ?? el.name).text, el.name.text, clause.isTypeOnly || el.isTypeOnly));
      }
    }
    return names;
  }
  const clause = st.exportClause;
  if (!clause) return [named("*", undefined, st.isTypeOnly)];
  if (ts.isNamespaceExport(clause)) return [named("*", clause.name.text, st.isTypeOnly)];
  return clause.elements.map((el) => named((el.propertyName ?? el.name).text, el.name.text, st.isTypeOnly || el.isTypeOnly));
}

function isTypeOnlyExport(exp: ts.Symbol, target: ts.Symbol): boolean {
  if (!(target.flags & ts.SymbolFlags.Value)) return true;
  const spec = exp.declarations?.find(ts.isExportSpecifier);
  return !!spec && (spec.isTypeOnly || spec.parent.parent.isTypeOnly);
}

/**
 * Reads every non-test source file of the program under `repo`, with its imports and its exports.
 * Type errors don't stop it: they are returned as diagnostics.
 */
export function readModules(
  program: ts.Program,
  repo: string,
  preEmit: readonly ts.Diagnostic[] = ts.getPreEmitDiagnostics(program),
): { modules: ModuleFact[]; diagnostics: DiagnosticFact[] } {
  const options = program.getCompilerOptions();
  const checker = program.getTypeChecker();
  const roots = new Set(program.getRootFileNames().map((f) => relativeTo(repo, f)));
  const line = (sf: ts.SourceFile, pos: number): number => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const repoFile = (fileName: string): string | null => (inNodeModules(fileName) ? null : relativeTo(repo, fileName));

  const sources = program.getSourceFiles().filter((sf) => {
    const rel = repoFile(sf.fileName);
    if (rel === null || isTestFile(rel) || sf.fileName.endsWith(".json")) return false;
    // A declaration file counts only if the repo lists it, not if an import pulls it in.
    return !sf.isDeclarationFile || roots.has(rel);
  });

  const resolve = (specifier: ts.StringLiteralLike, sf: ts.SourceFile): Pick<ImportFact, "resolved" | "external"> => {
    const mode = program.getModeForUsageLocation(sf, specifier);
    const found = ts.resolveModuleName(specifier.text, sf.fileName, options, ts.sys, undefined, undefined, mode).resolvedModule;
    if (found) {
      const rel = found.isExternalLibraryImport ? null : repoFile(found.resolvedFileName);
      return { resolved: rel, external: rel === null };
    }
    // Not found. A Node built-in or a bare package name is external (the package may just not
    // be installed); a relative or absolute path that doesn't resolve is a broken import.
    const text = specifier.text;
    const isPath = text.startsWith(".") || text.startsWith("/") || /^[A-Za-z]:[\\/]/.test(text);
    return { resolved: null, external: isBuiltin(text) || !isPath };
  };

  const byAttributes = generatedByAttributes(repo, sources.map((sf) => repoFile(sf.fileName)!));
  const modules: ModuleFact[] = [];
  for (const sf of sources) {
    const file = repoFile(sf.fileName)!;
    const imports: ImportFact[] = [];
    for (const st of sf.statements) {
      let specifier: ts.Expression | undefined;
      if (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) specifier = st.moduleSpecifier;
      else if (ts.isImportEqualsDeclaration(st) && ts.isExternalModuleReference(st.moduleReference)) {
        specifier = st.moduleReference.expression;
      }
      if (!specifier || !ts.isStringLiteralLike(specifier)) continue;
      const stmt = st as ts.ImportDeclaration | ts.ExportDeclaration | ts.ImportEqualsDeclaration;
      imports.push({
        kind: ts.isExportDeclaration(stmt) ? "re-export" : "import",
        specifier: specifier.text,
        line: line(sf, stmt.getStart(sf)),
        ...resolve(specifier, sf),
        typeOnly: ts.isImportDeclaration(stmt) ? !!stmt.importClause?.isTypeOnly : stmt.isTypeOnly,
        names: namesOf(stmt),
      });
    }

    const exports: ExportFact[] = [];
    const moduleSymbol = checker.getSymbolAtLocation(sf);
    for (const exp of moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : []) {
      // getAliasedSymbol follows the whole chain: `export { a } from`, `export *`, `export default x`.
      const target = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
      const decl = target.declarations?.[0];
      const declSf = decl?.getSourceFile();
      const declFile = declSf ? repoFile(declSf.fileName) : null;
      exports.push({
        name: exp.name,
        kind: kindOf(target),
        typeOnly: isTypeOnlyExport(exp, target),
        file: declFile,
        line: decl && declSf && declFile !== null ? line(declSf, decl.getStart(declSf)) : null,
        reExported: declFile !== null && declFile !== file,
        external: !!decl && declFile === null,
        ref: decl && declFile !== null ? declarationRef(declFile, decl) : null,
      });
    }
    exports.sort((a, b) => compare(a.name, b.name));

    const generated = inGeneratedFolder(file) || hasGeneratedHeader(sf.text) || byAttributes(file);
    modules.push({ file, ref: fileRef(file, sf), lines: line(sf, sf.end), ...(generated ? { generated: true as const } : {}), imports, exports });
  }
  modules.sort((a, b) => compare(a.file, b.file));

  const listed = new Set(modules.map((m) => m.file));
  const repoPrefix = repo.split("\\").join("/") + "/";
  const diagnostics: DiagnosticFact[] = [];
  for (const d of preEmit) {
    const file = d.file ? repoFile(d.file.fileName) : null;
    if (d.file && (file === null || !listed.has(file))) continue;
    diagnostics.push({
      file,
      line: d.file ? line(d.file, d.start ?? 0) : null,
      code: d.code,
      // Messages can name files by absolute path; keep them repo-relative so facts don't
      // depend on where the repo is checked out.
      message: ts.flattenDiagnosticMessageText(d.messageText, " ").replaceAll(repoPrefix, ""),
    });
  }
  diagnostics.sort((a, b) => compare(a.file ?? "", b.file ?? "") || (a.line ?? 0) - (b.line ?? 0) || a.code - b.code || compare(a.message, b.message));

  return { modules, diagnostics };
}
