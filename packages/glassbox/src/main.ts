// glassbox command line.
//
//   glassbox crawl [--no-tests] <repo>     write <repo>/.glassbox/facts.json (and crawl-timing.json),
//                                          then run its Vitest suite into test-results.json
//   glassbox map <repo> --claims <file>    write <repo>/.glassbox/map.yaml and map-log.json from
//                                          facts.json, test-results.json and a claims file
//   glassbox view [repo] [--port n] [--no-open]
//                                          serve the viewer for <repo>/.glassbox/map.yaml on 127.0.0.1
//   glassbox diff <old> <new>              list what changed between two map.yaml files
//   glassbox check-sample <repo> [--seed n] [--size n] [--out file]
//                                          draw a fixed-seed sample of behaviours into a hand-check sheet
//   glassbox check-score <sheet> [--json]
//                                          score a filled hand-check sheet against the 9 in 10 target
//   glassbox tools <repo>                  the query functions as an MCP server on stdio
//   glassbox --version
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { crawlToFile } from "./crawl.ts";
import { checkSampleCommand } from "./check/command.ts";
import { checkScoreCommand } from "./check/score-command.ts";
import { diffCommand } from "./diff/command.ts";
import { CrawlInputError, pickDotnetEntry } from "./dotnet.ts";
import { dotnetTestsToFile } from "./dotnet-tests.ts";
import { OwnershipError } from "./map/assemble.ts";
import { MapInputError, mapToFiles } from "./map/command.ts";
import { ComponentsNotWrittenError, DEFAULT_JOBS, claimsToFiles } from "./map/component-claims.ts";
import { connectionsToFiles } from "./map/connections.ts";
import type { UncoveredEdge } from "./map/connections.ts";
import { groupToFiles } from "./map/group.ts";
import { testsToFile } from "./tests.ts";
import { toolsCommand } from "./tools/server.ts";
import { version } from "./version.ts";
import { viewCommand } from "./view/command.ts";

const USAGE = `usage: glassbox crawl [--no-tests] <repo>
       glassbox crawl [--solution <path>] <repo>
       glassbox map <repo> --claims <file>
       glassbox map <repo> --claude [--group-only] [--jobs n]
       glassbox view [repo] [--port n] [--no-open]
       glassbox diff <old> <new>
       glassbox check-sample <repo> [--seed n] [--size n] [--out file]
       glassbox check-score <sheet> [--json]
       glassbox tools <repo>

  crawl <repo>   read a TypeScript repo and write <repo>/.glassbox/facts.json,
                 then run its own Vitest suite and write <repo>/.glassbox/test-results.json
                 A repo with a .sln, .slnx or .csproj at its top is read as .NET (C#) instead; that needs
                 the .NET SDK (8 or later), and the crawl stops with exit 2 without it
  --solution p   crawl only: read the .sln, .slnx or .csproj at p as .NET, wherever it is
  --no-tests     crawl only: don't run the tests
  map <repo>     hold a claims file to facts.json and test-results.json and write
                 <repo>/.glassbox/map.yaml, and what was dropped to map-log.json
  --claims       the claims file (JSON, the shape of the Claude trial's output.json)
  --claude       instead of --claims: ask \`claude -p\` (on PATH) to group the crawler's clusters into
                 named components (components.json), then once per component for its behaviours, inputs
                 and outputs through the tools; merges them into claims.json, then once per component
                 that calls another for its connections (citing the crawl's calls; calls no connection
                 covers are listed with a reason in map-log.json), and writes the map from it.
                 Tokens, cost and time of every call are in map-run.json
  --group-only   with --claude: stop after components.json
  --jobs n       with --claude: component calls run at once (default 6). A failed call is retried once;
                 a component still failing is named and the command exits 1 without claims.json
  view [repo]    serve the map in <repo>/.glassbox/map.yaml (the current folder if left out)
                 and the code it cites on http://127.0.0.1, and open it in the browser
  --port n       view only: the port (default 4400, or any free one when that is taken)
  --no-open      view only: print the URL, don't open the browser
  --share        view only: answer to any host name (for a viewer reached through a sharing link)
  diff <old> <new>
                 list the components and behaviours that changed between two maps, each a map.yaml or a
                 folder holding .glassbox/map.yaml. Exit 0 and "No changes" when alike, 1 when they
                 differ, 2 when a map is missing or broken. For example:
                   glassbox diff main/.glassbox/map.yaml .glassbox/map.yaml
  check-sample <repo>
                 draw a fixed-seed sample of the behaviours in <repo>/.glassbox/map.yaml into a Markdown
                 hand-check sheet, <repo>/.glassbox/check-sheet.md or --out file. --seed n (default 1) and
                 --size n (default 50): the same seed gives the same sheet. Exit 2 when the map is missing
  check-score <sheet>
                 score a filled hand-check sheet: how many behaviours were checked, the percentage right,
                 the wrong and invented ones with their notes, whether 9 in 10 is met, and the real gaps.
                 --json prints the same as JSON. Exit 0 when scored, 1 when a behaviour is unmarked or
                 marked twice (it is named), 2 when the sheet is missing or unreadable
  tools <repo>   serve the queries over <repo>/.glassbox/facts.json (list_clusters, cluster,
                 get_declaration, callers, callees, tests_for, code) as an MCP server on stdio,
                 for a client such as Claude Code (run crawl first)
  --version      print glassbox's version`;

/** Runs the command line with `args` (no node or script path); returns the exit code. `map --claude` needs `mainAsync`. */
export function main(args: string[], out = console.log, err = console.error): number {
  return run(args, out, err, true) as number;
}

/** Like `main`, and runs every command, including `map --claude` (its component calls run in parallel). */
export async function mainAsync(args: string[], out = console.log, err = console.error): Promise<number> {
  return run(args, out, err, false);
}

function run(args: string[], out: (s: string) => void, err: (s: string) => void, sync: boolean): number | Promise<number> {
  const [command, ...rest] = args;
  if (command === "--version" || command === "-v") {
    out(version);
    return 0;
  }
  if (command === "--help" || command === "-h" || command === "help") {
    out(USAGE);
    return 0;
  }
  if (command === "map") return map(rest, out, err, sync);
  if (command === "view") return viewCommand(rest, out, err);
  if (command === "diff") return diffCommand(rest, out, err);
  if (command === "check-sample") return checkSampleCommand(rest, out, err);
  if (command === "check-score") return checkScoreCommand(rest, out, err);
  if (command === "tools") return toolsCommand(rest, USAGE, err);
  const flags: string[] = [];
  const positional: string[] = [];
  let solution: string | undefined;
  let badFlag = false;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!;
    if (a === "--solution" && solution === undefined && i + 1 < rest.length) solution = rest[++i];
    else if (a.startsWith("--solution=") && solution === undefined) solution = a.slice("--solution=".length);
    else if (a === "--no-tests") flags.push(a);
    else if (a.startsWith("--")) badFlag = true;
    else positional.push(a);
  }
  if (command !== "crawl" || positional.length !== 1 || badFlag) {
    err(USAGE);
    return 2;
  }
  const repo = path.resolve(positional[0]!);
  if (!existsSync(repo) || !statSync(repo).isDirectory()) {
    err(`glassbox: no such folder: ${positional[0]}`);
    return 2;
  }
  let crawled: ReturnType<typeof crawlToFile>;
  try {
    crawled = crawlToFile(repo, { solution });
  } catch (e) {
    if (!(e instanceof CrawlInputError)) throw e;
    err(e.message);
    return e.exitCode;
  }
  const { facts, file, timing } = crawled;
  if (facts.language === "csharp") {
    out(
      `glassbox: wrote ${file}: ${facts.modules.length} files (${facts.modules.filter((m) => m.generated).length} generated), ` +
        `${facts.declarations.length} declarations` +
        (facts.commit ? ` (commit ${facts.commit.slice(0, 7)})` : " (not in a git repo)"),
    );
    out(`glassbox: took ${timing.steps.total} ms; times per step in crawl-timing.json`);
    if (flags.includes("--no-tests")) {
      out("glassbox: tests not run (--no-tests)");
      return 0;
    }
    const entry = pickDotnetEntry(repo, solution);
    if (!entry) throw new CrawlInputError("no .NET solution or project found to run the tests of");
    const run = dotnetTestsToFile(repo, entry, facts.declarations);
    return reportTests(run, facts.declarations.length, out);
  }
  const imports = facts.modules.reduce((n, m) => n + m.imports.length, 0);
  const exports = facts.modules.reduce((n, m) => n + m.exports.length, 0);
  out(
    `glassbox: wrote ${file}: ${facts.modules.length} files, ${imports} imports, ${exports} exports, ` +
      `${facts.declarations.length} declarations, ${facts.calls.length} calls (${facts.calls.filter((c) => c.loose).length} loose), ` +
      `${facts.boundary.exports.length} public exports, ${facts.diagnostics.length} type errors` +
      (facts.commit ? ` (commit ${facts.commit.slice(0, 7)})` : " (not in a git repo)"),
  );
  out(`glassbox: took ${timing.steps.total} ms; times per step in crawl-timing.json`);
  if (flags.includes("--no-tests")) {
    out("glassbox: tests not run (--no-tests)");
    return 0;
  }
  return reportTests(testsToFile(repo, facts.declarations), facts.declarations.length, out);
}

/** Says what a test run wrote, or why it wrote nothing. */
function reportTests(run: ReturnType<typeof testsToFile>, declarations: number, out: (s: string) => void): number {
  if (!run.results) {
    out(`glassbox: tests not run, no test-results.json: ${run.reason}`);
    return 0;
  }
  const { tests, runner } = run.results;
  const count = (s: string) => tests.filter((t) => t.status === s).length;
  const covered = new Set(tests.flatMap((t) => t.covers)).size;
  out(
    `glassbox: wrote ${run.file}: ${tests.length} tests, ${count("passed")} passed, ` +
      `${count("failed")} failed, ${count("skipped")} skipped (${runner.name} ${runner.version}); ` +
      `${covered} of ${declarations} declarations run by a test`,
  );
  if (run.results.coverage === "per-class") {
    out("glassbox: coverage is per class: tests in one class can't be told apart, and say so in test-results.json");
  }
  out(`glassbox: the test run took ${run.times.total} ms; in crawl-timing.json as tests`);
  return 0;
}

/** `glassbox map <repo> --claims <file>`: 0 when written, 2 for bad usage or inputs, 1 when the claims can't make a map. */
function map(args: string[], out: (s: string) => void, err: (s: string) => void, sync: boolean): number | Promise<number> {
  const positional: string[] = [];
  let claims: string | undefined;
  let claude = false;
  let groupOnly = false;
  let jobs: number | undefined;
  const parseJobs = (v: string | undefined): boolean => {
    if (jobs !== undefined || v === undefined || !/^[1-9]\d*$/.test(v)) return false;
    jobs = Number(v);
    return true;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--claude" && !claude) claude = true;
    else if (a === "--group-only" && !groupOnly) groupOnly = true;
    else if (a === "--claims" && claims === undefined && i + 1 < args.length) claims = args[++i];
    else if (a.startsWith("--claims=") && claims === undefined) claims = a.slice("--claims=".length);
    else if (a === "--jobs" && parseJobs(args[i + 1])) i++;
    else if (a.startsWith("--jobs=") && parseJobs(a.slice("--jobs=".length))) continue;
    else if (a.startsWith("--")) return usage(err);
    else positional.push(a);
  }
  if (positional.length !== 1 || (!claims && !claude) || (claims && claude) || (groupOnly && !claude) || (jobs !== undefined && !claude)) return usage(err);
  const repo = path.resolve(positional[0]!);
  if (!existsSync(repo) || !statSync(repo).isDirectory()) {
    err(`glassbox: no such folder: ${positional[0]}`);
    return 2;
  }
  if (claude) {
    if (groupOnly) {
      try {
        groupStep(repo, out);
        return 0;
      } catch (e) {
        return mapFailed(e, err);
      }
    }
    if (sync) {
      err("glassbox: map --claude runs its calls in parallel: use mainAsync");
      return 2;
    }
    return mapClaude(repo, jobs ?? DEFAULT_JOBS, out, err);
  }
  try {
    return writeMap(repo, path.resolve(claims!), out);
  } catch (e) {
    return mapFailed(e, err);
  }
}

/** The error of a map command as an exit code, with what to say. */
function mapFailed(e: unknown, err: (s: string) => void): number {
  if (e instanceof MapInputError || e instanceof OwnershipError) {
    err(`glassbox: ${e.message}`);
    err("glassbox: nothing written");
    return e.exitCode;
  }
  err(`glassbox: ${(e as Error).message}`);
  err(e instanceof ComponentsNotWrittenError ? "glassbox: claims.json not written; every call is in map-run.json" : "glassbox: nothing written");
  return 1;
}

/** `glassbox map <repo> --claude`: group the clusters, then each component's claims (in parallel), then the map. */
function groupStep(repo: string, out: (s: string) => void): void {
  const g = groupToFiles(repo);
  out(`glassbox: wrote ${g.componentsFile}: ${g.components.components.length} components, ${g.components.decisions.length} merge/split decisions`);
  const t = g.run.totals;
  out(`glassbox: wrote ${g.runFile}: ${t.calls} call${t.calls === 1 ? "" : "s"}, ${t.inputTokens} in / ${t.outputTokens} out tokens, $${t.costUsd.toFixed(4)}, ${(t.durationMs / 1000).toFixed(1)} s`);
}

async function mapClaude(repo: string, jobs: number, out: (s: string) => void, err: (s: string) => void): Promise<number> {
  try {
    groupStep(repo, out);
    // Step 2: each component's claims, merged into claims.json, then the generator as with --claims.
    const c = await claimsToFiles(repo, jobs);
    const ct = c.run.totals;
    out(`glassbox: wrote ${c.claimsFile}: ${c.claims.components.length} components, ${ct.calls} claude call${ct.calls === 1 ? "" : "s"}, ${ct.inputTokens} in / ${ct.outputTokens} out tokens, ${ct.toolCalls} tool calls, $${ct.costUsd.toFixed(4)}, ${(ct.durationMs / 1000).toFixed(1)} s of calls (in map-run.json)`);
    // Step 3: connections between components, added to claims.json; uncovered calls go to map-log.json.
    const k = await connectionsToFiles(repo, c.claims, jobs);
    const kt = k.run.totals;
    out(`glassbox: connections: ${kt.edges} calls between components, ${kt.connections} connections, ${kt.uncovered} calls left out (listed in map-log.json), ${kt.calls} claude call${kt.calls === 1 ? "" : "s"}, $${kt.costUsd.toFixed(4)} (in map-run.json)`);
    return writeMap(repo, c.claimsFile, out, k.uncovered);
  } catch (e) {
    return mapFailed(e, err);
  }
}

/** Runs the generator on a claims file and reports what it wrote. */
function writeMap(repo: string, claimsFile: string, out: (s: string) => void, uncovered?: UncoveredEdge[]): number {
  const run = mapToFiles(repo, claimsFile, uncovered);
  const { map: m, mapLog } = run;
  const behaviours = m.components.flatMap((c) => c.behaviours);
  const status = (s: string) => behaviours.filter((b) => b.status === s).length;
  out(
    `glassbox: wrote ${run.file}: ${m.components.length} components, ${behaviours.length} behaviours ` +
      `(${status("verified")} verified, ${status("failing")} failing, ${status("skipped")} skipped, ${status("unverified")} unverified), ` +
      `${m.connections.length} connections, ${m.tests.length} tests, ${m.unassigned.length} unassigned files, ${m.gaps.length} gaps ` +
      `(commit ${m.commit.slice(0, 7)})`,
  );
  out(`glassbox: wrote ${run.logFile}: ${mapLog.counts.dropped} dropped, ${mapLog.counts.kept} kept stale, ${mapLog.counts.added} files added to unassigned`);
  return 0;
}

function usage(err: (s: string) => void): number {
  err(USAGE);
  return 2;
}
