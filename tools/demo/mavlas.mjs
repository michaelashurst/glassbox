// The Mavlas demo: `node tools/demo/mavlas.mjs setup` makes .trial/mavlas ready to view; `save` keeps the
// map you built there, so the demo can show it without the 82-minute crawl or any model call.
//
//   setup  clone Mavlas (its main branch) into .trial/mavlas if it is not there. If there is no saved map in
//          ~/.glassbox/mavlas-saved, build it: crawl with tests (about 82 minutes), `map --claude`, save.
//          Then check out the commit the saved map was built from and copy the map into .trial/mavlas/.glassbox/
//   save   copy .trial/mavlas/.glassbox/{map.yaml,facts.json,test-results.json,map-log.json,map-run.json} into
//          ~/.glassbox/mavlas-saved (outside this public repo: Mavlas's map stays local)
//
// The clone address is MAVLAS_REPO_URL, else "repo" in docs/research/dotnet/mavlas/source.json, else
// https://github.com/mavlas2-0/mavlas. MAVLAS_SAVED_DIR overrides the saved-map folder.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const clone = process.env.MAVLAS_CLONE_DIR || path.join(root, ".trial", "mavlas");
const saved = process.env.MAVLAS_SAVED_DIR || path.join(os.homedir(), ".glassbox", "mavlas-saved");
const DEFAULT_URL = "https://github.com/mavlas2-0/mavlas";
const SOLUTION = "services/Mavlas.slnx";
const FILES = ["map.yaml", "facts.json", "test-results.json", "map-log.json", "map-run.json"];

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  return r.status === 0;
}
const git = (args, cwd) => run("git", args, cwd);

function repoUrl() {
  if (process.env.MAVLAS_REPO_URL) return process.env.MAVLAS_REPO_URL;
  const f = path.join(root, "docs", "research", "dotnet", "mavlas", "source.json");
  if (existsSync(f)) {
    const repo = JSON.parse(readFileSync(f, "utf8")).repo;
    if (repo) return repo;
  }
  return DEFAULT_URL;
}

function build() {
  console.log("mavlas: no saved map yet. Building it once: crawl with tests (about 82 minutes), then map --claude.");
  if (!run("pnpm", ["glassbox", "crawl", "--solution", SOLUTION, clone], root)) {
    console.error("mavlas: the crawl failed.");
    return false;
  }
  if (!run("pnpm", ["glassbox", "map", "--claude", clone], root)) {
    console.error("mavlas: `glassbox map --claude` failed.");
    return false;
  }
  return save() === 0;
}

function setup() {
  if (!existsSync(path.join(clone, ".git"))) {
    mkdirSync(path.dirname(clone), { recursive: true });
    if (!git(["clone", "--branch", "main", repoUrl(), clone], root)) return 1;
  }
  const map = path.join(saved, "map.yaml");
  if (!existsSync(map) && !build()) return 1;
  const commit = /^commit:\s*["']?([0-9a-f]{7,40})/m.exec(readFileSync(map, "utf8"))?.[1];
  // The map cites the code of the commit it was built from; main may have moved on since.
  if (commit && !git(["checkout", "--quiet", commit], clone)) console.error(`mavlas: commit ${commit} is not in the clone; showing main, so some code may be marked changed.`);
  mkdirSync(path.join(clone, ".glassbox"), { recursive: true });
  for (const f of FILES) if (existsSync(path.join(saved, f))) copyFileSync(path.join(saved, f), path.join(clone, ".glassbox", f));
  console.log(`mavlas: the saved map is in ${path.relative(root, clone)}/.glassbox`);
  return 0;
}

function save() {
  const from = path.join(clone, ".glassbox");
  if (!existsSync(path.join(from, "map.yaml"))) {
    console.error("mavlas: .trial/mavlas/.glassbox/map.yaml is missing: run `glassbox crawl` and `glassbox map --claude` on .trial/mavlas first.");
    return 1;
  }
  mkdirSync(saved, { recursive: true });
  for (const f of FILES) if (existsSync(path.join(from, f))) copyFileSync(path.join(from, f), path.join(saved, f));
  console.log(`mavlas: saved to ${saved} (outside this repo).`);
  return 0;
}

const cmd = process.argv[2];
process.exit(cmd === "setup" ? setup() : cmd === "save" ? save() : (console.error("usage: mavlas.mjs setup|save"), 2));
