// Running a .NET repo's tests with coverage (architecture note §3). The parsing tests need no SDK; the
// run of the fixture solution needs the .NET SDK (8 or later) and the coverlet.collector package, and
// is skipped without the SDK.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { DeclarationFact } from "../src/calls.ts";
import { COVERLET_VERSION, classFilter,coverletTargets, coveredRefs, ownName, readTrx, shortClass, statusOfOutcome } from "../src/dotnet-tests.ts";
import { main } from "../src/main.ts";
import type { TestResults } from "../src/tests.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, "fixtures", "dotnet");

function hasSdk(): boolean {
  const r = spawnSync("dotnet", ["--list-sdks"], { encoding: "utf8" });
  if (r.error || r.status !== 0) return false;
  return r.stdout.split("\n").some((l) => Number.parseInt(l, 10) >= 8);
}

const TRX = `<?xml version="1.0" encoding="utf-8"?>
<TestRun>
  <Results>
    <UnitTestResult executionId="e1" testId="t1" testName="Ns.Maths.Adds(x: &quot;a&amp;b&quot;)" outcome="Passed" />
    <UnitTestResult executionId="e2" testId="t2" testName="Ns.Maths.Breaks" outcome="Failed" />
    <UnitTestResult executionId="e3" testId="t3" testName="Ns.Maths.Later" outcome="NotExecuted" />
  </Results>
  <TestDefinitions>
    <UnitTest name="a" id="t1"><TestMethod className="Ns.Maths" name="Adds" /></UnitTest>
    <UnitTest name="b" id="t2"><TestMethod className="Ns.Maths" name="Breaks" /></UnitTest>
    <UnitTest name="c" id="t3"><TestMethod className="Ns.Maths" name="Later" /></UnitTest>
  </TestDefinitions>
</TestRun>`;

const decl = (key: string, file: string, line: number, endLine: number): DeclarationFact =>
  ({ key, ref: `${key}@abc123`, kind: "method", exported: true, file, line, endLine, column: 0, endColumn: 1 }) as DeclarationFact;

describe("reading a .NET test run", () => {
  it("reads each result with its class, and a theory case by its own name", () => {
    expect(readTrx(TRX)).toEqual([
      { className: "Ns.Maths", testName: 'Ns.Maths.Adds(x: "a&b")', outcome: "Passed" },
      { className: "Ns.Maths", testName: "Ns.Maths.Breaks", outcome: "Failed" },
      { className: "Ns.Maths", testName: "Ns.Maths.Later", outcome: "NotExecuted" },
    ]);
    expect(ownName("Ns.Maths", 'Ns.Maths.Adds(x: "a&b")')).toBe('Adds(x: "a&b")');
    expect(shortClass("Ns.Outer+Inner")).toBe("Outer.Inner");
  });

  it("reads trx outcomes as passed, failed or skipped (proves c1)", () => {
    expect(["Passed", "Failed", "Error", "Timeout", "NotExecuted", "Inconclusive", ""].map(statusOfOutcome)).toEqual([
      "passed",
      "failed",
      "failed",
      "failed",
      "skipped",
      "skipped",
      "skipped",
    ]);
  });

  it("places the lines a class hit in the innermost declaration holding them", () => {
    const cobertura = `<coverage><sources><source>${fixture}/</source></sources><packages><package><classes>
      <class name="A" filename="src/Account.cs"><methods><method name="Add"><lines>
        <line number="6" hits="3" /><line number="7" hits="0" /><line number="12" hits="1" /><line number="30" hits="9" />
      </lines></method></methods></class></classes></package></packages></coverage>`;
    const declarations = [
      decl("src/Account.cs#Account.Outer", "src/Account.cs", 5, 20),
      decl("src/Account.cs#Account.Inner", "src/Account.cs", 10, 14),
      decl("src/Account.cs#Account.Other", "src/Account.cs", 25, 28),
    ];
    // Line 6 is in Outer only, line 12 in Inner (inside Outer too); line 7 had no hits; line 30 is in no declaration.
    expect([...coveredRefs(cobertura, fixture, declarations)].sort()).toEqual([
      "src/Account.cs#Account.Inner@abc123",
      "src/Account.cs#Account.Outer@abc123",
    ]);
  });

  it("filters a class's tests exactly, so a class whose name contains another's is not picked", () => {
    const t = (className: string, testName: string) => ({ className, testName, outcome: "Passed" });
    const tests = [t("StampTests", "StampTests.Adds"), t("OtherStampTests", "OtherStampTests.Adds"), t("Ns.Foo", "Ns.Foo.Run(x: 1)"), t("Ns.Foo", "Ns.Foo.Run(x: 2)"), t("Ns.Foo.Bar", "Ns.Foo.Bar.Run")];
    expect(classFilter("StampTests", tests)).toBe("FullyQualifiedName=StampTests.Adds");
    expect(classFilter("Ns.Foo", tests)).toBe("FullyQualifiedName=Ns.Foo.Run");
  });

  it("adds coverlet.collector through a targets file that keeps the repo's own", () => {
    const text = coverletTargets();
    expect(text).toContain(`coverlet.collector" Version="${COVERLET_VERSION}"`);
    expect(text).toContain("GetPathOfFileAbove('Directory.Build.targets'");
  });
});

describe.skipIf(!hasSdk())("crawling the fixture solution's tests", () => {
  const out: string[] = [];
  let first = "";
  let results: TestResults;
  const resultsFile = path.join(fixture, ".glassbox", "test-results.json");
  beforeAll(() => {
    rmSync(path.join(fixture, ".glassbox"), { recursive: true, force: true });
    expect(main(["crawl", fixture], (s) => out.push(s), () => {})).toBe(0);
    first = readFileSync(resultsFile, "utf8");
    results = JSON.parse(first) as TestResults;
  }, 900_000);

  const test = (name: string) => results.tests.find((t) => t.name === name)!;

  it("records every test's name, result and the methods it ran (proves c1)", () => {
    expect(results.runner.name).toBe("dotnet");
    expect(results.tests.map((t) => [t.id, t.status])).toEqual([
      ["tests/Ledger.Tests/AccountTests.cs::AccountTests › AddsNumbers(amount: 1)", "passed"],
      ["tests/Ledger.Tests/AccountTests.cs::AccountTests › AddsNumbers(amount: 2)", "passed"],
      ["tests/Ledger.Tests/AccountTests.cs::AccountTests › AddsNumbers(amount: 2)#2", "passed"],
      ["tests/Ledger.Tests/AccountTests.cs::AccountTests › AddsUp", "passed"],
      ["tests/Ledger.Tests/OutcomeTests.cs::FailingTests › CountsTwoEntries", "failed"],
      ["tests/Ledger.Tests/OutcomeTests.cs::SkippedTests › PrintsMoney", "skipped"],
      ["tests/Ledger.Tests/OutcomeTests.cs::StampTests › StampsNow", "passed"],
    ]);
    // A test that runs one method covers only it.
    expect(test("StampTests › StampsNow").covers.map((r) => r.slice(0, r.indexOf("@")))).toEqual(["src/Ledger/Stamp.cs#Stamp.Now"]);
    expect(test("StampTests › StampsNow").coverage).toBeUndefined();
    // A failing test still covers what it ran; a skipped one ran nothing.
    expect(test("FailingTests › CountsTwoEntries").covers.map((r) => r.slice(0, r.indexOf("@")))).toContain("src/Ledger/Account.cs#Account.Count");
    expect(test("SkippedTests › PrintsMoney").covers).toEqual([]);
    const facts = JSON.parse(readFileSync(path.join(fixture, ".glassbox", "facts.json"), "utf8")) as { declarations: { ref: string }[] };
    const refs = new Set(facts.declarations.map((d) => d.ref));
    for (const t of results.tests) for (const r of t.covers) expect(refs.has(r)).toBe(true);
  });

  it("lists theory cases one per case and numbers a repeated name (proves c2)", () => {
    const cases = results.tests.filter((t) => t.name.startsWith("AccountTests › AddsNumbers"));
    expect(cases.map((t) => t.id.slice(t.id.indexOf("::") + 2))).toEqual([
      "AccountTests › AddsNumbers(amount: 1)",
      "AccountTests › AddsNumbers(amount: 2)",
      "AccountTests › AddsNumbers(amount: 2)#2",
    ]);
  });

  it("says coverage is per class where tests in a class can't be told apart (proves c3)", () => {
    expect(results.coverage).toBe("per-class");
    expect(results.tests.filter((t) => t.coverage === "per-class").map((t) => t.file)).toEqual(Array(4).fill("tests/Ledger.Tests/AccountTests.cs"));
    expect(out.join("\n")).toContain("coverage is per class");
  });

  it("records the run time against a plain dotnet test in crawl-timing.json (proves c1)", () => {
    const timing = JSON.parse(readFileSync(path.join(fixture, ".glassbox", "crawl-timing.json"), "utf8")) as { tests: { dotnet: string; run: number; plain: number; runs: number } };
    expect(timing.tests.dotnet).toMatch(/^\d+\./);
    expect(timing.tests.run).toBeGreaterThan(0);
    expect(timing.tests.plain).toBeGreaterThan(0);
    // The run for the results, then one per class that ran a test (the skipped class ran none).
    expect(timing.tests.runs).toBe(4);
  });

  it("leaves no temporary files behind, and gives byte-identical results on a second run (proves c1)", () => {
    expect(existsSync(path.join(fixture, ".glassbox", "dotnet-test"))).toBe(false);
    expect(main(["crawl", fixture], () => {}, () => {})).toBe(0);
    expect(readFileSync(resultsFile, "utf8")).toBe(first);
  }, 900_000);
});
