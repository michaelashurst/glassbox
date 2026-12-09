// `glassbox map <repo> --claims <file>` end to end on a fixture repo: a copy of test/fixtures/refs,
// crawled here, with a made-up test run, and test/fixtures/map/geometry.claims.json. Its map.yaml
// and map-log.json are held byte for byte to test/fixtures/map/geometry.map.yaml and .map-log.json.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crawl, factsText, stableJsonText } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { main } from "../src/main.ts";
import { repoName } from "../src/map/command.ts";
import type { MapLog } from "../src/map/command.ts";
import { parseMapText, validateMap } from "../src/map/map.ts";
import type { TestResult, TestResults, TestStatus } from "../src/tests.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "fixtures", "map");
const claimsFile = path.join(fixtures, "geometry.claims.json");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const FILE = "test/geometry.test.ts";
// Read with `\n` line ends, whatever the checkout did to them: glassbox always writes `\n`.
const expected = (name: string): string => readFileSync(path.join(fixtures, name), "utf8").replace(/\r\n/g, "\n");

const top = mkdtempSync(path.join(tmpdir(), "glassbox-map-"));
afterAll(() => rmSync(top, { recursive: true, force: true }));

// The refs fixture crawled once: its two files, src/geometry.ts and src/index.ts, at a made-up
// commit, with the crawler's versions pinned so a new glassbox or TypeScript doesn't change the header.
const refsFixture = path.join(here, "fixtures", "refs");
const facts: Facts = { ...crawl(refsFixture), commit: COMMIT, crawler: { name: "glassbox", version: "0.1.0", typescript: "6.0.2" } };
const ref = (key: string): string => facts.declarations.find((d) => d.key === `src/geometry.ts#${key}`)!.ref;
const test = (name: string, status: TestStatus, covers: string[]): TestResult => ({ id: `${FILE}::${name}`, file: FILE, name, status, covers: covers.map(ref).sort() });
const results: TestResults = {
  format: 1,
  commit: COMMIT,
  runner: { name: "vitest", version: "5.1.2" },
  tests: [
    test("add › 1 + 2", "passed", ["add"]),
    test("area › squares", "passed", ["area"]),
    test("area › zero", "passed", ["area"]),
    test("box › broken", "failed", ["Box.size", "area"]),
    test("box › size", "passed", ["Box.size", "area"]),
    test("double › twice", "passed", ["add", "double"]),
    test("later", "skipped", []),
    test("snapshot", "passed", ["add"]),
  ],
};

/** A fresh copy of the refs fixture at `<tmp>/<name>`, with facts.json and test-results.json in its .glassbox. */
function fixtureRepo(name: string, { withFacts = true, withResults = true } = {}): string {
  const repo = path.join(top, name);
  cpSync(refsFixture, repo, { recursive: true });
  mkdirSync(path.join(repo, ".glassbox"), { recursive: true });
  if (withFacts) writeFileSync(path.join(repo, ".glassbox", "facts.json"), factsText(facts));
  if (withResults) writeFileSync(path.join(repo, ".glassbox", "test-results.json"), stableJsonText(results));
  return repo;
}

/** Runs the command line, keeping what it prints. */
function run(args: string[]): { code: number; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  const code = main(args, (s) => out.push(s), (s) => err.push(s));
  return { code, out, err };
}

const written = (repo: string) => ["map.yaml", "map-log.json"].filter((f) => existsSync(path.join(repo, ".glassbox", f)));

describe("glassbox map on a fixture repo", () => {
  let repo: string;
  let result: ReturnType<typeof run>;
  let text: string;
  let log: MapLog;
  beforeAll(() => {
    repo = fixtureRepo("geometry");
    result = run(["map", repo, "--claims", claimsFile]);
    text = readFileSync(path.join(repo, ".glassbox", "map.yaml"), "utf8");
    log = JSON.parse(readFileSync(path.join(repo, ".glassbox", "map-log.json"), "utf8"));
  });

  it("exits 0 and says what it wrote", () => {
    expect(result.err).toEqual([]);
    expect(result.code).toBe(0);
    expect(result.out[0]).toMatch(/map\.yaml: 1 components, 6 behaviours \(3 verified, 1 failing, 1 skipped, 1 unverified\), 0 connections, 8 tests, 1 unassigned files, \d+ gaps \(commit 0123456\)$/);
    expect(result.out[1]).toMatch(/map-log\.json: \d+ dropped, 1 kept stale, 1 files added to unassigned$/);
  });

  it("writes the expected map.yaml, byte for byte", () => {
    expect(text).toBe(expected("geometry.map.yaml"));
  });

  it("writes the expected map-log.json, byte for byte", () => {
    expect(readFileSync(path.join(repo, ".glassbox", "map-log.json"), "utf8")).toBe(expected("geometry.map-log.json"));
  });

  it("writes a map that fits map.schema.json", () => {
    expect(validateMap(JSON.parse(JSON.stringify(parseMapText(text), (k, v) => (k === "fromCoverage" ? undefined : v))))).toEqual([]);
  });

  it("writes the same bytes on a second run", () => {
    expect(run(["map", repo, "--claims", claimsFile]).code).toBe(0);
    expect(readFileSync(path.join(repo, ".glassbox", "map.yaml"), "utf8")).toBe(text);
    expect(JSON.parse(readFileSync(path.join(repo, ".glassbox", "map-log.json"), "utf8"))).toEqual(log);
  });

  it("logs every claim it dropped: refs, a component, an input, a connection, test links and an unassigned file", () => {
    const dropped = log.entries.filter((e) => e.action === "dropped").map((e) => `${e.rule} ${e.what} ${e.at} ${e.ref ?? ""}`.trim());
    expect(dropped).toEqual([
      "1 ref geometry src/geometry.ts#nothing",
      "1 ref geometry/inputs/nothing-at-all src/geometry.ts#missing",
      "2 input geometry/inputs/nothing-at-all",
      "1 ref ghost src/ghost.ts",
      "2 component ghost",
      "3 connection ghost--geometry--nothing",
      "3 test geometry/adds-two-numbers test/geometry.test.ts::add › gone",
      "coverage test geometry/doubles-a-number test/geometry.test.ts::add › 1 + 2",
      "5 file unassigned test/helpers.ts",
    ]);
    expect(log.counts).toEqual({ dropped: 9, kept: 1, added: 1 });
    expect(log.commit).toBe(COMMIT);
  });

  it("uses the claims' generator and the crawl's versions in the header", () => {
    const map = parseMapText(text);
    expect(map.repo).toBe("geometry");
    expect(map.commit).toBe(COMMIT);
    expect(map.generator.model).toBe("claude-opus-5-5");
    expect(map.generator.prompt).toBe("5f137275d5287f28");
    expect(map.generator.crawler).toBe("glassbox 0.1.0 (typescript 6.0.2, vitest 5.1.2)");
  });
});

describe("glassbox map: bad inputs exit 2 and write nothing", () => {
  it("with no facts.json", () => {
    const repo = fixtureRepo("no-facts", { withFacts: false });
    const r = run(["map", repo, "--claims", claimsFile]);
    expect(r.code).toBe(2);
    expect(r.err.join("\n")).toContain("no facts.json");
    expect(written(repo)).toEqual([]);
  });

  it("with no test-results.json", () => {
    const repo = fixtureRepo("no-results", { withResults: false });
    const r = run(["map", repo, "--claims", claimsFile]);
    expect(r.code).toBe(2);
    expect(r.err.join("\n")).toContain("no test-results.json");
    expect(written(repo)).toEqual([]);
  });

  it("with a claims file that isn't there, isn't JSON, or isn't the claims shape", () => {
    const repo = fixtureRepo("bad-claims");
    const notJson = path.join(top, "not-json.json");
    const wrongShape = path.join(top, "wrong-shape.json");
    writeFileSync(notJson, "{ not json");
    writeFileSync(wrongShape, JSON.stringify({ components: [{ name: 3 }] }));
    for (const file of [path.join(top, "missing.json"), notJson, wrongShape]) {
      const r = run(["map", repo, "--claims", file]);
      expect(r.code, file).toBe(2);
      expect(written(repo), file).toEqual([]);
    }
    expect(run(["map", repo, "--claims", wrongShape]).err.join("\n")).toContain("/components/0/name must be a string");
  });

  it("when facts.json has no commit, or test-results.json is for another one", () => {
    const repo = fixtureRepo("commits");
    const factsFile = path.join(repo, ".glassbox", "facts.json");
    writeFileSync(factsFile, factsText({ ...facts, commit: "fedcba9876543210fedcba9876543210fedcba98" }));
    expect(run(["map", repo, "--claims", claimsFile]).code).toBe(2);
    writeFileSync(factsFile, factsText({ ...facts, commit: null }));
    expect(run(["map", repo, "--claims", claimsFile]).code).toBe(2);
    expect(written(repo)).toEqual([]);
  });

  it("with no --claims, or no repo", () => {
    expect(run(["map", top]).code).toBe(2);
    expect(run(["map", "--claims", claimsFile]).code).toBe(2);
    expect(run(["map", path.join(top, "nowhere"), "--claims", claimsFile]).code).toBe(2);
  });
});

describe("glassbox map: a file in two components", () => {
  it("exits 1 and writes nothing", () => {
    const repo = fixtureRepo("twice");
    const claims = JSON.parse(readFileSync(claimsFile, "utf8"));
    claims.components.push({ name: "Boxes", purpose: "Holds a square box.", files: [], symbols: ["src/geometry.ts#Box"], behaviours: [] });
    const file = path.join(top, "twice.claims.json");
    writeFileSync(file, JSON.stringify(claims));
    const r = run(["map", repo, "--claims", file]);
    expect(r.code).toBe(1);
    expect(r.err.join("\n")).toContain("src/geometry.ts is in boxes, geometry");
    expect(written(repo)).toEqual([]);
  });
});

describe("repoName", () => {
  const named = (pkg: unknown): string => {
    const dir = mkdtempSync(path.join(top, "name-"));
    writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
    return repoName(dir);
  };

  it("takes package.json's repository as owner/name, else its name, else the folder's", () => {
    expect(named({ name: "ufo", repository: "unjs/ufo" })).toBe("unjs/ufo");
    expect(named({ name: "ufo", repository: "github:unjs/ufo" })).toBe("unjs/ufo");
    expect(named({ name: "ufo", repository: { type: "git", url: "git+https://github.com/unjs/ufo.git" } })).toBe("unjs/ufo");
    expect(named({ name: "ufo", repository: "git@github.com:unjs/ufo.git" })).toBe("unjs/ufo");
    expect(named({ name: "ufo" })).toBe("ufo");
    expect(repoName(path.join(top, "geometry"))).toBe("geometry");
  });
});
