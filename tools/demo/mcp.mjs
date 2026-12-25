// Demo: an MCP client asks glassbox's server about a saved map. No model call, no crawl of Mavlas.
//   node tools/demo/mcp.mjs
// Starts `glassbox tools <repo>` over stdio with the MCP SDK's client and calls list_components, component,
// tests_covering and list_gaps, printing each answer briefly.
// <repo> is .trial/mavlas when its saved map and crawl are there (restore with `node tools/demo/mavlas.mjs setup`).
// Otherwise a copy of the node-test fixture is crawled (--no-tests) into a temp folder and given a small map.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const cli = path.resolve("packages/glassbox/src/cli.ts");
const sdk = createRequire(path.resolve("packages/glassbox/package.json"));
const { Client } = await import(pathToFileURL(sdk.resolve("@modelcontextprotocol/sdk/client/index.js")).href);
const { StdioClientTransport } = await import(pathToFileURL(sdk.resolve("@modelcontextprotocol/sdk/client/stdio.js")).href);

const MAP = `glassbox: 1
repo: node-test
commit: "0000000000000000000000000000000000000000"
generator:
  crawler: demo
  model: none
  prompt: none
components:
  - id: arithmetic
    name: Arithmetic
    summary: Adds numbers.
    code:
      - src/add.ts#add
    inputs: []
    outputs: []
    behaviours:
      - id: arithmetic/adds
        text: Adds two numbers.
        evidence:
          - src/add.ts#add
        verified_by:
          - test/add.test.ts::add adds
        status: verified
      - id: arithmetic/never-called
        text: Returns zero when called.
        evidence:
          - src/add.ts#neverCalled
        verified_by: []
        status: unverified
connections: []
tests:
  - id: test/add.test.ts::add adds
    file: test/add.test.ts
    name: add adds
    status: passed
    verifies:
      - arithmetic/adds
    covers:
      - src/add.ts#add
unassigned: []
gaps:
  - kind: unverified-behaviour
    ref: arithmetic/never-called
    note: Nothing tests neverCalled.
`;

function pick() {
  const mavlas = path.resolve(".trial/mavlas");
  if (existsSync(path.join(mavlas, ".glassbox", "map.yaml")) && existsSync(path.join(mavlas, ".glassbox", "facts.json"))) {
    return { repo: mavlas, name: "Mavlas", symbol: null };
  }
  console.log("(.trial/mavlas has no saved map here: using the node-test fixture instead)\n");
  const repo = path.join(mkdtempSync(path.join(os.tmpdir(), "glassbox-mcp-")), "repo");
  cpSync("packages/glassbox/test/fixtures/node-test", repo, { recursive: true });
  const r = spawnSync(process.execPath, [cli, "crawl", "--no-tests", repo], { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(`crawl failed:\n${r.stdout}${r.stderr}`);
    process.exit(1);
  }
  // The crawl's own refs carry a hash (`src/add.ts#add@1a2b3c`): the map must cite them as they are.
  const facts = readFileSync(path.join(repo, ".glassbox", "facts.json"), "utf8");
  const ref = (sym) => {
    const m = new RegExp(`src/add\\.ts#${sym}@[0-9a-f]{6}`).exec(facts);
    if (!m) {
      console.error(`FAIL: the crawl holds no ${sym}`);
      process.exit(1);
    }
    return m[0];
  };
  const map = MAP.replace(/src\/add\.ts#(add|neverCalled)\b/g, (_, s) => ref(s));
  writeFileSync(path.join(repo, ".glassbox", "map.yaml"), map);
  return { repo, name: "node-test fixture", symbol: "add" };
}

const text = (res) => res.content.map((c) => c.text).join("");
const json = (res) => {
  const t = text(res);
  if (res.isError) {
    console.error(`FAIL: the server answered with an error: ${t}`);
    process.exit(1);
  }
  const v = JSON.parse(t);
  if (v.error) {
    console.error(`FAIL: ${v.error}`);
    process.exit(1);
  }
  return v;
};
const failures = [];
function check(ok, msg) {
  if (!ok) failures.push(msg);
}

const { repo, name, symbol } = pick();
const client = new Client({ name: "glassbox-demo", version: "0.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "tools", repo], stderr: "ignore" }));

const tools = (await client.listTools()).tools.map((t) => t.name);
for (const t of ["list_components", "component", "tests_covering", "list_gaps"]) check(tools.includes(t), `server lacks ${t}`);
console.log(`Server tools: ${tools.join(", ")}\n`);

const list = json(await client.callTool({ name: "list_components", arguments: {} }));
console.log(`list_components → ${list.components.length} components of ${name}'s map (commit ${String(list.map?.commit ?? "?").slice(0, 7)}):`);
for (const c of list.components.slice(0, 8)) console.log(`  ${c.id}: ${c.summary} (${c.behaviours} behaviours)`);
check(list.components.length > 0, "no components");

const first = list.components[0];
const one = json(await client.callTool({ name: "component", arguments: { id: first.id } }));
console.log(`\ncomponent ${first.id} → ${one.component?.name}:`);
for (const b of (one.component?.behaviours ?? []).slice(0, 5)) console.log(`  [${b.status}] ${b.text}`);
check(one.component?.id === first.id, "component answered the wrong one");

const sym =
  symbol ??
  (() => {
    const b = (one.component?.behaviours ?? []).find((x) => x.evidence?.length);
    const ref = b?.evidence[0]?.ref ?? b?.evidence[0];
    return typeof ref === "string" ? ref : null;
  })();
if (sym) {
  const cov = json(await client.callTool({ name: "tests_covering", arguments: { symbol: sym } }));
  console.log(`\ntests_covering ${sym} → ${cov.tests.length} tests:`);
  for (const t of cov.tests.slice(0, 5)) console.log(`  [${t.status}] ${t.id}`);
  if (cov.note) console.log(`  ${cov.note}`);
  check(Array.isArray(cov.tests), "tests_covering gave no list");
} else console.log("\ntests_covering: no function to ask about");

const gaps = json(await client.callTool({ name: "list_gaps", arguments: {} }));
console.log(`\nlist_gaps → ${gaps.gaps.length} gaps:`);
for (const g of gaps.gaps.slice(0, 5)) console.log(`  ${g.kind}: ${g.ref ?? "-"} — ${g.note}`);
check(Array.isArray(gaps.gaps), "list_gaps gave no list");

await client.close();
if (failures.length) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}
