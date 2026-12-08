// glassbox: one V8 coverage snapshot per test, so each test gets the list of functions it ran.
//
// `runTests` copies this file into <repo>/.glassbox/ for one run, so its `vitest` import is the
// repo's own Vitest, and reporter.mjs adds it to every project's setupFiles after the repo's own.
// It writes one JSON file per test file to $GLASSBOX_PER_TEST_OUT, which runTests reads and removes.
//
// Before each test the counters are cleared (takePreciseCoverage returns and resets them); after it
// they are read again, so the functions with a non-zero count are exactly the ones that test ran.
// Code that runs while the file is imported (module top level) runs before the first reset, and the
// whole-script function is dropped too, so top-level code is never in a test's list.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { Session } from "node:inspector/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";

const outDir = process.env.GLASSBOX_PER_TEST_OUT;
const repo = process.env.GLASSBOX_REPO;

if (outDir && repo) {
  const root = path.resolve(repo).split(path.sep).join("/").replace(/\/$/, "") + "/";
  const session = new Session();
  /** task id -> the `<repo-relative file>#<V8 function name>` of every named function the test ran. */
  const ran = new Map();
  let fileTask = null;

  // A script's repo-relative path with `/`, or null when it is outside the repo, in node_modules or in .glassbox.
  const repoFileOf = (url) => {
    let p = url.replace(/[?#].*$/, "");
    if (p.startsWith("file:")) {
      try {
        p = fileURLToPath(p);
      } catch {
        return null;
      }
    }
    p = p.split("\\").join("/");
    if (!p.toLowerCase().startsWith(root.toLowerCase())) return null;
    const rel = p.slice(root.length);
    if (rel.startsWith("node_modules/") || rel.includes("/node_modules/") || rel.startsWith(".glassbox/")) return null;
    return rel;
  };

  beforeAll(async () => {
    session.connect();
    await session.post("Profiler.enable");
    await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
  });

  beforeEach(async () => {
    await session.post("Profiler.takePreciseCoverage");
  });

  afterEach(async (ctx) => {
    const { result } = await session.post("Profiler.takePreciseCoverage");
    fileTask ??= ctx.task.file;
    const names = new Set();
    for (const script of result) {
      const file = repoFileOf(script.url);
      if (!file) continue;
      for (const fn of script.functions) {
        const range = fn.ranges[0];
        // Anonymous functions can't be named as declarations; offset 0 is the whole script.
        if (!fn.functionName || range.count === 0 || range.startOffset === 0) continue;
        names.add(`${file}#${fn.functionName}`);
      }
    }
    ran.set(ctx.task.id, [...names].sort());
  });

  afterAll(async () => {
    await session.post("Profiler.stopPreciseCoverage");
    session.disconnect();
    if (!fileTask) return;
    // Every test of the file in collection order (the reporter's order), run or not.
    const tests = [];
    const walk = (task, titles) => {
      for (const t of task.tasks ?? []) {
        if (t.type === "test") tests.push({ name: [...titles, t.name].join(" › "), ran: ran.get(t.id) ?? null });
        else walk(t, [...titles, t.name]);
      }
    };
    walk(fileTask, []);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, `${randomUUID()}.json`), JSON.stringify({ file: fileTask.filepath, tests }));
  });
}
