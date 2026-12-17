// glassbox crawl running a repo's own Vitest suite into .glassbox/test-results.json.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { headCommit } from "../src/git.ts";
import { main } from "../src/main.ts";
import { crawlToFile } from "../src/crawl.ts";
import type { DeclarationFact } from "../src/calls.ts";
import type { CrawlTiming, Facts } from "../src/crawl.ts";
import { coversFromRecords, declarationPlacer, findNodeTest, findVitest, runTests, testsFromReport, testsToFile } from "../src/tests.ts";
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
  // src/a.ts:
  //  1 export function run() {
  //  2   return [1].map((x) => x);
  //  3 }
  //  4 export const ops = { inc: (x) => x + 1 };
  //  5 export class Box {
  //  6   open() { return () => 1; }
  //  7 }
  //  8 export class Bag {
  //  9   open() { return 2; }
  // 10 }
  const decl = (key: string, kind: DeclarationFact["kind"], [line, column]: number[], [endLine, endColumn]: number[]): DeclarationFact => ({
    key,
    ref: `${key}@abc123`,
    kind,
    exported: true,
    file: key.slice(0, key.indexOf("#")),
    line,
    endLine,
    column,
    endColumn,
  });
  const declarations = [
    decl("src/a.ts#run", "function", [1, 0], [3, 1]),
    decl("src/a.ts#Box.open", "method", [6, 2], [6, 28]),
    decl("src/a.ts#Bag.open", "method", [9, 2], [9, 22]),
  ];
  const at = (line: number, column: number, name = "") => ({ file: "src/a.ts", line, column, name });

  it("places a function in the declaration whose span holds its start", () => {
    const place = declarationPlacer(declarations);
    // `run` itself, the arrow inside it, and the arrow inside Box's `open`.
    expect(place(at(1, 7, "run"))?.key).toBe("src/a.ts#run");
    expect(place(at(2, 17))?.key).toBe("src/a.ts#run");
    expect(place(at(6, 18))?.key).toBe("src/a.ts#Box.open");
    // Two methods V8 names the same are told apart by where they are.
    expect(place(at(9, 2, "open"))?.key).toBe("src/a.ts#Bag.open");
    // A span holds its first place and not the one just past its end.
    expect(place(at(3, 0))?.key).toBe("src/a.ts#run");
    expect(place(at(3, 1))).toBeNull();
    // In no declaration: an arrow in a top-level object, a class's own body, a file with none.
    expect(place(at(4, 26, "inc"))).toBeNull();
    expect(place(at(5, 17, "<instance_members_initializer>"))).toBeNull();
    expect(place({ file: "src/b.ts", line: 1, column: 0, name: "" })).toBeNull();
  });

  it("takes the innermost declaration when spans nest", () => {
    const outer = decl("src/a.ts#outer", "function", [1, 0], [10, 1]);
    expect(declarationPlacer([outer, ...declarations])(at(2, 17))?.key).toBe("src/a.ts#run");
    expect(declarationPlacer([...declarations, outer])(at(2, 17))?.key).toBe("src/a.ts#run");
    expect(declarationPlacer([outer, ...declarations])(at(5, 17))?.key).toBe("src/a.ts#outer");
  });

  it("joins the records to the tests' ids, sorts the refs and lists what is in no declaration", () => {
    const { covers, unplaced } = coversFromRecords(
      [
        {
          file: path.join(repo, "test", "a.test.ts"),
          tests: [
            { name: "s › t", ran: [at(6, 18), at(1, 7, "run"), at(2, 17), { file: "test/a.test.ts", line: 3, column: 2, name: "" }] },
            { name: "s › t", ran: [at(4, 26, "inc"), at(5, 17, "<instance_members_initializer>"), at(4, 20)] },
            { name: "skipped", ran: null },
          ],
        },
      ],
      repo,
      declarations,
    );
    expect(Object.fromEntries(covers)).toEqual({
      "test/a.test.ts::s › t": ["src/a.ts#Box.open@abc123", "src/a.ts#run@abc123"],
      "test/a.test.ts::s › t#2": [],
      "test/a.test.ts::skipped": [],
    });
    // The test file's own callback is not listed: the file has no declarations.
    expect(unplaced).toEqual(["src/a.ts:4:20 (anonymous)", "src/a.ts:4:26 inc", "src/a.ts:5:17 <instance_members_initializer>"]);
  });
});

describe("covers in a repo built from arrow callbacks", () => {
  const arrows = path.join(here, "fixtures", "arrows");
  let facts: Facts;
  let run: ReturnType<typeof testsToFile>;
  beforeAll(() => {
    rmSync(path.join(arrows, ".glassbox"), { recursive: true, force: true });
    facts = crawlToFile(arrows).facts;
    run = testsToFile(arrows, facts.declarations);
  }, 60_000);
  afterAll(() => {
    rmSync(path.join(arrows, ".glassbox"), { recursive: true, force: true });
  });

  it("counts each callback in the declaration it is written in, through Vite's source map", () => {
    if (!run.results) throw new Error(run.reason);
    const ref = (key: string) => facts.declarations.find((d) => d.key === key)!.ref;
    expect(Object.fromEntries(run.results.tests.map((t) => [t.name, t.covers]))).toEqual({
      // makeAdder's outer arrow ran while the test file loaded; the test ran only the inner one.
      "arrows › runs only the inner arrow": [ref("src/arrows.ts#makeAdder")],
      "arrows › totals through a reduce callback": [ref("src/arrows.ts#total")],
      // `twice` is a named function nested in evens, not a declaration of its own.
      "arrows › doubles the evens through a named nested function": [ref("src/arrows.ts#evens")],
      // Bag's `size` is not run, nor Box's `size` of the same name.
      "arrows › sorts a bag through a compare arrow": [ref("src/arrows.ts#Bag.constructor"), ref("src/arrows.ts#Bag.sorted")].sort(),
      // Vite's export getter for makeAdder ran, and is dropped.
      "arrows › reads an export without calling it": [],
      "arrows › calls an arrow in a top-level object": [],
      // Vitest's wrapper around lazy.ts ran, and is dropped.
      "arrows › imports a module during the test": [],
    });
  });

  it("drops Vitest's wrapper and Vite's export getters, and lists only the repo's own functions outside declarations", () => {
    if (!run.results) throw new Error(run.reason);
    // The column is where the map's nearest mark before the function is (`inc`, `map`), so only lines are checked.
    const lineOf = (file: string, text: string) =>
      readFileSync(path.join(arrows, file), "utf8")
        .split(/\r?\n/)
        .findIndex((l) => l.includes(text)) + 1;
    expect(run.unplaced.map((u) => u.replace(/:\d+ /, " "))).toEqual([
      // Bag's field initialiser starts in its class body, outside its members.
      `src/arrows.ts:${lineOf("src/arrows.ts", "export class Bag {")} <instance_members_initializer>`,
      `src/arrows.ts:${lineOf("src/arrows.ts", "inc:")} inc`,
      // Ran while lazy.ts loaded, during the test.
      `src/lazy.ts:${lineOf("src/lazy.ts", ".map(")} (anonymous)`,
    ]);
  });
});

describe("glassbox crawl runs the repo's node --test", () => {
  const nodeRepo = path.join(here, "fixtures", "node-test");
  let facts: Facts;
  let results: TestResults;
  let lines: string[] = [];
  beforeAll(() => {
    rmSync(path.join(nodeRepo, ".glassbox"), { recursive: true, force: true });
    expect(main(["crawl", nodeRepo], (l) => lines.push(l))).toBe(0);
    facts = JSON.parse(readFileSync(path.join(nodeRepo, ".glassbox", "facts.json"), "utf8"));
    results = JSON.parse(readFileSync(path.join(nodeRepo, ".glassbox", "test-results.json"), "utf8"));
  }, 60_000);
  afterAll(() => {
    rmSync(path.join(nodeRepo, ".glassbox"), { recursive: true, force: true });
  });

  it("records each test's name and whether it passed (proves c1)", () => {
    expect(results.format).toBe(1);
    expect(results.runner).toEqual({ name: "node", version: process.version.slice(1) });
    expect(results.tests.map((t) => [t.id, t.status])).toEqual([
      ["test/add.test.ts::add › adds two numbers", "passed"],
      ["test/add.test.ts::add › wrong on purpose › fails", "failed"],
      ["test/add.test.ts::add › is skipped", "skipped"],
      ["test/shout.test.ts::shouts", "passed"],
    ]);
    expect(lines[2]).toContain(`4 tests, 2 passed, 1 failed, 1 skipped (node ${process.version.slice(1)}); 2 of 3 declarations run by a test`);
  });

  it("links each test only to the code it ran, in the .ts file (proves c1, c2)", () => {
    const ref = (key: string) => facts.declarations.find((d) => d.key === key)!.ref;
    expect(Object.fromEntries(results.tests.map((t) => [t.id, t.covers]))).toEqual({
      "test/add.test.ts::add › adds two numbers": [ref("src/add.ts#add")],
      // A failing test ran what it ran; neverCalled and shout are not its.
      "test/add.test.ts::add › wrong on purpose › fails": [ref("src/add.ts#add")],
      "test/add.test.ts::add › is skipped": [],
      "test/shout.test.ts::shouts": [ref("src/shout.ts#shout")],
    });
  });

  it("leaves nothing of its hooks in the repo and puts the run's time in crawl-timing.json", () => {
    expect(existsSync(path.join(nodeRepo, ".glassbox", "node-test"))).toBe(false);
    const timing: CrawlTiming = JSON.parse(readFileSync(path.join(nodeRepo, ".glassbox", "crawl-timing.json"), "utf8"));
    expect(Object.keys(timing.tests!)).toEqual(["node", "run", "total"]);
  });

  it("reads the node arguments from the test script, and lets Vitest win (proves c3)", () => {
    expect(findNodeTest(nodeRepo)).toEqual({ args: ["--test"], version: process.version.slice(1) });
    const repo = mkdtempSync(path.join(tmpdir(), "glassbox-node-script-"));
    try {
      const script = (test: string, extra: object = {}) => writeFileSync(path.join(repo, "package.json"), JSON.stringify({ scripts: { test }, ...extra }));
      script("FOO=1 node --test --test-reporter=spec test/*.test.ts && echo done");
      expect(findNodeTest(repo)).toEqual({ args: ["--test", "test/*.test.ts"], version: process.version.slice(1) });
      script("vitest run");
      expect(findNodeTest(repo)).toEqual({ reason: "its test script doesn't run node" });
      script("node build.js");
      expect(findNodeTest(repo)).toEqual({ reason: "its test script doesn't use node --test" });
      // Vitest listed as well (found through the workspace's hoisted copy): Vitest runs, not node --test.
      script("node --test", { devDependencies: { vitest: "*" } });
      const run = runTests(repo, []);
      expect(run.results?.runner.name).toBe("vitest");
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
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
    // Past Vitest's 10 s default when ufo's suite runs beside it.
  }, 60_000);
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
    expect(lines[3]).toMatch(/^glassbox: the test run took [\d.]+ ms; in crawl-timing\.json as tests$/);
  });

  it("adds the test run's time to crawl-timing.json, keeping the crawl's", () => {
    const timing: CrawlTiming = JSON.parse(readFileSync(path.join(fixture, ".glassbox", "crawl-timing.json"), "utf8"));
    expect(Object.keys(timing)).toEqual(["format", "commit", "tools", "factsSha256", "steps", "tests"]);
    expect(timing.steps.total).toBeGreaterThan(0);
    expect(Object.keys(timing.tests!)).toEqual(["vitest", "run", "total"]);
    expect(timing.tests!.vitest).toBe(vitestVersion);
    expect(timing.tests!.run).toBeGreaterThan(0);
    expect(timing.tests!.total).toBeGreaterThanOrEqual(timing.tests!.run);
  });

  it("writes sorted keys, no times, and the same bytes on a second run", () => {
    expect(first.slice(0, 20)).toMatch(/^\{\n {2}"commit": /);
    expect(first).not.toMatch(/duration|time/i);
    expect(main(["crawl", fixture], () => {})).toBe(0);
    expect(readFileSync(resultsFile, "utf8")).toBe(first);
  }, 60_000);

  it("skips the run with --no-tests", () => {
    rmSync(resultsFile);
    const out: string[] = [];
    expect(main(["crawl", "--no-tests", fixture], (l) => out.push(l))).toBe(0);
    expect(existsSync(resultsFile)).toBe(false);
    expect(existsSync(path.join(fixture, ".glassbox", "facts.json"))).toBe(true);
    expect(out[2]).toBe("glassbox: tests not run (--no-tests)");
    const timing: CrawlTiming = JSON.parse(readFileSync(path.join(fixture, ".glassbox", "crawl-timing.json"), "utf8"));
    expect(timing.tests).toBeNull();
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
