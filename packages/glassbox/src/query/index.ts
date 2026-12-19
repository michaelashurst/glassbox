// Questions about a crawled repo, answered from `.glassbox/facts.json` and `test-results.json`
// (docs: target architecture §2). `openCrawl` reads both once into maps; every answer after that
// is a lookup. An answer's refs are facts.json refs (`file#symbol@hash`, `file#*@hash`), the syntax
// the claims file accepts (src/map/claims.ts); a ref that is not one gives `{ error }`, never a throw.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { DeclarationFact } from "../calls.ts";
import type { SignatureFact } from "../boundary.ts";
import type { Facts } from "../crawl.ts";
import type { EndpointFact } from "../dotnet.ts";
import type { EntryPointFact } from "../entrypoints.ts";
import { refsByKey } from "../map/claims.ts";
import type { TestResult, TestResults } from "../tests.ts";
import { CodeGoneError, readCitedCode } from "../view/code.ts";

/** The answer to a question that can't be answered: why, in a line. */
export interface QueryError {
  error: string;
}

export type Answer<T> = T | QueryError;

/** A way into the code: an app's route and the ref of the component it shows, or a library's public export. */
export type EntryPointBrief = EntryPointFact | EndpointFact | { kind: "export"; name: string; entry: string; ref: string };

/** A declaration, in brief. */
export interface DeclarationBrief {
  ref: string;
  key: string;
  kind: DeclarationFact["kind"];
  exported: boolean;
  file: string;
  line: number;
}

export interface ClusterBrief {
  id: string;
  /** The anchor's key: the id without `cluster:`. */
  name: string;
  size: number;
  files: string[];
  /** Up to `TOP` members: exported first, then the most call partners inside the cluster, then by key. */
  top: DeclarationBrief[];
}

export interface ClusterDetail extends ClusterBrief {
  members: DeclarationBrief[];
  /** The sure call edges between members. */
  calls: { from: string; to: string; count: number }[];
}

export interface CallSite {
  /** The calling (or called) declaration's ref; a whole file's (`file#*@hash`) for top-level code. */
  ref: string;
  key: string;
  kind: "call" | "new" | "getter" | "reference" | "dispatch";
  /** The call site. */
  file: string;
  line: number;
  loose: boolean;
}

export interface TestBrief {
  id: string;
  file: string;
  name: string;
  status: TestResult["status"];
}

export interface DeclarationDetail extends DeclarationBrief {
  endLine: number;
  /** The signature(s), one line each: from the public boundary, else the declaration's first line. Null when the source is gone. */
  signature: string | null;
  /** The doc comment's text (the boundary's summary, else the comment above it), or null. */
  doc: string | null;
  callers: CallSite[];
  callees: CallSite[];
  /** What it calls outside the repo or can't resolve (`lib:Array.filter`, `unresolved:x`), once each. */
  external: string[];
  /** The tests that ran it. */
  tests: TestBrief[];
  /** False when there is no test-results.json: `tests` is then empty because nothing is known. */
  testsKnown: boolean;
}

export interface CodeAnswer {
  ref: string;
  file: string;
  /** The first and last line shown, from 1. */
  startLine: number;
  endLine: number;
  text: string;
  /** The symbol has more lines than `maxLines`: `text` stops short. */
  truncated: boolean;
  totalLines: number;
  /** The working copy's code has changed since the crawl. */
  stale: boolean;
}

/** What `code` answers for generated code: its name and signature, never the code. */
export interface GeneratedCodeAnswer {
  ref: string;
  file: string;
  generated: true;
  signature: string | null;
}

const TOP = 5;
const MAX_LINES = 80;
const isError = (a: unknown): a is QueryError => typeof a === "object" && a !== null && "error" in a;

function renderSignature(name: string, s: SignatureFact): string {
  const tp = s.typeParameters.length > 0 ? `<${s.typeParameters.join(", ")}>` : "";
  const params = s.params.map((p) => `${p.rest ? "..." : ""}${p.name}${p.optional && !p.rest && p.default === null ? "?" : ""}: ${p.declared ?? p.type}${p.default !== null ? ` = ${p.default}` : ""}`);
  return `${name}${tp}(${params.join(", ")}): ${s.returns.declared ?? s.returns.type}`;
}

/** A crawl loaded for questions. */
export interface Crawl {
  readonly repo: string;
  readonly facts: Facts;
  readonly testResults: TestResults | null;
  list_clusters(): ClusterBrief[];
  /** Where the code is entered: an app's routes and their screens, else a library's public exports. */
  list_entry_points(): EntryPointBrief[];
  cluster(id: string): Answer<ClusterDetail>;
  get_declaration(ref: string): Answer<DeclarationDetail>;
  callers(ref: string): Answer<{ ref: string; callers: CallSite[] }>;
  callees(ref: string): Answer<{ ref: string; callees: CallSite[]; external: string[] }>;
  tests_for(ref: string): Answer<{ ref: string; tests: TestBrief[]; testsKnown: boolean }>;
  /** Generated code gives `{ generated: true, signature }` and no text. */
  code(ref: string, maxLines?: number): Answer<CodeAnswer | GeneratedCodeAnswer>;
}

/** Reads `<repo>/.glassbox/facts.json` (and test-results.json when there is one). Throws when facts.json is missing or isn't JSON. */
export function openCrawl(repoDir: string): Crawl {
  const repo = path.resolve(repoDir);
  const dir = path.join(repo, ".glassbox");
  const factsFile = path.join(dir, "facts.json");
  if (!existsSync(factsFile)) throw new Error(`${factsFile} not found: run glassbox crawl first`);
  const facts = JSON.parse(readFileSync(factsFile, "utf8")) as Facts;
  const testsFile = path.join(dir, "test-results.json");
  const testResults = existsSync(testsFile) ? (JSON.parse(readFileSync(testsFile, "utf8")) as TestResults) : null;
  return loadCrawl(repo, facts, testResults);
}

/** The same from facts and results already in hand. */
export function loadCrawl(repoDir: string, facts: Facts, testResults: TestResults | null = null): Crawl {
  const repo = path.resolve(repoDir);
  const byRef = new Map<string, DeclarationFact>();
  const byKey = new Map<string, DeclarationFact>();
  for (const d of facts.declarations) {
    byRef.set(d.ref, d);
    byKey.set(d.key, d);
  }
  const known = new Set(refsByKey(facts).values());
  const keyOfRef = new Map<string, string>(); // ref's `file#symbol` -> current ref, to explain a stale one
  for (const r of known) keyOfRef.set(r.slice(0, r.lastIndexOf("@")), r);

  const clusters = new Map(facts.clusters.map((c) => [c.id, c]));
  const boundaryByRef = new Map(facts.boundary.exports.filter((e) => e.ref !== null).map((e) => [e.ref!, e]));
  const callsTo = new Map<string, number[]>();
  const callsFrom = new Map<string, number[]>();
  function push<V>(m: Map<string, V[]>, k: string, v: V): void {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  }
  facts.calls.forEach((c, i) => {
    push(callsTo, c.to, i);
    push(callsFrom, c.from, i);
  });
  const testsByRef = new Map<string, TestBrief[]>();
  for (const t of testResults?.tests ?? []) {
    for (const r of t.covers) push(testsByRef, r, { id: t.id, file: t.file, name: t.name, status: t.status });
  }

  const brief = (d: DeclarationFact): DeclarationBrief => ({ ref: d.ref, key: d.key, kind: d.kind, exported: d.exported, file: d.file, line: d.line });
  const unknownRef = (ref: string): QueryError => {
    const now = typeof ref === "string" ? keyOfRef.get(ref.replace(/@[0-9a-f]{6}$/, "")) : undefined;
    if (typeof ref !== "string") return { error: "a ref must be a string" };
    if (now !== undefined) return { error: now === ref ? `${ref} is not a declaration` : `${ref} is out of date: the crawl has ${now}` };
    return { error: `unknown ref ${ref}: it is not in facts.json` };
  };
  /** The declaration `ref` names, or why not. */
  const declarationOf = (ref: string): Answer<DeclarationFact> => {
    const d = typeof ref === "string" ? byRef.get(ref) : undefined;
    return d ?? { error: typeof ref === "string" && known.has(ref) ? `${ref} is not a function or method, so it has no calls or tests` : unknownRef(ref).error };
  };

  const sitesFor = (indexes: number[], side: "from" | "to"): { sites: CallSite[]; external: string[] } => {
    const sites: CallSite[] = [];
    const external = new Set<string>();
    for (const i of indexes) {
      const c = facts.calls[i]!;
      const ref = side === "from" ? c.fromRef : c.toRef;
      if (ref === null || !known.has(ref)) {
        if (side === "to") external.add(c.to);
        continue;
      }
      sites.push({ ref, key: side === "from" ? c.from : c.to, kind: c.kind, file: c.file, line: c.line, loose: c.loose });
    }
    return { sites, external: [...external].sort() };
  };
  /** The calls into `d`: by its key, and for a constructor by its class's too (`new C`). */
  const intoIndexes = (d: DeclarationFact): number[] => {
    const own = callsTo.get(d.key) ?? [];
    if (d.kind !== "constructor") return own;
    return [...own, ...(callsTo.get(d.key.slice(0, d.key.lastIndexOf(".constructor"))) ?? [])].sort((a, b) => a - b);
  };

  const lineCache = new Map<string, string[] | null>();
  const linesOf = (file: string): string[] | null => {
    if (!lineCache.has(file)) {
      const abs = path.resolve(repo, file);
      let lines: string[] | null = null;
      try {
        if (!path.relative(repo, abs).startsWith("..") && existsSync(abs)) lines = readFileSync(abs, "utf8").split(/\r?\n/);
      } catch {
        lines = null;
      }
      lineCache.set(file, lines);
    }
    return lineCache.get(file)!;
  };
  /** The text of the comment block that ends just above `line`, or null. */
  const docAbove = (lines: string[], line: number): string | null => {
    let end = line - 2;
    if (end < 0 || !/\*\/\s*$/.test(lines[end]!)) return null;
    let start = end;
    while (start >= 0 && !/\/\*\*/.test(lines[start]!)) start--;
    if (start < 0) return null;
    const body = lines
      .slice(start, end + 1)
      .map((l) => l.replace(/^\s*\/\*\*+\s?/, "").replace(/\s*\*+\/\s*$/, "").replace(/^\s*\*\s?/, ""))
      .join("\n")
      .trim();
    return body === "" ? null : body;
  };

  const detail = (d: DeclarationFact): DeclarationDetail => {
    const b = boundaryByRef.get(d.ref);
    const lines = linesOf(d.file);
    const sigs = b?.signatures ?? (b?.constructors ?? undefined);
    const signature = sigs && sigs.length > 0 ? sigs.map((s) => renderSignature(b!.name, s)).join("\n") : (lines?.[d.line - 1]?.trim() ?? null);
    const doc = b?.summary ?? (lines ? docAbove(lines, d.line) : null);
    const into = sitesFor(intoIndexes(d), "from");
    const out = sitesFor(callsFrom.get(d.key) ?? [], "to");
    return {
      ...brief(d),
      endLine: d.endLine,
      signature,
      doc,
      callers: into.sites,
      callees: out.sites,
      external: out.external,
      tests: testsByRef.get(d.ref) ?? [],
      testsKnown: testResults !== null,
    };
  };

  const generatedFiles = new Set(facts.modules.filter((m) => m.generated).map((m) => m.file));
  const moduleByFile = new Map(facts.modules.map((m) => [m.file, m]));
  /** What `code` gives for generated code instead of its text: the declaration's signature, or a file's export names. */
  const generatedSignature = (ref: string, file: string): string | null => {
    const d = byRef.get(ref);
    if (d) return detail(d).signature;
    const m = moduleByFile.get(file);
    if (ref === m?.ref) return m.exports.map((e) => `${e.kind} ${e.name}`).join("\n") || null;
    const e = m?.exports.find((x) => x.ref === ref);
    return e?.line != null ? (linesOf(file)?.[e.line - 1]?.trim() ?? null) : null;
  };

  const clusterBrief = (id: string): ClusterBrief => {
    const c = clusters.get(id)!;
    const partners = new Map<string, Set<string>>();
    for (const e of c.calls) {
      (partners.get(e.from) ?? partners.set(e.from, new Set()).get(e.from)!).add(e.to);
      (partners.get(e.to) ?? partners.set(e.to, new Set()).get(e.to)!).add(e.from);
    }
    const members = c.members.map((r) => byRef.get(r)).filter((d): d is DeclarationFact => d !== undefined);
    const rank = (d: DeclarationFact): number => partners.get(d.key)?.size ?? 0;
    const sorted = [...members].sort((a, b) => Number(b.exported) - Number(a.exported) || rank(b) - rank(a) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return { id: c.id, name: c.id.replace(/^cluster:/, ""), size: c.members.length, files: c.files, top: sorted.slice(0, TOP).map(brief) };
  };

  return {
    repo,
    facts,
    testResults,
    list_clusters: () => facts.clusters.map((c) => clusterBrief(c.id)),
    list_entry_points: () =>
      facts.entry_points !== undefined
        ? facts.entry_points.map((e) => ({ ...e }))
        : facts.boundary.exports.filter((e) => e.ref !== null).map((e) => ({ kind: "export" as const, name: e.name, entry: e.entry, ref: e.ref! })),
    cluster(id) {
      const c = clusters.get(id) ?? clusters.get(`cluster:${id}`);
      if (!c) return { error: `unknown cluster ${id}` };
      const members = c.members.map((r) => byRef.get(r)).filter((d): d is DeclarationFact => d !== undefined).map(brief);
      return { ...clusterBrief(c.id), members, calls: c.calls };
    },
    get_declaration(ref) {
      const d = declarationOf(ref);
      return isError(d) ? d : detail(d);
    },
    callers(ref) {
      const d = declarationOf(ref);
      return isError(d) ? d : { ref, callers: sitesFor(intoIndexes(d), "from").sites };
    },
    callees(ref) {
      const d = declarationOf(ref);
      if (isError(d)) return d;
      const out = sitesFor(callsFrom.get(d.key) ?? [], "to");
      return { ref, callees: out.sites, external: out.external };
    },
    tests_for(ref) {
      const d = declarationOf(ref);
      return isError(d) ? d : { ref, tests: testsByRef.get(ref) ?? [], testsKnown: testResults !== null };
    },
    code(ref, maxLines = MAX_LINES) {
      if (typeof ref !== "string" || !known.has(ref)) return unknownRef(ref);
      const file = ref.slice(0, ref.indexOf("#"));
      if (generatedFiles.has(file)) return { ref, file, generated: true, signature: generatedSignature(ref, file) };
      const cap = Number.isFinite(maxLines) && maxLines >= 1 ? Math.floor(maxLines) : MAX_LINES;
      try {
        const c = readCitedCode(repo, ref);
        const lines = c.text.split("\n");
        const shown = lines.slice(0, cap);
        return {
          ref,
          file: c.path,
          startLine: c.startLine,
          endLine: c.startLine + shown.length - 1,
          text: shown.join("\n"),
          truncated: lines.length > cap,
          totalLines: lines.length,
          stale: c.stale,
        };
      } catch (e) {
        if (e instanceof CodeGoneError) return { error: e.message };
        throw e;
      }
    },
  };
}
