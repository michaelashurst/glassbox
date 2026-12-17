// glassbox: one V8 coverage snapshot per test, for a repo run with `node --test`.
//
// `runTests` copies this file into <repo>/.glassbox/ and runs `node --test --import` it, so it is
// loaded first in every test file's process. Root-level beforeEach/afterEach clear V8's precise
// coverage counters before a test and read them after it, so the functions with a non-zero count
// are exactly the ones that test ran (see setup.mjs for the same idea under Vitest). Code that
// runs while a module loads (top level) runs before the first reset, and the whole-script function
// is dropped, so top-level code is never in a test's list.
//
// With Node's type stripping the script is the `.ts` file with the types blanked out, so V8's
// offsets are already offsets in it. A script with an inline source map (code a loader compiled)
// is taken back to its source through the map instead.
// One JSON line per test goes to $GLASSBOX_PER_TEST_OUT/<process id>.jsonl, which runTests reads.
import { appendFileSync, mkdirSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { SourceMap } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, before, beforeEach } from "node:test";

const outDir = process.env.GLASSBOX_PER_TEST_OUT;
const repo = process.env.GLASSBOX_REPO;

// Test files run in child processes; the process that starts them has no tests of its own.
if (outDir && repo && process.env.NODE_TEST_CONTEXT) {
  const root = path.resolve(repo).split(path.sep).join("/").replace(/\/$/, "") + "/";
  const session = new Session();
  /** scriptId -> the Debugger's `scriptParsed` record, for the repo's own scripts. */
  const scripts = new Map();
  /** scriptId -> (offset -> `{ file, line, column }` or null), built on first use. */
  const placers = new Map();
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${process.pid}.jsonl`);

  // A path's repo-relative form with `/`, or null when outside the repo, in node_modules or in .glassbox.
  const repoFileOf = (url) => {
    let p = (url ?? "").replace(/[?#].*$/, "");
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

  const mapFrom = (url) => {
    const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(url ?? "");
    if (!m) return null;
    try {
      return JSON.parse(m[1] ? Buffer.from(m[2], "base64").toString("utf8") : decodeURIComponent(m[2]));
    } catch {
      return null;
    }
  };

  async function placerOf(scriptId) {
    const parsed = scripts.get(scriptId);
    const own = repoFileOf(parsed.url);
    let source = "";
    try {
      source = (await session.post("Debugger.getScriptSource", { scriptId })).scriptSource;
    } catch {}
    const lineStarts = [0];
    for (let i = source.indexOf("\n"); i !== -1; i = source.indexOf("\n", i + 1)) lineStarts.push(i + 1);
    const raw = mapFrom(parsed.sourceMapURL);
    const map = raw ? new SourceMap(raw) : null;
    return (offset) => {
      let line = 0;
      for (let lo = 0, hi = lineStarts.length - 1; lo <= hi; ) {
        const mid = (lo + hi) >> 1;
        if (lineStarts[mid] <= offset) (line = mid), (lo = mid + 1);
        else hi = mid - 1;
      }
      const column = offset - lineStarts[line];
      if (!map) return own ? { file: own, line: line + 1, column } : null;
      const entry = map.findEntry(line, column);
      if (!entry || entry.originalSource === undefined || entry.originalLine === undefined) return null;
      const src = entry.originalSource;
      const href = /^file:/.test(src) || path.isAbsolute(src) ? src : new URL(src, parsed.url.startsWith("file:") ? parsed.url : pathToFileURL(parsed.url).href).href;
      const file = repoFileOf(href);
      return file ? { file, line: entry.originalLine + 1, column: entry.originalColumn } : null;
    };
  }

  before(async () => {
    session.connect();
    session.on("Debugger.scriptParsed", ({ params }) => {
      if (repoFileOf(params.url)) scripts.set(params.scriptId, params);
    });
    await session.post("Debugger.enable");
    await session.post("Profiler.enable");
    await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
  });

  beforeEach(async () => {
    await session.post("Profiler.takePreciseCoverage");
  });

  afterEach(async (t) => {
    const { result } = await session.post("Profiler.takePreciseCoverage");
    const ran = new Map();
    for (const script of result) {
      if (!scripts.has(script.scriptId)) continue;
      let place = placers.get(script.scriptId);
      if (!place) placers.set(script.scriptId, (place = await placerOf(script.scriptId)));
      for (const fn of script.functions) {
        const range = fn.ranges[0];
        // Offset 0 is the whole script.
        if (range.count === 0 || range.startOffset === 0) continue;
        const at = place(range.startOffset);
        if (at) ran.set(`${at.file}:${at.line}:${at.column} ${fn.functionName}`, { ...at, name: fn.functionName });
      }
    }
    const sorted = [...ran.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, p]) => p);
    appendFileSync(outFile, JSON.stringify({ file: process.argv[1] ?? null, name: t.fullName ?? t.name, ran: sorted }) + "\n");
  });
}
