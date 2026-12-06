// Runs the whole crawler trial and times each step:
//   static facts -> tests with whole-suite coverage -> tests with per-test coverage -> join.
// Writes run-timing.json next to the raw output, with a hash of each output so two runs
// on the same commit can be compared for repeatability.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const top = path.resolve(here, "..", "..");
const repo = ".trial/ufo";
const out = "docs/research/map-approach/crawler-trial";
const vitest = path.join(top, "node_modules", "vitest", "vitest.mjs");

const steps = [
  ["static", [path.join(here, "static.mjs"), repo, out]],
  ["coverage", [vitest, "run", "--config", path.join(here, "vitest.coverage.config.mjs")]],
  ["perTest", [vitest, "run", "--config", path.join(here, "vitest.per-test.config.mjs")]],
  ["report", [path.join(here, "report.mjs"), repo, out]],
];

const timingsMs = {};
const total = performance.now();
for (const [name, args] of steps) {
  const t = performance.now();
  const r = spawnSync(process.execPath, args, { cwd: top, stdio: "inherit" });
  timingsMs[name] = Math.round(performance.now() - t);
  if (r.status !== 0) {
    console.error(`step ${name} failed with exit code ${r.status}`);
    process.exit(r.status ?? 1);
  }
}
timingsMs.total = Math.round(performance.now() - total);

// Hash every output except files that hold durations.
const volatile = new Set(["run-timing.json", "static-summary.json", "vitest-results.json", "vitest-results-per-test.json"]);
const hashes = {};
const walk = (dir) => {
  for (const name of readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (!volatile.has(name)) {
      hashes[path.relative(path.join(top, out), p).split(path.sep).join("/")] = createHash("sha256")
        .update(readFileSync(p))
        .digest("hex")
        .slice(0, 16);
    }
  }
};
walk(path.join(top, out));

// The commit the trial ran on, read from the clone's .git without running git.
const gitDir = path.join(top, repo, ".git");
const head = readFileSync(path.join(gitDir, "HEAD"), "utf8").trim();
const commit = head.startsWith("ref: ")
  ? readFileSync(path.join(gitDir, ...head.slice(5).split("/")), "utf8").trim()
  : head;
const version = (pkg) => JSON.parse(readFileSync(path.join(top, "node_modules", pkg, "package.json"), "utf8")).version;

const record = {
  target: { repo: "https://github.com/unjs/ufo", commit, licence: "MIT" },
  tools: {
    "ts-morph": version("ts-morph"),
    "typescript (bundled in ts-morph)": "6.0",
    vitest: version("vitest"),
    "@vitest/coverage-v8": version("@vitest/coverage-v8"),
  },
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  timingsMs,
  outputHashes: hashes,
};
writeFileSync(path.join(top, out, "run-timing.json"), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify(record, null, 2));
