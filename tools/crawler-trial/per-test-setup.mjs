// Per-test coverage with V8's own profiler, no coverage provider.
//
// Before each test the counters are reset (takePreciseCoverage returns and clears them);
// after it they are read again, so the functions with a non-zero count are exactly the
// ones that test ran. Only scripts under the trial repo's src/ are kept.
//
// V8 reports offsets in the code Vite produced, not in the .ts source, so a function is
// identified by its file and name here; anonymous functions are counted, not named.
import { mkdirSync, writeFileSync } from "node:fs";
import { Session } from "node:inspector";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";

const outDir = process.env.TRIAL_PER_TEST_OUT;
const root = path.resolve(process.env.TRIAL_ROOT).split(path.sep).join("/");
const session = new Session();
const post = (method, params = {}) =>
  new Promise((resolve, reject) => session.post(method, params, (err, res) => (err ? reject(err) : resolve(res))));

const records = [];
let testFile = null;
const scriptUrls = new Set();

const srcFileOf = (url) => {
  const p = decodeURIComponent(url.replace(/^file:\/\/\/?/, "")).split("?")[0];
  const i = p.toLowerCase().indexOf((root + "/src/").toLowerCase());
  if (i === -1) return null;
  return p.slice(i + root.length + 1);
};

const fullName = (task) => {
  const parts = [task.name];
  for (let s = task.suite; s && !s.filepath; s = s.suite) if (s.name) parts.unshift(s.name);
  return parts;
};

beforeAll(async () => {
  session.connect();
  await post("Profiler.enable");
  await post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
});

beforeEach(async () => {
  await post("Profiler.takePreciseCoverage");
});

afterEach(async (ctx) => {
  const { result } = await post("Profiler.takePreciseCoverage");
  const task = ctx.task;
  testFile ??= path.relative(process.env.TRIAL_ROOT, task.file.filepath).split(path.sep).join("/");
  const ran = [];
  for (const script of result) {
    const file = srcFileOf(script.url);
    if (!file) continue;
    scriptUrls.add(script.url.replace(root, "<repo>"));
    let anonymous = 0;
    for (const fn of script.functions) {
      const count = fn.ranges[0].count;
      if (count === 0) continue;
      // The whole-script function (module top level) is reported with an empty name at offset 0.
      if (fn.ranges[0].startOffset === 0) continue;
      if (!fn.functionName) {
        anonymous += 1;
        continue;
      }
      const notRun = fn.ranges.slice(1).filter((r) => r.count === 0).length;
      ran.push({ file, name: fn.functionName, calls: count, blocksNotRun: notRun });
    }
    if (anonymous) ran.push({ file, name: "(anonymous)", calls: anonymous, blocksNotRun: null });
  }
  ran.sort((a, b) => (`${a.file}#${a.name}` < `${b.file}#${b.name}` ? -1 : 1));
  records.push({ name: fullName(task), ran });
});

afterAll(async () => {
  await post("Profiler.stopPreciseCoverage");
  session.disconnect();
  if (!testFile) return;
  mkdirSync(outDir, { recursive: true });
  const name = testFile.replace(/[\\/]/g, "__") + ".json";
  writeFileSync(
    path.join(outDir, name),
    JSON.stringify({ testFile, scriptUrls: [...scriptUrls].sort(), tests: records }, null, 2) + "\n",
  );
});
