// Runs a .NET repo's tests with coverage and records each test's name, result and the declarations
// it ran in .glassbox/test-results.json (architecture note §3).
//
// How: `dotnet test` runs the repo's own tests, with `coverlet.collector` added for the run through a
// temporary Directory.Build.targets under `.glassbox/dotnet-test/` (removed after), and a trx logger.
//
//  1. One run of the whole solution gives every test's name, class and result.
//  2. Then one run per test class (`--filter` naming exactly that class's tests) with coverlet gives that
//     class's line hits, which are placed in facts.json's declarations by file and line.
//
// So coverage is per class: tests in a class that has more than one test run can't be told apart, and
// say so (`coverage: "per-class"`). A class with one test is exact. The per-test route (a VSTest
// in-process collector that reads coverlet's hit counters at each test's end) is not built: it needs
// coverlet's internals and has no way to be checked from here; this is the fallback the note allows.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import type { DeclarationFact } from "./calls.ts";
import { recordTestTimes } from "./crawl.ts";
import { relativeTo } from "./files.ts";
import { headCommit } from "./git.ts";
import type { TestResult, TestResults, TestRun, TestStatus } from "./tests.ts";
import { testResultsText } from "./tests.ts";

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const ms = (start: number): number => Math.round((performance.now() - start) * 10) / 10;

/** The coverlet.collector version added for the run when the repo's test project has none. */
export const COVERLET_VERSION = "6.0.2";

/** One test as the trx of the whole run lists it. */
export interface TrxTest {
  /** The test class as the runner names it: `Ns.Outer+Inner`. */
  className: string;
  /** The display name the runner gives: `Class.Method`, with ` (args)` for a theory case. */
  testName: string;
  /** trx's outcome: Passed, Failed, NotExecuted and so on. */
  outcome: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()]!,
  );

/** The attributes of one XML tag's text, decoded. */
function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) out[m[1]!] = decode(m[2]!);
  return out;
}

/** The tests of one trx file's text, in the order it lists their results. A data-driven parent is left out for its cases. */
export function readTrx(text: string): TrxTest[] {
  const classes = new Map<string, string>();
  for (const unit of text.matchAll(/<UnitTest\b([^>]*)>([\s\S]*?)<\/UnitTest>/g)) {
    const id = attributes(unit[1]!).id;
    const method = /<TestMethod\b([^>]*)\/?>/.exec(unit[2]!);
    if (id && method) classes.set(id, attributes(method[1]!).className ?? "");
  }
  const tests: TrxTest[] = [];
  for (const m of text.matchAll(/<UnitTestResult\b([^>]*?)\/?>/g)) {
    const a = attributes(m[1]!);
    if (a.resultType === "DataDrivenTest" || !a.testId || a.testName === undefined) continue;
    tests.push({ className: classes.get(a.testId) ?? "", testName: a.testName, outcome: a.outcome ?? "" });
  }
  return tests;
}

/** trx's outcome as a status: what ran and failed (an error, a timeout, an abort) is failed; what ran and passed, passed; the rest did not run. */
export function statusOfOutcome(outcome: string): TestStatus {
  if (outcome === "Passed") return "passed";
  if (outcome === "Failed" || outcome === "Error" || outcome === "Timeout" || outcome === "Aborted") return "failed";
  return "skipped";
}

/** The class's name without its namespace, nested classes joined by `.`: `Ns.Outer+Inner` is `Outer.Inner`. */
export const shortClass = (className: string): string => className.slice(className.lastIndexOf(".") + 1).replace(/\+/g, ".");

/** The test's own name, without its class: `Ledger.AccountTests.Adds(x: 1)` is `Adds(x: 1)`. */
export function ownName(className: string, testName: string): string {
  return className !== "" && testName.startsWith(`${className}.`) ? testName.slice(className.length + 1) : testName;
}

/**
 * Places the lines coverlet counted as hit in declarations: each in the innermost declaration whose
 * lines hold it (a line in none, such as a field initialiser, is left out). `cobertura` is the report's text.
 */
export function coveredRefs(cobertura: string, repo: string, declarations: DeclarationFact[]): Set<string> {
  const byFile = new Map<string, DeclarationFact[]>();
  for (const d of declarations) byFile.set(d.file, [...(byFile.get(d.file) ?? []), d]);
  const sources = [...cobertura.matchAll(/<source>([^<]*)<\/source>/g)].map((m) => decode(m[1]!));
  const refs = new Set<string>();
  for (const block of cobertura.split(/<class\b/).slice(1)) {
    const filename = attributes(/^[^>]*/.exec(block)![0]).filename;
    if (!filename) continue;
    const rel = [path.resolve(filename), ...sources.map((s) => path.resolve(s, filename))]
      .map((abs) => relativeTo(repo, abs))
      .find((r): r is string => r !== null && byFile.has(r));
    if (rel === undefined) continue;
    for (const line of block.matchAll(/<line\b([^>]*)\/?>/g)) {
      const a = attributes(line[1]!);
      const n = Number(a.number);
      if (!(Number(a.hits) > 0) || !Number.isInteger(n)) continue;
      let inner: DeclarationFact | null = null;
      for (const d of byFile.get(rel)!) {
        if (d.line > n || d.endLine < n) continue;
        // The inner of two declarations holding the line starts later, or as early and ends first.
        if (inner === null || d.line > inner.line || (d.line === inner.line && d.endLine < inner.endLine)) inner = d;
      }
      if (inner) refs.add(inner.ref);
    }
  }
  return refs;
}

/**
 * A `dotnet test --filter` that picks exactly the class's tests: each method's full name joined with `|`.
 * (`~` would also pick `OtherStampTests.X` for `StampTests`, and `Ns.Foo.Bar.X` for `Ns.Foo`.)
 */
export function classFilter(className: string, tests: TrxTest[]): string {
  const escape = (s: string): string => s.replace(/([\\()&|=!~])/g, "\\$1");
  const methods = [...new Set(tests.filter((t) => t.className === className).map((t) => ownName(className, t.testName).replace(/\s*\(.*$/s, "")))].sort(compare);
  return methods.map((m) => `FullyQualifiedName=${escape(`${className}.${m}`)}`).join("|");
}

/** Every `.cs` file of the repo outside build output, relative with `/`, sorted. */
function csFiles(repo: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => compare(a.name, b.name))) {
      if (e.isDirectory()) {
        if (!["bin", "obj", "node_modules", ".git", ".glassbox"].includes(e.name)) walk(path.join(dir, e.name));
      } else if (e.name.endsWith(".cs")) out.push(path.join(dir, e.name));
    }
  };
  walk(repo);
  return out.map((f) => relativeTo(repo, f)!).sort(compare);
}

/**
 * The file each test class is written in: the first (by path) `.cs` file that declares its class name
 * in its namespace. A class found nowhere is placed in `<Namespace>/<Class>.cs`, as a name only.
 */
export function classFiles(repo: string, classNames: string[]): Map<string, string> {
  const wanted = classNames.filter((c) => c !== "");
  const found = new Map<string, string>();
  if (wanted.length === 0) return found;
  for (const rel of csFiles(repo)) {
    const text = readFileSync(path.join(repo, rel), "utf8");
    if (!/\bclass\b/.test(text)) continue;
    for (const className of wanted) {
      if (found.has(className)) continue;
      const own = className.slice(className.lastIndexOf(".") + 1).split("+").pop()!.replace(/`\d+$/, "");
      const ns = className.includes(".") ? className.slice(0, className.lastIndexOf(".")).replace(/\+.*$/, "") : "";
      if (!new RegExp(`\\bclass\\s+${own.replace(/[^\w]/g, "")}\\b`).test(text)) continue;
      // The namespace may be written file-scoped, block-scoped or, in an old style, not at all for the global one.
      const inNs = ns === "" ? !/\bnamespace\s/.test(text) : new RegExp(`\\bnamespace\\s+${ns.replace(/\./g, "\\.")}\\s*[;{\\r\\n]`).test(text);
      if (inNs) found.set(className, rel);
    }
  }
  for (const className of wanted) if (!found.has(className)) found.set(className, `${className.replace(/\+.*$/, "").replace(/\./g, "/")}.cs`);
  return found;
}

/** The props file text: imports the repo's own Directory.Build.targets, then adds coverlet.collector unless a project has it. */
export function coverletTargets(): string {
  return `<Project>
  <!-- glassbox's, for one test run: removed after it. -->
  <PropertyGroup>
    <GlassboxRepoTargets>$([MSBuild]::GetPathOfFileAbove('Directory.Build.targets', '$(MSBuildProjectDirectory)'))</GlassboxRepoTargets>
  </PropertyGroup>
  <Import Project="$(GlassboxRepoTargets)" Condition="'$(GlassboxRepoTargets)' != ''" />
  <ItemGroup Condition="'@(PackageReference->AnyHaveMetadataValue('Identity', 'coverlet.collector'))' != 'true'">
    <PackageReference Include="coverlet.collector" Version="${COVERLET_VERSION}" PrivateAssets="all" />
  </ItemGroup>
</Project>
`;
}

interface Dotnet {
  status: number | null;
  ms: number;
  stderr: string;
  stdout: string;
}

/** Runs `dotnet <args>` in `repo` and says how long it took. Its output is kept for the reason a run gave none. */
function dotnet(repo: string, args: string[]): Dotnet {
  const env: Record<string, string | undefined> = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST"))),
    DOTNET_NOLOGO: "1",
    DOTNET_CLI_TELEMETRY_OPTOUT: "1",
    // A test project built for an older runtime than the one installed runs on the newer one, as the helper does.
    DOTNET_ROLL_FORWARD: process.env.DOTNET_ROLL_FORWARD ?? "Major",
  };
  const started = performance.now();
  const r = spawnSync("dotnet", args, { cwd: repo, env, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return { status: r.error ? null : r.status, ms: ms(started), stdout: r.stdout ?? "", stderr: r.error ? r.error.message : (r.stderr ?? "") };
}

/** Every file under `dir` whose name ends with `suffix`, sorted. */
function filesUnder(dir: string, suffix: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...filesUnder(p, suffix));
    else if (e.name.endsWith(suffix)) out.push(p);
  }
  return out.sort(compare);
}

/** The last lines of a failed run, for the reason. */
const tailOf = (r: Dotnet): string => `${r.stdout.trim()}\n${r.stderr.trim()}`.trim().split(/\r?\n/).slice(-8).join("\n");

/** What running a .NET repo's tests gives: the results and how long it took. */
export function runDotnetTests(repoDir: string, entry: string, declarations: DeclarationFact[]): TestRun & { runs?: number } {
  const started = performance.now();
  const repo = path.resolve(repoDir);
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-dotnet-test-"));
  const hooks = path.join(repo, ".glassbox", "dotnet-test");
  try {
    mkdirSync(hooks, { recursive: true });
    const targets = path.join(hooks, "Directory.Build.targets");
    writeFileSync(targets, coverletTargets());
    const common = [`-p:DirectoryBuildTargetsPath=${targets}`, "--logger", "trx"];

    // What a plain `dotnet test` costs, to set the instrumented runs against.
    const plain = dotnet(repo, ["test", entry, "--results-directory", path.join(tmp, "plain")]);

    // 1. Every test, with its class and result.
    const all = dotnet(repo, ["test", entry, ...common, "--results-directory", path.join(tmp, "all")]);
    const tests = filesUnder(path.join(tmp, "all"), ".trx").flatMap((f) => readTrx(readFileSync(f, "utf8")));
    if (tests.length === 0) {
      return { results: null, reason: `dotnet test reported no tests (exit code ${all.status})\n${tailOf(all)}`.trim() };
    }

    // 2. One run per class that ran a test, for the lines it hit.
    const ranClasses = [...new Set(tests.filter((t) => t.className !== "" && statusOfOutcome(t.outcome) !== "skipped").map((t) => t.className))].sort(compare);
    const hit = new Map<string, Set<string>>();
    let runTime = all.ms;
    ranClasses.forEach((className, i) => {
      const dir = path.join(tmp, `class-${i}`);
      const run = dotnet(repo, ["test", entry, "--no-build", ...common, "--collect:XPlat Code Coverage", "--filter", classFilter(className, tests), "--results-directory", dir]);
      runTime += run.ms;
      const refs = new Set<string>();
      for (const f of filesUnder(dir, ".cobertura.xml")) for (const r of coveredRefs(readFileSync(f, "utf8"), repo, declarations)) refs.add(r);
      hit.set(className, refs);
    });

    // The tests, by file then name; the same name again gets `#2`, `#3`.
    const files = classFiles(repo, [...new Set(tests.map((t) => t.className))]);
    const named = tests.map((t) => {
      const file = files.get(t.className) ?? `${t.className}.cs`;
      return { t, file, name: [shortClass(t.className), ownName(t.className, t.testName)].filter(Boolean).join(" › ") };
    });
    named.sort((a, b) => compare(a.file, b.file) || compare(a.name, b.name));
    const ranIn = new Map<string, number>();
    for (const { t } of named) if (statusOfOutcome(t.outcome) !== "skipped") ranIn.set(t.className, (ranIn.get(t.className) ?? 0) + 1);
    const seen = new Map<string, number>();
    const results: TestResult[] = named.map(({ t, file, name }) => {
      const base = `${file}::${name}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const status = statusOfOutcome(t.outcome);
      const shared = status !== "skipped" && (ranIn.get(t.className) ?? 0) > 1;
      return {
        id: n === 1 ? base : `${base}#${n}`,
        file,
        name,
        status,
        covers: status === "skipped" ? [] : [...(hit.get(t.className) ?? [])].sort(compare),
        ...(shared ? { coverage: "per-class" as const } : {}),
      };
    });
    const sdk = dotnet(repo, ["--version"]).stdout.trim() || "unknown";
    const out: TestResults = {
      format: 1,
      commit: headCommit(repo),
      runner: { name: "dotnet", version: sdk },
      coverage: results.some((r) => r.coverage === "per-class") ? "per-class" : "per-test",
      tests: results,
    };
    return { results: out, unplaced: [], times: { run: Math.round(runTime * 10) / 10, total: ms(started), plain: plain.ms }, runs: 1 + ranClasses.length };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(hooks, { recursive: true, force: true });
  }
}

/** Runs a .NET repo's tests and writes `<repo>/.glassbox/test-results.json`; how long it took goes into crawl-timing.json as `tests`. */
export function dotnetTestsToFile(repoDir: string, entry: string, declarations: DeclarationFact[]): TestRun & { file: string | null } {
  const run = runDotnetTests(repoDir, entry, declarations);
  if (!run.results) return { ...run, file: null };
  const dir = path.join(path.resolve(repoDir), ".glassbox");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "test-results.json");
  writeFileSync(file, testResultsText(run.results));
  recordTestTimes(repoDir, { dotnet: run.results.runner.version, ...run.times, ...(run.runs !== undefined ? { runs: run.runs } : {}) });
  return { ...run, file };
}
