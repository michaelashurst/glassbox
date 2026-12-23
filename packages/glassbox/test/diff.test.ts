import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { diffMaps } from "../src/diff/diff.ts";
import { formatDiff, oneLine } from "../src/diff/format.ts";
import { main } from "../src/main.ts";
import { parseMapText, validateMap } from "../src/map/map.ts";
import type { GlassboxMap } from "../src/map/map.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const oldFile = path.join(here, "fixtures", "diff", "old.yaml");
const newFile = path.join(here, "fixtures", "diff", "new.yaml");
const load = (f: string): GlassboxMap => parseMapText(readFileSync(f, "utf8"));
const oldMap = load(oldFile);
const newMap = load(newFile);

const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-diff-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function run(args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = main(args, (s) => out.push(s), (s) => err.push(s));
  return { code, out, err };
}

describe("fixtures", () => {
  it("fit map.schema.json", () => {
    expect(validateMap(oldMap)).toEqual([]);
    expect(validateMap(newMap)).toEqual([]);
  });
});

describe("diffMaps", () => {
  const d = diffMaps(oldMap, newMap);

  it("counts changed and unchanged components and keeps both commits (c1)", () => {
    expect(d.oldCommit).toBe(oldMap.commit);
    expect(d.newCommit).toBe(newMap.commit);
    expect(d.added.length + d.removed.length + d.changed.length).toBe(4);
    expect(d.unchanged).toBe(1);
  });

  it("finds an added and a removed component by id (c2)", () => {
    expect(d.added).toEqual([{ id: "auth", name: "Sign-in" }]);
    expect(d.removed).toEqual([{ id: "cache", name: "Cache" }]);
  });

  it("finds a renamed and re-summarised component (c3)", () => {
    const c = d.changed.find((x) => x.id === "urls")!;
    expect(c.nameChange).toEqual({ from: "URL helpers", to: "URL tools" });
    expect(c.summaryChange).toEqual({ from: "Joins and cleans URLs.", to: "Joins, cleans and compares URLs." });
    expect(c.behaviours).toEqual([]);
  });

  it("finds behaviours added, removed, reworded and with a new status (c4)", () => {
    const c = d.changed.find((x) => x.id === "query")!;
    expect(c.nameChange).toBeUndefined();
    expect(c.behaviours.map((b) => [b.id, b.kind])).toEqual([
      ["query/drops-special-keys", "changed"],
      ["query/reads-a-url-query", "changed"],
      ["query/reads-semicolons", "added"],
      ["query/writes-a-query", "removed"],
    ]);
    expect(c.behaviours[0]).toMatchObject({ statusFrom: "unverified", statusTo: "verified" });
    expect(c.behaviours[0]!.textFrom).toBeUndefined();
    expect(c.behaviours[1]).toMatchObject({ textFrom: "Reads the query of a URL.", text: "Reads the query of a full URL as a decoded object." });
    expect(c.behaviours[1]!.statusFrom).toBeUndefined();
  });

  it("is empty for a map against itself, ignoring generator and commit (c5)", () => {
    const other = structuredClone(oldMap);
    other.commit = "3333333ccccccccc";
    other.generator.model = "something-else";
    other.gaps = [{ kind: "open-question", note: "x" }];
    const same = diffMaps(oldMap, other);
    expect([same.added, same.removed, same.changed]).toEqual([[], [], []]);
    expect(same.unchanged).toBe(oldMap.components.length);
  });

  it("matches by id, not by text or order", () => {
    const shuffled = structuredClone(oldMap);
    shuffled.components.reverse();
    expect(diffMaps(oldMap, shuffled).changed).toEqual([]);
  });
});

describe("formatDiff", () => {
  const lines = formatDiff(diffMaps(oldMap, newMap));

  it("starts with both commits and the counts (c1)", () => {
    expect(lines[0]).toBe("glassbox diff  1111111 → 2222222   4 components changed · 1 unchanged");
  });

  it("marks added + and removed − by name (c2)", () => {
    expect(lines).toContain("+ Sign-in   (auth)");
    expect(lines).toContain("− Cache   (cache)");
  });

  it("shows old and new wording of a changed component (c3)", () => {
    expect(lines).toContain("  ~ name  URL helpers → URL tools");
    expect(lines).toContain("  ~ summary  Joins and cleans URLs. → Joins, cleans and compares URLs.");
  });

  it("shows behaviour changes under the component (c4)", () => {
    const at = lines.indexOf("Query strings");
    expect(lines.slice(at + 1, at + 5)).toEqual([
      "  ~ behaviour  Drops the special keys __proto__ and constructor.   unverified → verified",
      "  ~ behaviour  Reads the query of a URL. → Reads the query of a full URL as a decoded object.",
      "  + behaviour  Reads ; as a separator as well as &.   unverified",
      "  − behaviour  Writes an object as a query string.   unverified",
    ]);
  });

  it("is the same text every time", () => {
    expect(formatDiff(diffMaps(oldMap, newMap))).toEqual(lines);
  });

  it("says No changes when alike (c5)", () => {
    expect(formatDiff(diffMaps(oldMap, oldMap))).toEqual(["No changes"]);
  });

  it("cuts long behaviour text to one line", () => {
    expect(oneLine("a\nb")).toBe("a b");
    const cut = oneLine("word ".repeat(40));
    expect(cut.length).toBeLessThanOrEqual(80);
    expect(cut.endsWith("…")).toBe(true);
  });
});

describe("glassbox diff", () => {
  it("prints No changes and exits 0 for identical maps (c5)", () => {
    expect(run(["diff", oldFile, oldFile])).toEqual({ code: 0, out: ["No changes"], err: [] });
  });

  it("prints the diff and exits 1 when the maps differ (c1, c5)", () => {
    const r = run(["diff", oldFile, newFile]);
    expect(r.code).toBe(1);
    expect(r.out[0]).toContain("1111111 → 2222222");
    expect(r.err).toEqual([]);
  });

  it("takes a folder as <folder>/.glassbox/map.yaml", () => {
    const dir = path.join(tmp, "repo");
    mkdirSync(path.join(dir, ".glassbox"), { recursive: true });
    writeFileSync(path.join(dir, ".glassbox", "map.yaml"), readFileSync(oldFile));
    expect(run(["diff", dir, oldFile]).code).toBe(0);
    expect(run(["diff", dir, newFile]).code).toBe(1);
  });

  it("names a missing file on one line and exits 2 (c6)", () => {
    const r = run(["diff", oldFile, path.join(tmp, "nope.yaml")]);
    expect(r.code).toBe(2);
    expect(r.out).toEqual([]);
    expect(r.err).toHaveLength(1);
    expect(r.err[0]).toMatch(/^glassbox: .*nope\.yaml: /);
  });

  it("names a map that does not parse or fit the schema on one line and exits 2 (c6)", () => {
    const broken = path.join(tmp, "broken.yaml");
    writeFileSync(broken, "glassbox: [\n  nope");
    const bad = path.join(tmp, "bad.yaml");
    writeFileSync(bad, "glassbox: 1\nrepo: x\n");
    for (const f of [broken, bad]) {
      const r = run(["diff", f, newFile]);
      expect(r.code).toBe(2);
      expect(r.err).toHaveLength(1);
      expect(r.err[0]).toContain(`${f}: `);
      expect(r.err[0]).not.toContain("\n");
    }
  });

  it("exits 2 with the usage for the wrong arguments", () => {
    expect(run(["diff", oldFile]).code).toBe(2);
    expect(run(["diff", oldFile, newFile, "extra"]).code).toBe(2);
  });

  it("is in --help with an example (c7)", () => {
    const r = run(["--help"]);
    expect(r.out.join("\n")).toMatch(/glassbox diff <old> <new>[\s\S]*For example:\s+glassbox diff /);
  });
});
