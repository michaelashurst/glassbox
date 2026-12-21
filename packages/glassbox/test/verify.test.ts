import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import type { TestResult, TestStatus } from "../src/tests.ts";
import { parseClaims, resolveClaims } from "../src/map/claims.ts";
import { mapText, parseMapText, validateMap } from "../src/map/map.ts";
import type { GlassboxMap, MapBehaviour } from "../src/map/map.ts";
import { behaviourStatus, holdTestsToCoverage } from "../src/map/verify.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
// The claims cite the refs fixture's src/geometry.ts; the test results below are made up for it.
const facts: Facts = crawl(path.join(here, "fixtures", "refs"));

const ref = (key: string): string => {
  const found =
    facts.declarations.find((d) => d.key === key)?.ref ??
    facts.modules.find((m) => `${m.file}#*` === key)?.ref ??
    facts.modules.flatMap((m) => m.exports).find((e) => e.ref?.startsWith(`${key}@`))?.ref;
  if (!found) throw new Error(`no ref for ${key}`);
  return found;
};

const FILE = "test/geometry.test.ts";
const test = (name: string, status: TestStatus, covers: string[], n = 1): TestResult => ({
  id: `${FILE}::${name}${n === 1 ? "" : `#${n}`}`,
  file: FILE,
  name,
  status,
  covers: covers.map((k) => ref(`src/geometry.ts#${k}`)).sort(),
});

const results = {
  tests: [
    test("add › 1 + 2", "passed", ["add"]),
    test("add › 1 + 2", "failed", ["add"], 2),
    test("add › twice", "passed", ["add", "double"]),
    test("add › later", "skipped", []),
    test("area › squares", "failed", ["area"]),
    test("area › rectangles", "passed", ["area"]),
    test("area › adds instead", "passed", ["add"]),
    test("box › size", "passed", ["Box.size", "area"]),
    test("pick › later", "skipped", []),
    test("snapshot", "passed", []),
  ],
};

const one = (t: string) => ({ file: FILE, test: t });
const group = (g: string) => ({ file: FILE, group: g });
const claims = parseClaims({
  components: [
    {
      id: "geometry",
      name: "Geometry",
      purpose: "Works out sums and areas.",
      files: [],
      symbols: ["src/geometry.ts#add", "src/geometry.ts#double", "src/geometry.ts#area", "src/geometry.ts#Box", "src/geometry.ts#pick"],
      behaviours: [
        { id: "passed", text: "Adds two numbers.", status: "verified", tests: [one("add › 1 + 2"), one("add › 1 + 2")], code: ["src/geometry.ts#add"] },
        { id: "failed", text: "Multiplies width by height.", status: "verified", tests: [one("area › squares"), one("area › rectangles")], code: ["src/geometry.ts#area"] },
        { id: "skipped", text: "Gives back what it is given.", status: "verified", tests: [one("pick › later")], code: ["src/geometry.ts#pick"] },
        { id: "group", text: "Adds, and adds a number to itself.", status: "verified", tests: [group("add")], code: [] },
        { id: "second", text: "Fails on the second 1 + 2.", status: "verified", tests: [one("add › 1 + 2#2")], code: [] },
        { id: "class", text: "A box's size is its area.", status: "verified", tests: [one("box › size")], code: ["src/geometry.ts#Box"] },
        { id: "partial-group", text: "Works out areas.", status: "verified", tests: [group("area")], code: ["src/geometry.ts#area"] },
        {
          id: "dropped-links",
          text: "Doubles a number.",
          status: "verified",
          tests: [one("add › 1 + 2"), group("area"), one("no such test"), group("ghost")],
          code: ["src/geometry.ts#double"],
        },
        { id: "no-evidence", text: "Matches the snapshot.", status: "verified", tests: [one("snapshot")], code: [] },
        { id: "no-tests-no-code", text: "Cites nothing.", status: "unverified", tests: [], code: ["src/geometry.ts#gone"] },
      ],
    },
  ],
  unassigned: [],
  gaps: [],
});

const verified = holdTestsToCoverage(resolveClaims(claims, facts), results);
const behaviours = verified.components[0]!.behaviours;
const behaviour = (slug: string): MapBehaviour => {
  const found = behaviours.find((b) => b.id === `geometry/${slug}`);
  if (!found) throw new Error(`no behaviour ${slug}`);
  return found;
};
const id = (name: string): string => `${FILE}::${name}`;

describe("a cited group of theory cases", () => {
  it("matches test names that end in (args), as a C# theory's ids do", () => {
    const theory = { ...test("Calc › Add(1, 2)", "passed", ["add"]), id: `${FILE}::Calc › Add(1, 2)` };
    const theory2 = { ...test("Calc › Add(3, 4)", "passed", ["add"]), id: `${FILE}::Calc › Add(3, 4)` };
    const c = parseClaims({
      components: [
        {
          id: "calc",
          name: "Calc",
          purpose: "Adds.",
          files: [],
          symbols: ["src/geometry.ts#add"],
          behaviours: [{ id: "adds", text: "Adds.", status: "verified", tests: [group("Calc › Add")], code: ["src/geometry.ts#add"] }],
        },
      ],
      unassigned: [],
      gaps: [],
    });
    const out = holdTestsToCoverage(resolveClaims(c, facts), { tests: [theory, theory2] });
    expect(out.components[0]!.behaviours[0]!.verified_by).toEqual([`${FILE}::Calc › Add › *`]);
    expect(out.log.filter((l) => l.rule === 3)).toEqual([]);
  });
});

describe("holding test links to coverage", () => {
  it("resolves a cited test to its test-results id, once, and a passed test that ran the evidence verifies it", () => {
    expect(behaviour("passed")).toEqual({
      id: "geometry/passed",
      text: "Adds two numbers.",
      evidence: [ref("src/geometry.ts#add")],
      verified_by: [id("add › 1 + 2")],
      status: "verified",
    });
  });

  it("keeps a cited #n, so the second test of a name is its own link", () => {
    expect(behaviour("second").verified_by).toEqual([id("add › 1 + 2#2")]);
    expect(behaviour("second").status).toBe("failing");
  });

  it("marks a behaviour failing when any of its tests failed", () => {
    expect(behaviour("failed").verified_by).toEqual([id("area › squares"), id("area › rectangles")]);
    expect(behaviour("failed").status).toBe("failing");
  });

  it("keeps a skipped test without the coverage check, and marks a behaviour with only skipped tests skipped", () => {
    expect(behaviour("skipped").verified_by).toEqual([id("pick › later")]);
    expect(behaviour("skipped").status).toBe("skipped");
  });

  it("writes a group as <file>::<group> › * and fills a behaviour that cites only tests with the component code they ran, from coverage", () => {
    const b = behaviour("group");
    expect(b.verified_by).toEqual([`${FILE}::add › *`]);
    expect(b.evidence).toEqual([ref("src/geometry.ts#add"), ref("src/geometry.ts#double")].sort());
    expect(b.fromCoverage).toEqual(b.evidence);
    // The group's 1 + 2#2 failed, and it ran add.
    expect(b.status).toBe("failing");
  });

  it("counts a class's members as the class", () => {
    expect(behaviour("class").verified_by).toEqual([id("box › size")]);
    expect(behaviour("class").status).toBe("verified");
  });

  it("keeps a group if some of its tests ran the evidence, and counts only those (and its skipped ones)", () => {
    expect(behaviour("partial-group").verified_by).toEqual([`${FILE}::area › *`]);
    expect(verified.verifies.get(id("area › adds instead"))).toBeUndefined();
    expect(verified.verifies.get(id("area › squares"))).toEqual(["geometry/failed", "geometry/partial-group"]);
    expect(behaviour("partial-group").status).toBe("failing");
  });

  it("drops a test or group whose coverage never touches the evidence, and one that names no test, and logs each", () => {
    expect(behaviour("dropped-links")).toMatchObject({ verified_by: [], status: "unverified" });
    expect(verified.log.filter((l) => l.what === "test")).toEqual([
      { rule: 3, action: "dropped", what: "test", at: "geometry/dropped-links", ref: id("no such test"), note: "no test with this id in test-results.json" },
      { rule: 3, action: "dropped", what: "test", at: "geometry/dropped-links", ref: `${FILE}::ghost › *`, note: `no test in test-results.json is in the group ghost of ${FILE}` },
      { rule: "coverage", action: "dropped", what: "test", at: "geometry/dropped-links", ref: id("add › 1 + 2"), note: "the test ran none of the behaviour's evidence" },
      { rule: "coverage", action: "dropped", what: "test", at: "geometry/dropped-links", ref: `${FILE}::area › *`, note: "the group's 3 tests that ran ran none of the behaviour's evidence" },
    ]);
  });

  it("drops a behaviour left with no evidence, and logs it with rule 2", () => {
    expect(behaviours.map((b) => b.id)).not.toContain("geometry/no-evidence");
    expect(behaviours.map((b) => b.id)).not.toContain("geometry/no-tests-no-code");
    expect(verified.log.filter((l) => l.what === "behaviour")).toEqual([
      { rule: 2, action: "dropped", what: "behaviour", at: "geometry/no-evidence", note: '"Matches the snapshot." cites no code that resolves, and its tests ran none of the component\'s code' },
      { rule: 2, action: "dropped", what: "behaviour", at: "geometry/no-tests-no-code", note: '"Cites nothing." cites no code that resolves and no test that ran' },
    ]);
  });

  it("lists, for each test kept, the behaviours it verifies", () => {
    expect([...verified.verifies.keys()]).toEqual([...verified.verifies.keys()].sort());
    expect(verified.verifies.get(id("add › 1 + 2"))).toEqual(["geometry/group", "geometry/passed"]);
    expect(verified.verifies.get(id("add › later"))).toEqual(["geometry/group"]);
    expect(verified.verifies.get(id("snapshot"))).toBeUndefined();
  });

  it("writes evidence filled from coverage with a # from coverage comment, and the result fits map.schema.json", () => {
    const map: GlassboxMap = {
      glassbox: 1,
      repo: "fixture",
      commit: "f06c800",
      generator: { crawler: "test", model: "test", prompt: "test" },
      components: verified.components,
      connections: [],
      tests: [],
      unassigned: [],
      gaps: [],
    };
    const text = mapText(map);
    expect(text).toContain(`- ${ref("src/geometry.ts#double")} # from coverage`);
    const back = parseMapText(text);
    expect(validateMap(JSON.parse(JSON.stringify(back, (k, v) => (k === "fromCoverage" ? undefined : v))))).toEqual([]);
    expect(back.components[0]!.behaviours.find((b) => b.id === "geometry/group")!.fromCoverage).toEqual(behaviour("group").fromCoverage);
  });
});

describe("behaviourStatus", () => {
  it("follows the map-file.md §2 table", () => {
    expect(behaviourStatus([])).toBe("unverified");
    expect(behaviourStatus([{ status: "passed" }, { status: "failed" }, { status: "skipped" }])).toBe("failing");
    expect(behaviourStatus([{ status: "skipped" }, { status: "skipped" }])).toBe("skipped");
    expect(behaviourStatus([{ status: "passed" }, { status: "skipped" }])).toBe("verified");
  });
});
