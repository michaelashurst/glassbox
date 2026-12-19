// The .NET reader: glassbox crawl on the fixture solution in test/fixtures/dotnet (a class library, a
// minimal API and an xUnit project). The tests that run the Roslyn helper need the .NET SDK (8 or
// later) and are skipped without it; CI installs it. The SDK-missing and reader-choice tests don't.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { crawl, factsText } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { CrawlInputError, pickDotnetEntry } from "../src/dotnet.ts";
import { main } from "../src/main.ts";
import { contentHash } from "../src/refs.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, "fixtures", "dotnet");

function hasSdk(): boolean {
  const r = spawnSync("dotnet", ["--list-sdks"], { encoding: "utf8" });
  if (r.error || r.status !== 0) return false;
  return r.stdout.split("\n").some((l) => Number.parseInt(l, 10) >= 8);
}
const sdk = hasSdk();

/** Every declaration the fixture should give: key, kind, first and last line, and how its source starts. */
const EXPECTED: [key: string, kind: string, line: number, endLine: number, starts: string][] = [
  ["src/Api/Program.cs#Greeter.Hello", "method", 14, 14, "public static string Hello"],
  ["src/Ledger/Account.cs#Account.Add(Money)", "method", 32, 35, "public void Add(Money amount)"],
  ["src/Ledger/Account.cs#Account.Add(Money,string)", "method", 39, 43, "public void Add(Money amount, string note)"],
  ["src/Ledger/Account.cs#Account.Add(decimal)", "method", 37, 37, "public void Add(decimal amount)"],
  ["src/Ledger/Account.cs#Account.Balance", "getter", 20, 25, "get"],
  ["src/Ledger/Account.cs#Account.Count", "getter", 28, 28, "public int Count"],
  ["src/Ledger/Account.cs#Account.constructor()", "constructor", 12, 14, "public Account()"],
  ["src/Ledger/Account.cs#Account.constructor(string)", "constructor", 7, 10, "public Account(string owner)"],
  ["src/Ledger/Migrations/20240101000000_Init.cs#Init.Up", "method", 5, 7, "protected void Up()"],
  ["src/Ledger/Money.cs#Money.ToString", "method", 11, 14, "public override string ToString()"],
  ["src/Ledger/Money.cs#Money.constructor", "constructor", 5, 5, "public Money(decimal amount)"],
  ["src/Ledger/Money.cs#Money.operator +", "method", 9, 9, "public static Money operator +"],
  ["src/Ledger/Stamp.cs#Stamp.Now", "method", 10, 10, "public static string Now()"],
  ["src/Ledger/Widgets.g.cs#Widgets.Count", "method", 5, 5, "public static int Count()"],
];

describe("choosing the reader", () => {
  it("picks the .NET reader for a solution at the top of the repo, and only then", () => {
    expect(pickDotnetEntry(fixture)).toBe(path.join(fixture, "Fixture.sln"));
    expect(pickDotnetEntry(path.join(here, "fixtures", "sample"))).toBeNull();
  });

  it("takes the file --solution names, wherever it is", () => {
    expect(pickDotnetEntry(path.join(here, "fixtures", "sample"), path.join(fixture, "src", "Ledger", "Ledger.csproj"))).toBe(
      path.join(fixture, "src", "Ledger", "Ledger.csproj"),
    );
    expect(() => pickDotnetEntry(fixture, "nothing.sln")).toThrow(CrawlInputError);
  });

  it("leaves a TypeScript repo's facts without a language key (proves c4)", () => {
    const facts = crawl(path.join(here, "fixtures", "sample"));
    expect(facts).not.toHaveProperty("language");
    expect(facts.crawler.typescript).toBeTypeOf("string");
  });
});

describe("without the .NET SDK", () => {
  const savedPath = process.env.PATH;
  afterEach(() => {
    process.env.PATH = savedPath;
  });

  it("stops with exit 2 and says the SDK is needed (proves c3)", () => {
    process.env.PATH = "";
    const out: string[] = [];
    const err: string[] = [];
    const code = main(["crawl", fixture], (s) => out.push(s), (s) => err.push(s));
    expect(code).toBe(2);
    expect(err.join("\n")).toContain("needs the .NET SDK");
    expect(out).toEqual([]);
  });
});

describe.skipIf(!sdk)("crawling the fixture solution", () => {
  // Crawled in beforeAll: a skipped suite's body still runs, and must not need the SDK.
  let facts: Facts;
  beforeAll(() => {
    facts = crawl(fixture);
  }, 600_000);
  const text = (file: string) => readFileSync(path.join(fixture, file), "utf8");

  it("lists every non-test C# file, and the test project's files not at all (proves c1)", () => {
    expect(facts.language).toBe("csharp");
    expect(facts.modules.map((m) => m.file)).toEqual([
      "src/Api/Program.cs",
      "src/Ledger/Account.cs",
      "src/Ledger/Migrations/20240101000000_Init.cs",
      "src/Ledger/Money.cs",
      "src/Ledger/Stamp.cs",
      "src/Ledger/Widgets.g.cs",
    ]);
    for (const m of facts.modules) {
      expect(m.ref).toBe(`${m.file}#*@${contentHash(text(m.file))}`);
      expect(m.lines).toBe(text(m.file).split("\n").length);
    }
  });

  it("lists every method, constructor and property with code, each with an evidence ref (proves c1)", () => {
    expect(facts.declarations.map((d) => [d.key, d.kind, d.line, d.endLine])).toEqual(EXPECTED.map(([key, kind, line, endLine]) => [key, kind, line, endLine]));
    expect(facts.declarations.map((d) => d.key)).toEqual(facts.declarations.map((d) => d.key).sort());
    for (const [key, , , , starts] of EXPECTED) {
      const d = facts.declarations.find((x) => x.key === key)!;
      expect(d.file).toBe(key.slice(0, key.indexOf("#")));
      // The span is what the ref hashes: the source from its start to its end, as the TypeScript reader does.
      const lines = text(d.file).split("\n");
      const source = [
        lines[d.line - 1]!.slice(d.column),
        ...lines.slice(d.line, d.endLine - 1),
        ...(d.endLine > d.line ? [lines[d.endLine - 1]!.slice(0, d.endColumn)] : []),
      ];
      if (d.endLine === d.line) source[0] = lines[d.line - 1]!.slice(d.column, d.endColumn);
      expect(source.join("\n").startsWith(starts)).toBe(true);
      expect(d.ref).toBe(`${key}@${contentHash(source.join("\n"))}`);
    }
    // Auto-properties have no code: no declaration for Owner or Label.
    expect(facts.declarations.some((d) => /Account\.(Owner|Label)/.test(d.key))).toBe(false);
  });

  it("lists overloads separately, each by its parameter types (proves c2)", () => {
    const adds = facts.declarations.filter((d) => d.key.startsWith("src/Ledger/Account.cs#Account.Add"));
    expect(adds.map((d) => d.key)).toEqual([
      "src/Ledger/Account.cs#Account.Add(Money)",
      "src/Ledger/Account.cs#Account.Add(Money,string)",
      "src/Ledger/Account.cs#Account.Add(decimal)",
    ]);
    expect(new Set(adds.map((d) => d.ref)).size).toBe(3);
  });

  it("marks generated files: migrations, *.g.cs and an auto-generated header (proves c2)", () => {
    expect(facts.modules.filter((m) => m.generated).map((m) => m.file)).toEqual([
      "src/Ledger/Migrations/20240101000000_Init.cs",
      "src/Ledger/Stamp.cs",
      "src/Ledger/Widgets.g.cs",
    ]);
  });

  it("gives byte-identical facts on two crawls of the same commit (proves c4)", () => {
    expect(factsText(crawl(fixture))).toBe(factsText(facts));
  }, 120_000);

  it("crawls the one project --solution names (proves c1)", () => {
    const one = crawl(fixture, { solution: "src/Ledger/Ledger.csproj" });
    expect(one.modules.map((m) => m.file)).toEqual(facts.modules.map((m) => m.file).filter((f) => f.startsWith("src/Ledger/")));
  }, 120_000);
});
