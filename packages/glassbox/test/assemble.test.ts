import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import type { TestResult, TestStatus } from "../src/tests.ts";
import { assembleMap, OwnershipError, writeAssembledMap } from "../src/map/assemble.ts";
import type { MapHeader } from "../src/map/assemble.ts";
import { parseClaims, resolveClaims } from "../src/map/claims.ts";
import { parseMapText, validateMap } from "../src/map/map.ts";
import type { GapKind } from "../src/map/map.ts";
import { holdTestsToCoverage } from "../src/map/verify.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
// The refs fixture has two source files, src/geometry.ts and src/index.ts; the test results are made up for it.
const facts: Facts = crawl(path.join(here, "fixtures", "refs"));

const ref = (key: string): string => {
  const found = facts.declarations.find((d) => d.key === key)?.ref ?? facts.modules.find((m) => `${m.file}#*` === key)?.ref;
  if (!found) throw new Error(`no ref for ${key}`);
  return found;
};

const FILE = "test/geometry.test.ts";
const test = (name: string, status: TestStatus, covers: string[]): TestResult => ({
  id: `${FILE}::${name}`,
  file: FILE,
  name,
  status,
  covers: covers.map((k) => ref(`src/geometry.ts#${k}`)).sort(),
});

const results = {
  tests: [
    test("add › 1 + 2", "passed", ["add"]),
    test("area › squares", "passed", ["area"]),
    test("box › size", "passed", ["Box.size", "area"]),
    test("double › twice", "passed", ["add", "double"]),
    test("snapshot › geometry", "passed", ["add"]),
    test("later", "skipped", []),
  ],
};

const header: MapHeader = { repo: "fixture", commit: "f06c800", generator: { crawler: "glassbox test", model: "test", prompt: "test" } };
const id = (name: string): string => `${FILE}::${name}`;
const one = (t: string) => ({ file: FILE, test: t });

const geometry = (extra: Record<string, unknown> = {}) => ({
  id: "geometry",
  name: "Geometry",
  purpose: "Works out sums and areas.",
  files: [],
  symbols: ["src/geometry.ts#add", "src/geometry.ts#area@000000", "src/geometry.ts#double", "src/geometry.ts#Box"],
  behaviours: [
    { id: "adds", text: "Adds two numbers.", status: "verified", tests: [one("add › 1 + 2")], code: ["src/geometry.ts#add"] },
    { id: "areas", text: "Multiplies width by height.", status: "verified", tests: [one("area › squares"), one("box › size")], code: ["src/geometry.ts#area"] },
    { id: "doubles", text: "Doubles a number.", status: "unverified", tests: [], code: ["src/geometry.ts#double"] },
  ],
  ...extra,
});

const verify = (data: unknown) => holdTestsToCoverage(resolveClaims(parseClaims(data), facts), results);

const claims = {
  components: [geometry()],
  unassigned: [
    { file: "src/geometry.ts", why: "Claude also called it unassigned." },
    { file: "test/helpers.ts", why: "A test helper." },
  ],
  unlinkedTests: [{ file: FILE, group: "snapshot" }],
  gaps: ["Is the setter for a box's size tested anywhere?"],
};
const { map, log } = assembleMap(verify(claims), facts, results, header);
const gapsOf = (kind: GapKind) => map.gaps.filter((g) => g.kind === kind);

describe("the tests list", () => {
  it("holds every test with its status, covers and the behaviours it verifies", () => {
    expect(map.tests.map((t) => t.id)).toEqual(results.tests.map((t) => t.id));
    expect(map.tests.find((t) => t.id === id("area › squares"))).toEqual({
      id: id("area › squares"),
      file: FILE,
      name: "area › squares",
      status: "passed",
      verifies: ["geometry/areas"],
      covers: [ref("src/geometry.ts#area")],
    });
    expect(map.tests.find((t) => t.id === id("box › size"))!.verifies).toEqual(["geometry/areas"]);
    expect(map.tests.find((t) => t.id === id("later"))).toMatchObject({ status: "skipped", verifies: [], covers: [] });
  });
});

describe("tests whose coverage is per class", () => {
  it("keeps the marker on the map's test, and the map still fits the schema (proves c3)", () => {
    const weak = { tests: results.tests.map((t) => (t.name === "area › squares" ? { ...t, coverage: "per-class" as const } : t)) };
    const out = assembleMap(verify(claims), facts, weak, header).map;
    expect(out.tests.find((t) => t.id === id("area › squares"))!.coverage).toBe("per-class");
    expect(out.tests.filter((t) => t.coverage !== undefined)).toHaveLength(1);
    expect(validateMap(JSON.parse(JSON.stringify(out, (k, v) => (k === "fromCoverage" ? undefined : v))))).toEqual([]);
  });
});

describe("gaps", () => {
  it("has an unverified-behaviour gap for each behaviour no test verifies", () => {
    expect(gapsOf("unverified-behaviour")).toEqual([{ kind: "unverified-behaviour", ref: "geometry/doubles", note: "No test verifies this behaviour: it is read from the code only." }]);
  });

  it("has a test-verifies-nothing-stated gap for each test that verifies no behaviour, saying when the claims listed it", () => {
    expect(gapsOf("test-verifies-nothing-stated")).toEqual([
      { kind: "test-verifies-nothing-stated", ref: id("double › twice"), note: "No behaviour in the map is verified by this test." },
      { kind: "test-verifies-nothing-stated", ref: id("snapshot › geometry"), note: "The claims list this test as checking no behaviour the map states." },
      { kind: "test-verifies-nothing-stated", ref: id("later"), note: "No behaviour in the map is verified by this test." },
    ]);
  });

  it("has an uncovered-code gap for each declaration no test ran", () => {
    const ran = new Set(results.tests.flatMap((t) => t.covers));
    const expected = facts.declarations.filter((d) => !ran.has(d.ref)).map((d) => d.ref);
    expect(expected).toContain(ref("src/geometry.ts#pick"));
    expect(expected).toContain(ref("src/geometry.ts#Box.constructor"));
    expect(gapsOf("uncovered-code")).toEqual(expected.map((r) => ({ kind: "uncovered-code", ref: r, note: "No test ran this code." })));
  });

  it("keeps the claims' stale-evidence and open-question gaps", () => {
    expect(gapsOf("stale-evidence")).toEqual([
      { kind: "stale-evidence", ref: "src/geometry.ts#area@000000", note: `The code has changed since this was cited: it is ${ref("src/geometry.ts#area")} now.` },
    ]);
    expect(gapsOf("open-question")).toEqual([{ kind: "open-question", note: "Is the setter for a box's size tested anywhere?" }]);
  });

  it("fits map.schema.json and reads back the same", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "glassbox-assemble-"));
    try {
      const file = path.join(dir, "map.yaml");
      const { text } = writeAssembledMap(file, verify(claims), facts, results, header);
      expect(readFileSync(file, "utf8")).toBe(text);
      expect(validateMap(JSON.parse(JSON.stringify(parseMapText(text), (k, v) => (k === "fromCoverage" ? undefined : v))))).toEqual([]);
      const kinds = new Set(parseMapText(text).gaps.map((g) => g.kind));
      expect([...kinds].sort()).toEqual(["open-question", "stale-evidence", "test-verifies-nothing-stated", "uncovered-code", "unverified-behaviour"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("file ownership", () => {
  it("puts a file the claims leave out in unassigned, and logs it", () => {
    expect(map.unassigned).toEqual([{ file: "src/index.ts", why: "No component's code cites this file, and the claims don't list it as unassigned." }]);
    expect(log.filter((l) => l.rule === 5)).toEqual([
      { rule: 5, action: "dropped", what: "file", at: "unassigned", ref: "src/geometry.ts", note: "it is in the component geometry" },
      { rule: 5, action: "dropped", what: "file", at: "unassigned", ref: "test/helpers.ts", note: "it is not a non-test source file in facts.json" },
      { rule: 5, action: "added", what: "file", at: "unassigned", ref: "src/index.ts", note: "the claims leave it out" },
    ]);
  });

  it("keeps a file the claims list as unassigned, once, with their why", () => {
    const listed = verify({
      ...claims,
      unassigned: [
        { file: "src/index.ts", why: "It only re-exports." },
        { file: "src/index.ts", why: "Listed twice." },
      ],
    });
    const out = assembleMap(listed, facts, results, header);
    expect(out.map.unassigned).toEqual([{ file: "src/index.ts", why: "It only re-exports." }]);
    expect(out.log.filter((l) => l.rule === 5)).toEqual([
      { rule: 5, action: "dropped", what: "file", at: "unassigned", ref: "src/index.ts", note: "it is listed as unassigned more than once" },
    ]);
  });

  it("puts every non-test module in exactly one component or unassigned", () => {
    const owned = map.components.flatMap((c) => [...new Set(c.code.map((r) => r.slice(0, r.indexOf("#"))))]);
    const placed = [...owned, ...map.unassigned.map((u) => u.file)].sort();
    expect(placed).toEqual(facts.modules.map((m) => m.file).sort());
  });

  describe("a file in two components", () => {
    const twice = verify({
      ...claims,
      components: [
        geometry(),
        { id: "boxes", name: "Boxes", purpose: "Holds a square box.", files: ["src/index.ts"], symbols: ["src/geometry.ts#Box"], behaviours: [] },
      ],
    });
    const dir = mkdtempSync(path.join(tmpdir(), "glassbox-assemble-"));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it("throws an OwnershipError with exit code 1 naming the file and its components", () => {
      let error: unknown;
      try {
        assembleMap(twice, facts, results, header);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(OwnershipError);
      expect((error as OwnershipError).exitCode).toBe(1);
      expect((error as OwnershipError).files).toEqual([{ file: "src/geometry.ts", components: ["boxes", "geometry"] }]);
      expect((error as OwnershipError).message).toContain("src/geometry.ts is in boxes, geometry");
    });

    it("writes nothing", () => {
      const file = path.join(dir, "map.yaml");
      expect(() => writeAssembledMap(file, twice, facts, results, header)).toThrow(OwnershipError);
      expect(existsSync(file)).toBe(false);
    });
  });
});
