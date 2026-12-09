// Evidence refs: `<path>#<symbol>@<hash>`, the way the map cites code (docs/recommendation/map-file.md).
// The hash is the first 6 hex characters of a SHA-256 of the symbol's source text with whitespace
// and line endings normalised, so it changes when the code changes and not when the code moves.
import { createHash } from "node:crypto";
import { ts } from "ts-morph";

/** The first 6 hex characters of a SHA-256 of `text`, with every run of whitespace (line endings too) read as one space. */
export function contentHash(text: string): string {
  const normalised = text.replace(/\s+/g, " ").trim();
  return createHash("sha256").update(normalised, "utf8").digest("hex").slice(0, 6);
}

/** The ref of a whole file: `<path>#*@<hash of the file's text>`. */
export function fileRef(file: string, sf: ts.SourceFile): string {
  return `${file}#*@${contentHash(sf.getFullText())}`;
}

function nameText(node: ts.Node): string | undefined {
  const name = ts.getNameOfDeclaration(node as ts.Declaration);
  return name ? name.getText() : undefined;
}

/**
 * The nodes whose text makes up the symbol `node` declares: an overloaded function, method or
 * constructor is all its overloads and its implementation; merged interfaces or namespaces in one
 * file are all of them. Anything else is the node alone (a getter and its setter are two symbols).
 */
export function symbolNodes(node: ts.Node): ts.Node[] {
  const merges =
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isModuleDeclaration(node);
  if (!merges) return [node];
  const parent = node.parent;
  const siblings: readonly ts.Node[] | undefined =
    ts.isSourceFile(parent) || ts.isModuleBlock(parent) ? parent.statements : ts.isClassLike(parent) ? parent.members : undefined;
  if (!siblings) return [node];
  const name = nameText(node);
  return siblings.filter((s) => s.kind === node.kind && nameText(s) === name);
}

/** `<key>@<hash>`, where `key` is `<path>#<symbol>` and `node` declares the symbol. Leading doc comments are not hashed. */
export function symbolRef(key: string, node: ts.Node): string {
  const sf = node.getSourceFile();
  return `${key}@${contentHash(symbolNodes(node).map((n) => n.getText(sf)).join("\n"))}`;
}

/**
 * The ref of a module-level declaration in `file`, named as the compiler names it, `default` when
 * it has no name (`export default {…}`). A source file (`export * as ns`) is cited whole, `<path>#*`.
 */
export function declarationRef(file: string, decl: ts.Node): string {
  if (ts.isSourceFile(decl)) return fileRef(file, decl);
  return symbolRef(`${file}#${nameText(decl) ?? "default"}`, decl);
}
