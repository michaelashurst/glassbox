// Runs a repo's own Vitest suite and records each test's id, status and the declarations it ran
// in .glassbox/test-results.json. The run's result is a fact like the rest: no times, no failure
// messages, so the same commit with the same results gives the same file.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DeclarationFact } from "./calls.ts";
import { stableJsonText } from "./crawl.ts";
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
   * snapshot around the test, named functions only, module top-level code left out. Empty for a
   * test that didn't run.
   */
  covers: string[];
}

/** The shape of test-results.json. Bump `format` when it changes in a way readers must know about. */
export interface TestResults {
  format: 1;
  /** The commit checked out in the repo, or null outside git. */
  commit: string | null;
  runner: { name: "vitest"; version: string };
  /** Every test the run reported, sorted by file, then in the order the reporter lists them. */
  tests: TestResult[];
}

/** Either the results, or why there are none. */
export type TestRun = { results: TestResults } | { results: null; reason: string };

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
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
 * Each declaration's ref by the name V8 gives its function, as `<file>#<V8 name>`: a function or
 * function const by its own name, a constructor by its class's, a method by its bare name, a getter
 * as `get <name>` and a setter as `set <name>`. Two declarations of a file with the same V8 name (a
 * method in two classes) are both listed: V8 can't tell them apart by name.
 */
export function refsByV8Name(declarations: DeclarationFact[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const d of declarations) {
    const local = d.key.slice(d.key.indexOf("#") + 1);
    const dot = local.indexOf(".");
    const member = local.slice(dot + 1);
    const name =
      d.kind === "constructor"
        ? local.slice(0, dot)
        : d.kind === "getter"
          ? `get ${member}`
          : d.kind === "setter"
            ? `set ${member.replace(/\(set\)$/, "")}`
            : d.kind === "method"
              ? member
              : local;
    const k = `${d.file}#${name}`;
    index.set(k, [...(index.get(k) ?? []), d.ref]);
  }
  return index;
}

/** One test file's record from per-test/setup.mjs: its tests in the reporter's order, and what each ran (null: it didn't run). */
interface PerTestRecord {
  file: string;
  tests: { name: string; ran: string[] | null }[];
}

/** Each test's covered refs by test id, from setup.mjs's records: the V8 names it ran that are declarations, sorted. */
export function coversFromRecords(records: PerTestRecord[], repo: string, declarations: DeclarationFact[]): Map<string, string[]> {
  const refs = refsByV8Name(declarations);
  const files = records.map((r) => ({ file: testFileOf(repo, r.file), tests: r.tests }));
  files.sort((a, b) => compare(a.file, b.file));
  const covers = new Map<string, string[]>();
  let ids = idMaker();
  let last: string | null = null;
  for (const { file, tests } of files) {
    // The same file twice (in two projects) numbers its names afresh: its ids are the same tests.
    if (file === last) ids = idMaker();
    last = file;
    for (const t of tests) {
      const id = ids(file, t.name);
      const got = new Set(covers.get(id) ?? []);
      for (const name of t.ran ?? []) for (const ref of refs.get(name) ?? []) got.add(ref);
      covers.set(id, [...got].sort(compare));
    }
  }
  return covers;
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
  const repo = path.resolve(repoDir);
  const vitest = findVitest(repo);
  if ("reason" in vitest) return { results: null, reason: vitest.reason };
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
    const run = spawnSync(
      process.execPath,
      [vitest.bin, "run", "--reporter=json", `--reporter=${fwd(reporter)}`, `--outputFile=${reportFile}`],
      { cwd: repo, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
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
    return {
      results: {
        format: 1,
        commit: headCommit(repo),
        runner: { name: "vitest", version: vitest.version },
        tests: testsFromReport(report, repo, coversFromRecords(records, repo, declarations)),
      },
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(hooks, { recursive: true, force: true });
  }
}

/** test-results.json's text: as facts.json's, sorted keys and `\n` line ends. */
export function testResultsText(results: TestResults): string {
  return stableJsonText(results);
}

/** Runs the repo's tests and writes `<repo>/.glassbox/test-results.json`; writes nothing when there are no results. */
export function testsToFile(repoDir: string, declarations: DeclarationFact[]): TestRun & { file: string | null } {
  const run = runTests(repoDir, declarations);
  if (!run.results) return { ...run, file: null };
  const dir = path.join(path.resolve(repoDir), ".glassbox");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "test-results.json");
  writeFileSync(file, testResultsText(run.results));
  return { ...run, file };
}
