// `glassbox crawl <repo>`: reads a TypeScript repo and writes its facts to .glassbox/facts.json.
// Facts only, no names or descriptions, and the same commit always gives the same file.
// What each run took goes to .glassbox/crawl-timing.json beside it.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { Project, ts } from "ts-morph";
import { readBoundary } from "./boundary.ts";
import type { BoundaryFact } from "./boundary.ts";
import { readCalls } from "./calls.ts";
import type { CallFact, DeclarationFact } from "./calls.ts";
import { readClusters } from "./clusters.ts";
import type { ClusterFact } from "./clusters.ts";
import { pickDotnetEntry, readDotnet } from "./dotnet.ts";
import type { EndpointFact } from "./dotnet.ts";
import { isApp, readEntryPoints } from "./entrypoints.ts";
import type { EntryPointFact } from "./entrypoints.ts";
import { relativeTo } from "./files.ts";
import { headCommit } from "./git.ts";
import { readModules } from "./modules.ts";
import type { DiagnosticFact, ModuleFact } from "./modules.ts";
import { version } from "./version.ts";

/** The shape of facts.json. Bump `format` when it changes in a way readers must know about. */
export interface Facts {
  format: 1;
  /** The commit checked out in the repo, or null outside git. */
  commit: string | null;
  /** `"csharp"` when the .NET reader made these facts; absent for TypeScript, so those facts are as they were. */
  language?: "csharp";
  /** The versions of the tools that read the repo: `typescript` for a TypeScript repo, `roslyn` for a .NET one. */
  crawler: { name: "glassbox"; version: string; typescript?: string; roslyn?: string };
  /** Every non-test source file, sorted by path. */
  modules: ModuleFact[];
  /** Type errors in those files. The crawl carries on past them. */
  diagnostics: DiagnosticFact[];
  /** Every module-level function, function const and class member in those files, sorted by key. */
  declarations: DeclarationFact[];
  /** Every call, `new`, getter read and function reference in those files, with loose edges marked. */
  calls: CallFact[];
  /** The public exports of the entry modules, with their signatures, docs and `throw`s. */
  boundary: BoundaryFact;
  /** The routes of an app and the screen each shows; present only when package.json has no exports, main or bin; for .NET, the ASP.NET endpoints. */
  entry_points?: (EntryPointFact | EndpointFact)[];
  /** Proposed groups of declarations, from the call graph and shared imports: each declaration is in exactly one. */
  clusters: ClusterFact[];
}

function loadProject(repo: string): Project {
  const tsconfig = path.join(repo, "tsconfig.json");
  if (existsSync(tsconfig)) return new Project({ tsConfigFilePath: tsconfig });
  // No tsconfig: take every TypeScript file, as a bundler-style ES module project would.
  const project = new Project({
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      noEmit: true,
      strict: true,
    },
  });
  const root = repo.split(path.sep).join("/");
  project.addSourceFilesAtPaths([
    `${root}/**/*.{ts,tsx,mts,cts}`,
    `!${root}/**/node_modules/**`,
    `!${root}/**/dist/**`,
    `!${root}/.glassbox/**`,
  ]);
  return project;
}

/** How long each step of a crawl took, in milliseconds (to 0.1 ms). */
export interface StepTimes {
  /** Reading the tsconfig and the files, and type-checking them. */
  loadAndTypeCheck: number;
  modules: number;
  callGraph: number;
  boundary: number;
  clusters: number;
  /** The whole crawl, the steps above and what lies between them (such as `git rev-parse`). */
  total: number;
}

/**
 * The shape of crawl-timing.json: what one crawl took and what ran it. It is kept apart from
 * facts.json, which holds no times so that it stays the same from run to run.
 */
export interface CrawlTiming {
  format: 1;
  commit: string | null;
  tools: { glassbox: string; typescript?: string; tsMorph?: string; roslyn?: string; node: string; platform: string };
  /** SHA-256 of facts.json's text, in hex: equal runs give equal hashes. */
  factsSha256: string;
  steps: StepTimes;
  /** The run of the repo's tests after the crawl (not in `steps.total`), or null when none gave results. */
  tests: TestTiming | null;
}

/** How long the run of the repo's tests took, in milliseconds (to 0.1 ms). */
export interface TestTiming {
  /** The version of Vitest that ran; absent when Node's own runner did. */
  vitest?: string;
  /** The version of Node that ran `node --test`; absent when Vitest did. */
  node?: string;
  /** The version of the .NET SDK that ran `dotnet test`; absent for the others. */
  dotnet?: string;
  /** The runner's process, from start to exit, with glassbox's per-test hook in it. For .NET: every `dotnet test` run with coverage, added up. */
  run: number;
  /** The whole step: the run, and copying the hook in, reading the reports and placing each test's covers. */
  total: number;
  /** .NET only: how long a plain `dotnet test` of the solution took (build included), to set `run` against. */
  plain?: number;
  /** .NET only: how many `dotnet test` runs with coverage there were: one for the results, and one per test class. */
  runs?: number;
}

const tsMorphVersion: string = (createRequire(import.meta.url)("ts-morph/package.json") as { version: string }).version;
const ms = (start: number): number => Math.round((performance.now() - start) * 10) / 10;

/** What a crawl can be told besides the folder. */
export interface CrawlOptions {
  /** A `.sln`, `.slnx` or `.csproj` to read with the .NET reader, instead of the one at the top of the repo. */
  solution?: string;
}

/** The facts of a .NET repo: its files, declarations, calls, boundary, HTTP endpoints and clusters. */
function crawlDotnet(repo: string, entry: string, started: number): { facts: Facts; steps: StepTimes } {
  let t = performance.now();
  const { roslyn, modules, declarations, calls, entryPoints, boundary, uses } = readDotnet(repo, entry);
  const loadAndTypeCheck = ms(t);
  t = performance.now();
  const clusters = readClusters(declarations, calls, uses);
  const clustersTime = ms(t);
  const facts: Facts = {
    format: 1,
    commit: headCommit(repo),
    language: "csharp",
    crawler: { name: "glassbox", version, roslyn },
    modules,
    diagnostics: [],
    declarations,
    calls,
    boundary,
    ...(entryPoints.length > 0 ? { entry_points: entryPoints } : {}),
    clusters,
  };
  return { facts, steps: { loadAndTypeCheck, modules: 0, callGraph: 0, boundary: 0, clusters: clustersTime, total: ms(started) } };
}

/** Reads the repo at `repoDir` and returns its facts, with how long each step took. */
export function crawlTimed(repoDir: string, options: CrawlOptions = {}): { facts: Facts; steps: StepTimes } {
  const started = performance.now();
  let t = started;
  const repo = realpathSync(path.resolve(repoDir));
  const dotnetEntry = pickDotnetEntry(repo, options.solution);
  if (dotnetEntry !== null) return crawlDotnet(repo, dotnetEntry, started);
  const project = loadProject(repo);
  const program = project.getProgram().compilerObject;
  const preEmit = ts.getPreEmitDiagnostics(program);
  const loadAndTypeCheck = ms(t);

  t = performance.now();
  const { modules, diagnostics } = readModules(program, repo, preEmit);
  const modulesTime = ms(t);

  t = performance.now();
  const listed = new Set(modules.map((m) => m.file));
  const sources = project.getSourceFiles().filter((sf) => {
    const rel = relativeTo(repo, sf.getFilePath());
    return rel !== null && listed.has(rel);
  });
  const { declarations, calls, uses } = readCalls(sources, repo, listed);
  const callGraph = ms(t);

  t = performance.now();
  const boundary = readBoundary(project, repo, listed);
  // An app (no exports, main or bin in package.json) is entered by its routes; a library by its exports.
  const entryPoints = isApp(repo) ? readEntryPoints(project, repo, listed, modules, new Set(declarations.map((d) => d.ref))) : undefined;
  const boundaryTime = ms(t);

  t = performance.now();
  const clusters = readClusters(declarations, calls, uses);
  const clustersTime = ms(t);

  const facts: Facts = {
    format: 1,
    commit: headCommit(repo),
    crawler: { name: "glassbox", version, typescript: ts.version },
    modules,
    diagnostics,
    declarations,
    calls,
    boundary,
    ...(entryPoints !== undefined ? { entry_points: entryPoints } : {}),
    clusters,
  };
  return {
    facts,
    steps: { loadAndTypeCheck, modules: modulesTime, callGraph, boundary: boundaryTime, clusters: clustersTime, total: ms(started) },
  };
}

/** Reads the repo at `repoDir` and returns its facts. */
export function crawl(repoDir: string, options: CrawlOptions = {}): Facts {
  return crawlTimed(repoDir, options).facts;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A copy of a plain object with its keys in code-unit order, so the text doesn't depend on how it was built. */
function sortedKeys(_key: string, value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(value).sort(compare)) out[k] = (value as Record<string, unknown>)[k];
  return out;
}

/**
 * Two-space JSON with a final newline and `\n` line ends, every object's keys in code-unit
 * order, so the same value gives the same bytes on every OS. Lists keep their order.
 */
export function stableJsonText(value: unknown): string {
  return JSON.stringify(value, sortedKeys, 2) + "\n";
}

/**
 * facts.json's text: two-space JSON with a final newline and `\n` line ends, every object's keys
 * in code-unit order, so the same facts give the same bytes on every OS. Lists keep their order:
 * the crawl sorts each one (or, where order is meaning, such as parameters, keeps source order).
 */
export function factsText(facts: Facts): string {
  return stableJsonText(facts);
}

/** crawl-timing.json for one crawl whose facts.json text is `text`. */
export function timingOf(facts: Facts, text: string, steps: StepTimes): CrawlTiming {
  return {
    format: 1,
    commit: facts.commit,
    tools:
      facts.language === "csharp"
        ? { glassbox: version, roslyn: facts.crawler.roslyn, node: process.versions.node, platform: process.platform }
        : { glassbox: version, typescript: ts.version, tsMorph: tsMorphVersion, node: process.versions.node, platform: process.platform },
    factsSha256: createHash("sha256").update(text).digest("hex"),
    steps,
    tests: null,
  };
}

const timingText = (timing: CrawlTiming): string => JSON.stringify(timing, null, 2) + "\n";

/**
 * Adds how long the test run took to the crawl's `<repo>/.glassbox/crawl-timing.json` as `tests`.
 * Does nothing when the repo has no crawl-timing.json. Returns the timing written, or null.
 */
export function recordTestTimes(repoDir: string, tests: TestTiming): CrawlTiming | null {
  const file = path.join(path.resolve(repoDir), ".glassbox", "crawl-timing.json");
  if (!existsSync(file)) return null;
  const timing: CrawlTiming = { ...(JSON.parse(readFileSync(file, "utf8")) as CrawlTiming), tests };
  writeFileSync(file, timingText(timing));
  return timing;
}

/**
 * Crawls the repo and writes `<repo>/.glassbox/facts.json`, and what the run took to
 * `<repo>/.glassbox/crawl-timing.json`. Returns the facts, the timing and the files written.
 */
export function crawlToFile(repoDir: string, options: CrawlOptions = {}): { facts: Facts; file: string; timing: CrawlTiming; timingFile: string } {
  const { facts, steps } = crawlTimed(repoDir, options);
  const dir = path.join(path.resolve(repoDir), ".glassbox");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "facts.json");
  const text = factsText(facts);
  writeFileSync(file, text);
  const timing = timingOf(facts, text, steps);
  const timingFile = path.join(dir, "crawl-timing.json");
  writeFileSync(timingFile, timingText(timing));
  return { facts, file, timing, timingFile };
}
