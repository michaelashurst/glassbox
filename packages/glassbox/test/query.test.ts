// The query functions over a crawl (src/query/index.ts), on the calls fixture, with hand-made test
// results; and the timing check on r3y's UI facts.json, skipped when that file is absent.
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { main } from "../src/main.ts";
import { crawl } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { resolveClaims } from "../src/map/claims.ts";
import type { Claims } from "../src/map/claims.ts";
import { loadCrawl, openCrawl } from "../src/query/index.ts";
import type { Crawl } from "../src/query/index.ts";
import type { TestResults } from "../src/tests.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, "fixtures", "calls");

/** A claims file citing `refs` as one component's code, to see whether the claims file accepts them. */
const accepted = (facts: Facts, refs: string[]): boolean => {
  const claims: Claims = {
    components: [{ name: "X", purpose: "", files: [], symbols: refs, behaviours: [] }],
    unassigned: [],
    unlinkedTests: [],
    gaps: [],
  };
  const r = resolveClaims(claims, facts);
  return r.log.length === 0 && r.gaps.length === 0 && r.components[0]?.code.length === new Set(refs).size;
};

describe("query functions on the calls fixture", () => {
  let facts: Facts;
  let q: Crawl;
  const decl = (key: string) => facts.declarations.find((d) => d.key === key)!;
  beforeAll(() => {
    facts = crawl(fixture);
    const results: TestResults = {
      format: 1,
      commit: null,
      runner: { name: "vitest", version: "0" },
      tests: [
        { id: "t.test.ts::each › maps", file: "t.test.ts", name: "each › maps", status: "passed", covers: [decl("src/parse.ts#each").ref, decl("src/parse.ts#isPositive").ref] },
        { id: "t.test.ts::parse", file: "t.test.ts", name: "parse", status: "failed", covers: [decl("src/parse.ts#parse").ref] },
      ],
    };
    q = loadCrawl(fixture, facts, results);
  });

  it("lists the clusters with name, size and top declarations (proves c1)", () => {
    const list = q.list_clusters();
    expect(list.length).toBe(facts.clusters.length);
    expect(list.reduce((n, c) => n + c.size, 0)).toBe(facts.declarations.length);
    for (const c of list) {
      expect(c.name).toBe(c.id.replace("cluster:", ""));
      expect(c.top.length).toBeGreaterThan(0);
      expect(c.top.length).toBeLessThanOrEqual(5);
      expect(c.top.length).toBeLessThanOrEqual(c.size);
    }
    const detail = q.cluster(list[0]!.id);
    expect(detail).toMatchObject({ id: list[0]!.id, size: list[0]!.size });
    expect("members" in detail && detail.members.length).toBe(list[0]!.size);
  });

  it("gives a declaration's signature, doc, file, callers, callees and tests (proves c2)", () => {
    const d = q.get_declaration(decl("src/parse.ts#parse").ref);
    if ("error" in d) throw new Error(d.error);
    expect(d.file).toBe("src/parse.ts");
    expect(d.signature).toContain("parse(text: string, radix: number): number");
    expect(d.doc).toContain("Reads a whole number");
    expect(d.tests.map((t) => [t.id, t.status])).toEqual([["t.test.ts::parse", "failed"]]);
    expect(d.testsKnown).toBe(true);
    expect(d.callees.map((c) => c.key)).toEqual([]);
    expect(d.external).toContain("lib:NumberConstructor.isNaN");

    const each = q.get_declaration(decl("src/parse.ts#each").ref);
    if ("error" in each) throw new Error(each.error);
    expect(each.callees.map((c) => c.key)).toEqual(["src/parse.ts#isPositive"]);
    // A private function has no boundary entry: its signature and doc come from the source.
    expect(each.signature).toBe("each(items: string[], fn: (s: string) => number, ...options: Options[]): number[]");
    const priv = q.get_declaration(decl("src/parse.ts#isPositive").ref);
    if ("error" in priv) throw new Error(priv.error);
    expect(priv.signature).toBe("function isPositive(n: number): boolean {");
    expect(priv.doc).toBeNull();
    const pt = q.get_declaration(decl("src/parse.ts#point").ref);
    if ("error" in pt) throw new Error(pt.error);
    expect(pt.doc).toContain("Makes a point.");

    const callers = q.callers(decl("src/parse.ts#isPositive").ref);
    expect(callers).toMatchObject({ callers: [{ key: "src/parse.ts#each", kind: "reference" }] });
    expect(q.callees(decl("src/parse.ts#each").ref)).toMatchObject({ callees: [{ key: "src/parse.ts#isPositive" }] });
    const tests = q.tests_for(decl("src/parse.ts#isPositive").ref);
    expect(tests).toMatchObject({ tests: [{ id: "t.test.ts::each › maps" }], testsKnown: true });
    expect(q.tests_for(decl("src/parse.ts#point").ref)).toMatchObject({ tests: [] });
  });

  it("finds the callers of a constructor through `new`", () => {
    const callers = q.callers(decl("src/point.ts#Point.constructor").ref);
    if ("error" in callers) throw new Error(callers.error);
    expect(callers.callers.map((c) => c.key)).toContain("src/parse.ts#point");
  });

  it("says no test results are known when test-results.json is missing", () => {
    const bare = loadCrawl(fixture, facts);
    expect(bare.tests_for(decl("src/parse.ts#parse").ref)).toMatchObject({ tests: [], testsKnown: false });
  });

  it("gives the code behind a ref, capped in length (proves c3)", () => {
    const ref = decl("src/parse.ts#each").ref;
    const full = q.code(ref);
    if ("error" in full) throw new Error(full.error);
    if (!("text" in full)) throw new Error("unexpected generated answer");
    expect(full.text.split("\n")[0]).toMatch(/^export function each/);
    expect(full.startLine).toBe(decl("src/parse.ts#each").line);
    expect(full).toMatchObject({ truncated: false, stale: false, file: "src/parse.ts" });
    const capped = q.code(ref, 2);
    if ("error" in capped) throw new Error(capped.error);
    if (!("text" in capped)) throw new Error("unexpected generated answer");
    expect(capped.text.split("\n")).toHaveLength(2);
    expect(capped).toMatchObject({ truncated: true, totalLines: full.totalLines, endLine: full.startLine + 1 });
    // The default cap is 80 lines; a whole file's ref is capped the same.
    const file = q.code(facts.modules.find((m) => m.file === "src/point.ts")!.ref!);
    if ("error" in file) throw new Error(file.error);
    if (!("text" in file)) throw new Error("unexpected generated answer");
    expect(file.text.split("\n").length).toBeLessThanOrEqual(80);
  });

  it("answers an unknown or stale ref with a clear error, never a throw (proves c4)", () => {
    const ref = decl("src/parse.ts#each").ref;
    const stale = ref.replace(/@.{6}$/, "@000000");
    for (const bad of ["nope", "src/parse.ts#nothing@abcdef", "src/parse.ts#each", "", stale]) {
      for (const answer of [q.get_declaration(bad), q.callers(bad), q.callees(bad), q.tests_for(bad), q.code(bad)]) {
        expect(answer, bad).toHaveProperty("error");
        expect((answer as { error: string }).error, bad).toMatch(/\S/);
      }
    }
    expect(q.code(stale)).toEqual({ error: `${stale} is out of date: the crawl has ${ref}` });
    expect(q.cluster("cluster:nope")).toEqual({ error: "unknown cluster cluster:nope" });
    expect(q.get_declaration(undefined as unknown as string)).toHaveProperty("error");
  });

  it("carries only refs the claims file accepts (proves c4)", () => {
    const refs = new Set<string>();
    for (const c of q.list_clusters()) c.top.forEach((d) => refs.add(d.ref));
    for (const d of facts.declarations) {
      refs.add(d.ref);
      const detail = q.get_declaration(d.ref);
      if ("error" in detail) throw new Error(detail.error);
      for (const s of [...detail.callers, ...detail.callees]) refs.add(s.ref);
    }
    expect(refs.size).toBeGreaterThan(0);
    expect(accepted(facts, [...refs])).toBe(true);
  });
});

describe("openCrawl on disk", () => {
  // A copy beside the fixtures (so Vitest resolves from node_modules), so tests.test.ts's use of the original can't race it.
  const copy = mkdtempSync(path.join(here, "fixtures", ".query-vitest-"));
  beforeAll(() => {
    cpSync(path.join(here, "fixtures", "vitest"), copy, { recursive: true, filter: (s) => !s.includes(`${path.sep}.glassbox`) });
    const code = main(["crawl", copy], () => {});
    expect(code).toBe(0);
  }, 60_000);
  afterAll(() => rmSync(copy, { recursive: true, force: true }));

  it("lists the tests that ran a declaration, from the real facts.json and test-results.json (proves c2)", () => {
    const q = openCrawl(copy);
    const add = q.facts.declarations.find((d) => d.key === "src/add.ts#add");
    expect(add).toBeDefined();
    const answer = q.tests_for(add!.ref);
    if ("error" in answer) throw new Error(answer.error);
    expect(answer.testsKnown).toBe(true);
    expect(answer.tests.length).toBeGreaterThan(0);
    expect(answer.tests.map((t) => t.file)).toContain("src/add.test.ts");
    const decl = q.get_declaration(add!.ref);
    if ("error" in decl) throw new Error(decl.error);
    expect(decl.tests.map((t) => t.id)).toEqual(answer.tests.map((t) => t.id));
  });

  it("throws a clear message when the folder has no facts.json", () => {
    const empty = mkdtempSync(path.join(tmpdir(), "glassbox-query-empty-"));
    try {
      expect(() => openCrawl(empty)).toThrow(/run glassbox crawl first/);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});

// r3y's UI is not in this repo: point GLASSBOX_UI_FACTS at its facts.json, or keep it at .trial/r3y-ui/.glassbox/facts.json.
const top = path.resolve(here, "..", "..", "..");
const uiFacts = process.env.GLASSBOX_UI_FACTS ?? path.join(top, ".trial", "r3y-ui", ".glassbox", "facts.json");

describe.skipIf(!existsSync(uiFacts))("query timing on r3y's UI crawl", () => {
  it("loads in under 5 s and answers each question in under 100 ms (proves c5)", () => {
    const repo = path.dirname(path.dirname(uiFacts));
    const started = performance.now();
    const q = openCrawl(repo);
    expect(performance.now() - started).toBeLessThan(5000);
    const slowest = (f: () => unknown): number => {
      let worst = 0;
      for (let i = 0; i < 5; i++) {
        const t = performance.now();
        f();
        worst = Math.max(worst, performance.now() - t);
      }
      return worst;
    };
    const times = [slowest(() => q.list_clusters())];
    const busiest = q.facts.declarations.map((d) => d.ref)[0];
    const list = q.list_clusters();
    if (list[0]) times.push(slowest(() => q.cluster(list[0]!.id)));
    if (busiest) {
      times.push(slowest(() => q.get_declaration(busiest)), slowest(() => q.callers(busiest)), slowest(() => q.callees(busiest)), slowest(() => q.tests_for(busiest)), slowest(() => q.code(busiest)));
    }
    for (const t of times) expect(t).toBeLessThan(100);
  });
});
