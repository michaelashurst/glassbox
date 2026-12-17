// `glassbox map <repo> --claude`, the connections step, on the calls fixture with a stub `claude` on PATH:
// one call per component that calls into another, connections citing crawl calls, uncovered calls listed.
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crawl, factsText, stableJsonText } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { mainAsync } from "../src/main.ts";
import { checkConnections, connectionsPrompt, crossEdges } from "../src/map/connections.ts";
import type { TestResults } from "../src/tests.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, "fixtures", "calls");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const facts: Facts = { ...crawl(fixture), commit: COMMIT, crawler: { name: "glassbox", version: "0.1.0", typescript: "6.0.2" } };
const results: TestResults = { format: 1, commit: COMMIT, runner: { name: "vitest", version: "5.1.2" }, tests: [] };

const grouping = {
  components: [
    { name: "Parsing", description: "Reads text.", files: ["src/parse.ts"], clusters: [] },
    { name: "Geometry", description: "Points.", files: ["src/point.ts"], clusters: [] },
    { name: "Options", description: "Option types.", files: ["src/options.ts"], clusters: [] },
    { name: "Entry", description: "Public entry.", files: ["src/index.ts"], clusters: [] },
  ],
  decisions: [],
};
const comps = [
  { id: "parsing", files: ["src/parse.ts"] },
  { id: "geometry", files: ["src/point.ts"] },
  { id: "options", files: ["src/options.ts"] },
  { id: "entry", files: ["src/index.ts"] },
];
const claimsFor = (name: string, file: string) => ({
  components: [{ name, purpose: `${name}.`, files: [file], symbols: [], behaviours: [{ text: `${name} works.`, status: "unverified", tests: [], code: [file] }] }],
});
const edges = crossEdges(facts, comps);

describe("crossEdges", () => {
  it("lists the resolved calls that cross from one component's files into another's (c1, c2)", () => {
    expect(edges.length).toBeGreaterThan(0);
    for (const e of edges) {
      expect(e.fromComponent).not.toBe(e.toComponent);
      expect(e.ref).toMatch(/^src\/[a-z]+\.ts:\d+>src\/[a-z]+\.ts#/);
    }
    expect(edges.every((e) => e.fromComponent === "parsing" && e.toComponent === "geometry")).toBe(true);
    expect(new Set(edges.map((e) => e.ref)).size).toBe(edges.length);
  });
});

describe("prompt and check", () => {
  const names = new Map(comps.map((c) => [c.id, c.id]));
  it("holds the component's calls as refs and no code (c1)", () => {
    const p = connectionsPrompt("o/r", "Parsing", "parsing", edges, names, ["bad"]);
    expect(p).toContain('id "parsing"');
    expect(p).toContain(edges[0]!.ref);
    expect(p).toContain("- bad");
    expect(p).not.toContain("new Point(x");
  });
  it("rejects a call that was not offered, one going to another component, and a missing what (c1)", () => {
    const ref = edges[0]!.ref;
    const ok = { connections: [{ from: "parsing", to: "geometry", what: "points", evidence: [ref] }] };
    expect(checkConnections(JSON.stringify(ok), "parsing", edges).problems).toEqual([]);
    const bad = (c: object) => checkConnections(JSON.stringify({ connections: [c] }), "parsing", edges).problems.join();
    expect(bad({ to: "geometry", what: "x", evidence: ["src/x.ts:1>src/y.ts#z"] })).toContain("not one of the calls listed");
    expect(bad({ to: "options", what: "x", evidence: [ref] })).toContain("not \"options\"");
    expect(bad({ to: "geometry", what: "", evidence: [ref] })).toContain("needs to, what");
    expect(checkConnections("sorry", "parsing", edges).problems.length).toBeGreaterThan(0);
  });
});

describe("glassbox map --claude connections, with a stub claude on PATH", () => {
  let dir: string;
  let oldPath: string | undefined;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "gb-conn-"));
    oldPath = process.env.PATH;
    const repo = path.join(dir, "repo");
    cpSync(fixture, repo, { recursive: true });
    mkdirSync(path.join(repo, ".glassbox"), { recursive: true });
    writeFileSync(path.join(repo, ".glassbox", "facts.json"), factsText(facts));
    writeFileSync(path.join(repo, ".glassbox", "test-results.json"), stableJsonText(results));
    mkdirSync(path.join(dir, "bin"));
    process.env.PATH = `${path.join(dir, "bin")}${path.delimiter}${oldPath}`;
  });
  afterEach(() => {
    process.env.PATH = oldPath;
    rmSync(dir, { recursive: true, force: true });
  });

  /** A `claude` answering by the key in its prompt: the component id, with `-conn` for the connections calls. */
  function stubClaude(answers: Record<string, unknown[]>): void {
    const script = `#!/usr/bin/env node
const fs = require("fs");
const dir = ${JSON.stringify(dir)};
const answers = ${JSON.stringify(answers)};
const stdin = fs.readFileSync(0, "utf8");
const m = /\\(id "([^"]+)"\\)/.exec(stdin);
const key = (m ? m[1] : "group") + (stdin.includes("listing the connections") ? "-conn" : "");
const nFile = dir + "/n-" + key;
const n = fs.existsSync(nFile) ? Number(fs.readFileSync(nFile, "utf8")) : 0;
fs.writeFileSync(nFile, String(n + 1));
fs.writeFileSync(dir + "/stdin-" + key + "-" + n, stdin);
const answer = answers[key][n];
if (answer && answer.fail) { console.error("boom"); process.exit(1); }
const events = [
  { type: "result", is_error: false, result: JSON.stringify(answer), duration_ms: 1000, duration_api_ms: 800,
    total_cost_usd: 0.25, usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 5, cache_creation_input_tokens: 3 }, modelUsage: { "claude-test": {} } },
];
console.log(process.argv.includes("stream-json") ? events.map((e) => JSON.stringify(e)).join("\\n") : JSON.stringify(events[0]));
`;
    const bin = path.join(dir, "bin", "claude");
    writeFileSync(bin, script);
    chmodSync(bin, 0o755);
  }
  const base = () => ({
    group: [grouping],
    parsing: [claimsFor("Parsing", "src/parse.ts")],
    geometry: [claimsFor("Geometry", "src/point.ts")],
    options: [claimsFor("Options", "src/options.ts")],
    entry: [claimsFor("Entry", "src/index.ts")],
  });
  const run = async (): Promise<{ code: number; out: string[]; err: string[] }> => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await mainAsync(["map", path.join(dir, "repo"), "--claude"], (s) => out.push(s), (s) => err.push(s));
    return { code, out, err };
  };
  const read = (name: string): any => JSON.parse(readFileSync(path.join(dir, "repo", ".glassbox", name), "utf8"));
  const [first, ...rest] = edges;

  it("asks once for each component that calls another and writes connections citing calls (c1)", async () => {
    stubClaude({ ...base(), "parsing-conn": [{ connections: [{ from: "parsing", to: "geometry", what: "Points built from parsed numbers", evidence: edges.map((e) => e.ref) }] }] });
    const r = await run();
    expect(r.err).toEqual([]);
    expect(r.code).toBe(0);
    // Only Parsing calls into another component.
    expect(readFileSync(path.join(dir, "n-parsing-conn"), "utf8")).toBe("1");
    expect(existsSync(path.join(dir, "n-geometry-conn"))).toBe(false);
    expect(readFileSync(path.join(dir, "stdin-parsing-conn-0"), "utf8")).toContain(first!.ref);

    const claims = read("claims.json");
    expect(claims.connections).toHaveLength(1);
    expect(claims.connections[0]).toMatchObject({ from: "parsing", to: "geometry", carries: "Points built from parsed numbers", kind: "call" });
    const map = readFileSync(path.join(dir, "repo", ".glassbox", "map.yaml"), "utf8");
    expect(map).toContain("Points built from parsed numbers");
    expect(read("map-log.json").uncoveredCalls).toEqual([]);
    expect(read("map-run.json").connections.calls).toMatchObject([{ kind: "connections", component: "parsing", status: "ok", costUsd: 0.25 }]);
  });

  it("lists every call no connection covers, with Claude's reason or a default one (c2)", async () => {
    expect(rest.length).toBeGreaterThan(0);
    stubClaude({
      ...base(),
      "parsing-conn": [{ connections: [{ from: "parsing", to: "geometry", what: "A point", evidence: [first!.ref] }], leftOut: rest.length > 1 ? [{ ref: rest[0]!.ref, reason: "only a type check" }] : [] }],
    });
    expect((await run()).code).toBe(0);
    const uncovered = read("map-log.json").uncoveredCalls as { ref: string; reason: string }[];
    expect(uncovered.map((u) => u.ref)).toEqual(rest.map((e) => e.ref));
    expect(uncovered.every((u) => u.reason !== "")).toBe(true);
    if (rest.length > 1) expect(uncovered[0]!.reason).toBe("only a type check");
    // Every call is in a connection or listed.
    const cited = new Set(edges.filter((e) => !uncovered.some((u) => u.ref === e.ref)).map((e) => e.ref));
    expect(cited.size + uncovered.length).toBe(edges.length);
  });

  it("retries a bad answer once with the problems, then lists the calls as uncovered with the reason (c2)", async () => {
    const bad = { connections: [{ to: "geometry", what: "x", evidence: ["src/none.ts:1>src/none.ts#a"] }] };
    stubClaude({ ...base(), "parsing-conn": [bad, bad] });
    const r = await run();
    expect(r.code).toBe(0);
    expect(readFileSync(path.join(dir, "stdin-parsing-conn-1"), "utf8")).toContain("not one of the calls listed");
    const uncovered = read("map-log.json").uncoveredCalls as { reason: string }[];
    expect(uncovered).toHaveLength(edges.length);
    expect(uncovered[0]!.reason).toContain("failed after one retry");
    expect(read("map-run.json").connections.totals).toMatchObject({ calls: 2, failedCalls: 2, uncovered: edges.length });
  });
});
