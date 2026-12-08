// glassbox crawl running a repo's own Vitest suite into .glassbox/test-results.json.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { headCommit } from "../src/git.ts";
import { main } from "../src/main.ts";
import type { DeclarationFact } from "../src/calls.ts";
import type { Facts } from "../src/crawl.ts";
import { coversFromRecords, findVitest, refsByV8Name, testsFromReport } from "../src/tests.ts";
import type { TestResults } from "../src/tests.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
// Run in place, inside this workspace, so it finds the workspace's Vitest; its .gitignore keeps .glassbox/ out.
const fixture = path.join(here, "fixtures", "vitest");
const resultsFile = path.join(fixture, ".glassbox", "test-results.json");
const vitestVersion = JSON.parse(readFileSync(path.join(here, "..", "..", "..", "node_modules", "vitest", "package.json"), "utf8")).version;

describe("testsFromReport", () => {
  it("sorts by file, keeps the reporter's order within a file and numbers repeated full names", () => {
    const repo = path.resolve("/repo");
    const t = (ancestorTitles: string[], title: string, status: string) => ({ ancestorTitles, title, status });
    const tests = testsFromReport(
      {
        testResults: [
          { name: path.join(repo, "test", "b.test.ts"), assertionResults: [t(["b"], "z", "passed"), t(["b"], "a", "failed")] },
          {
            name: "test/a.test.ts",
            assertionResults: [t(["x", "y"], "same", "passed"), t([], "top", "todo"), t(["x", "y"], "same", "skipped"), t(["x", "y"], "same", "pending")],
          },
        ],
      },
      repo,
    );
    expect(tests).toEqual([
      { id: "test/a.test.ts::x › y › same", file: "test/a.test.ts", name: "x › y › same", status: "passed", covers: [] },
      { id: "test/a.test.ts::top", file: "test/a.test.ts", name: "top", status: "skipped", covers: [] },
      { id: "test/a.test.ts::x › y › same#2", file: "test/a.test.ts", name: "x › y › same", status: "skipped", covers: [] },
      { id: "test/a.test.ts::x › y › same#3", file: "test/a.test.ts", name: "x › y › same", status: "skipped", covers: [] },
      { id: "test/b.test.ts::b › z", file: "test/b.test.ts", name: "b › z", status: "passed", covers: [] },
      { id: "test/b.test.ts::b › a", file: "test/b.test.ts", name: "b › a", status: "failed", covers: [] },
    ]);
  });
});

describe("covers from the per-test snapshots", () => {
  const repo = path.resolve("/repo");
  const decl = (key: string, kind: DeclarationFact["kind"]): DeclarationFact => ({
    key,
    ref: `${key}@abc123`,
    kind,
    exported: true,
    file: key.slice(0, key.indexOf("#")),
    line: 1,
    endLine: 1,
  });
  const declarations = [
    decl("src/a.ts#run", "function"),
    decl("src/a.ts#arrow", "variable"),
    decl("src/a.ts#Box.constructor", "constructor"),
    decl("src/a.ts#Box.size", "getter"),
    decl("src/a.ts#Box.size(set)", "setter"),
    decl("src/a.ts#Box.open", "method"),
    decl("src/a.ts#Bag.open", "method"),
  ];

  it("names each declaration as V8 does, and keeps both when two share a name", () => {
    expect(Object.fromEntries(refsByV8Name(declarations))).toEqual({
      "src/a.ts#run": ["src/a.ts#run@abc123"],
      "src/a.ts#arrow": ["src/a.ts#arrow@abc123"],
      "src/a.ts#Box": ["src/a.ts#Box.constructor@abc123"],
      "src/a.ts#get size": ["src/a.ts#Box.size@abc123"],
      "src/a.ts#set size": ["src/a.ts#Box.size(set)@abc123"],
      "src/a.ts#open": ["src/a.ts#Box.open@abc123", "src/a.ts#Bag.open@abc123"],
    });
  });

  it("joins the records to the tests' ids, sorts the refs and drops names that aren't declarations", () => {
    const covers = coversFromRecords(
      [
        {
          file: path.join(repo, "test", "a.test.ts"),
          tests: [
            { name: "s › t", ran: ["src/a.ts#run", "src/a.ts#Box", "src/a.ts#helper", "src/b.ts#run"] },
            { name: "s › t", ran: ["src/a.ts#set size", "src/a.ts#arrow"] },
            { name: "skipped", ran: null },
          ],
        },
      ],
      repo,
      declarations,
    );
    expect(Object.fromEntries(covers)).toEqual({
      "test/a.test.ts::s › t": ["src/a.ts#Box.constructor@abc123", "src/a.ts#run@abc123"],
      "test/a.test.ts::s › t#2": ["src/a.ts#Box.size(set)@abc123", "src/a.ts#arrow@abc123"],
      "test/a.test.ts::skipped": [],
    });
  });
});

describe("glassbox crawl runs the repo's Vitest", () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-tests-"));
  let lines: string[] = [];
  let code: number;
  let first: string;
  beforeAll(() => {
    rmSync(path.join(fixture, ".glassbox"), { recursive: true, force: true });
    code = main(["crawl", fixture], (l) => lines.push(l));
    first = readFileSync(resultsFile, "utf8");
  });
  afterAll(() => {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(path.join(fixture, ".glassbox"), { recursive: true, force: true });
  });

  it("writes test-results.json with every test's id and status, sorted by file then reporter order", () => {
    const results: TestResults = JSON.parse(first);
    expect(results.format).toBe(1);
    expect(results.commit).toBe(headCommit(fixture));
    expect(results.runner).toEqual({ name: "vitest", version: vitestVersion });
    expect(results.tests.map((t) => [t.id, t.status])).toEqual([
      ["src/add.test.ts::no describe around it", "passed"],
      ["test/add.test.ts::add › adds two numbers", "passed"],
      ["test/add.test.ts::add › adds 0 and 0", "passed"],
      ["test/add.test.ts::add › adds 0 and 0#2", "passed"],
      ["test/add.test.ts::add › wrong on purpose › fails", "failed"],
      ["test/add.test.ts::add › is skipped", "skipped"],
      ["test/add.test.ts::add › is to do", "skipped"],
      ["test/counter.test.ts::Counter › counts up from its start", "passed"],
      ["test/counter.test.ts::Counter › can be set", "passed"],
      ["test/counter.test.ts::doubles a sum", "passed"],
    ]);
    expect(results.tests[3]).toMatchObject({ id: "test/add.test.ts::add › adds 0 and 0#2", file: "test/add.test.ts", name: "add › adds 0 and 0", status: "passed" });
  });

  it("gives each test the refs of the declarations it ran, from facts.json, sorted", () => {
    const facts: Facts = JSON.parse(readFileSync(path.join(fixture, ".glassbox", "facts.json"), "utf8"));
    const ref = (key: string) => facts.declarations.find((d) => d.key === key)!.ref;
    const add = ref("src/add.ts#add");
    const results: TestResults = JSON.parse(first);
    expect(Object.fromEntries(results.tests.map((t) => [t.id, t.covers]))).toEqual({
      "src/add.test.ts::no describe around it": [add],
      "test/add.test.ts::add › adds two numbers": [add],
      "test/add.test.ts::add › adds 0 and 0": [add],
      "test/add.test.ts::add › adds 0 and 0#2": [add],
      // A failing test ran what it ran.
      "test/add.test.ts::add › wrong on purpose › fails": [add],
      "test/add.test.ts::add › is skipped": [],
      "test/add.test.ts::add › is to do": [],
      // Constructor, method and getter; the `#n = 0` field initialiser is not a declaration.
      "test/counter.test.ts::Counter › counts up from its start": [
        ref("src/counter.ts#Counter.bump"),
        ref("src/counter.ts#Counter.constructor"),
        ref("src/counter.ts#Counter.value"),
      ].sort(),
      "test/counter.test.ts::Counter › can be set": [
        ref("src/counter.ts#Counter.constructor"),
        ref("src/counter.ts#Counter.value"),
        ref("src/counter.ts#Counter.value(set)"),
      ].sort(),
      // `atLoad` ran while the module loaded, which is top-level code: no test covers it.
      "test/counter.test.ts::doubles a sum": [add, ref("src/counter.ts#double")].sort(),
    });
    const covered = new Set(results.tests.flatMap((t) => t.covers));
    expect(facts.declarations.filter((d) => !covered.has(d.ref)).map((d) => d.key)).toEqual(["src/counter.ts#atLoad", "src/counter.ts#neverCalled"]);
  });

  it("leaves nothing of its per-test hooks in the repo", () => {
    expect(existsSync(path.join(fixture, ".glassbox", "per-test"))).toBe(false);
  });

  it("doesn't fail the crawl when a test fails, and says what it wrote", () => {
    expect(code).toBe(0);
    expect(lines[2]).toBe(
      `glassbox: wrote ${resultsFile}: 10 tests, 7 passed, 1 failed, 2 skipped (vitest ${vitestVersion}); 6 of 8 declarations run by a test`,
    );
  });

  it("writes sorted keys, no times, and the same bytes on a second run", () => {
    expect(first.slice(0, 20)).toMatch(/^\{\n {2}"commit": /);
    expect(first).not.toMatch(/duration|time/i);
    expect(main(["crawl", fixture], () => {})).toBe(0);
    expect(readFileSync(resultsFile, "utf8")).toBe(first);
  });

  it("skips the run with --no-tests", () => {
    rmSync(resultsFile);
    const out: string[] = [];
    expect(main(["crawl", "--no-tests", fixture], (l) => out.push(l))).toBe(0);
    expect(existsSync(resultsFile)).toBe(false);
    expect(existsSync(path.join(fixture, ".glassbox", "facts.json"))).toBe(true);
    expect(out[2]).toBe("glassbox: tests not run (--no-tests)");
  });

  it("writes no file for a repo without Vitest, and says why", () => {
    const repo = path.join(tmp, "sample");
    cpSync(path.join(here, "fixtures", "sample"), repo, { recursive: true });
    const out: string[] = [];
    expect(main(["crawl", repo], (l) => out.push(l))).toBe(0);
    expect(existsSync(path.join(repo, ".glassbox", "facts.json"))).toBe(true);
    expect(existsSync(path.join(repo, ".glassbox", "test-results.json"))).toBe(false);
    expect(out[2]).toBe("glassbox: tests not run, no test-results.json: it has no package.json, so no Vitest");
    expect(findVitest(path.join(here, "fixtures", "calls"))).toEqual({ reason: "vitest is not in its package.json" });
  });

  it("finds no Vitest when the repo lists it but hasn't installed it", () => {
    const missing = () => {
      throw new Error("Cannot find module 'vitest/package.json'");
    };
    expect(findVitest(fixture, missing)).toEqual({ reason: "vitest is in its package.json but not installed (run the repo's install first)" });
    expect(findVitest(fixture)).toMatchObject({ version: vitestVersion });
  });

  it("refuses an unknown flag", () => {
    const errors: string[] = [];
    expect(main(["crawl", "--tests-only", fixture], () => {}, (l) => errors.push(l))).toBe(2);
    expect(errors[0]).toContain("usage: glassbox crawl [--no-tests] <repo>");
  });
});
