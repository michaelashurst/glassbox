// The types at the public boundary: what the package's entry modules export, with their
// signatures, docs and `throw`s, read with ts-morph. It follows the crawler trial's boundary.json.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Node, SyntaxKind, ts } from "ts-morph";
import type { FunctionDeclaration, JSDoc, Project, SourceFile, Type } from "ts-morph";
import { relativeTo } from "./files.ts";
import type { ExportFact } from "./modules.ts";
import { declarationRef } from "./refs.ts";

export interface ParameterFact {
  name: string;
  /** The type as written, or null when it has none. */
  declared: string | null;
  /** The type the checker resolves. */
  type: string;
  /** `x?` or a parameter with a default. */
  optional: boolean;
  rest: boolean;
  /** The default as written, or null. */
  default: string | null;
}

export interface SignatureFact {
  /** This overload's own doc comment marks it `@deprecated`. */
  deprecated?: true;
  typeParameters: string[];
  params: ParameterFact[];
  returns: { declared: string | null; type: string };
}

export interface DocTagFact {
  name: string;
  text: string | null;
}

export interface ThrowFact {
  /** What is thrown, up to its first `(`: `new TypeError`, `err`. */
  what: string;
  line: number;
}

export interface SchemaImportFact {
  specifier: string;
  line: number;
}

export interface MemberFact {
  name: string;
  kind: "property" | "method" | "getter" | "setter" | "constructor" | "other";
  type: string | null;
  optional: boolean;
  /** C# only: the declaration without its body, as a caller sees it. */
  signature?: string;
  /** C# only: the first paragraph of its `<summary>`. */
  summary?: string | null;
  /** C# only: the line it starts on, and its evidence ref (null when it has no code, as an interface member). */
  line?: number;
  ref?: string | null;
  /** C# only: `throw`s in its own body. */
  throws?: ThrowFact[];
}

export interface BoundaryExport {
  /** The entry module that exports it. */
  entry: string;
  name: string;
  kind: ExportFact["kind"];
  /** The repo file and line of the declaration (the implementation, for an overloaded function); null when it is in a package. */
  file: string | null;
  line: number | null;
  /** The evidence ref of its declaration, `<file>#<name as declared>@<hash>`; null when it is in a package. */
  ref: string | null;
  /** The first paragraph of its doc comment, on one line. */
  summary: string | null;
  tags: DocTagFact[];
  /** C# only: the type's declaration without its body, `public class Transfer : IThing`. */
  signature?: string;
  /** Every overload, or the one signature: for functions and consts that hold a function. */
  signatures?: SignatureFact[];
  /** An overloaded function's implementation signature, which callers don't see but which holds its defaults. */
  implementation?: SignatureFact;
  /** What a class or an interface extends, as written. */
  extends?: string[];
  /** For a class. */
  implements?: string[];
  constructors?: SignatureFact[];
  /** Members of a class or an interface. */
  members?: MemberFact[];
  /** A type alias as written. */
  written?: string | null;
  /** The checker's type, for anything else (a plain const, an enum). */
  type?: string;
  /** `throw` statements in its own body, at their lines in `file`. Throws in callees are not followed. */
  throws: ThrowFact[];
  /** Imports of known runtime-schema libraries (such as zod) in the file that declares it. */
  schemaImports: SchemaImportFact[];
}

export interface BoundaryFact {
  /** The modules taken as the public entry points, from package.json or the usual file names. */
  entries: string[];
  /** Sorted by entry, then name. */
  exports: BoundaryExport[];
}

/** Libraries that check data at runtime; an import of one of them (or a subpath) is recorded. */
export const SCHEMA_LIBRARIES = ["zod", "valibot", "yup", "joi", "superstruct", "@sinclair/typebox", "arktype", "io-ts", "runtypes", "effect/Schema", "@effect/schema"];

const ENTRY_FIELDS = ["exports", "main", "module", "types", "typings", "source", "bin"];
const FALLBACK_ENTRIES = ["src/index.ts", "src/index.tsx", "index.ts", "lib/index.ts", "src/main.ts", "mod.ts"];

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function stringsIn(value: unknown, out: string[]): void {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringsIn(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) stringsIn(v, out);
}

/**
 * The repo's entry modules: each path package.json names (exports, main, module, types, bin…)
 * mapped back to a crawled source file, with `dist/`, `lib/`, `build/` or `out/` read as `src/`.
 * With none of those, the first of src/index.ts, index.ts, lib/index.ts, src/main.ts, mod.ts.
 */
export function entryModules(repo: string, listed: Set<string>): string[] {
  const found = new Set<string>();
  const pkgFile = path.join(repo, "package.json");
  if (existsSync(pkgFile)) {
    let pkg: Record<string, unknown> = {};
    try {
      pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
    } catch {
      // An unreadable package.json names no entries.
    }
    const paths: string[] = [];
    for (const field of ENTRY_FIELDS) stringsIn(pkg[field], paths);
    for (const p of paths) {
      if (p.includes("*")) continue;
      const stem = p.replace(/^\.\//, "").replace(/\.d\.[cm]?ts$|\.[cm]?[jt]sx?$/, "");
      const stems = [stem, stem.replace(/^(dist|lib|build|out|esm|cjs)\//, "src/")];
      const hit = stems
        .flatMap((s) => [".ts", ".tsx", ".mts", ".cts", "/index.ts", "/index.tsx"].map((ext) => s + ext))
        .find((c) => listed.has(c));
      if (hit) found.add(hit);
    }
  }
  if (found.size === 0) {
    const fallback = FALLBACK_ENTRIES.find((f) => listed.has(f));
    if (fallback) found.add(fallback);
  }
  return [...found].sort(compare);
}

/** Reads the public boundary of the repo: every export of every entry module. */
export function readBoundary(project: Project, repo: string, listed: Set<string>): BoundaryFact {
  const entries = entryModules(repo, listed);
  const repoPosix = repo.split(path.sep).join("/");
  const fileOf = (node: Node): string | null => {
    const rel = relativeTo(repo, node.getSourceFile().getFilePath());
    return rel !== null && listed.has(rel) ? rel : null;
  };
  // Text copied from the source keeps the checkout's line endings; types can name files by
  // absolute path. Normalise both so the facts are the same on any machine and OS.
  const clean = (text: string): string =>
    text
      .replace(/\r\n?/g, "\n")
      .replace(/import\("([^"]*)"\)/g, (_, p: string) => {
        if (p.startsWith(repoPosix + "/")) return `import("${p.slice(repoPosix.length + 1)}")`;
        const nm = p.lastIndexOf("node_modules/");
        return nm >= 0 ? `import("${p.slice(nm + "node_modules/".length)}")` : `import("${p}")`;
      });
  const typeText = (type: Type, node: Node): string =>
    clean(type.getText(node, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope));
  const written = (node: Node | undefined): string | null => (node ? clean(node.getText()) : null);

  const docsOf = (node: Node): JSDoc[] => {
    const holder = Node.isVariableDeclaration(node) ? node.getVariableStatement() : node;
    return holder && Node.isJSDocable(holder) ? holder.getJsDocs() : [];
  };
  const docOf = (nodes: Node[]): Pick<BoundaryExport, "summary" | "tags"> => {
    const last = nodes.map((n) => docsOf(n).at(-1)).find((d) => d !== undefined);
    if (!last) return { summary: null, tags: [] };
    const first = clean(last.getDescription()).trim().split(/\n\s*\n/)[0] ?? "";
    return {
      summary: first.replace(/\s+/g, " ").trim() || null,
      tags: last.getTags().map((t) => {
        const text = clean(t.getCommentText() ?? "").replace(/\s+/g, " ").trim();
        return { name: t.getTagName(), text: text || null };
      }),
    };
  };

  const throwsIn = (node: Node): ThrowFact[] =>
    node.getDescendantsOfKind(SyntaxKind.ThrowStatement).map((t) => ({
      what: (t.getExpression()?.getText() ?? "?").split("(")[0].replace(/\s+/g, " ").trim(),
      line: t.getStartLineNumber(),
    }));

  const signature = (fn: Node): SignatureFact => {
    if (!Node.isFunctionLikeDeclaration(fn) && !Node.isConstructorDeclaration(fn)) {
      return { typeParameters: [], params: [], returns: { declared: null, type: "unknown" } };
    }
    const deprecated = !!docsOf(fn).at(-1)?.getTags().some((t) => t.getTagName() === "deprecated");
    return {
      ...(deprecated ? { deprecated: true as const } : {}),
      typeParameters: fn.getTypeParameters().map((t) => clean(t.getText())),
      params: fn.getParameters().map((p) => ({
        name: clean(p.getName()),
        declared: written(p.getTypeNode()),
        type: typeText(p.getType(), p),
        optional: p.isOptional() || p.hasInitializer(),
        rest: p.isRestParameter(),
        default: written(p.getInitializer()),
      })),
      returns: { declared: written(fn.getReturnTypeNode()), type: typeText(fn.getReturnType(), fn) },
    };
  };

  const schemaImportsCache = new Map<SourceFile, SchemaImportFact[]>();
  const schemaImportsOf = (sf: SourceFile): SchemaImportFact[] => {
    let found = schemaImportsCache.get(sf);
    if (!found) {
      found = sf
        .getImportDeclarations()
        .filter((d) => {
          const spec = d.getModuleSpecifierValue();
          return SCHEMA_LIBRARIES.some((lib) => spec === lib || spec.startsWith(lib + "/"));
        })
        .map((d) => ({ specifier: d.getModuleSpecifierValue(), line: d.getStartLineNumber() }));
      schemaImportsCache.set(sf, found);
    }
    return found;
  };

  const memberKind = (m: Node): MemberFact["kind"] => {
    if (Node.isPropertyDeclaration(m) || Node.isPropertySignature(m)) return "property";
    if (Node.isMethodDeclaration(m) || Node.isMethodSignature(m)) return "method";
    if (Node.isGetAccessorDeclaration(m)) return "getter";
    if (Node.isSetAccessorDeclaration(m)) return "setter";
    if (Node.isConstructorDeclaration(m)) return "constructor";
    return "other";
  };
  const member = (m: Node): MemberFact => {
    const kind = memberKind(m);
    const name = Node.isConstructorDeclaration(m) ? "constructor" : (nameOf(m) ?? m.getKindName());
    let type: string | null = null;
    if (Node.isGetAccessorDeclaration(m) || Node.isMethodDeclaration(m)) type = typeText(m.getReturnType(), m);
    else if (kind === "property" || kind === "method" || Node.isSetAccessorDeclaration(m)) type = typeText(m.getType(), m);
    const optional = (Node.isPropertyDeclaration(m) || Node.isPropertySignature(m) || Node.isMethodSignature(m) || Node.isMethodDeclaration(m)) && m.hasQuestionToken();
    return { name: clean(name), kind, type, optional };
  };

  const exportsOut: BoundaryExport[] = [];
  for (const entry of entries) {
    const sf = project.getSourceFile(path.join(repo, entry));
    if (!sf) continue;
    for (const [name, decls] of sf.getExportedDeclarations()) {
      const functions = decls.filter((d): d is FunctionDeclaration => Node.isFunctionDeclaration(d));
      // An overloaded function's docs and body (so its `throw`s) are on the implementation.
      const implementation = functions.find((f) => f.hasBody());
      const decl = implementation ?? decls[0];
      if (!decl) continue;
      const file = fileOf(decl);
      const base = {
        entry,
        name,
        kind: kindOf(decl),
        file,
        line: file === null ? null : decl.getStartLineNumber(),
        ref: file === null ? null : declarationRef(file, decl.compilerNode),
      };
      if (file === null) {
        // Declared in a package: its types are the package's own, not read here.
        exportsOut.push({ ...base, summary: null, tags: [], throws: [], schemaImports: [] });
        continue;
      }
      // The shape depends on what it is; `throws` and `schemaImports` come last in every item.
      let shape: Partial<BoundaryExport> = {};
      let throws: ThrowFact[] = [];
      if (functions.length) {
        const overloads = functions.filter((f) => !f.hasBody());
        shape = { signatures: (overloads.length ? overloads : functions).map(signature) };
        // Callers see only the overloads; the implementation's own signature holds the defaults.
        if (overloads.length && implementation) shape.implementation = signature(implementation);
        throws = throwsIn(decl);
      } else if (Node.isVariableDeclaration(decl) && isFunctionValue(decl.getInitializer())) {
        const fn = decl.getInitializer()!;
        shape = { signatures: [signature(fn)] };
        throws = throwsIn(fn);
      } else if (Node.isClassDeclaration(decl)) {
        const superclass = decl.getExtends();
        shape = {
          extends: superclass ? [clean(superclass.getText())] : [],
          implements: decl.getImplements().map((i) => clean(i.getText())),
          constructors: decl.getConstructors().map(signature),
          members: decl.getMembers().map(member),
        };
        throws = throwsIn(decl);
      } else if (Node.isInterfaceDeclaration(decl)) {
        shape = { extends: decl.getExtends().map((e) => clean(e.getText())), members: decl.getMembers().map(member) };
      } else if (Node.isTypeAliasDeclaration(decl)) {
        shape = { written: written(decl.getTypeNode()) };
      } else {
        shape = { type: typeText(decl.getType(), decl) };
      }
      exportsOut.push({
        ...base,
        ...docOf(functions.length ? [decl, ...functions] : [decl]),
        ...shape,
        throws,
        schemaImports: schemaImportsOf(decl.getSourceFile()),
      });
    }
  }
  exportsOut.sort((a, b) => compare(a.entry, b.entry) || compare(a.name, b.name));
  return { entries, exports: exportsOut };
}

function isFunctionValue(n: Node | undefined): boolean {
  return !!n && (Node.isArrowFunction(n) || Node.isFunctionExpression(n));
}

function nameOf(n: Node): string | undefined {
  const getName = (n as unknown as { getName?: () => string | undefined }).getName;
  return typeof getName === "function" ? getName.call(n) : undefined;
}

function kindOf(decl: Node): ExportFact["kind"] {
  if (Node.isFunctionDeclaration(decl)) return "function";
  if (Node.isClassDeclaration(decl)) return "class";
  if (Node.isInterfaceDeclaration(decl)) return "interface";
  if (Node.isTypeAliasDeclaration(decl)) return "type";
  if (Node.isEnumDeclaration(decl)) return "enum";
  if (Node.isVariableDeclaration(decl)) return "variable";
  if (Node.isModuleDeclaration(decl)) return "namespace";
  return "other";
}
