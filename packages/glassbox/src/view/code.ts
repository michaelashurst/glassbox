// The code an evidence ref cites, read from the working copy (docs/recommendation/map-file.md §2,
// Evidence links): its file, its lines and its text, found by the ref's symbol rather than by line
// numbers, and whether the symbol's hash still matches the one the map cites.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ts } from "ts-morph";
import { CrawlInputError, readDotnetSpans } from "../dotnet.ts";
import type { DotnetSpans } from "../dotnet.ts";
import { contentHash, symbolNodes, symbolRef } from "../refs.ts";

/** An evidence ref taken apart: `<path>#<symbol>@<hash>`. */
export interface ParsedRef {
  path: string;
  symbol: string;
  hash: string;
}

/** `<path>#<symbol>@<hash>` taken apart, or undefined when `ref` isn't one (a test id, a behaviour id). */
export function parseRef(ref: string): ParsedRef | undefined {
  const m = /^([^#]+)#([^@]+)@([0-9a-f]{6})$/.exec(ref);
  return m ? { path: m[1]!, symbol: m[2]!, hash: m[3]! } : undefined;
}

/** What `/code` answers for a ref the working copy still holds. */
export interface CitedCode {
  ref: string;
  path: string;
  /** The first and last line of the symbol, from 1. */
  startLine: number;
  endLine: number;
  /** Those whole lines, with `\n` line ends. */
  text: string;
  /** The symbol's hash in the working copy now. */
  hash: string;
  /** True when it differs from the ref's: the code has changed since the map cited it. */
  stale: boolean;
}

/** Why a ref's code can't be read from the working copy. */
export class CodeGoneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CodeGoneError";
  }
}

const nameOf = (node: ts.Node): string | undefined => {
  const name = ts.getNameOfDeclaration(node as ts.Declaration);
  return name ? name.getText() : undefined;
};

const isDefaultExport = (node: ts.Node): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);

/** The module-level declaration of `name` in `sf` (`default` for an unnamed default export), as the crawler names it. */
function topLevel(sf: ts.SourceFile, name: string): ts.Node | undefined {
  for (const s of sf.statements) {
    if (ts.isVariableStatement(s)) {
      const decl = s.declarationList.declarations.find((d) => ts.isIdentifier(d.name) && d.name.text === name);
      if (decl) return decl;
      continue;
    }
    if (ts.isExportAssignment(s) && !s.isExportEquals && name === "default") return s;
    if (
      ts.isFunctionDeclaration(s) ||
      ts.isClassDeclaration(s) ||
      ts.isInterfaceDeclaration(s) ||
      ts.isTypeAliasDeclaration(s) ||
      ts.isEnumDeclaration(s) ||
      ts.isModuleDeclaration(s)
    ) {
      const own = nameOf(s);
      if (own === name || (own === undefined && name === "default" && isDefaultExport(s))) return s;
    }
  }
  return undefined;
}

/** The member `Class.member` names: `constructor`, `name(set)` for a setter, else a method, getter or property. */
function member(cls: ts.ClassLikeDeclaration, name: string): ts.Node | undefined {
  if (name === "constructor") return cls.members.find(ts.isConstructorDeclaration);
  const setter = /^(.+)\(set\)$/.exec(name);
  if (setter) return cls.members.find((m) => ts.isSetAccessorDeclaration(m) && nameOf(m) === setter[1]);
  const named = cls.members.filter((m) => nameOf(m) === name && !ts.isSetAccessorDeclaration(m));
  return named.find((m) => ts.isMethodDeclaration(m) || ts.isGetAccessorDeclaration(m)) ?? named[0];
}

/** The node `symbol` names in `sf`: the file itself for `*`, a module-level declaration, or a class member. */
function findSymbol(sf: ts.SourceFile, symbol: string): ts.Node | undefined {
  if (symbol === "*") return sf;
  const direct = topLevel(sf, symbol);
  if (direct) return direct;
  const dot = symbol.indexOf(".");
  if (dot < 0) return undefined;
  const cls = topLevel(sf, symbol.slice(0, dot));
  return cls && ts.isClassLike(cls) ? member(cls, symbol.slice(dot + 1)) : undefined;
}

/**
 * A C# ref: the Roslyn helper says where the symbol is in the working copy now and what it hashes to
 * (the same hash the crawl gave it); the text is those whole lines of the file.
 */
function readCitedCsharp(repo: string, ref: string, parsed: ParsedRef, source: string): CitedCode {
  let spans: DotnetSpans | undefined;
  try {
    spans = readDotnetSpans(repo, parsed.path);
  } catch (e) {
    if (e instanceof CrawlInputError) throw new CodeGoneError(`C# code can't be read: ${e.message.replace(/^glassbox: /, "")}`);
    throw new CodeGoneError(`C# code can't be read: ${(e as Error).message.split("\n")[0]}`);
  }
  if (!spans) throw new CodeGoneError(`${parsed.path} is not in the working copy any more`);
  let startLine: number;
  let endLine: number;
  let hash: string;
  if (parsed.symbol === "*") {
    startLine = 1;
    endLine = spans.file.lines;
    hash = spans.file.ref.slice(spans.file.ref.lastIndexOf("@") + 1);
  } else {
    const d = spans.declarations.find((x) => x.key === `${parsed.path}#${parsed.symbol}`);
    if (!d) throw new CodeGoneError(`${parsed.path} no longer declares ${parsed.symbol}`);
    startLine = d.line;
    endLine = d.endLine;
    hash = d.ref.slice(d.ref.lastIndexOf("@") + 1);
  }
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const text = lines.slice(startLine - 1, endLine).join("\n").replace(/\n$/, "");
  return { ref, path: parsed.path, startLine, endLine, text, hash, stale: hash !== parsed.hash };
}

/**
 * Reads the code `ref` cites from `repo`'s working copy. Throws a `CodeGoneError` when the ref isn't
 * a code ref, its file is outside the repo or gone, or the file no longer declares the symbol.
 */
export function readCitedCode(repo: string, ref: string): CitedCode {
  const parsed = parseRef(ref);
  if (!parsed) throw new CodeGoneError(`${ref} is not a code ref (<path>#<symbol>@<hash>)`);
  const root = path.resolve(repo);
  const file = path.resolve(root, parsed.path);
  const inside = path.relative(root, file);
  if (inside === "" || inside.startsWith("..") || path.isAbsolute(inside)) throw new CodeGoneError(`${parsed.path} is outside the repo`);
  if (!existsSync(file) || !statSync(file).isFile()) throw new CodeGoneError(`${parsed.path} is not in the working copy any more`);
  const source = readFileSync(file, "utf8").replace(/^﻿/, "");
  if (/\.cs$/i.test(parsed.path)) return readCitedCsharp(root, ref, parsed, source);
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const node = findSymbol(sf, parsed.symbol);
  if (!node) throw new CodeGoneError(`${parsed.path} no longer declares ${parsed.symbol}`);

  let start: number;
  let end: number;
  let hash: string;
  if (ts.isSourceFile(node)) {
    start = 0;
    end = source.length;
    hash = contentHash(sf.getFullText());
  } else {
    // Every overload, or each merged declaration: the nodes the hash covers.
    const nodes = symbolNodes(node);
    start = Math.min(...nodes.map((n) => n.getStart(sf)));
    end = Math.max(...nodes.map((n) => n.getEnd()));
    hash = symbolRef("", node).slice(1);
  }
  const startLine = sf.getLineAndCharacterOfPosition(start).line;
  // `end` is just past the last character: the last line is the one that character is on.
  const endLine = sf.getLineAndCharacterOfPosition(Math.max(start, end - 1)).line;
  const starts = sf.getLineStarts();
  const text = source.slice(starts[startLine], endLine + 1 < starts.length ? starts[endLine + 1] : source.length).replace(/\r\n/g, "\n").replace(/\n$/, "");
  return { ref, path: parsed.path, startLine: startLine + 1, endLine: endLine + 1, text, hash, stale: hash !== parsed.hash };
}
