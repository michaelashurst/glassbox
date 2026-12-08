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
//
// V8 gives each function's start as an offset into the code it ran: the code Vite made from the
// `.ts` file, inside Vitest's one-line `async (…)=>{{` wrapper. After the file's last test, each
// start is taken back to the `.ts` file through the module's source map, which Vitest keeps in the
// worker's module graph. Vitest's wrapper (before the code), Vite's export getters and anything
// the map doesn't place in the repo are dropped; runTests places the rest in declarations.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { SourceMap } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";

const outDir = process.env.GLASSBOX_PER_TEST_OUT;
const repo = process.env.GLASSBOX_REPO;

if (outDir && repo) {
  const root = path.resolve(repo).split(path.sep).join("/").replace(/\/$/, "") + "/";
  const session = new Session();
  /** task id -> `<scriptId> <start offset> <V8 name>` of every function (but the whole script) the test ran in the repo's files. */
  const ran = new Map();
  let fileTask = null;

  // A path's repo-relative form with `/`, or null when it is outside the repo, in node_modules or in .glassbox.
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

  // The source map a `//# sourceMappingURL=data:…` holds, or null.
  const mapFrom = (url) => {
    const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(url ?? "");
    if (!m) return null;
    try {
      const text = m[1] ? Buffer.from(m[2], "base64").toString("utf8") : decodeURIComponent(m[2]);
      return JSON.parse(text);
    } catch {
      return null;
    }
  };

  // Where a map's `sources` entry is, as a path, read against the script's own file.
  const sourcePathOf = (source, scriptUrl) => {
    if (/^file:/.test(source)) return source;
    if (path.isAbsolute(source) || /^[A-Za-z]:[\\/]/.test(source)) return source;
    const base = scriptUrl.startsWith("file:") ? scriptUrl : pathToFileURL(scriptUrl.replace(/[?#].*$/, "")).href;
    return new URL(source, base).href;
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
    const starts = new Set();
    for (const script of result) {
      if (!repoFileOf(script.url)) continue;
      for (const fn of script.functions) {
        const range = fn.ranges[0];
        // Offset 0 is the whole script.
        if (range.count === 0 || range.startOffset === 0) continue;
        starts.add(`${script.scriptId} ${range.startOffset} ${fn.functionName}`);
      }
    }
    ran.set(ctx.task.id, starts);
  });

  afterAll(async () => {
    await session.post("Profiler.stopPreciseCoverage");
    // The scripts' code and source maps, from the debugger: enabled only now, so tests run without it.
    const scripts = new Map();
    session.on("Debugger.scriptParsed", ({ params }) => scripts.set(params.scriptId, params));
    await session.post("Debugger.enable");

    // The source map of the module a script ran: Vitest keeps it beside the module's code in the
    // worker's module graph (it inlines it in the code only when a debugger is open).
    function sourceMapOf(parsed, source) {
      const inline = mapFrom(parsed.sourceMapURL);
      if (inline) return { raw: inline, file: parsed.url };
      const modules = globalThis.__vitest_worker__?.evaluatedModules;
      if (!modules?.getModuleSourceMapById) return null;
      let file = parsed.url;
      try {
        if (file.startsWith("file:")) file = fileURLToPath(file);
      } catch {}
      file = file.split("\\").join("/");
      const ids = [parsed.url, file];
      for (const mod of modules.idToModuleMap?.values() ?? []) {
        if (typeof mod.file === "string" && mod.file.toLowerCase() === file.toLowerCase()) ids.push(mod.id);
      }
      for (const id of ids) {
        const mod = modules.getModuleById?.(id);
        // A module of the same file but other code (a `?query` import) has another map.
        if (!mod || (typeof mod.meta?.code === "string" && !source.includes(mod.meta.code.slice(0, 200)))) continue;
        const decoded = modules.getModuleSourceMapById(id);
        if (decoded?.map) return { raw: decoded.map, file: decoded.url ?? file };
      }
      return null;
    }

    function placer(parsed, source) {
      const lineStarts = [0];
      for (let i = source.indexOf("\n"); i !== -1; i = source.indexOf("\n", i + 1)) lineStarts.push(i + 1);
      const found = sourceMapOf(parsed, source);
      // Without a map the offsets are in code Vite made, not in the `.ts` file: nothing can be placed.
      if (!found) return () => null;
      const map = new SourceMap(found.raw);
      return (offset) => {
        // Vite's export getter, `__vite_ssr_exportName__("name", () => { try { return name } catch {} })`:
        // its own code, which the map puts at the file's first character.
        if (/__vite_ssr_exportName__\("(?:[^"\\]|\\.)*",\s*$/.test(source.slice(Math.max(0, offset - 300), offset))) return null;
        let line = 0;
        for (let lo = 0, hi = lineStarts.length - 1; lo <= hi; ) {
          const mid = (lo + hi) >> 1;
          if (lineStarts[mid] <= offset) (line = mid), (lo = mid + 1);
          else hi = mid - 1;
        }
        // The script was compiled with a line and column offset (Vitest's wrapper sits before the code on line 0).
        let column = offset - lineStarts[line] + (line === 0 ? (parsed.startColumn ?? 0) : 0);
        line += parsed.startLine ?? 0;
        if (line < 0 || column < 0) return null;
        const entry = map.findEntry(line, column);
        if (!entry || entry.originalSource === undefined || entry.originalLine === undefined) return null;
        const file = repoFileOf(sourcePathOf(entry.originalSource, found.file));
        return file ? { file, line: entry.originalLine + 1, column: entry.originalColumn } : null;
      };
    }

    const wanted = new Set([...ran.values()].flatMap((s) => [...s].map((k) => k.split(" ")[0])));
    /** scriptId -> (start offset -> `{ file, line, column }` in the `.ts` file, or null). */
    const placeOf = new Map();
    for (const id of wanted) {
      const parsed = scripts.get(id);
      let source = null;
      try {
        source = (await session.post("Debugger.getScriptSource", { scriptId: id })).scriptSource;
      } catch {}
      placeOf.set(id, parsed && source !== null ? placer(parsed, source) : () => null);
    }
    await session.post("Debugger.disable");
    await session.post("Profiler.disable");
    session.disconnect();
    if (!fileTask) return;

    const placesOf = (starts) => {
      const seen = new Map();
      for (const k of starts) {
        const [id, offset, ...name] = k.split(" ");
        const at = placeOf.get(id)?.(Number(offset));
        if (!at) continue;
        const place = { ...at, name: name.join(" ") };
        seen.set(`${place.file}:${place.line}:${place.column} ${place.name}`, place);
      }
      return [...seen.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, p]) => p);
    };

    // Every test of the file in collection order (the reporter's order), run or not.
    const tests = [];
    const walk = (task, titles) => {
      for (const t of task.tasks ?? []) {
        if (t.type === "test") tests.push({ name: [...titles, t.name].join(" › "), ran: ran.has(t.id) ? placesOf(ran.get(t.id)) : null });
        else walk(t, [...titles, t.name]);
      }
    };
    walk(fileTask, []);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, `${randomUUID()}.json`), JSON.stringify({ file: fileTask.filepath, tests }));
  });
}
