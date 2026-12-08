// Runs a repo's own Vitest suite and records each test's id and status in .glassbox/test-results.json.
// The run's result is a fact like the rest: no times, no failure messages, so the same commit
// with the same results gives the same file.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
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

/** Turns Vitest's JSON report into the tests list: sorted by file, reporter order within a file, repeated ids numbered. */
export function testsFromReport(report: VitestReport, repo: string): TestResult[] {
  const files = report.testResults.map((f) => {
    const abs = path.resolve(repo, f.name);
    return { file: relativeTo(repo, abs) ?? abs.split(path.sep).join("/"), tests: f.assertionResults };
  });
  // Array sort is stable, so tests in the same file keep the reporter's order.
  files.sort((a, b) => compare(a.file, b.file));
  const seen = new Map<string, number>();
  const out: TestResult[] = [];
  for (const { file, tests } of files) {
    for (const t of tests) {
      const name = [...t.ancestorTitles, t.title].join(" › ");
      const base = `${file}::${name}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      out.push({ id: n === 1 ? base : `${base}#${n}`, file, name, status: statusOf(t.status) });
    }
  }
  return out;
}

/**
 * Runs the repo's own Vitest once (`vitest run`, in the repo's folder, with its config) and reads
 * its JSON report. Failing tests are results, not errors; no results only when Vitest is missing
 * or the run gives no report.
 */
export function runTests(repoDir: string): TestRun {
  const repo = path.resolve(repoDir);
  const vitest = findVitest(repo);
  if ("reason" in vitest) return { results: null, reason: vitest.reason };
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-vitest-"));
  try {
    const reportFile = path.join(tmp, "report.json");
    // A crawl run inside another Vitest (glassbox's own tests) must not pass that run's settings on.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST")));
    const run = spawnSync(process.execPath, [vitest.bin, "run", "--reporter=json", `--outputFile=${reportFile}`], {
      cwd: repo,
      env,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    if (!existsSync(reportFile)) {
      const why = (run.error?.message ?? run.stderr ?? "").trim().split(/\r?\n/).slice(-5).join("\n");
      return { results: null, reason: `vitest ${vitest.version} gave no report (exit code ${run.status})${why ? `:\n${why}` : ""}` };
    }
    const report = JSON.parse(readFileSync(reportFile, "utf8")) as VitestReport;
    return {
      results: {
        format: 1,
        commit: headCommit(repo),
        runner: { name: "vitest", version: vitest.version },
        tests: testsFromReport(report, repo),
      },
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** test-results.json's text: as facts.json's, sorted keys and `\n` line ends. */
export function testResultsText(results: TestResults): string {
  return stableJsonText(results);
}

/** Runs the repo's tests and writes `<repo>/.glassbox/test-results.json`; writes nothing when there are no results. */
export function testsToFile(repoDir: string): TestRun & { file: string | null } {
  const run = runTests(repoDir);
  if (!run.results) return { ...run, file: null };
  const dir = path.join(path.resolve(repoDir), ".glassbox");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "test-results.json");
  writeFileSync(file, testResultsText(run.results));
  return { ...run, file };
}
