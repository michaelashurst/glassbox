// `glassbox tools`: spawns the real command on the calls fixture and talks to it with the MCP SDK's
// stdio client; each tool's answer is compared with the direct query call.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import { main } from "../src/main.ts";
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
    expect(tools.map((t) => t.name)).toEqual(["list_clusters", "list_entry_points", "cluster", "get_declaration", "callers", "callees", "tests_for", "code"]);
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
    const refs = direct.facts.declarations.filter((d) => d.kind !== "class").map((d) => d.ref);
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
});
