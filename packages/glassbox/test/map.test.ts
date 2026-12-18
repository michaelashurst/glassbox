import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { mapSchemaFile, mapText, parseMapText, validateMap, writeMap } from "../src/map/map.ts";
import type { GlassboxMap } from "../src/map/map.ts";
import { parseRef } from "../src/view/code.ts";
import { ufoQueryStrings } from "./fixtures/map/ufo-query-strings.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
// Read with `\n` line ends, whatever the checkout did to them: the writer always writes `\n`.
const expected = readFileSync(path.join(here, "fixtures", "map", "ufo-query-strings.map.yaml"), "utf8").replace(/\r\n/g, "\n");
const copy = (map: GlassboxMap): GlassboxMap => structuredClone(map);
const reversed = <T>(list: T[]): T[] => [...list].reverse();

describe("map.yaml writer", () => {
  const text = mapText(ufoQueryStrings);

  it("writes the map-file.md §3 worked example, keys in §2 order, lists sorted, `# from coverage` marked", () => {
    expect(text).toBe(expected);
  });

  it("writes text that fits map.schema.json", () => {
    expect(validateMap(parse(text))).toEqual([]);
  });

  it("writes the same bytes a second time, to a file and back through its own text", () => {
    const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-map-"));
    try {
      const file = path.join(tmp, "map.yaml");
      writeMap(file, ufoQueryStrings);
      const first = readFileSync(file);
      writeMap(file, parseMapText(first.toString("utf8")));
      expect(readFileSync(file).equals(first)).toBe(true);
      expect(first.toString("utf8")).toBe(text);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("reads `# from coverage` back as the behaviour's fromCoverage", () => {
    const back = parseMapText(text);
    const behaviours = back.components[0]!.behaviours;
    expect(behaviours.filter((b) => b.fromCoverage).map((b) => [b.id, b.fromCoverage])).toEqual([
      ["query-strings/builtin-names-are-plain-keys", ["src/query.ts#parseQuery@0331a7"]],
    ]);
  });

  it("gives the same text whatever order the lists and keys come in", () => {
    const shuffled = copy(ufoQueryStrings);
    shuffled.connections.reverse();
    shuffled.tests.reverse();
    shuffled.gaps.reverse();
    for (const c of shuffled.components) {
      c.code.reverse();
      c.inputs.reverse();
      c.behaviours = reversed(c.behaviours).map(({ status, ...rest }) => ({ status, ...rest, evidence: reversed(rest.evidence) }));
    }
    for (const t of shuffled.tests) t.covers.reverse();
    const { gaps, ...others } = shuffled;
    const keysFirst = { gaps, ...others };
    expect(mapText(keysFirst)).toBe(text);
  });

  it("leaves out a gap's ref when it has none, and refuses to write a map that doesn't fit the schema", () => {
    const map = copy(ufoQueryStrings);
    map.gaps.push({ kind: "open-question", note: "Is the URL object meant to be public?" });
    expect(mapText(map)).toContain("  - kind: open-question\n    note: Is the URL object meant to be public?\n");
    expect(validateMap(parse(mapText(map)))).toEqual([]);

    const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-map-"));
    try {
      const file = path.join(tmp, "map.yaml");
      map.components[0]!.behaviours[0]!.evidence = [];
      expect(() => writeMap(file, map)).toThrow(/evidence must NOT have fewer than 1 items/);
      expect(existsSync(file)).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("map.schema.json", () => {
  const valid = (): Record<string, unknown> => parse(mapText(ufoQueryStrings)) as Record<string, unknown>;

  it("is at the top of the glassbox package, which publishes every file it holds", () => {
    expect(path.basename(fileURLToPath(mapSchemaFile))).toBe("map.schema.json");
    expect(existsSync(mapSchemaFile)).toBe(true);
    const pkg = JSON.parse(readFileSync(path.join(here, "..", "package.json"), "utf8")) as { files?: string[] };
    if (pkg.files) expect(pkg.files).toContain("map.schema.json");
    expect(path.dirname(fileURLToPath(mapSchemaFile))).toBe(path.resolve(here, ".."));
  });

  it("lets only an open question leave out its ref", () => {
    const map = valid();
    map.gaps = [{ kind: "open-question", note: "n" }];
    expect(validateMap(map)).toEqual([]);
    map.gaps = [{ kind: "unverified-behaviour", note: "n" }];
    expect(validateMap(map)).toContain("/gaps/0 must have required property 'ref'");
  });

  it("lets a ref cite a private class member, whose symbol holds a second `#`", () => {
    expect(parseRef("src/a.ts#Foo.#bar@abc123")).toEqual({ path: "src/a.ts", symbol: "Foo.#bar", hash: "abc123" });
    const map = valid() as unknown as GlassboxMap;
    map.components[0]!.behaviours[0]!.evidence = ["src/query.ts#Foo.#bar@abc123"];
    expect(validateMap(map)).toEqual([]);
  });

  it("wants every claim to cite evidence with a hash, and known words for status and kind", () => {
    const map = valid() as unknown as GlassboxMap;
    map.components[0]!.code = [];
    map.components[0]!.behaviours[0]!.evidence = ["src/query.ts#parseQuery"];
    map.components[0]!.behaviours[1]!.status = "done" as never;
    map.connections[0]!.kind = "import" as never;
    map.tests[0]!.status = "ok" as never;
    (map as unknown as Record<string, unknown>).generated = "2026-12-08";
    const problems = validateMap(map);
    expect(problems).toContain("/components/0/code must NOT have fewer than 1 items");
    expect(problems).toContain('/components/0/behaviours/0/evidence/0 must match pattern "^[^#]+#[^@]+@[0-9a-f]{6}$"');
    expect(problems).toContain("/components/0/behaviours/1/status must be equal to one of the allowed values");
    expect(problems).toContain("/connections/0/kind must be equal to one of the allowed values");
    expect(problems).toContain("/tests/0/status must be equal to one of the allowed values");
    expect(problems).toContain("/ must NOT have additional properties");
  });
});
