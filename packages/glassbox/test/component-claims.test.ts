// `glassbox map <repo> --claude`, the claims step: a stub `claude` on PATH answers the grouping and then
// one claims call per component; the merged claims.json and the map are checked.
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crawl, factsText, stableJsonText } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { main, mainAsync } from "../src/main.ts";
import { checkComponentClaims, componentPrompt, mergeClaims } from "../src/map/component-claims.ts";
import type { TestResults } from "../src/tests.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const refsFixture = path.join(here, "fixtures", "refs");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const facts: Facts = { ...crawl(refsFixture), commit: COMMIT, crawler: { name: "glassbox", version: "0.1.0", typescript: "6.0.2" } };
const results: TestResults = { format: 1, commit: COMMIT, runner: { name: "vitest", version: "5.1.2" }, tests: [] };

const grouping = {
  components: [
    { name: "Geometry", description: "Sums and areas.", files: ["src/geometry.ts"], clusters: [], generated: false },
    { name: "Entry", description: "The public entry point.", files: ["src/index.ts"], clusters: [], generated: false },
  ],
  decisions: [],
};
const geometryClaims = {
  components: [
    {
      name: "Geometry",
      purpose: "Works out sums and areas.",
      files: [],
      symbols: ["src/geometry.ts#add", "src/geometry.ts#area"],
      behaviours: [{ text: "Adds two numbers.", status: "unverified", tests: [], code: ["src/geometry.ts#add"] }],
      inputs: [{ name: "Width and height", type: "number", evidence: ["src/geometry.ts#area"] }],
      outputs: [{ name: "The area", type: "number", evidence: ["src/geometry.ts#area"] }],
    },
  ],
  gaps: ["Box is unused"],
};
const entryClaims = {
  components: [
    {
      name: "Entry",
      purpose: "Re-exports the geometry.",
      files: [],
      symbols: ["src/index.ts#four"],
      behaviours: [{ text: "Exports four, double of two.", status: "unverified", tests: [], code: ["src/index.ts#four"] }],
    },
  ],
};

const component = grouping.components[0]!;

describe("checkComponentClaims", () => {
  it("accepts claims for the one component and sets its id and name (c1)", () => {
    const r = checkComponentClaims(JSON.stringify(geometryClaims), component, "geometry");
    expect(r.problems).toEqual([]);
    expect(r.claims!.components[0]).toMatchObject({ id: "geometry", name: "Geometry" });
    expect(r.claims!.components[0]!.inputs).toHaveLength(1);
  });
  it("rejects citations outside the component, no behaviours, and several components (c1)", () => {
    const outside = { components: [{ ...geometryClaims.components[0]!, symbols: ["src/index.ts#four"] }] };
    expect(checkComponentClaims(JSON.stringify(outside), component, "geometry").problems.join()).toContain("is not a file of");
    const none = { components: [{ ...geometryClaims.components[0]!, behaviours: [] }] };
    expect(checkComponentClaims(JSON.stringify(none), component, "geometry").problems.join()).toContain("no behaviours");
    const two = { components: [geometryClaims.components[0], entryClaims.components[0]] };
    expect(checkComponentClaims(JSON.stringify(two), component, "geometry").problems.join()).toContain("exactly one component");
    expect(checkComponentClaims("sorry", component, "geometry").problems.length).toBeGreaterThan(0);
  });
});

describe("prompt", () => {
  it("holds the id, files and clusters, asks for signatures first, and has no code (c2)", () => {
    const p = componentPrompt("o/r", { ...component, clusters: ["cluster:a"] }, "geometry", ["bad"]);
    expect(p).toContain('id "geometry"');
    expect(p).toContain("- src/geometry.ts");
    expect(p).toContain("cluster:a");
    expect(p).toContain("Read signatures first");
    expect(p).toContain("one cited piece at a time");
    expect(p).toContain("- bad");
    expect(p).not.toContain("function add");
  });
  it("merges claims of several components into one file (c3)", () => {
    const a = checkComponentClaims(JSON.stringify(geometryClaims), component, "geometry").claims!;
    const b = checkComponentClaims(JSON.stringify(entryClaims), grouping.components[1]!, "entry").claims!;
    const m = mergeClaims([a, b], "claude-test");
    expect(m.components.map((c) => c.id)).toEqual(["geometry", "entry"]);
    expect(m.gaps).toEqual(["Box is unused"]);
  });
});

describe("glassbox map --claude with a stub claude on PATH", () => {
  let dir: string;
  let oldPath: string | undefined;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "gb-claims-"));
    oldPath = process.env.PATH;
    const repo = path.join(dir, "repo");
    cpSync(refsFixture, repo, { recursive: true });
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

  /**
   * A `claude` that answers by the component named in its prompt (`id "x"`; the grouping call has none, key
   * "group"): `answers[key]` is the answer for each attempt in turn. An answer `{ fail: true }` exits 1.
   * It logs stdin/args per key and attempt, sleeps `delayMs`, and notes how many calls ran at once.
   */
  function stubClaude(answers: Record<string, unknown[]>, delayMs = 0): void {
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
fs.writeFileSync(dir + "/args-" + key + "-" + n, JSON.stringify(process.argv.slice(2)));
fs.writeFileSync(dir + "/stdin-" + key + "-" + n, stdin);
fs.mkdirSync(dir + "/active", { recursive: true });
fs.writeFileSync(dir + "/active/" + process.pid, "");
fs.writeFileSync(dir + "/seen-" + fs.readdirSync(dir + "/active").length + "-" + process.pid, "");
const finish = () => {
  fs.rmSync(dir + "/active/" + process.pid);
  const answer = answers[key] ? answers[key][n] : key.endsWith("-conn") ? { connections: [] } : undefined;
  if (answer && answer.fail) { console.error("boom"); process.exit(1); }
  const events = [
    { type: "assistant", message: { content: [{ type: "tool_use", name: "mcp__glassbox__cluster" }, { type: "text", text: "x" }] } },
    { type: "assistant", message: { content: [{ type: "tool_use", name: "mcp__glassbox__code" }] } },
    { type: "result", is_error: false, result: JSON.stringify(answer), duration_ms: 1000, duration_api_ms: 800,
      total_cost_usd: 0.25, usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 5, cache_creation_input_tokens: 3 }, modelUsage: { "claude-test": {} } },
  ];
  // The grouping call reads a single JSON result; the claims calls stream events.
  console.log(process.argv.includes("stream-json") ? events.map((e) => JSON.stringify(e)).join("\\n") : JSON.stringify(events[2]));
};
setTimeout(finish, ${delayMs});
`;
    const bin = path.join(dir, "bin", "claude");
    writeFileSync(bin, script);
    chmodSync(bin, 0o755);
  }
  const maxAtOnce = (): number => Math.max(0, ...readdirSync(dir).filter((f) => f.startsWith("seen-")).map((f) => Number(f.split("-")[1])));
  const run = async (...extra: string[]): Promise<{ code: number; out: string[]; err: string[] }> => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await mainAsync(["map", path.join(dir, "repo"), "--claude", ...extra], (s) => out.push(s), (s) => err.push(s));
    return { code, out, err };
  };
  const read = (name: string): any => JSON.parse(readFileSync(path.join(dir, "repo", ".glassbox", name), "utf8"));
  const stdinOf = (key: string, n = 0): string => readFileSync(path.join(dir, `stdin-${key}-${n}`), "utf8");

  it("asks once per component, merges the claims, and writes the map (c1, c2, c3)", async () => {
    stubClaude({ group: [grouping], geometry: [geometryClaims], entry: [entryClaims] });
    const r = await run();
    expect(r.err).toEqual([]);
    expect(r.code).toBe(0);
    // One grouping call and one call per component, each with only the glassbox tools.
    for (const key of ["group", "geometry", "entry"]) {
      expect(readFileSync(path.join(dir, `n-${key}`), "utf8")).toBe("1");
      const args = JSON.parse(readFileSync(path.join(dir, `args-${key}-0`), "utf8")) as string[];
      expect(args).toEqual(expect.arrayContaining(["--allowedTools", "mcp__glassbox__*", "--strict-mcp-config"]));
      expect(args[args.indexOf("--tools") + 1]).toBe(""); // every built-in tool (Read, Grep, Glob, Bash…) is off
    }
    // The streamed calls name each tool they used, and all are glassbox's.
    const names = read("map-run.json").claims.calls.flatMap((c: { toolNames: string[] }) => c.toolNames);
    expect(names).toEqual(["mcp__glassbox__cluster", "mcp__glassbox__code", "mcp__glassbox__cluster", "mcp__glassbox__code"]);
    const first = stdinOf("geometry");
    expect(first).toContain('id "geometry"');
    expect(first).toContain("- src/geometry.ts");
    expect(first).not.toContain("src/index.ts"); // restricted to the one component
    expect(stdinOf("entry")).toContain("- src/index.ts");

    const claims = read("claims.json");
    expect(claims.components.map((c: { id: string }) => c.id)).toEqual(["geometry", "entry"]);
    expect(claims.generator.model).toBe("claude-test");
    expect(read("map-run.json").claims.totals).toMatchObject({ calls: 2, costUsd: 0.5 });

    // The existing generator held the claims to the facts and wrote the map and its log.
    const map = readFileSync(path.join(dir, "repo", ".glassbox", "map.yaml"), "utf8");
    expect(map).toContain("Adds two numbers.");
    expect(map).toContain("Exports four, double of two.");
    expect(read("map-log.json").format).toBe(1);
  });

  it("logs a citation that does not resolve instead of failing (c3)", async () => {
    const bad = { components: [{ ...geometryClaims.components[0]!, behaviours: [{ text: "Ghost.", status: "unverified", tests: [], code: ["src/geometry.ts#nope", "src/geometry.ts#add"] }] }] };
    stubClaude({ group: [grouping], geometry: [bad], entry: [entryClaims] });
    expect((await run()).code).toBe(0);
    const log = read("map-log.json");
    expect(log.entries.some((e: { rule: number; action: string; ref?: string }) => e.rule === 1 && e.action === "dropped" && e.ref === "src/geometry.ts#nope")).toBe(true);
  });

  it("retries a component once with the problems when its answer is invalid", async () => {
    const empty = { components: [{ ...geometryClaims.components[0]!, behaviours: [] }] };
    stubClaude({ group: [grouping], geometry: [empty, geometryClaims], entry: [entryClaims] });
    expect((await run()).code).toBe(0);
    expect(stdinOf("geometry", 1)).toContain("- the component has no behaviours");
    expect(read("map-run.json").claims.totals.calls).toBe(3);
  });

  it("retries a call that exits non-zero once, and records both attempts (c2, c3)", async () => {
    stubClaude({ group: [grouping], geometry: [{ fail: true }, geometryClaims], entry: [entryClaims] });
    const r = await run();
    expect(r.err).toEqual([]);
    expect(r.code).toBe(0);
    const calls = read("map-run.json").claims.calls;
    expect(calls.filter((c: { component: string }) => c.component === "geometry")).toMatchObject([
      { kind: "claims", attempt: 1, attempts: 2, status: "failed", costUsd: 0 },
      { kind: "claims", attempt: 2, attempts: 2, status: "ok", costUsd: 0.25 },
    ]);
    expect(read("map-run.json").claims.totals).toMatchObject({ calls: 3, failedCalls: 1, componentsNotWritten: [] });
  });

  it("names a component whose calls both fail, exits 1, writes no claims.json, and still records the run (c2, c3)", async () => {
    stubClaude({ group: [grouping], geometry: [{ fail: true }, { fail: true }], entry: [entryClaims] });
    const r = await run();
    expect(r.code).toBe(1);
    expect(r.err.join("\n")).toContain("claims not written for 1 component: Geometry");
    expect(r.err.join("\n")).toContain("claude exited 1");
    expect(existsSync(path.join(dir, "repo", ".glassbox", "claims.json"))).toBe(false);
    const totals = read("map-run.json").claims.totals;
    expect(totals).toMatchObject({ calls: 3, failedCalls: 2, componentsNotWritten: ["geometry"] });
    expect(read("map-run.json").claims.calls.map((c: { component: string; status: string }) => `${c.component}:${c.status}`)).toEqual(["geometry:failed", "geometry:failed", "entry:ok"]);
  });

  it("exits 1 without claims.json when a component's claims stay wrong", async () => {
    const empty = { components: [{ ...geometryClaims.components[0]!, behaviours: [] }] };
    stubClaude({ group: [grouping], geometry: [empty, empty], entry: [entryClaims] });
    const r = await run();
    expect(r.code).toBe(1);
    expect(r.err.join("\n")).toContain("still not valid");
    expect(existsSync(path.join(dir, "repo", ".glassbox", "claims.json"))).toBe(false);
  });

  it("records each call's tokens, cost, time and tool calls, with totals (c3)", async () => {
    stubClaude({ group: [grouping], geometry: [geometryClaims], entry: [entryClaims] });
    expect((await run()).code).toBe(0);
    const { calls, totals } = read("map-run.json").claims;
    expect(calls[0]).toMatchObject({ kind: "claims", component: "geometry", attempt: 1, attempts: 1, status: "ok", durationMs: 1000, costUsd: 0.25, toolCalls: 2, usage: { inputTokens: 10, outputTokens: 20, cacheReadTokens: 5, cacheCreationTokens: 3 } });
    expect(totals).toMatchObject({ calls: 2, durationMs: 2000, costUsd: 0.5, inputTokens: 20, outputTokens: 40, cacheReadTokens: 10, cacheCreationTokens: 6, toolCalls: 4, failedCalls: 0 });
  });

  it("runs the component calls in parallel, never more than --jobs at once (c1)", async () => {
    stubClaude({ group: [grouping], geometry: [geometryClaims], entry: [entryClaims] }, 600);
    expect((await run("--jobs", "2")).code).toBe(0);
    expect(maxAtOnce()).toBe(2); // the grouping call ran alone; the two component calls overlapped
  });

  it("with --jobs 1 the component calls run one at a time (c1)", async () => {
    stubClaude({ group: [grouping], geometry: [geometryClaims], entry: [entryClaims] }, 300);
    expect((await run("--jobs=1")).code).toBe(0);
    expect(maxAtOnce()).toBe(1);
  });

  it("rejects a bad --jobs, and --jobs without --claude", () => {
    for (const args of [["--jobs", "0"], ["--jobs", "x"], ["--jobs"], ["--jobs=2.5"]]) {
      expect(main(["map", path.join(dir, "repo"), "--claude", ...args], () => {}, () => {})).toBe(2);
    }
    expect(main(["map", path.join(dir, "repo"), "--claims", "c.json", "--jobs", "2"], () => {}, () => {})).toBe(2);
  });
});
