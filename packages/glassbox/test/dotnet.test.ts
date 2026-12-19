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
  ["src/Ledger/Rules.cs#AuditLog.Record", "method", 25, 27, "public void Record(string note)"],
  ["src/Ledger/Rules.cs#LimitRule.Check", "method", 15, 15, "public string Check(Money amount)"],
  ["src/Ledger/Rules.cs#Validator.All", "method", 47, 47, "public IEnumerable<string> All("],
  ["src/Ledger/Rules.cs#Validator.Run", "method", 41, 45, "public string Run(Money amount)"],
  ["src/Ledger/Rules.cs#Validator.Show", "method", 49, 49, "static string Show(Money amount)"],
  ["src/Ledger/Rules.cs#Validator.constructor", "constructor", 35, 39, "public Validator(IRule rule"],
  ["src/Ledger/Rules.cs#ZeroRule.Check", "method", 20, 20, "public string Check(Money amount)"],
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
      "src/Ledger/Rules.cs",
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

  // [from, to, kind, line, loose]: the call site's file is `from`'s file.
  const EDGES: [string, string, string, number, boolean][] = [
    ["src/Api/Program.cs#<module>", "lib:EndpointRouteBuilderExtensions.MapGet", "call", 8, false],
    ["src/Api/Program.cs#<module>", "lib:WebApplication.CreateBuilder", "call", 3, false],
    ["src/Api/Program.cs#<module>", "lib:WebApplication.Run", "call", 10, false],
    ["src/Api/Program.cs#<module>", "lib:WebApplicationBuilder.Build", "call", 4, false],
    ["src/Api/Program.cs#<module>", "src/Ledger/Account.cs#Account.Balance", "getter", 8, false],
    ["src/Api/Program.cs#<module>", "src/Ledger/Account.cs#Account.constructor(string)", "new", 6, false],
    ["src/Api/Program.cs#<module>", "src/Ledger/Money.cs#Money.ToString", "call", 8, false],
    ["src/Ledger/Account.cs#<module>", "lib:List", "new", 5, false],
    ["src/Ledger/Account.cs#Account.Add(Money)", "lib:List.Add", "call", 34, false],
    ["src/Ledger/Account.cs#Account.Add(Money,string)", "src/Ledger/Account.cs#Account.Add(Money)", "call", 41, false],
    ["src/Ledger/Account.cs#Account.Add(decimal)", "src/Ledger/Account.cs#Account.Add(Money)", "call", 37, false],
    ["src/Ledger/Account.cs#Account.Add(decimal)", "src/Ledger/Money.cs#Money.constructor", "new", 37, false],
    ["src/Ledger/Account.cs#Account.Balance", "src/Ledger/Money.cs#Money.constructor", "new", 22, false],
    ["src/Ledger/Account.cs#Account.Balance", "src/Ledger/Money.cs#Money.operator +", "call", 23, false],
    ["src/Ledger/Account.cs#Account.constructor()", "src/Ledger/Account.cs#Account.constructor(string)", "call", 12, false],
    ["src/Ledger/Money.cs#Money.ToString", "lib:Decimal.ToString", "call", 13, false],
    ["src/Ledger/Money.cs#Money.operator +", "src/Ledger/Money.cs#Money.constructor", "new", 9, false],
    ["src/Ledger/Rules.cs#IAudit.Record", "src/Ledger/Rules.cs#AuditLog.Record", "dispatch", 10, false],
    ["src/Ledger/Rules.cs#IRule.Check", "src/Ledger/Rules.cs#LimitRule.Check", "dispatch", 5, true],
    ["src/Ledger/Rules.cs#IRule.Check", "src/Ledger/Rules.cs#ZeroRule.Check", "dispatch", 5, true],
    ["src/Ledger/Rules.cs#LimitRule.Check", "src/Ledger/Money.cs#Money.ToString", "call", 15, false],
    ["src/Ledger/Rules.cs#Validator.All", "lib:Enumerable.Select", "call", 47, false],
    ["src/Ledger/Rules.cs#Validator.All", "src/Ledger/Rules.cs#Validator.Show", "reference", 47, false],
    ["src/Ledger/Rules.cs#Validator.Run", "src/Ledger/Rules.cs#AuditLog.Record", "call", 43, false],
    ["src/Ledger/Rules.cs#Validator.Run", "src/Ledger/Rules.cs#LimitRule.Check", "call", 44, true],
    ["src/Ledger/Rules.cs#Validator.Run", "src/Ledger/Rules.cs#ZeroRule.Check", "call", 44, true],
    ["src/Ledger/Rules.cs#Validator.Show", "src/Ledger/Account.cs#Account.Count", "getter", 49, false],
    ["src/Ledger/Rules.cs#Validator.Show", "src/Ledger/Account.cs#Account.constructor()", "new", 49, false],
    ["src/Ledger/Rules.cs#Validator.Show", "src/Ledger/Money.cs#Money.ToString", "call", 49, false],
  ];

  it("lists every call, new, property read and method used as a value, edge for edge, each with refs (proves c1)", () => {
    expect(facts.calls.map((c) => [c.from, c.to, c.kind, c.line, c.loose])).toEqual(EDGES);
    const refs = new Map(facts.declarations.map((d) => [d.key, d.ref]));
    for (const c of facts.calls) {
      expect(c.file).toBe(c.from.slice(0, c.from.indexOf("#")));
      const module = facts.modules.find((m) => m.file === c.file)!;
      expect(c.fromRef).toBe(refs.get(c.from) ?? module.ref);
      expect(c.toRef).toBe(refs.get(c.to) ?? null);
    }
  });

  it("reaches each class that implements an interface, loose when there is more than one (proves c2)", () => {
    // IRule has two implementations: both edges, from the call and from the interface member, are loose.
    const rule = facts.calls.filter((c) => c.to.endsWith("Rule.Check") && c.from.includes("Validator.Run"));
    expect(rule.map((c) => [c.to, c.loose])).toEqual([
      ["src/Ledger/Rules.cs#LimitRule.Check", true],
      ["src/Ledger/Rules.cs#ZeroRule.Check", true],
    ]);
    // IAudit has one: not loose.
    const audit = facts.calls.filter((c) => c.to === "src/Ledger/Rules.cs#AuditLog.Record");
    expect(audit.map((c) => [c.kind, c.loose])).toEqual([["dispatch", false], ["call", false]]);
  });

  it("puts every method in exactly one proposed group, made as for TypeScript (proves c3)", () => {
    const members = facts.clusters.flatMap((c) => c.members);
    expect(members.slice().sort()).toEqual(facts.declarations.map((d) => d.ref).sort());
    expect(new Set(members).size).toBe(members.length);
    // Calls that are sure tie declarations of different classes together: Account's own methods share a group.
    const group = (key: string) => facts.clusters.find((c) => c.members.includes(facts.declarations.find((d) => d.key === key)!.ref))!;
    expect(group("src/Ledger/Account.cs#Account.Add(decimal)")).toBe(group("src/Ledger/Account.cs#Account.Add(Money)"));
  });

  it("gives byte-identical facts on two crawls of the same commit (proves c4)", () => {
    expect(factsText(crawl(fixture))).toBe(factsText(facts));
  }, 120_000);

  it("crawls the one project --solution names (proves c1)", () => {
    const one = crawl(fixture, { solution: "src/Ledger/Ledger.csproj" });
    expect(one.modules.map((m) => m.file)).toEqual(facts.modules.map((m) => m.file).filter((f) => f.startsWith("src/Ledger/")));
  }, 120_000);
});
