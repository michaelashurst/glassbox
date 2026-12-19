// Runs a repo's own Vitest suite and records each test's id, status and the declarations it ran
// in .glassbox/test-results.json. The run's result is a fact like the rest: no times, no failure
// messages, so the same commit with the same results gives the same file.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { DeclarationFact } from "./calls.ts";
import { recordTestTimes, stableJsonText } from "./crawl.ts";
import { relativeTo } from "./files.ts";
import { headCommit } from "./git.ts";

export type TestStatus = "passed" | "failed" | "skipped";

export interface TestResult {
  /** `<file>::<describe> › … › <test name>`, with `#2`, `#3` on the second and later uses of the same full name. */
  id: string;
  /** The test file, relative to the repo with `/`. */
  file: string;
  /** The full name: the describe blocks and the test's own name, joined by ` › `. */
  name: string;
  /** `skipped` also holds Vitest's `todo`, `pending` and `disabled`. */
  status: TestStatus;
  /**
   * The facts.json evidence refs of the declarations the test ran, sorted: from one V8 coverage
   * snapshot around the test, each function placed through Vite's source map in the declaration
   * it is written in, module top-level code left out. Empty for a test that didn't run.
   */
  covers: string[];
  /**
   * `"per-class"` when this test's `covers` are those of every test of its class that ran: the
   * coverage could not tell them apart (.NET). Absent when `covers` are this test's own.
   */
  coverage?: "per-class";
}

/** The shape of test-results.json. Bump `format` when it changes in a way readers must know about. */
export interface TestResults {
  format: 1;
  /** The commit checked out in the repo, or null outside git. */
  commit: string | null;
  runner: { name: "vitest" | "node" | "dotnet"; version: string };
  /** `"per-class"` when some tests' coverage can't be told apart from their class's (each such test says so); absent or `"per-test"` otherwise. */
  coverage?: "per-test" | "per-class";
  /** Every test the run reported, sorted by file, then in the order the reporter lists them. */
  tests: TestResult[];
}

/** How long a test run took, in milliseconds (to 0.1 ms). Kept in crawl-timing.json, never in test-results.json. */
export interface TestTimes {
  /** The Vitest process, from start to exit. */
  run: number;
  /** The whole step: the Vitest process, and copying the hooks in, reading the reports and placing covers. */
  total: number;
  /** A .NET run: how long a plain `dotnet test` of the same solution took, to set `run` against. */
  plain?: number;
}

/**
 * Either the results, or why there are none. `unplaced` and `times` are not written to the file:
 * the functions tests ran in the repo's code outside every declaration (see coversFromRecords),
 * and how long the run took.
 */
export type TestRun = { results: TestResults; unplaced: string[]; times: TestTimes } | { results: null; reason: string };

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const ms = (start: number): number => Math.round((performance.now() - start) * 10) / 10;
const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

const resolveVitest = (pkgFile: string): string => createRequire(pkgFile).resolve("vitest/package.json");

/**
 * The repo's own Vitest, found as Node would from the repo (so a workspace's hoisted copy counts), or why not.
 * `resolve` finds vitest's package.json from the repo's; tests swap it.
 */
export function findVitest(repo: string, resolve = resolveVitest): { bin: string; version: string } | { reason: string } {
  const pkgFile = path.join(repo, "package.json");
  if (!existsSync(pkgFile)) return { reason: "it has no package.json, so no Vitest" };
  let pkg: Record<string, unknown>;
  try {
    pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
  } catch {
    return { reason: "its package.json can't be read" };
  }
  const listed = DEP_FIELDS.some((f) => {
    const deps = pkg[f];
    return deps !== null && typeof deps === "object" && "vitest" in deps;
  });
  if (!listed) return { reason: "vitest is not in its package.json" };
  let vitestPkgFile: string;
  try {
    vitestPkgFile = resolve(pkgFile);
  } catch {
    return { reason: "vitest is in its package.json but not installed (run the repo's install first)" };
  }
  const vitestPkg = JSON.parse(readFileSync(vitestPkgFile, "utf8")) as { version: string; bin?: string | Record<string, string> };
  const bin = typeof vitestPkg.bin === "string" ? vitestPkg.bin : (vitestPkg.bin?.vitest ?? "vitest.mjs");
  return { bin: path.join(path.dirname(vitestPkgFile), bin), version: vitestPkg.version };
}

/** Whether the repo's package.json lists vitest in any dependency field. */
function vitestListed(repo: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(path.join(repo, "package.json"), "utf8")) as Record<string, unknown>;
    return DEP_FIELDS.some((f) => {
      const deps = pkg[f];
      return deps !== null && typeof deps === "object" && "vitest" in deps;
    });
  } catch {
    return false;
  }
}

/**
 * The `node` arguments of the repo's `test` script when it runs Node's built-in runner (`node --test …`),
 * or why not. Anything the shell would do around the command (`&&`, pipes, `VAR=` prefixes) is left out.
 */
export function findNodeTest(repo: string): { args: string[]; version: string } | { reason: string } {
  let script: unknown;
  try {
    script = (JSON.parse(readFileSync(path.join(repo, "package.json"), "utf8")) as { scripts?: Record<string, unknown> }).scripts?.test;
  } catch {
    return { reason: "no readable package.json" };
  }
  if (typeof script !== "string") return { reason: "its package.json has no test script" };
  const tokens = script.trim().split(/\s+/);
  const at = tokens.indexOf("node");
  if (at === -1) return { reason: "its test script doesn't run node" };
  const rest: string[] = [];
  for (const t of tokens.slice(at + 1)) {
    if (/^(&&|\|\||[|;&])$/.test(t) || /[;&|]$/.test(t)) break;
    rest.push(t.replace(/^(["'])(.*)\1$/, "$2"));
  }
  if (!rest.includes("--test")) return { reason: "its test script doesn't use node --test" };
  // The run reports through glassbox's reporter, once, and not as a watcher.
  const args: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (a === "--test-reporter" || a === "--test-reporter-destination") i++;
    else if (!a.startsWith("--test-reporter") && a !== "--watch" && a !== "--test-isolation=none") args.push(a);
  }
  return { args, version: process.version.replace(/^v/, "") };
}

/** One test as GLASSBOX's node-reporter.mjs saw it. */
interface NodeReported {
  file: string | null;
  path: string[];
  status: TestStatus;
}

const readLines = <T>(file: string): T[] =>
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as T)
    : [];

/**
 * Runs the repo's `node --test` once, with glassbox's per-test setup (`--import`) and reporter, and
 * reads what they wrote. Failing tests are results; no results only when the run reported no test.
 */
function runNodeTests(repo: string, node: { args: string[]; version: string }, declarations: DeclarationFact[], started: number): TestRun {
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-node-test-"));
  const hooks = path.join(repo, ".glassbox", "node-test");
  try {
    const reportFile = path.join(tmp, "report.jsonl");
    const perTestOut = path.join(tmp, "per-test");
    mkdirSync(hooks, { recursive: true });
    const setup = path.join(hooks, "node-setup.mjs");
    const reporter = path.join(hooks, "node-reporter.mjs");
    copyFileSync(path.join(perTestDir, "node-setup.mjs"), setup);
    copyFileSync(path.join(perTestDir, "node-reporter.mjs"), reporter);
    const env: Record<string, string | undefined> = {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST") && k !== "NODE_TEST_CONTEXT")),
      GLASSBOX_REPO: repo,
      GLASSBOX_PER_TEST_OUT: perTestOut,
      GLASSBOX_NODE_REPORT: reportFile,
    };
    const spawned = performance.now();
    const run = spawnSync(
      process.execPath,
      ["--import", pathToFileURL(setup).href, ...node.args, `--test-reporter=${pathToFileURL(reporter).href}`, `--test-reporter-destination=stdout`],
      { cwd: repo, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
    const nodeTime = ms(spawned);
    const reported = readLines<NodeReported>(reportFile);
    if (reported.length === 0) {
      const why = (run.error?.message ?? run.stderr ?? "").trim().split(/\r?\n/).slice(-5).join("\n");
      return { results: null, reason: `node --test reported no tests (exit code ${run.status})${why ? `:\n${why}` : ""}` };
    }
    const snapshots = new Map<string, { name: string; ran: RanFunction[] }[]>();
    const snapshotFiles = existsSync(perTestOut) ? readdirSync(perTestOut).filter((f) => f.endsWith(".jsonl")) : [];
    for (const f of snapshotFiles) {
      for (const r of readLines<{ file: string | null; name: string; ran: RanFunction[] }>(path.join(perTestOut, f))) {
        const key = testFileOf(repo, r.file ?? "");
        snapshots.set(key, [...(snapshots.get(key) ?? []), { name: r.name, ran: r.ran }]);
      }
    }
    // Node's `fullName` joins a test's describe names with ` > `. Each test takes the first snapshot of its name,
    // so tests of one name are matched in the order they ran, which is the order the reporter lists them in.
    const files = new Map<string, NodeReported[]>();
    for (const t of reported) {
      const file = testFileOf(repo, t.file ?? "");
      files.set(file, [...(files.get(file) ?? []), t]);
    }
    const records: PerTestRecord[] = [];
    const report: VitestReport = { testResults: [] };
    for (const [file, tests] of files) {
      const taken = [...(snapshots.get(file) ?? [])];
      records.push({
        file,
        tests: tests.map((t) => {
          const i = taken.findIndex((s) => s.name === t.path.join(" > "));
          return { name: t.path.join(" › "), ran: i === -1 ? null : taken.splice(i, 1)[0]!.ran };
        }),
      });
      report.testResults.push({
        name: file,
        assertionResults: tests.map((t) => ({ ancestorTitles: t.path.slice(0, -1), title: t.path[t.path.length - 1]!, status: t.status })),
      });
    }
    const { covers, unplaced } = coversFromRecords(records, repo, declarations);
    const results: TestResults = {
      format: 1,
      commit: headCommit(repo),
      runner: { name: "node", version: node.version },
      tests: testsFromReport(report, repo, covers),
    };
    return { results, unplaced, times: { run: nodeTime, total: ms(started) } };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(hooks, { recursive: true, force: true });
  }
}

/** The parts of Vitest's JSON report glassbox reads. */
interface VitestReport {
  testResults: { name: string; assertionResults: { ancestorTitles: string[]; title: string; status: string }[] }[];
}

const statusOf = (s: string): TestStatus => (s === "passed" ? "passed" : s === "failed" ? "failed" : "skipped");

/** A test file's path relative to the repo with `/`, or the absolute one with `/` when it is outside. */
const testFileOf = (repo: string, name: string): string => {
  const abs = path.resolve(repo, name);
  return relativeTo(repo, abs) ?? abs.split(path.sep).join("/");
};

/** Gives `<file>::<name>`, then `#2`, `#3` for the same one again: call it in the reporter's order. */
function idMaker(): (file: string, name: string) => string {
  const seen = new Map<string, number>();
  return (file, name) => {
    const base = `${file}::${name}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  };
}

/**
 * Turns Vitest's JSON report into the tests list: sorted by file, reporter order within a file,
 * repeated ids numbered. `covers` holds each test's covered refs by id; a test not in it covers nothing.
 */
export function testsFromReport(report: VitestReport, repo: string, covers: Map<string, string[]> = new Map()): TestResult[] {
  const files = report.testResults.map((f) => ({ file: testFileOf(repo, f.name), tests: f.assertionResults }));
  // Array sort is stable, so tests in the same file keep the reporter's order.
  files.sort((a, b) => compare(a.file, b.file));
  const idOf = idMaker();
  const out: TestResult[] = [];
  for (const { file, tests } of files) {
    for (const t of tests) {
      const name = [...t.ancestorTitles, t.title].join(" › ");
      const id = idOf(file, name);
      out.push({ id, file, name, status: statusOf(t.status), covers: covers.get(id) ?? [] });
    }
  }
  return out;
}

/**
 * Where a function a test ran starts, taken back through Vite's source map by per-test/setup.mjs:
 * the repo file, its line (from 1) and column (from 0, in UTF-16 code units), and the name V8 gives it.
 */
export interface RanFunction {
  file: string;
  line: number;
  column: number;
  /** Empty for an anonymous function. */
  name: string;
}

/** One test file's record from per-test/setup.mjs: its tests in the reporter's order, and what each ran (null: it didn't run). */
export interface PerTestRecord {
  file: string;
  tests: { name: string; ran: RanFunction[] | null }[];
}

/** Orders two places in a file: by line, then column. */
const byPlace = (aLine: number, aColumn: number, bLine: number, bColumn: number): number => aLine - bLine || aColumn - bColumn;

/**
 * Places each function a test ran in a declaration: the innermost one whose span (`line`:`column`
 * up to `endLine`:`endColumn`) holds the function's start, so a callback or nested function counts
 * as the declaration it is written in. Null for a function in no declaration, such as an arrow in a
 * top-level object or a class's field initialisers.
 */
export function declarationPlacer(declarations: DeclarationFact[]): (fn: RanFunction) => DeclarationFact | null {
  const byFile = new Map<string, DeclarationFact[]>();
  for (const d of declarations) byFile.set(d.file, [...(byFile.get(d.file) ?? []), d]);
  return (fn) => {
    let inner: DeclarationFact | null = null;
    for (const d of byFile.get(fn.file) ?? []) {
      const holds = byPlace(d.line, d.column, fn.line, fn.column) <= 0 && byPlace(fn.line, fn.column, d.endLine, d.endColumn) < 0;
      if (!holds) continue;
      // Of spans that hold the same place, the inner one starts later, or as early and ends first.
      const later = inner ? byPlace(d.line, d.column, inner.line, inner.column) || byPlace(inner.endLine, inner.endColumn, d.endLine, d.endColumn) : 1;
      if (later > 0) inner = d;
    }
    return inner;
  };
}

/**
 * From setup.mjs's records: each test's covered refs by test id (the declarations its functions
 * are placed in, sorted), and `unplaced`, the functions tests ran in a file with declarations
 * that are in none of them, as `file:line:column name` (`(anonymous)` for no name), sorted.
 */
export function coversFromRecords(
  records: PerTestRecord[],
  repo: string,
  declarations: DeclarationFact[],
): { covers: Map<string, string[]>; unplaced: string[] } {
  const place = declarationPlacer(declarations);
  const withDeclarations = new Set(declarations.map((d) => d.file));
  const files = records.map((r) => ({ file: testFileOf(repo, r.file), tests: r.tests }));
  files.sort((a, b) => compare(a.file, b.file));
  const covers = new Map<string, string[]>();
  const unplaced = new Set<string>();
  let ids = idMaker();
  let last: string | null = null;
  for (const { file, tests } of files) {
    // The same file twice (in two projects) numbers its names afresh: its ids are the same tests.
    if (file === last) ids = idMaker();
    last = file;
    for (const t of tests) {
      const id = ids(file, t.name);
      const got = new Set(covers.get(id) ?? []);
      for (const fn of t.ran ?? []) {
        const d = place(fn);
        if (d) got.add(d.ref);
        else if (withDeclarations.has(fn.file)) unplaced.add(`${fn.file}:${fn.line}:${fn.column} ${fn.name || "(anonymous)"}`);
      }
      covers.set(id, [...got].sort(compare));
    }
  }
  return { covers, unplaced: [...unplaced].sort(compare) };
}

const perTestDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "per-test");

/**
 * Runs the repo's own Vitest once (`vitest run`, in the repo's folder, with its config) and reads
 * its JSON report. Failing tests are results, not errors; no results only when Vitest is missing
 * or the run gives no report. `declarations` are facts.json's: each test's `covers` is drawn from them.
 *
 * For `covers`, glassbox's per-test setup file is copied into `<repo>/.glassbox/per-test/` for the
 * run (so it imports the repo's Vitest) and added after the repo's own setup files by a reporter.
 */
export function runTests(repoDir: string, declarations: DeclarationFact[]): TestRun {
  const started = performance.now();
  const repo = path.resolve(repoDir);
  const vitest = findVitest(repo);
  if ("reason" in vitest) {
    // Vitest wins when both are used: Node's runner is only tried when Vitest is not listed.
    if (!vitestListed(repo)) {
      const node = findNodeTest(repo);
      if ("args" in node) return runNodeTests(repo, node, declarations, started);
    }
    return { results: null, reason: vitest.reason };
  }
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-vitest-"));
  const hooks = path.join(repo, ".glassbox", "per-test");
  try {
    const reportFile = path.join(tmp, "report.json");
    const perTestOut = path.join(tmp, "per-test");
    mkdirSync(hooks, { recursive: true });
    const fwd = (p: string) => p.split(path.sep).join("/");
    const setup = path.join(hooks, "setup.mjs");
    const reporter = path.join(hooks, "reporter.mjs");
    copyFileSync(path.join(perTestDir, "setup.mjs"), setup);
    copyFileSync(path.join(perTestDir, "reporter.mjs"), reporter);
    // A crawl run inside another Vitest (glassbox's own tests) must not pass that run's settings on.
    const env: Record<string, string | undefined> = {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST"))),
      GLASSBOX_REPO: repo,
      GLASSBOX_PER_TEST_SETUP: fwd(setup),
      GLASSBOX_PER_TEST_OUT: perTestOut,
    };
    const spawned = performance.now();
    const run = spawnSync(
      process.execPath,
      [vitest.bin, "run", "--reporter=json", `--reporter=${fwd(reporter)}`, `--outputFile=${reportFile}`],
      { cwd: repo, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
    const vitestTime = ms(spawned);
    if (!existsSync(reportFile)) {
      const why = (run.error?.message ?? run.stderr ?? "").trim().split(/\r?\n/).slice(-5).join("\n");
      return { results: null, reason: `vitest ${vitest.version} gave no report (exit code ${run.status})${why ? `:\n${why}` : ""}` };
    }
    const report = JSON.parse(readFileSync(reportFile, "utf8")) as VitestReport;
    const records: PerTestRecord[] = existsSync(perTestOut)
      ? readdirSync(perTestOut)
          .filter((f) => f.endsWith(".json"))
          .map((f) => JSON.parse(readFileSync(path.join(perTestOut, f), "utf8")) as PerTestRecord)
      : [];
    const { covers, unplaced } = coversFromRecords(records, repo, declarations);
    const results: TestResults = {
      format: 1,
      commit: headCommit(repo),
      runner: { name: "vitest", version: vitest.version },
      tests: testsFromReport(report, repo, covers),
    };
    return { results, unplaced, times: { run: vitestTime, total: ms(started) } };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(hooks, { recursive: true, force: true });
  }
}

/** test-results.json's text: as facts.json's, sorted keys and `\n` line ends. */
export function testResultsText(results: TestResults): string {
  return stableJsonText(results);
}

/**
 * Runs the repo's tests and writes `<repo>/.glassbox/test-results.json`; writes nothing when there
 * are no results. How long the run took goes into the crawl's `<repo>/.glassbox/crawl-timing.json`,
 * when there is one, as `tests`.
 */
export function testsToFile(repoDir: string, declarations: DeclarationFact[]): TestRun & { file: string | null } {
  const run = runTests(repoDir, declarations);
  if (!run.results) return { ...run, file: null };
  const dir = path.join(path.resolve(repoDir), ".glassbox");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "test-results.json");
  writeFileSync(file, testResultsText(run.results));
  const { name, version } = run.results.runner;
  recordTestTimes(repoDir, name === "node" ? { node: version, ...run.times } : { vitest: version, ...run.times });
  return { ...run, file };
}
