import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../src/main.ts";
import { checkGrouping, groupPrompt } from "../src/map/group.ts";

const modules = [{ file: "src/a.ts" }, { file: "src/b.ts" }, { file: "src/gen/x.ts", generated: true }] as never;
const clusters = [
  { id: "cluster:a", files: ["src/a.ts"] },
  { id: "cluster:b", files: ["src/b.ts"] },
] as never;
const facts = { modules, clusters };

const good = {
  components: [
    { name: "Core", description: "Does the core.", files: ["src/a.ts", "src/b.ts"], clusters: ["cluster:a", "cluster:b"] },
    { name: "Generated", description: "Generated client.", files: ["src/gen/x.ts"], clusters: [] },
  ],
  decisions: [{ kind: "merged", clusters: ["cluster:a", "cluster:b"], components: ["Core"], reason: "one capability" }],
};

describe("checkGrouping", () => {
  it("accepts a grouping with every file once, and marks generated components (c3)", () => {
    const r = checkGrouping(JSON.stringify(good), facts);
    expect(r.problems).toEqual([]);
    expect(r.file!.components.map((c) => c.generated)).toEqual([false, true]);
    expect(r.file!.decisions[0]!.reason).toBe("one capability"); // c2
  });
  it("reads an answer wrapped in a code fence", () => {
    expect(checkGrouping("```json\n" + JSON.stringify(good) + "\n```", facts).problems).toEqual([]);
  });
  it("lists a file in no component, in two, unknown, and generated mixed in (c3)", () => {
    const bad = {
      components: [
        { name: "A", description: "a", files: ["src/a.ts", "src/gen/x.ts", "nope.ts"] },
        { name: "B", description: "b", files: ["src/a.ts"] },
      ],
    };
    const p = checkGrouping(JSON.stringify(bad), facts).problems.join("\n");
    expect(p).toContain('"src/b.ts" is in no component');
    expect(p).toContain('"src/a.ts" is in both "A" and "B"');
    expect(p).toContain('"nope.ts" (in "A") is not a source file');
    expect(p).toContain('"A" mixes generated');
  });
  it("needs a reason for a merge or split", () => {
    const bad = { ...good, decisions: [{ kind: "split", clusters: ["cluster:a"], components: [], reason: "" }] };
    expect(checkGrouping(JSON.stringify(bad), facts).problems.join()).toContain("decisions/0");
  });
  it("needs a merged decision for a component of several clusters (c2)", () => {
    const bad = { ...good, decisions: [] };
    expect(checkGrouping(JSON.stringify(bad), facts).problems.join()).toContain('merges 2 clusters but no "merged" decision');
  });
  it("needs a split decision for a cluster spread over components (c2)", () => {
    const g = {
      components: [
        { name: "A", description: "a", files: ["src/a.ts"], clusters: ["cluster:a"] },
        { name: "B", description: "b", files: ["src/b.ts", "src/gen/x.ts"], clusters: ["cluster:a"] },
      ],
    };
    expect(checkGrouping(JSON.stringify(g), facts).problems.join()).toContain('cluster "cluster:a" is split');
    const ok = { ...g, decisions: [{ kind: "split", clusters: ["cluster:a"], components: ["A", "B"], reason: "two jobs" }] };
    expect(checkGrouping(JSON.stringify(ok), facts).problems.join()).not.toContain("is split");
  });
  it("rejects a cluster id that is not in the crawl", () => {
    const bad = { ...good, components: [{ ...good.components[0]!, clusters: ["cluster:zzz"] }, good.components[1]!] };
    expect(checkGrouping(JSON.stringify(bad), facts).problems.join()).toContain('"cluster:zzz", which is not a cluster');
  });
  it("rejects text that is not JSON", () => {
    expect(checkGrouping("sorry", facts).problems).toHaveLength(1);
  });
});

describe("prompt", () => {
  it("holds the repo name and instruction, and the problems on a retry (c1)", () => {
    expect(groupPrompt("o/r")).toContain('"o/r"');
    expect(groupPrompt("o/r", ["x is in no component"])).toContain("- x is in no component");
    expect(groupPrompt("o/r", [], ["src/index.ts"])).toContain("- src/index.ts");
  });
});

describe("glassbox map --claude with a fake claude on PATH", () => {
  let dir: string;
  let oldPath: string | undefined;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "gb-group-"));
    oldPath = process.env.PATH;
    mkdirSync(path.join(dir, "repo", ".glassbox"), { recursive: true });
    mkdirSync(path.join(dir, "bin"));
    writeFileSync(path.join(dir, "repo", ".glassbox", "facts.json"), JSON.stringify({ commit: "abc", modules, clusters }));
    process.env.PATH = `${path.join(dir, "bin")}${path.delimiter}${oldPath}`;
  });
  afterEach(() => {
    process.env.PATH = oldPath;
    rmSync(dir, { recursive: true, force: true });
  });

  /** A `claude` that gives `answers` in turn, and logs its stdin and arguments. */
  function fakeClaude(answers: unknown[]): void {
    const script = `#!/usr/bin/env node
const fs = require("fs");
const dir = ${JSON.stringify(dir)};
const answers = ${JSON.stringify(answers)};
const n = fs.existsSync(dir + "/n") ? Number(fs.readFileSync(dir + "/n", "utf8")) : 0;
fs.writeFileSync(dir + "/n", String(n + 1));
fs.writeFileSync(dir + "/args" + n, JSON.stringify(process.argv.slice(2)));
fs.writeFileSync(dir + "/stdin" + n, fs.readFileSync(0, "utf8"));
console.log(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(answers[n]), duration_ms: 1000, duration_api_ms: 800,
  total_cost_usd: 0.25, usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 5, cache_creation_input_tokens: 1 }, modelUsage: { "claude-test": {} } }));
`;
    const bin = path.join(dir, "bin", "claude");
    writeFileSync(bin, script);
    chmodSync(bin, 0o755);
  }
  const run = (): { code: number; out: string[]; err: string[] } => {
    const out: string[] = [];
    const err: string[] = [];
    const code = main(["map", path.join(dir, "repo"), "--claude", "--group-only"], (s) => out.push(s), (s) => err.push(s));
    return { code, out, err };
  };
  const read = (name: string): any => JSON.parse(readFileSync(path.join(dir, "repo", ".glassbox", name), "utf8"));

  it("writes components.json and map-run.json (c1, c5)", () => {
    fakeClaude([good]);
    const r = run();
    expect(r.err).toEqual([]);
    expect(r.code).toBe(0);
    expect(read("components.json").components).toHaveLength(2);
    const mr = read("map-run.json");
    expect(mr.totals).toMatchObject({ calls: 1, durationMs: 1000, costUsd: 0.25, inputTokens: 10, outputTokens: 20 });
    expect(mr.model).toBe("claude-test");
    const args = JSON.parse(readFileSync(path.join(dir, "args0"), "utf8")) as string[];
    expect(args).toEqual(expect.arrayContaining(["-p", "--output-format", "json", "--mcp-config", "--strict-mcp-config", "--allowedTools", "mcp__glassbox__*"]));
    expect(args[args.indexOf("--tools") + 1]).toBe(""); // every built-in tool is off
    const stdin = readFileSync(path.join(dir, "stdin0"), "utf8");
    expect(stdin).not.toContain("src/a.ts"); // clustered files are found through the tools
    expect(stdin).toContain("- src/gen/x.ts"); // a file in no cluster is named in the prompt
  });

  it("retries once with the problems listed, and adds up both calls", () => {
    fakeClaude([{ components: [{ name: "A", description: "a", files: ["src/a.ts"] }] }, good]);
    const r = run();
    expect(r.code).toBe(0);
    expect(readFileSync(path.join(dir, "stdin1"), "utf8")).toContain('"src/b.ts" is in no component');
    const mr = read("map-run.json");
    expect(mr.totals).toMatchObject({ calls: 2, costUsd: 0.5, durationMs: 2000 });
    expect(mr.calls[0].problems.length).toBeGreaterThan(0);
  });

  it("writes nothing and exits 1 when the retry is still wrong", () => {
    const bad = { components: [{ name: "A", description: "a", files: ["src/a.ts"] }] };
    fakeClaude([bad, bad]);
    const r = run();
    expect(r.code).toBe(1);
    expect(r.err.join("\n")).toContain("still not valid");
    expect(existsSync(path.join(dir, "repo", ".glassbox", "components.json"))).toBe(false);
  });

  it("exits 2 without a crawl", () => {
    rmSync(path.join(dir, "repo", ".glassbox", "facts.json"));
    expect(run().code).toBe(2);
  });
});
