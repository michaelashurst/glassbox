// The Mavlas demo: `node tools/demo/mavlas.mjs setup` makes .trial/mavlas ready to view; `save` keeps the
// map you built there, so the demo can show it without the 82-minute crawl or any model call.
//
//   setup  clone Mavlas (its main branch) into .trial/mavlas if it is not there, check out the commit the saved
//          map was built from, and copy the saved map into .trial/mavlas/.glassbox/
//   save   copy .trial/mavlas/.glassbox/{map.yaml,facts.json,test-results.json,map-log.json} into
//          docs/research/dotnet/mavlas/saved/ (run it once, after `glassbox crawl` and `glassbox map --claude`)
//
// The clone address is MAVLAS_REPO_URL, else "repo" in docs/research/dotnet/mavlas/source.json.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const clone = path.join(root, ".trial", "mavlas");
const saved = path.join(root, "docs", "research", "dotnet", "mavlas", "saved");
const FILES = ["map.yaml", "facts.json", "test-results.json", "map-log.json"];

function git(args, cwd) {
  const r = spawnSync("git", args, { cwd, stdio: "inherit" });
  return r.status === 0;
}

function repoUrl() {
  if (process.env.MAVLAS_REPO_URL) return process.env.MAVLAS_REPO_URL;
  const f = path.join(root, "docs", "research", "dotnet", "mavlas", "source.json");
  if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8")).repo ?? "";
  return "";
}

function setup() {
  if (!existsSync(path.join(clone, ".git"))) {
    const url = repoUrl();
    if (!url) {
      console.error("mavlas: no clone address. Set MAVLAS_REPO_URL, or put {\"repo\": \"<url>\"} in docs/research/dotnet/mavlas/source.json.");
      return 1;
    }
    mkdirSync(path.dirname(clone), { recursive: true });
    if (!git(["clone", "--branch", "main", url, clone], root)) return 1;
  }
  const map = path.join(saved, "map.yaml");
  if (!existsSync(map)) {
    console.error("mavlas: there is no saved map yet. Build it once (see .r3y/demo/guide.md), then run `pnpm trial:dotnet:save`.");
    return 1;
  }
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
  console.log(`mavlas: saved to ${path.relative(root, saved)}. The map cites Mavlas's code: keep it only if this repo may hold that.`);
  return 0;
}

const cmd = process.argv[2];
process.exit(cmd === "setup" ? setup() : cmd === "save" ? save() : (console.error("usage: mavlas.mjs setup|save"), 2));
