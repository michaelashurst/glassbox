// `glassbox tools`: spawns the real command on the calls fixture and talks to it with the MCP SDK's
// stdio client; each tool's answer is compared with the direct query call.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import { main } from "../src/main.ts";
import { writeMap } from "../src/map/map.ts";
import type { GlassboxMap } from "../src/map/map.ts";
import { callTool } from "../src/tools/server.ts";
import { openCrawl } from "../src/query/index.ts";
import type { Crawl } from "../src/query/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, "..", "src", "cli.ts");

describe("glassbox tools", () => {
  let tmp: string;
  let repo: string;
  let direct: Crawl;
  let client: Client;
  const ask = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const content = r.content as { type: string; text: string }[];
    return { isError: r.isError === true, value: JSON.parse(content[0]!.text) as unknown };
  };

  beforeAll(async () => {
    tmp = mkdtempSync(path.join(tmpdir(), "glassbox-tools-"));
    repo = path.join(tmp, "calls");
    cpSync(path.join(here, "fixtures", "calls"), repo, { recursive: true });
    mkdirSync(path.join(repo, ".glassbox"));
    writeFileSync(path.join(repo, ".glassbox", "facts.json"), JSON.stringify(crawl(repo)));
    direct = openCrawl(repo);
    client = new Client({ name: "test", version: "0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "tools", repo], stderr: "pipe" }));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    rmSync(tmp, { recursive: true, force: true });
  });

  it("offers each query as a tool with a description and an input schema (proves c1)", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["list_clusters", "list_entry_points", "cluster", "list_components", "component", "tests_covering", "list_gaps", "get_declaration", "callers", "callees", "tests_for", "code"]);
    for (const t of tools) {
      expect(t.description?.length).toBeGreaterThan(10);
      expect(t.inputSchema.type).toBe("object");
    }
  });

  it("gives the same answers as calling the queries directly (proves c2)", async () => {
    const clusters = direct.list_clusters();
    expect((await ask("list_clusters")).value).toEqual(clusters);
    expect((await ask("list_entry_points")).value).toEqual(direct.list_entry_points());
    expect((await ask("cluster", { id: clusters[0]!.id })).value).toEqual(direct.cluster(clusters[0]!.id));
    const refs = direct.facts.declarations.map((d) => d.ref);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect((await ask("get_declaration", { ref })).value).toEqual(direct.get_declaration(ref));
      expect((await ask("callers", { ref })).value).toEqual(direct.callers(ref));
      expect((await ask("callees", { ref })).value).toEqual(direct.callees(ref));
      expect((await ask("tests_for", { ref })).value).toEqual(direct.tests_for(ref));
      expect((await ask("code", { ref })).value).toEqual(direct.code(ref));
    }
    expect((await ask("code", { ref: refs[0], max_lines: 1 })).value).toEqual(direct.code(refs[0]!, 1));
  });

  it("answers an unknown tool, a bad ref and bad arguments with an error result, and keeps running (proves c3)", async () => {
    const unknownTool = await ask("nope");
    expect(unknownTool.isError).toBe(true);
    expect(JSON.stringify(unknownTool.value)).toContain('unknown tool \\"nope\\"');

    const badRef = await ask("get_declaration", { ref: "src/nowhere.ts#x@000000" });
    expect(badRef.isError).toBe(true);
    expect(badRef.value).toEqual(direct.get_declaration("src/nowhere.ts#x@000000"));
    expect((await ask("cluster", { id: "no-such-cluster" })).isError).toBe(true);

    expect((await ask("callers", {})).isError).toBe(true);
    expect((await ask("callers", { ref: 5 })).isError).toBe(true);
    expect((await ask("code", { ref: "a", max_lines: "x" })).isError).toBe(true);

    // Still serving.
    expect((await ask("list_clusters")).value).toEqual(direct.list_clusters());
  });

  it("exits 2 with a message for bad usage, a missing folder or a repo not crawled", () => {
    const errs: string[] = [];
    const err = (s: string) => errs.push(s);
    expect(main(["tools"], () => {}, err)).toBe(2);
    expect(main(["tools", path.join(tmp, "missing")], () => {}, err)).toBe(2);
    expect(main(["tools", tmp], () => {}, err)).toBe(2);
    expect(errs.join("\n")).toContain("run glassbox crawl first");
  });

  describe("map tools", () => {
    const mapAt = (commit: string): GlassboxMap => ({
      glassbox: 1,
      repo: "calls",
      commit,
      generator: { crawler: "test", model: "test", prompt: "test" },
      components: [
        {
          id: "points",
          name: "Points",
          summary: "Makes points.",
          code: ["src/point.ts#*@000000"],
          inputs: [],
          outputs: [],
          behaviours: [
            { id: "points/default-y", text: "y defaults to 0", evidence: ["src/point.ts#*@000000", "src/nowhere.ts#x@000000"], verified_by: ["t.test.ts::a › b"], status: "verified" },
            { id: "points/other", text: "another", evidence: ["src/point.ts#*@000000"], verified_by: [], status: "unverified" },
          ],
        },
        { id: "empty", name: "Empty", summary: "Nothing.", code: ["src/point.ts#*@000000"], inputs: [], outputs: [], behaviours: [] },
      ],
      connections: [],
      tests: [],
      unassigned: [],
      gaps: [],
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type Any = any;
    const call = (dir: string, name: string, args: Record<string, unknown> = {}) => {
      const r = callTool({ crawl: direct, repo: dir }, name, args);
      return { isError: r.isError === true, value: JSON.parse((r.content[0] as { text: string }).text) as Any };
    };
    const copyWithMap = (name: string, text?: string) => {
      const dir = path.join(tmp, name);
      cpSync(repo, dir, { recursive: true });
      if (text !== undefined) writeFileSync(path.join(dir, ".glassbox", "map.yaml"), text);
      return dir;
    };

    it("lists each component with its behaviour count (proves c1)", () => {
      const dir = copyWithMap("list");
      writeMap(path.join(dir, ".glassbox", "map.yaml"), mapAt("abc1234"));
      const r = call(dir, "list_components");
      expect(r.isError).toBe(false);
      expect(r.value.components).toEqual([
        { id: "empty", name: "Empty", summary: "Nothing.", behaviours: 0 },
        { id: "points", name: "Points", summary: "Makes points.", behaviours: 2 },
      ]);
    });

    it("gives one component by id or name with behaviours, tests and cited lines (proves c2)", () => {
      const dir = copyWithMap("one");
      writeMap(path.join(dir, ".glassbox", "map.yaml"), mapAt("abc1234"));
      const byId = call(dir, "component", { id: "points" });
      expect(call(dir, "component", { id: "Points" }).value).toEqual(byId.value);
      const b = byId.value.component.behaviours.find((x: { id: string }) => x.id === "points/default-y");
      expect(b.status).toBe("verified");
      expect(b.verified_by).toEqual(["t.test.ts::a › b"]);
      // The map file sorts a behaviour's evidence: nowhere.ts comes first.
      expect(b.evidence[0]).toEqual({ ref: "src/nowhere.ts#x@000000", path: "src/nowhere.ts", gone: true });
      expect(b.evidence[1]).toMatchObject({ ref: "src/point.ts#*@000000", path: "src/point.ts", start: 1 });
      expect(b.evidence[1].end).toBeGreaterThan(1);
      expect(b.evidence[1].text).toBeUndefined();
      const unknown = call(dir, "component", { id: "nope" });
      expect(unknown.isError).toBe(true);
      expect(unknown.value.error).toContain("empty, points");
    });

    it("says which commit the map is from and warns when it is not the checked-out one (proves c3)", () => {
      const dir = copyWithMap("git");
      const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, stdio: "ignore" });
      git("init");
      git("add", "-A");
      git("commit", "-m", "x", "--no-gpg-sign");
      const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
      writeMap(path.join(dir, ".glassbox", "map.yaml"), mapAt("abc1234"));
      for (const r of [call(dir, "list_components"), call(dir, "component", { id: "points" }), call(dir, "component", { id: "nope" })]) {
        expect(r.value.map).toEqual({
          commit: "abc1234",
          head,
          stale: true,
          warning: `The map is from commit abc1234; the repo is at ${head.slice(0, 7)}. Rebuild with glassbox map.`,
        });
      }
      writeMap(path.join(dir, ".glassbox", "map.yaml"), mapAt(head));
      expect(call(dir, "list_components").value.map).toEqual({ commit: head, head, stale: false });
      // No git: head is null and there is no warning.
      const plain = copyWithMap("plain");
      writeMap(path.join(plain, ".glassbox", "map.yaml"), mapAt("abc1234"));
      expect(call(plain, "list_components").value.map).toEqual({ commit: "abc1234", head: null, stale: false });
    });

    it("says why there is no usable map and how to build it, while the code tools still answer (proves c4)", () => {
      const none = call(copyWithMap("none"), "list_components");
      expect(none.isError).toBe(true);
      expect(none.value.error).toContain("glassbox map");
      const broken = call(copyWithMap("broken", "glassbox: [unclosed"), "component", { id: "x" });
      expect(broken.isError).toBe(true);
      expect(broken.value.error).toContain("can't be read");
      expect(broken.value.error).toContain("glassbox map");
      const bad = call(copyWithMap("badshape", "glassbox: 2\n"), "list_components");
      expect(bad.isError).toBe(true);
      expect(bad.value.error).toContain("glassbox map");
      expect(call(copyWithMap("code"), "list_clusters").value).toEqual(direct.list_clusters());
    });

    const withTestsAndGaps = (commit: string): GlassboxMap => ({
      ...mapAt(commit),
      tests: [
        { id: "t.test.ts::a › b", file: "t.test.ts", name: "a › b", status: "passed", verifies: ["points/default-y"], covers: ["src/point.ts#make@aaaaaa"] },
        { id: "t.test.ts::c", file: "t.test.ts", name: "c", status: "failed", verifies: [], covers: ["src/point.ts#make@aaaaaa"], coverage: "per-class" },
      ],
      gaps: [
        { kind: "unverified-behaviour", ref: "points/other", note: "no test" },
        { kind: "open-question", note: "why?" },
      ],
    });

    it("lists the tests covering a function by full ref, path#symbol or name, with a weaker-link note for per-class (proves c1, c2)", () => {
      const dir = copyWithMap("covering");
      writeMap(path.join(dir, ".glassbox", "map.yaml"), withTestsAndGaps("abc1234"));
      const full = call(dir, "tests_covering", { symbol: "src/point.ts#make@aaaaaa" });
      expect(full.isError).toBe(false);
      expect(full.value.tests).toHaveLength(2);
      const first = full.value.tests.find((t: { id: string }) => t.id === "t.test.ts::a › b");
      expect(first).toMatchObject({ file: "t.test.ts", name: "a › b", status: "passed", verifies: ["points/default-y"], coverage: null });
      expect(first.note).toBeUndefined();
      const weak = full.value.tests.find((t: { id: string }) => t.id === "t.test.ts::c");
      expect(weak.coverage).toBe("per-class");
      expect(weak.note).toContain("weaker");
      expect(call(dir, "tests_covering", { symbol: "src/point.ts#make@bbbbbb" }).value.tests).toHaveLength(2);
      expect(call(dir, "tests_covering", { symbol: "src/point.ts#make" }).value.tests).toHaveLength(2);
      expect(call(dir, "tests_covering", { symbol: "make" }).value.tests).toHaveLength(2);
      expect(call(dir, "tests_covering", { symbol: "src/other.ts#make" }).value.tests).toHaveLength(0);
    });

    it("answers an empty list with a note when no test covers the function", () => {
      const dir = copyWithMap("covering-none");
      writeMap(path.join(dir, ".glassbox", "map.yaml"), withTestsAndGaps("abc1234"));
      const r = call(dir, "tests_covering", { symbol: "nothing" });
      expect(r.isError).toBe(false);
      expect(r.value.tests).toEqual([]);
      expect(r.value.note).toContain("nothing");
    });

    it("lists the gaps, optionally of one kind, and rejects an unknown kind (proves c3)", () => {
      const dir = copyWithMap("gaps");
      writeMap(path.join(dir, ".glassbox", "map.yaml"), withTestsAndGaps("abc1234"));
      const all = call(dir, "list_gaps");
      expect(all.value.gaps).toHaveLength(2);
      expect(all.value.gaps).toContainEqual({ kind: "unverified-behaviour", ref: "points/other", note: "no test" });
      expect(call(dir, "list_gaps", { kind: "open-question" }).value.gaps).toEqual([{ kind: "open-question", ref: null, note: "why?" }]);
      expect(call(dir, "list_gaps", { kind: "stale-evidence" }).value.gaps).toEqual([]);
      const bad = call(dir, "list_gaps", { kind: "nope" });
      expect(bad.isError).toBe(true);
      expect(bad.value.error).toContain("open-question");
    });

    it("gives the map's commit and a stale warning with both new tools (proves c4)", () => {
      const dir = copyWithMap("new-git");
      const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, stdio: "ignore" });
      git("init");
      git("add", "-A");
      git("commit", "-m", "x", "--no-gpg-sign");
      writeMap(path.join(dir, ".glassbox", "map.yaml"), withTestsAndGaps("abc1234"));
      for (const r of [call(dir, "tests_covering", { symbol: "make" }), call(dir, "list_gaps")]) {
        expect(r.value.map.commit).toBe("abc1234");
        expect(r.value.map.stale).toBe(true);
        expect(r.value.map.warning).toContain("Rebuild with glassbox map");
      }
    });

    it("serves the map tools over stdio, reading the map on each call", async () => {
      expect((await ask("list_components")).isError).toBe(true);
      writeMap(path.join(repo, ".glassbox", "map.yaml"), mapAt("abc1234"));
      const r = await ask("list_components");
      expect(r.isError).toBe(false);
      expect((r.value as { components: unknown[] }).components).toHaveLength(2);
    });
  });
});
