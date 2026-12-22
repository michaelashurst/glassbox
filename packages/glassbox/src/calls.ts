// Declarations and the call graph between them, read with ts-morph's type checker.
// It follows the crawler trial (docs/research/map-approach/crawler-trial/), so the counts on
// unjs/ufo can be checked against it.
import { Node } from "ts-morph";
import type { SourceFile } from "ts-morph";
import { relativeTo } from "./files.ts";
import { fileRef, symbolRef } from "./refs.ts";

export interface DeclarationFact {
  /** `file#name`, or `file#Class.member` (`file#Class.constructor`; a setter is `file#Class.name(set)`). */
  key: string;
  /** The evidence ref, `<key>@<hash>`: the hash covers its source text (every overload, for an overloaded one). */
  ref: string;
  kind: "function" | "variable" | "constructor" | "method" | "getter" | "setter";
  /** Exported from its file: the function or const itself, or, for a member, its class. */
  exported: boolean;
  file: string;
  line: number;
  endLine: number;
  /** The column it starts at on `line`, after any leading comments: UTF-16 code units from 0, so the same for CRLF and LF. */
  column: number;
  /** The column just past its last character on `endLine`, in the same units. */
  endColumn: number;
}

export interface CallFact {
  /** The declaration the call site sits in, or `file#<module>` for top-level code. */
  from: string;
  /** `from`'s evidence ref: the declaration's, or the whole file's (`file#*@<hash>`) for top-level code. */
  fromRef: string;
  /**
   * A declaration's key when the callee is in the repo; `lib:Name` for a library or the standard
   * library (`lib:Array.filter`); `unresolved:<the callee's text>` when the checker can't say.
   * A repo callee that is not a declaration keeps the trial's form: `file#name` for a const that
   * holds a library function, `file#name<Parameter:line>` for a callback parameter.
   */
  to: string;
  /** `to`'s evidence ref when it is a declaration or a class in the repo; null for a library, unresolved or loose callee. */
  toRef: string | null;
  /**
   * `call`, `new`, `getter` (reading a property that is a getter), `reference` (a function used as a value);
   * `dispatch` (.NET only) from an interface or abstract member to each member that implements it.
   */
  kind: "call" | "new" | "getter" | "reference" | "dispatch";
  /** The call site: for `a.b()` the line of `b`, so each call in a multi-line chain has its own line. */
  file: string;
  line: number;
  /**
   * The crawler can't say what runs: the callee is unresolved, or it is in the repo but is not a
   * declaration (a callback parameter, a const holding a library function, an interface method).
   */
  loose: boolean;
}

/** A declaration uses a name it imports: in its body, its signature or its types. */
export interface ImportUse {
  /** The declaration's key. Top-level code is left out. */
  from: string;
  /**
   * What it imports: `file#name` where the name is declared in the repo (following re-exports),
   * or `<specifier>#<name as exported>` for a package (`default`, or `*` for a namespace).
   */
  name: string;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function isFunctionLike(n: Node): boolean {
  if (
    Node.isFunctionDeclaration(n) ||
    Node.isConstructorDeclaration(n) ||
    Node.isMethodDeclaration(n) ||
    Node.isGetAccessorDeclaration(n) ||
    Node.isSetAccessorDeclaration(n)
  ) {
    return true;
  }
  if (!Node.isVariableDeclaration(n)) return false;
  const init = n.getInitializer();
  return !!init && (Node.isArrowFunction(init) || Node.isFunctionExpression(init));
}

/** The name node of a declaration-like parent, if it has one (`x` in `const x`, `{ x: 1 }`, `function x`). */
function nameNodeOf(n: Node): Node | undefined {
  const getNameNode = (n as unknown as { getNameNode?: () => Node | undefined }).getNameNode;
  return typeof getNameNode === "function" ? getNameNode.call(n) : undefined;
}

/**
 * Reads the declarations of `sources` and every call, `new`, getter read and function reference
 * in them. `listed` holds the repo-relative paths of the crawled modules: a callee declared
 * anywhere else is a library.
 */
export function readCalls(
  sources: SourceFile[],
  repo: string,
  listed: Set<string>,
): { declarations: DeclarationFact[]; calls: CallFact[]; uses: ImportUse[] } {
  const fileOf = (node: Node): string => relativeTo(repo, node.getSourceFile().getFilePath()) ?? "";
  const isListed = (node: Node): boolean => {
    const rel = relativeTo(repo, node.getSourceFile().getFilePath());
    return rel !== null && listed.has(rel);
  };

  // A stable key for a declaration: "src/file.ts#name" or "src/file.ts#Class.member".
  const declKey = (decl: Node): string | null => {
    const file = fileOf(decl);
    if (Node.isFunctionDeclaration(decl)) return `${file}#${decl.getName() ?? "default"}`;
    if (Node.isVariableDeclaration(decl) || Node.isClassDeclaration(decl)) return `${file}#${decl.getName() ?? "default"}`;
    const owner = decl.getParent();
    const cls = owner && Node.isClassDeclaration(owner) ? (owner.getName() ?? "default") : "?";
    if (Node.isConstructorDeclaration(decl)) return `${file}#${cls}.constructor`;
    if (Node.isSetAccessorDeclaration(decl)) return `${file}#${cls}.${decl.getName()}(set)`;
    if (Node.isMethodDeclaration(decl) || Node.isGetAccessorDeclaration(decl) || Node.isPropertyDeclaration(decl)) {
      return `${file}#${cls}.${decl.getName()}`;
    }
    return null;
  };

  // Only module-level functions and members of module-level classes are declarations;
  // functions nested inside them, and anonymous callbacks, are folded into their owner.
  const isOwner = (n: Node): boolean => {
    if (!isFunctionLike(n)) return false;
    // Overload signatures have no body; the implementation is the declaration.
    if ((Node.isFunctionDeclaration(n) || Node.isMethodDeclaration(n) || Node.isConstructorDeclaration(n)) && !n.hasBody()) {
      return false;
    }
    if (Node.isFunctionDeclaration(n)) return !!n.getName() && Node.isSourceFile(n.getParent());
    if (Node.isVariableDeclaration(n)) {
      const parent = n.getVariableStatement()?.getParent();
      return !!parent && Node.isSourceFile(parent);
    }
    const cls = n.getParent();
    return !!cls && Node.isClassDeclaration(cls) && Node.isSourceFile(cls.getParent());
  };

  const ownerKey = (node: Node): string => {
    for (let n = node.getParent(); n; n = n.getParent()) if (isOwner(n)) return declKey(n)!;
    return `${fileOf(node)}#<module>`;
  };

  // Classes `new` can reach with no constructor of their own: the edge goes to the class.
  const classKeys = new Set<string>();
  // The evidence ref of every declaration, class above and file (as `file#<module>`) an edge can cite.
  const refs = new Map<string, string>();

  const targetOf = (expr: Node): { key: string; internal: boolean; decl?: Node } => {
    let symbol = Node.isPropertyAccessExpression(expr) ? expr.getNameNode().getSymbol() : expr.getSymbol();
    if (!symbol) {
      const text = expr.getText().replace(/\s+/g, " ");
      return { key: `unresolved:${text.length > 60 ? text.slice(0, 57) + "..." : text}`, internal: false };
    }
    if (symbol.isAlias()) symbol = symbol.getAliasedSymbol() ?? symbol;
    const decl = symbol.getDeclarations()[0];
    if (decl && isListed(decl)) {
      let key: string;
      if (Node.isClassDeclaration(decl)) {
        const hasConstructor = decl.getConstructors().some((c) => c.hasBody());
        key = hasConstructor ? `${declKey(decl)}.constructor` : declKey(decl)!;
        if (!hasConstructor && !classKeys.has(key)) {
          classKeys.add(key);
          refs.set(key, symbolRef(key, decl.compilerNode));
        }
      } else {
        key = declKey(decl) ?? `${fileOf(decl)}#${symbol.getName()}<${decl.getKindName()}:${decl.getStartLineNumber()}>`;
      }
      return { key, internal: true, decl };
    }
    return { key: `lib:${symbol.getFullyQualifiedName().replace(/^".*"\./, "")}`, internal: false };
  };

  // What an identifier names, when it is a name the file imports: see ImportUse.name.
  const importedName = (id: Node): string | null => {
    const symbol = id.getSymbol();
    if (!symbol || !symbol.isAlias()) return null;
    const local = symbol.getDeclarations()[0];
    if (!local || local.getSourceFile() !== id.getSourceFile()) return null;
    let imported: string;
    if (Node.isImportSpecifier(local)) imported = (local.compilerNode.propertyName ?? local.compilerNode.name).text;
    else if (Node.isImportClause(local)) imported = "default";
    else if (Node.isNamespaceImport(local) || Node.isImportEqualsDeclaration(local)) imported = "*";
    else return null;
    const statement = local.getFirstAncestor((a) => Node.isImportDeclaration(a) || Node.isImportEqualsDeclaration(a));
    if (!statement) return null;
    const target = symbol.getAliasedSymbol();
    const decl = target?.getDeclarations()[0];
    if (target && decl && isListed(decl)) return `${fileOf(decl)}#${imported === "*" ? "*" : target.getName()}`;
    const specifier = Node.isImportDeclaration(statement)
      ? statement.getModuleSpecifierValue()
      : statement.getModuleReference().getText().replace(/^require\((["'`])(.*)\1\)$/, "$2");
    return `${specifier}#${imported}`;
  };
  const uses = new Set<string>();

  const declarations: DeclarationFact[] = [];
  const calls: Pick<CallFact, "from" | "to" | "kind" | "file" | "line">[] = [];
  const edge = (node: Node, site: Node, to: string, kind: CallFact["kind"]): void => {
    calls.push({ from: ownerKey(node), to, kind, file: fileOf(site), line: site.getStartLineNumber() });
  };

  for (const sf of sources) {
    const file = fileOf(sf);
    refs.set(`${file}#<module>`, fileRef(file, sf.compilerNode));
    sf.forEachDescendant((node) => {
      if (isOwner(node)) {
        const cls = node.getParent();
        const key = declKey(node)!;
        const ref = symbolRef(key, node.compilerNode);
        refs.set(key, ref);
        declarations.push({
          key,
          ref,
          kind: Node.isFunctionDeclaration(node)
            ? "function"
            : Node.isVariableDeclaration(node)
              ? "variable"
              : Node.isConstructorDeclaration(node)
                ? "constructor"
                : Node.isGetAccessorDeclaration(node)
                  ? "getter"
                  : Node.isSetAccessorDeclaration(node)
                    ? "setter"
                    : "method",
          exported: Node.isVariableDeclaration(node)
            ? (node.getVariableStatement()?.isExported() ?? false)
            : Node.isFunctionDeclaration(node)
              ? node.isExported()
              : !!cls && Node.isClassDeclaration(cls) && cls.isExported(),
          file: fileOf(node),
          line: node.getStartLineNumber(),
          endLine: node.getEndLineNumber(),
          column: sf.compilerNode.getLineAndCharacterOfPosition(node.getStart()).character,
          endColumn: sf.compilerNode.getLineAndCharacterOfPosition(node.getEnd()).character,
        });
      }

      if (Node.isCallExpression(node) || Node.isNewExpression(node)) {
        const callee = node.getExpression();
        // In a chain a.b().c().d() every call starts on a's line; cite the method name's line.
        const site = Node.isPropertyAccessExpression(callee) ? callee.getNameNode() : node;
        edge(node, site, targetOf(callee).key, Node.isNewExpression(node) ? "new" : "call");
        return;
      }

      // A repo function used as a value (passed as a callback, stored), not called here.
      if (Node.isIdentifier(node)) {
        const parent = node.getParent();
        if (!parent) return;
        const from = ownerKey(node);
        if (!from.endsWith("#<module>")) {
          const name = importedName(node);
          if (name !== null) uses.add(`${from}\n${name}`);
        }
        if ((Node.isCallExpression(parent) || Node.isNewExpression(parent)) && parent.getExpression() === node) return;
        if (Node.isImportSpecifier(parent) || Node.isExportSpecifier(parent)) return;
        if (nameNodeOf(parent) === node) return;
        if (Node.isPropertyAccessExpression(parent) && parent.getNameNode() === node) return;
        const target = targetOf(node);
        if (target.internal && target.decl && isFunctionLike(target.decl)) edge(node, node, target.key, "reference");
        return;
      }

      // Reading a property that is a getter runs code: the checker can tell.
      if (Node.isPropertyAccessExpression(node)) {
        const parent = node.getParent();
        if (Node.isCallExpression(parent) && parent.getExpression() === node) return;
        // `this.x = v` writes the property: that runs a setter, not the getter.
        if (Node.isBinaryExpression(parent) && parent.getLeft() === node && parent.getOperatorToken().getText() === "=") return;
        const target = targetOf(node);
        if (target.internal && target.decl && Node.isGetAccessorDeclaration(target.decl)) {
          edge(node, node.getNameNode(), target.key, "getter");
        }
      }
    });
  }

  const known = new Set([...declarations.map((d) => d.key), ...classKeys]);
  const withLoose: CallFact[] = calls.map((c) => {
    const loose = c.to.startsWith("unresolved:") || (!c.to.startsWith("lib:") && !known.has(c.to));
    return {
      from: c.from,
      fromRef: refs.get(c.from)!,
      to: c.to,
      toRef: known.has(c.to) ? refs.get(c.to)! : null,
      kind: c.kind,
      file: c.file,
      line: c.line,
      loose,
    };
  });

  declarations.sort((a, b) => compare(a.key, b.key) || a.line - b.line);
  withLoose.sort((a, b) => compare(a.from, b.from) || compare(a.to, b.to) || compare(a.file, b.file) || a.line - b.line || compare(a.kind, b.kind));
  const useList = [...uses].sort(compare).map((u): ImportUse => {
    const [from, name] = u.split("\n");
    return { from, name };
  });
  return { declarations, calls: withLoose, uses: useList };
}
