// glassbox crawl running a repo's own Vitest suite into .glassbox/test-results.json.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { headCommit } from "../src/git.ts";
import { main } from "../src/main.ts";
import { findVitest, testsFromReport } from "../src/tests.ts";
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
      { id: "test/a.test.ts::x › y › same", file: "test/a.test.ts", name: "x › y › same", status: "passed" },
      { id: "test/a.test.ts::top", file: "test/a.test.ts", name: "top", status: "skipped" },
      { id: "test/a.test.ts::x › y › same#2", file: "test/a.test.ts", name: "x › y › same", status: "skipped" },
      { id: "test/a.test.ts::x › y › same#3", file: "test/a.test.ts", name: "x › y › same", status: "skipped" },
      { id: "test/b.test.ts::b › z", file: "test/b.test.ts", name: "b › z", status: "passed" },
      { id: "test/b.test.ts::b › a", file: "test/b.test.ts", name: "b › a", status: "failed" },
    ]);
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
    ]);
    expect(results.tests[3]).toEqual({ id: "test/add.test.ts::add › adds 0 and 0#2", file: "test/add.test.ts", name: "add › adds 0 and 0", status: "passed" });
  });

  it("doesn't fail the crawl when a test fails, and says what it wrote", () => {
    expect(code).toBe(0);
    expect(lines[2]).toBe(`glassbox: wrote ${resultsFile}: 7 tests, 4 passed, 1 failed, 2 skipped (vitest ${vitestVersion})`);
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
