// Times glassbox's test step against a plain `vitest run` on the same repo (default .trial/ufo),
// RUNS times each, taking turns so a warm or busy machine weighs on both alike. Prints the
// times and writes them as JSON to the file given second (default docs/research/test-run-time/timing.json).
//   pnpm run trial:test-time [repo] [out.json] [runs]
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { crawl } from "../../packages/glassbox/src/crawl.ts";
import { findVitest, runTests } from "../../packages/glassbox/src/tests.ts";

const top = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const repo = path.resolve(top, process.argv[2] ?? ".trial/ufo");
const outFile = path.resolve(top, process.argv[3] ?? "docs/research/test-run-time/timing.json");
const runs = Number(process.argv[4] ?? 5);

const vitest = findVitest(repo);
if ("reason" in vitest) {
  console.error(`No Vitest for ${repo}: ${vitest.reason}`);
  process.exit(1);
}
const { declarations, commit } = crawl(repo);
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST")));
const round = (t) => Math.round(t * 10) / 10;

const plain = [];
const glassbox = [];
for (let i = 0; i < runs; i++) {
  const t = performance.now();
  const r = spawnSync(process.execPath, [vitest.bin, "run"], { cwd: repo, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  plain.push(round(performance.now() - t));
  if (r.status !== 0) console.error(`plain vitest run ${i + 1} exited ${r.status}`);
  const run = runTests(repo, declarations);
  if (!run.results) {
    console.error(`glassbox run ${i + 1}: ${run.reason}`);
    process.exit(1);
  }
  glassbox.push(run.times);
  console.log(`run ${i + 1}: plain ${plain[i]} ms, glassbox ${run.times.total} ms (vitest ${run.times.run} ms)`);
}

const mean = (xs) => round(xs.reduce((s, x) => s + x, 0) / xs.length);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};
const totals = glassbox.map((g) => g.total);
const record = {
  repo: path.relative(top, repo).split(path.sep).join("/"),
  commit,
  vitest: vitest.version,
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  runs,
  plainMs: plain,
  glassbox: glassbox.map((g) => ({ runMs: g.run, totalMs: g.total })),
  summary: {
    plainMeanMs: mean(plain),
    plainMedianMs: median(plain),
    glassboxMeanMs: mean(totals),
    glassboxMedianMs: median(totals),
    addedMeanMs: round(mean(totals) - mean(plain)),
    addedMedianMs: round(median(totals) - median(plain)),
    addedMeanPercent: round(((mean(totals) - mean(plain)) / mean(plain)) * 100),
  },
};
mkdirSync(path.dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify(record.summary, null, 2));
