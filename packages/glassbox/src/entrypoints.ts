// Entry points of an app: the routes it serves and the screen each one shows. They are read only
// when package.json names no exports, main or bin (an app, not a library), and statically:
// route objects with a string-literal `path`, then JSX `<Route path element>`, then a `pages/` or
// `routes/` folder. Nothing is run, so a route built at run time is not listed.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Node } from "ts-morph";
import type { ObjectLiteralExpression, Project, SourceFile } from "ts-morph";
import { relativeTo } from "./files.ts";
import type { ModuleFact } from "./modules.ts";
import { declarationRef } from "./refs.ts";

/** A route and the screen it shows. */
export interface EntryPointFact {
  kind: "route";
  /** The URL path, from `/`, with a nested route's parents' paths in front. */
  path: string;
  /** The evidence ref of the screen's component (or of its file when it is no declaration the crawl knows). */
  component: string;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const LIBRARY_FIELDS = ["exports", "main", "bin"];
const PAGE_FOLDERS = ["src/pages/", "pages/", "src/routes/", "routes/"];
const PAGE_FILE = /\.[cm]?[jt]sx?$/;

/** True when package.json names no exports, main or bin (or there is none): the repo is an app. */
export function isApp(repo: string): boolean {
  const file = path.join(repo, "package.json");
  if (!existsSync(file)) return true;
  try {
    const pkg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    return !LIBRARY_FIELDS.some((f) => pkg[f] !== undefined && pkg[f] !== null);
  } catch {
    return true;
  }
}

/** `parent` + `child` as a path from `/`; an absolute child stands alone. */
function joinPaths(parent: string, child: string): string {
  const joined = child.startsWith("/") ? child : `${parent.replace(/\/+$/, "")}/${child}`;
  const clean = joined.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1");
  return clean.startsWith("/") ? clean : `/${clean}`;
}

const stringOf = (n: Node | undefined): string | null =>
  n && (Node.isStringLiteral(n) || Node.isNoSubstitutionTemplateLiteral(n)) ? n.getLiteralText() : null;

/** Reads the app's routes. `listed` is the crawled files; `modules` their facts. */
export function readEntryPoints(project: Project, repo: string, listed: Set<string>, modules: ModuleFact[], declRefs: Set<string>): EntryPointFact[] {
  const moduleByFile = new Map(modules.map((m) => [m.file, m]));
  const found: EntryPointFact[] = [];
  const fileOf = (n: Node): string | null => {
    const rel = relativeTo(repo, n.getSourceFile().getFilePath());
    return rel !== null && listed.has(rel) ? rel : null;
  };
  const sources: SourceFile[] = project
    .getSourceFiles()
    .filter((sf) => {
      const rel = relativeTo(repo, sf.getFilePath());
      return rel !== null && listed.has(rel);
    })
    .sort((a, b) => compare(a.getFilePath(), b.getFilePath()));

  /** The repo file a relative `import("./x")` names. */
  const resolveImport = (from: SourceFile, spec: string): string | null => {
    if (!spec.startsWith(".")) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fileOf(from) ?? ""), spec));
    return ["", ".ts", ".tsx", ".mts", ".cts", "/index.ts", "/index.tsx"].map((e) => base + e).find((c) => listed.has(c)) ?? null;
  };
  const fileComponent = (file: string): string => {
    const m = moduleByFile.get(file);
    return m?.exports.find((e) => e.name === "default" && e.ref !== null)?.ref ?? m?.ref ?? file;
  };
  /** The `import("./x")` inside an expression, as that file's screen. */
  const lazyTarget = (expr: Node): string | null => {
    const call = expr.getDescendants().find((d) => Node.isCallExpression(d) && d.getExpression().getText() === "import");
    if (!call || !Node.isCallExpression(call)) return null;
    const spec = stringOf(call.getArguments()[0]);
    const file = spec === null ? null : resolveImport(expr.getSourceFile(), spec);
    return file === null ? null : fileComponent(file);
  };
  /** The ref of the component an identifier names, following imports; null when it isn't in the repo. */
  const componentOfIdentifier = (id: Node): string | null => {
    let symbol = id.getSymbol();
    if (!symbol) return null;
    if (symbol.isAlias()) symbol = symbol.getAliasedSymbol() ?? symbol;
    const decl = symbol.getDeclarations()[0];
    if (!decl) return null;
    const file = fileOf(decl);
    if (file === null) return null;
    if (Node.isVariableDeclaration(decl)) {
      const init = decl.getInitializer();
      const lazy = init && Node.isCallExpression(init) ? lazyTarget(init) : null;
      if (lazy) return lazy;
    }
    if (Node.isVariableDeclaration(decl) || Node.isFunctionDeclaration(decl) || Node.isClassDeclaration(decl)) {
      const ref = declarationRef(file, decl.compilerNode);
      if (declRefs.has(ref)) return ref;
    }
    return moduleByFile.get(file)?.ref ?? null;
  };
  /** The screen an expression shows: `<X/>` (the outermost element), `X`, or `lazy: () => import(…)`. */
  const componentOfExpression = (expr: Node | undefined): string | null => {
    if (!expr) return null;
    let e: Node = expr;
    if (Node.isJsxExpression(e)) e = e.getExpression() ?? e;
    if (Node.isParenthesizedExpression(e)) e = e.getExpression();
    if (Node.isJsxElement(e)) return componentOfIdentifier(e.getOpeningElement().getTagNameNode());
    if (Node.isJsxSelfClosingElement(e)) return componentOfIdentifier(e.getTagNameNode());
    if (Node.isIdentifier(e)) return componentOfIdentifier(e);
    if (Node.isArrowFunction(e) || Node.isCallExpression(e)) return lazyTarget(e);
    return null;
  };

  // 1. Route objects: `{ path: "/a", element: <A/>, children: [...] }`.
  const routeKeys = ["element", "Component", "component", "lazy", "children", "index"];
  const isRouteObject = (n: Node): n is ObjectLiteralExpression => {
    if (!Node.isObjectLiteralExpression(n)) return false;
    const p = n.getProperty("path");
    return !!p && Node.isPropertyAssignment(p) && stringOf(p.getInitializer()) !== null && routeKeys.some((k) => n.getProperty(k) !== undefined);
  };
  const walkObject = (obj: ObjectLiteralExpression, parent: string): void => {
    const prop = (name: string): Node | undefined => {
      const p = obj.getProperty(name);
      return p && Node.isPropertyAssignment(p) ? p.getInitializer() : undefined;
    };
    const own = stringOf(prop("path"));
    const here = own !== null ? joinPaths(parent, own) : parent;
    const shorthand = (name: string): Node | undefined => {
      const p = obj.getProperty(name);
      return p && Node.isShorthandPropertyAssignment(p) ? p.getNameNode() : undefined;
    };
    const screen = componentOfExpression(prop("element") ?? prop("Component") ?? prop("component") ?? shorthand("Component") ?? shorthand("component") ?? prop("lazy"));
    if (screen !== null) found.push({ kind: "route", path: here, component: screen });
    const children = prop("children");
    if (children && Node.isArrayLiteralExpression(children)) {
      for (const c of children.getElements()) if (Node.isObjectLiteralExpression(c)) walkObject(c, here);
    }
  };
  const inChildren = (n: Node): boolean => {
    for (let a = n.getParent(); a; a = a.getParent()) {
      if (Node.isObjectLiteralExpression(a) && isRouteObject(a)) return true;
    }
    return false;
  };
  for (const sf of sources) {
    sf.forEachDescendant((n) => {
      if (isRouteObject(n) && !inChildren(n)) walkObject(n, "");
    });
  }

  // 2. JSX: `<Route path="/a" element={<A/>} />`, nested in `<Route>` parents.
  if (found.length === 0) {
    const tagName = (n: Node): string | null =>
      Node.isJsxElement(n) ? n.getOpeningElement().getTagNameNode().getText() : Node.isJsxSelfClosingElement(n) ? n.getTagNameNode().getText() : null;
    const attrsOf = (n: Node) => (Node.isJsxElement(n) ? n.getOpeningElement().getAttributes() : Node.isJsxSelfClosingElement(n) ? n.getAttributes() : []);
    const attr = (n: Node, name: string): Node | undefined => {
      const a = attrsOf(n).find((x) => Node.isJsxAttribute(x) && x.getNameNode().getText() === name);
      return a && Node.isJsxAttribute(a) ? (a.getInitializer() ?? undefined) : undefined;
    };
    const pathOf = (n: Node): string | null => {
      const v = attr(n, "path");
      if (!v) return null;
      return stringOf(v) ?? (Node.isJsxExpression(v) ? stringOf(v.getExpression()) : null);
    };
    const fullPath = (route: Node): string => {
      const chain: Node[] = [];
      for (let a: Node | undefined = route; a; a = a.getParent()) if (tagName(a) === "Route") chain.unshift(a);
      return chain.reduce((acc, r) => {
        const p = pathOf(r);
        return p === null ? acc : joinPaths(acc, p);
      }, "");
    };
    for (const sf of sources) {
      sf.forEachDescendant((n) => {
        if (tagName(n) !== "Route") return;
        const screen = componentOfExpression(attr(n, "element") ?? attr(n, "Component") ?? attr(n, "component"));
        if (screen === null) return;
        found.push({ kind: "route", path: fullPath(n) || "/", component: screen });
      });
    }
  }

  // 3. A pages/ or routes/ folder: each file is a route, named by its path.
  if (found.length === 0) {
    const folder = PAGE_FOLDERS.find((f) => [...listed].some((file) => file.startsWith(f)));
    if (folder) {
      for (const file of [...listed].sort(compare)) {
        if (!file.startsWith(folder) || !PAGE_FILE.test(file)) continue;
        const segments = file.slice(folder.length).replace(PAGE_FILE, "").split("/");
        if (segments.some((s) => s.startsWith("_") || s.startsWith("."))) continue;
        if (segments.at(-1) === "index") segments.pop();
        const route = segments.map((s) => s.replace(/^\[\.\.\.(.+)\]$/, "*").replace(/^\[(.+)\]$/, ":$1").replace(/^\$(.+)$/, ":$1"));
        found.push({ kind: "route", path: `/${route.join("/")}`, component: fileComponent(file) });
      }
    }
  }

  const seen = new Set<string>();
  return found
    .filter((e) => {
      const k = `${e.path}\n${e.component}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => compare(a.path, b.path) || compare(a.component, b.component));
}
