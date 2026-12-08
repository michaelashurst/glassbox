// glassbox command line.
//
//   glassbox crawl <repo>   write <repo>/.glassbox/facts.json (and crawl-timing.json)
//   glassbox --version
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { crawlToFile } from "./crawl.ts";
import { version } from "./version.ts";

const USAGE = `usage: glassbox crawl <repo>

  crawl <repo>   read a TypeScript repo and write <repo>/.glassbox/facts.json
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
  if (command !== "crawl" || rest.length !== 1) {
    err(USAGE);
    return 2;
  }
  const repo = path.resolve(rest[0]);
  if (!existsSync(repo) || !statSync(repo).isDirectory()) {
    err(`glassbox: no such folder: ${rest[0]}`);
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
  return 0;
}
