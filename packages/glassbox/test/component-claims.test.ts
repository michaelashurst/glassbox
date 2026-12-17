// `glassbox map <repo> --claude`, the claims step: a stub `claude` on PATH answers the grouping and then
// one claims call per component; the merged claims.json and the map are checked.
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { crawl, factsText, stableJsonText } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { main } from "../src/main.ts";
import { checkComponentClaims, componentPrompt, mergeClaims } from "../src/map/component-claims.ts";
import type { TestResults } from "../src/tests.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const refsFixture = path.join(here, "fixtures", "refs");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const facts: Facts = { ...crawl(refsFixture), commit: COMMIT, crawler: { name: "glassbox", version: "0.1.0", typescript: "6.0.2" } };
const results: TestResults = { format: 1, commit: COMMIT, runner: { name: "vitest", version: "5.1.2" }, tests: [] };

const grouping = {
  components: [
    { name: "Geometry", description: "Sums and areas.", files: ["src/geometry.ts"], clusters: [] },
    { name: "Entry", description: "The public entry point.", files: ["src/index.ts"], clusters: [] },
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

  function stubClaude(answers: unknown[]): void {
    const script = `#!/usr/bin/env node
const fs = require("fs");
const dir = ${JSON.stringify(dir)};
const answers = ${JSON.stringify(answers)};
const n = fs.existsSync(dir + "/n") ? Number(fs.readFileSync(dir + "/n", "utf8")) : 0;
fs.writeFileSync(dir + "/n", String(n + 1));
fs.writeFileSync(dir + "/args" + n, JSON.stringify(process.argv.slice(2)));
fs.writeFileSync(dir + "/stdin" + n, fs.readFileSync(0, "utf8"));
console.log(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(answers[n]), duration_ms: 1000, duration_api_ms: 800,
  total_cost_usd: 0.25, usage: { input_tokens: 10, output_tokens: 20 }, modelUsage: { "claude-test": {} } }));
`;
    const bin = path.join(dir, "bin", "claude");
    writeFileSync(bin, script);
    chmodSync(bin, 0o755);
  }
  const run = (): { code: number; out: string[]; err: string[] } => {
    const out: string[] = [];
    const err: string[] = [];
    const code = main(["map", path.join(dir, "repo"), "--claude"], (s) => out.push(s), (s) => err.push(s));
    return { code, out, err };
  };
  const read = (name: string): any => JSON.parse(readFileSync(path.join(dir, "repo", ".glassbox", name), "utf8"));

  it("asks once per component, merges the claims, and writes the map (c1, c2, c3)", () => {
    stubClaude([grouping, geometryClaims, entryClaims]);
    const r = run();
    expect(r.err).toEqual([]);
    expect(r.code).toBe(0);
    // One grouping call and one call per component, each with only the glassbox tools.
    expect(readFileSync(path.join(dir, "n"), "utf8")).toBe("3");
    for (const n of [0, 1, 2]) {
      expect(JSON.parse(readFileSync(path.join(dir, `args${n}`), "utf8"))).toEqual(expect.arrayContaining(["--allowedTools", "mcp__glassbox__*"]));
    }
    const first = readFileSync(path.join(dir, "stdin1"), "utf8");
    expect(first).toContain('id "geometry"');
    expect(first).toContain("- src/geometry.ts");
    expect(first).not.toContain("src/index.ts"); // restricted to the one component
    expect(readFileSync(path.join(dir, "stdin2"), "utf8")).toContain("- src/index.ts");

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

  it("logs a citation that does not resolve instead of failing (c3)", () => {
    const bad = { components: [{ ...geometryClaims.components[0]!, behaviours: [{ text: "Ghost.", status: "unverified", tests: [], code: ["src/geometry.ts#nope", "src/geometry.ts#add"] }] }] };
    stubClaude([grouping, bad, entryClaims]);
    expect(run().code).toBe(0);
    const log = read("map-log.json");
    expect(log.entries.some((e: { rule: number; action: string; ref?: string }) => e.rule === 1 && e.action === "dropped" && e.ref === "src/geometry.ts#nope")).toBe(true);
  });

  it("retries a component once with the problems, and writes nothing when still wrong", () => {
    const empty = { components: [{ ...geometryClaims.components[0]!, behaviours: [] }] };
    stubClaude([grouping, empty, geometryClaims, entryClaims]);
    expect(run().code).toBe(0);
    expect(readFileSync(path.join(dir, "stdin2"), "utf8")).toContain("- the component has no behaviours");
    expect(read("map-run.json").claims.totals.calls).toBe(3);
  });

  it("exits 1 without claims.json when a component's claims stay wrong", () => {
    const empty = { components: [{ ...geometryClaims.components[0]!, behaviours: [] }] };
    stubClaude([grouping, empty, empty]);
    const r = run();
    expect(r.code).toBe(1);
    expect(r.err.join("\n")).toContain("still not valid");
    expect(existsSync(path.join(dir, "repo", ".glassbox", "claims.json"))).toBe(false);
  });
});
