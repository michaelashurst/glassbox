// Turns a finished `glassbox map --claude` run into the two things the Mavlas trial needs.
//
//   node tools/claude-trial/dotnet-report.mjs <repo> [<ufo-run.json>] [<readme-out>]
//
// Reads <repo>/.glassbox/{map.yaml, map-run.json, map-log.json, facts.json, crawl-timing.json}.
// Writes:
//   <repo>/.glassbox/hand-check.md   the sheet (stays local: .trial/ is not committed)
//   <readme-out>                      the write-up: numbers only, no claims, names or code
//                                     (default docs/research/dotnet/mavlas/README.md)
// Dropped or stale claims in map-log.json are counted in the write-up; they do not make it exit with an error.
// `--solution <path>` (before the repo) is the one the crawl was given; the write-up's re-run steps use it.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(path.resolve("packages/glassbox/package.json"));
const YAML = require("yaml");

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const money = (n) => `$${n.toFixed(2)}`;
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
const num = (n) => n.toLocaleString("en-US");

/** One row of per-component numbers: the component's claims and connections calls added up. */
export function perComponent(run, componentNames) {
  const rows = new Map();
  const add = (id, c) => {
    const r = rows.get(id) ?? { calls: 0, toolCalls: 0, inp: 0, cw: 0, cr: 0, out: 0, cost: 0, ms: 0 };
    r.calls += 1;
    r.toolCalls += c.toolCalls ?? 0;
    r.inp += c.usage.inputTokens;
    r.cw += c.usage.cacheCreationTokens;
    r.cr += c.usage.cacheReadTokens;
    r.out += c.usage.outputTokens;
    r.cost += c.costUsd;
    r.ms += c.durationMs;
    rows.set(id, r);
  };
  for (const c of run.claims?.calls ?? []) add(c.component, c);
  for (const c of run.connections?.calls ?? []) add(c.component, c);
  const out = [...rows].map(([id, r]) => ({ name: componentNames.get(id) ?? id, ...r }));
  const g = (run.calls ?? []);
  if (g.length) {
    const r = { name: "Grouping into components", calls: g.length, toolCalls: 0, inp: 0, cw: 0, cr: 0, out: 0, cost: 0, ms: 0 };
    for (const c of g) {
      r.inp += c.usage.inputTokens; r.cw += c.usage.cacheCreationTokens; r.cr += c.usage.cacheReadTokens;
      r.out += c.usage.outputTokens; r.cost += c.costUsd; r.ms += c.durationMs;
    }
    out.push(r);
  }
  return out;
}

const total = (rows) =>
  rows.reduce(
    (t, r) => ({ calls: t.calls + r.calls, toolCalls: t.toolCalls + r.toolCalls, inp: t.inp + r.inp, cw: t.cw + r.cw, cr: t.cr + r.cr, out: t.out + r.out, cost: t.cost + r.cost, ms: t.ms + r.ms }),
    { calls: 0, toolCalls: 0, inp: 0, cw: 0, cr: 0, out: 0, cost: 0, ms: 0 },
  );

const rowText = (r, bold = false) => {
  const b = bold ? "**" : "";
  return `| ${b}${r.name}${b} | ${b}${r.calls}${b} | ${b}${r.toolCalls}${b} | ${b}${num(r.inp)}${b} | ${b}${num(r.cw)}${b} | ${b}${num(r.cr)}${b} | ${b}${num(r.out)}${b} | ${b}${money(r.cost)}${b} | ${b}${secs(r.ms)}${b} |`;
};

const HEAD = "| Component | Calls | Tool calls | In | Cache write | Cache read | Out | Cost | Time |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|";

/** The sheet: every component and every behaviour with right / wrong / invented columns. */
export function handCheckSheet(map, repoName) {
  const comps = [...map.components].sort((a, b) => a.name.localeCompare(b.name));
  const nb = comps.reduce((n, c) => n + (c.behaviours?.length ?? 0), 0);
  const L = [];
  L.push(`# Hand-check sheet: ${repoName}, Claude per component`, "");
  L.push(`The map from \`glassbox map --claude .trial/${repoName}\`: ${comps.length} components, ${nb} behaviours. Read each against the source and put an \`x\` in one column:`, "");
  L.push("- **Right**: the text says what the code does.", "- **Wrong**: the code exists, but the text says something untrue about it.", "- **Invented**: the text describes something that is not in the code.", "");
  L.push("Behaviour ids are the ones in `map.yaml`, with the component prefix left off. \"V\" is the map's own status: v = verified by a passing test, u = unverified, f = failing, s = skipped. Write any notes in the last column. The one-line text is there so you need not open the map; the full text and its citations are in the viewer.", "");
  L.push("## Components", "", "| # | Component | Right | Wrong | Invented | Notes |", "|---|---|:-:|:-:|:-:|---|");
  comps.forEach((c, i) => L.push(`| ${i + 1} | ${c.name} | | | | |`));
  L.push("", "## Behaviours", "");
  const letter = { verified: "v", unverified: "u", failing: "f", skipped: "s" };
  comps.forEach((c, i) => {
    L.push(`### ${i + 1}. ${c.name}`, "", "| # | Behaviour | V | Right | Wrong | Invented | Notes |", "|---|---|:-:|:-:|:-:|:-:|---|");
    (c.behaviours ?? []).forEach((b, j) => {
      const id = String(b.id).split("/").slice(1).join("/") || b.id;
      L.push(`| ${i + 1}.${j + 1} | ${id} | ${letter[b.status] ?? "?"} | | | | |`);
    });
    L.push("");
  });
  return L.join("\n");
}

const count = (arr, f) => arr.filter(f).length;

/** Counts the marks in a filled sheet: a non-blank Right, Wrong or Invented cell is one verdict. */
export function sheetCounts(text) {
  const z = () => ({ right: 0, wrong: 0, invented: 0 });
  const out = { components: z(), behaviours: z(), unmarked: { components: 0, behaviours: 0 } };
  let section = null;
  for (const line of text.split("\n")) {
    if (/^## Components/.test(line)) { section = "components"; continue; }
    if (/^## Behaviours/.test(line)) { section = "behaviours"; continue; }
    if (!section || !line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((s) => s.trim());
    const first = cells[0] ?? "";
    let marks;
    if (section === "components" && /^\d+$/.test(first)) marks = cells.slice(2, 5);
    else if (section === "behaviours" && /^\d+\.\d+$/.test(first)) marks = cells.slice(3, 6);
    else continue;
    const [r, w, i] = marks.map((m) => m !== undefined && m !== "");
    if (r) out[section].right += 1;
    if (w) out[section].wrong += 1;
    if (i) out[section].invented += 1;
    if (!r && !w && !i) out.unmarked[section] += 1;
  }
  return out;
}

export function writeup({ facts, timing, map, mapLog, run, ufo, commit, verdicts, coverage, solution }) {
  const names = new Map(map.components.map((c) => [c.id, c.name]));
  const rows = perComponent(run, names);
  const t = total(rows);
  const nb = map.components.reduce((n, c) => n + (c.behaviours?.length ?? 0), 0);
  const status = { verified: 0, unverified: 0, failing: 0, skipped: 0 };
  for (const c of map.components) for (const b of c.behaviours ?? []) status[b.status] = (status[b.status] ?? 0) + 1;
  const endpoints = (facts.entry_points ?? []).filter((e) => e.kind === "route").length;
  const calls = facts.calls ?? [];
  const unresolved = count(calls, (c) => String(c.to).startsWith("unresolved:"));
  const loose = count(calls, (c) => c.loose === true);
  const dispatch = count(calls, (c) => c.kind === "dispatch");
  const tests = timing?.tests ?? null;
  // Coverage is per test class: tests of one class share their coverage (the map shows those links as weaker).
  const took = tests?.total ? ` The coverage runs took ${(tests.total / 60000).toFixed(0)} min (one test database per test class: see docs/research/dotnet/README.md).` : "";
  const cov = tests
    ? tests.runs && tests.runs > 1
      ? `per test class: ${tests.runs} \`dotnet test\` runs with coverage (one for the results, the rest one per test class)${coverage === "per-test" ? "" : "; tests in a class with several tests share its coverage"}.${took}`
      : "one `dotnet test` run with coverage (no per-class split)."
    : "no test run gave results.";
  const c = mapLog.counts;
  const L = [];
  L.push("# Claude per component: Mavlas, a .NET solution", "");
  L.push(`\`glassbox crawl\` then \`glassbox map --claude\` on Mavlas${commit ? ` at \`${commit}\`` : ""}. Only numbers are committed here: the facts, claims, map and hand-check sheet stay in \`.trial/mavlas/.glassbox/\`, because the repo is not ours to publish. To run it again:`, "");
  L.push("```", "git clone <Mavlas> .trial/mavlas", `pnpm glassbox crawl --solution ${solution ?? "<the .sln or .slnx, e.g. services/Mavlas.slnx>"} .trial/mavlas`, "pnpm glassbox map --claude .trial/mavlas", "node tools/claude-trial/dotnet-report.mjs .trial/mavlas", "pnpm glassbox view .trial/mavlas", "```", "");
  L.push("## Result (c1)", "");
  L.push(`- **${map.components.length} components, ${nb} behaviours, ${(map.connections ?? []).length} connections.**`);
  L.push(`- Behaviours: ${status.verified} verified by a passing test, ${status.unverified} unverified, ${status.failing} failing, ${status.skipped} skipped.`);
  L.push(`- \`map-log.json\`: **${c.dropped} dropped, ${c.kept} kept stale, ${c.added} files added to unassigned.** ${c.dropped === 0 && c.kept === 0 ? "Nothing in the map is uncited." : "Some claims lost their citations: see the verdict below."}`);
  L.push(`- Crawl: ${endpoints} ASP.NET endpoints, ${calls.length} calls in the call graph, ${(facts.modules ?? []).length} source files, ${(facts.clusters ?? []).length} clusters.`);
  L.push(`- Coverage mode: ${cov}${tests?.dotnet ? ` .NET SDK ${tests.dotnet}.` : ""}`);
  L.push(`- Call-graph gaps found: ${unresolved} calls the reader could not resolve (\`unresolved:\`), ${loose} loose edges, ${dispatch} interface dispatch edges added. Each is a place the map may be missing a connection.`, "");
  L.push("## Tokens, cost and time per component (c2)", "");
  L.push("Claims call plus connections call for each component. Time is the sum of call durations (the claim calls run in parallel, so wall clock is less).", "");
  L.push(HEAD);
  for (const r of rows) L.push(rowText(r));
  L.push(rowText({ name: "Total", ...t }, true), "");
  if (ufo) {
    const ut = total(perComponent(ufo, new Map()));
    L.push("## Beside ufo", "", "| | ufo (TypeScript) | Mavlas (.NET) |", "|---|---:|---:|");
    L.push(`| Claude calls | ${ut.calls} | ${t.calls} |`, `| Tool calls | ${ut.toolCalls} | ${t.toolCalls} |`);
    L.push(`| Output tokens | ${num(ut.out)} | ${num(t.out)} |`, `| Cache write tokens | ${num(ut.cw)} | ${num(t.cw)} |`, `| Cache read tokens | ${num(ut.cr)} | ${num(t.cr)} |`);
    L.push(`| Cost | ${money(ut.cost)} | ${money(t.cost)} |`, `| Time (summed) | ${secs(ut.ms)} | ${secs(t.ms)} |`, "");
  }
  L.push("## Hand check (c3)", "");
  const v = verdicts;
  const filled = v && [v.components, v.behaviours].some((x) => x.right + x.wrong + x.invented > 0);
  L.push(`The sheet lists all components and behaviours with right / wrong / invented columns. It is in \`.trial/mavlas/.glassbox/hand-check.md\`, not committed. ${filled ? `The counts below are the marks in the filled sheet (${v.unmarked.components} components and ${v.unmarked.behaviours} behaviours still unmarked).` : "The verdict counts go below once the person who reviews has filled it in; run this report again then."}`, "");
  const cell = (x, k) => (filled ? String(x[k]) : "");
  const vr = (name, x) => `| ${name} | ${cell(x, "right")} | ${cell(x, "wrong")} | ${cell(x, "invented")} |`;
  const none = { right: 0, wrong: 0, invented: 0 };
  L.push("| | Right | Wrong | Invented |", "|---|---:|---:|---:|", vr("Components", v?.components ?? none), vr("Behaviours", v?.behaviours ?? none), "");
  return L.join("\n");
}

function main() {
  let solution;
  const args = [];
  const rest = process.argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--solution" && i + 1 < rest.length) solution = rest[++i];
    else if (rest[i].startsWith("--solution=")) solution = rest[i].slice("--solution=".length);
    else args.push(rest[i]);
  }
  const [repo, ufoPath, readmeArg] = args;
  if (!repo) {
    console.error("usage: node tools/claude-trial/dotnet-report.mjs [--solution <path>] <repo> [<ufo-run.json>] [<readme-out>]");
    process.exit(2);
  }
  const g = path.join(repo, ".glassbox");
  const need = ["map.yaml", "map-run.json", "map-log.json", "facts.json"];
  for (const f of need) if (!existsSync(path.join(g, f))) {
    console.error(`dotnet-report: ${path.join(g, f)} is missing: run glassbox crawl and glassbox map --claude first`);
    process.exit(2);
  }
  const map = YAML.parse(readFileSync(path.join(g, "map.yaml"), "utf8"));
  const run = readJson(path.join(g, "map-run.json"));
  const mapLog = readJson(path.join(g, "map-log.json"));
  const facts = readJson(path.join(g, "facts.json"));
  const timingFile = path.join(g, "crawl-timing.json");
  const timing = existsSync(timingFile) ? readJson(timingFile) : null;
  const ufoFile = ufoPath ?? "docs/research/map-approach/claude-per-component/run.json";
  const ufo = existsSync(ufoFile) ? readJson(ufoFile) : null;

  const sheetFile = path.join(g, "hand-check.md");
  const kept = existsSync(sheetFile);
  if (!kept) writeFileSync(sheetFile, handCheckSheet(map, path.basename(path.resolve(repo))));
  const verdicts = sheetCounts(readFileSync(sheetFile, "utf8"));
  const out = readmeArg ?? "docs/research/dotnet/mavlas/README.md";
  mkdirSync(path.dirname(out), { recursive: true });
  const resultsFile = path.join(g, "test-results.json");
  const coverage = existsSync(resultsFile) ? readJson(resultsFile).coverage : undefined;
  writeFileSync(out, writeup({ facts, timing, map, mapLog, run, ufo, commit: facts.commit?.slice(0, 7), verdicts, coverage, solution }));
  // Dropped claims are a finding the write-up reports, not an error: the report always finishes.
  const bad = mapLog.counts.dropped + mapLog.counts.kept;
  console.log(`dotnet-report: ${kept ? "kept" : "wrote"} ${sheetFile} and wrote ${out}; ${bad} dropped or stale claims`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) main();
