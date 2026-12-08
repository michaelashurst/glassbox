// glassbox command line.
//
//   glassbox crawl [--no-tests] <repo>   write <repo>/.glassbox/facts.json (and crawl-timing.json),
//                                        then run its Vitest suite into test-results.json
//   glassbox --version
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { crawlToFile } from "./crawl.ts";
import { testsToFile } from "./tests.ts";
import { version } from "./version.ts";

const USAGE = `usage: glassbox crawl [--no-tests] <repo>

  crawl <repo>   read a TypeScript repo and write <repo>/.glassbox/facts.json,
                 then run its own Vitest suite and write <repo>/.glassbox/test-results.json
  --no-tests     crawl only: don't run the tests
  --version      print glassbox's version`;

/** Runs the command line with `args` (no node or script path); returns the exit code. */
export function main(args: string[], out = console.log, err = console.error): number {
  const [command, ...rest] = args;
  if (command === "--version" || command === "-v") {
    out(version);
    return 0;
  }
  if (command === "--help" || command === "-h" || command === "help") {
    out(USAGE);
    return 0;
  }
  const flags = rest.filter((a) => a.startsWith("--"));
  const positional = rest.filter((a) => !a.startsWith("--"));
  if (command !== "crawl" || positional.length !== 1 || flags.some((f) => f !== "--no-tests")) {
    err(USAGE);
    return 2;
  }
  const repo = path.resolve(positional[0]);
  if (!existsSync(repo) || !statSync(repo).isDirectory()) {
    err(`glassbox: no such folder: ${positional[0]}`);
    return 2;
  }
  const { facts, file, timing } = crawlToFile(repo);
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
  const run = testsToFile(repo, facts.declarations);
  if (!run.results) {
    out(`glassbox: tests not run, no test-results.json: ${run.reason}`);
    return 0;
  }
  const { tests, runner } = run.results;
  const count = (s: string) => tests.filter((t) => t.status === s).length;
  const covered = new Set(tests.flatMap((t) => t.covers)).size;
  out(
    `glassbox: wrote ${run.file}: ${tests.length} tests, ${count("passed")} passed, ` +
      `${count("failed")} failed, ${count("skipped")} skipped (vitest ${runner.version}); ` +
      `${covered} of ${facts.declarations.length} declarations run by a test`,
  );
  out(`glassbox: the test run took ${run.times.total} ms; in crawl-timing.json as tests`);
  return 0;
}
