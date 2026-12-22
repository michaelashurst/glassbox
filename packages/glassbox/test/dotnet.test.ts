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
import { CrawlInputError, helperFailure, pickDotnetEntry } from "../src/dotnet.ts";
import { main } from "../src/main.ts";
import { contentHash } from "../src/refs.ts";
import { readCitedCode } from "../src/view/code.ts";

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
  ["src/Api/Controllers/AccountsController.cs#AccountsController.Add", "method", 18, 19, "[HttpPost]"],
  ["src/Api/Controllers/AccountsController.cs#AccountsController.Balance", "method", 12, 13, "[HttpGet]"],
  ["src/Api/Controllers/AccountsController.cs#AccountsController.Find", "method", 15, 16, '[HttpGet("{id}")]'],
  ["src/Api/Controllers/AccountsController.cs#AccountsController.Health", "method", 26, 27, '[HttpGet("~/health")]'],
  ["src/Api/Controllers/AccountsController.cs#AccountsController.NotAnAction", "method", 32, 34, "public void NotAnAction()"],
  ["src/Api/Controllers/AccountsController.cs#AccountsController.Remove", "method", 21, 24, '[HttpDelete("{id}")]'],
  ["src/Api/Controllers/AccountsController.cs#AccountsController.Rename", "method", 29, 30, '[HttpPut("[action]")]'],
  ["src/Api/Program.cs#Greeter.Hello", "method", 14, 14, "public static string Hello"],
  ["src/Api/Routes.cs#Handlers.Create", "method", 38, 38, "public static string Create"],
  ["src/Api/Routes.cs#Handlers.Remove", "method", 40, 42, "public static void Remove"],
  ["src/Api/Routes.cs#Routes.Map", "method", 5, 22, "public static void Map"],
  ["src/Api/Routes.cs#Routes.MapV2", "method", 30, 33, "static void MapV2"],
  ["src/Api/Routes.cs#Routes.MapV3", "method", 24, 27, "static void MapV3"],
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
  ["src/Ledger/Transfer.cs#Transfer.From", "getter", 25, 25, "public Account From"],
  ["src/Ledger/Transfer.cs#Transfer.Hidden", "method", 49, 51, "protected void Hidden()"],
  ["src/Ledger/Transfer.cs#Transfer.Reset", "method", 47, 47, "internal void Reset()"],
  ["src/Ledger/Transfer.cs#Transfer.Run", "method", 35, 45, "public Money Run("],
  ["src/Ledger/Transfer.cs#Transfer.constructor", "constructor", 18, 22, "public Transfer(Account from"],
  ["src/Ledger/Transfer.cs#Unlisted.Nope", "method", 71, 73, "public void Nope()"],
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

describe("a helper run that finds no MSBuild", () => {
  it("says the .NET SDK is needed, not a stack trace", () => {
    const e = helperFailure(1, "", "Unhandled exception. System.InvalidOperationException: No instances of MSBuild could be detected.\n   at Microsoft.Build.Locator");
    expect(e).toBeInstanceOf(CrawlInputError);
    expect(e.message).toContain("needs the .NET SDK");
    expect(e.message).not.toContain("at Microsoft");
  });
  it("keeps the last lines of any other failure", () => {
    const e = helperFailure(1, "error CS1002", "");
    expect(e).not.toBeInstanceOf(CrawlInputError);
    expect(e.message).toContain("error CS1002");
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
      "src/Api/Controllers/AccountsController.cs",
      "src/Api/Program.cs",
      "src/Api/Routes.cs",
      "src/Ledger/Account.cs",
      "src/Ledger/Migrations/20240101000000_Init.cs",
      "src/Ledger/Money.cs",
      "src/Ledger/Rules.cs",
      "src/Ledger/Stamp.cs",
      "src/Ledger/Transfer.cs",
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
    ["src/Api/Controllers/AccountsController.cs#<module>", "src/Ledger/Account.cs#Account.constructor(string)", "new", 10, false],
    ["src/Api/Controllers/AccountsController.cs#AccountsController.Add", "src/Ledger/Account.cs#Account.Add(decimal)", "call", 19, false],
    ["src/Api/Controllers/AccountsController.cs#AccountsController.Balance", "src/Ledger/Account.cs#Account.Balance", "getter", 13, false],
    ["src/Api/Controllers/AccountsController.cs#AccountsController.Balance", "src/Ledger/Money.cs#Money.ToString", "call", 13, false],
    ["src/Api/Program.cs#<module>", "lib:EndpointRouteBuilderExtensions.MapGet", "call", 8, false],
    ["src/Api/Program.cs#<module>", "lib:WebApplication.CreateBuilder", "call", 3, false],
    ["src/Api/Program.cs#<module>", "lib:WebApplication.Run", "call", 10, false],
    ["src/Api/Program.cs#<module>", "lib:WebApplicationBuilder.Build", "call", 4, false],
    ["src/Api/Program.cs#<module>", "src/Ledger/Account.cs#Account.Balance", "getter", 8, false],
    ["src/Api/Program.cs#<module>", "src/Ledger/Account.cs#Account.constructor(string)", "new", 6, false],
    ["src/Api/Program.cs#<module>", "src/Ledger/Money.cs#Money.ToString", "call", 8, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapDelete", "call", 12, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapGet", "call", 8, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapGet", "call", 19, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapGroup", "call", 10, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapGroup", "call", 16, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapGroup", "call", 19, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapGroup", "call", 21, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapPatch", "call", 11, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapPost", "call", 7, false],
    ["src/Api/Routes.cs#Routes.Map", "lib:EndpointRouteBuilderExtensions.MapPut", "call", 15, false],
    ["src/Api/Routes.cs#Routes.Map", "src/Api/Routes.cs#Handlers.Create", "reference", 7, false],
    ["src/Api/Routes.cs#Routes.Map", "src/Api/Routes.cs#Handlers.Remove", "reference", 12, false],
    ["src/Api/Routes.cs#Routes.Map", "src/Api/Routes.cs#Routes.MapV2", "call", 16, false],
    ["src/Api/Routes.cs#Routes.Map", "src/Api/Routes.cs#Routes.MapV3", "call", 21, false],
    ["src/Api/Routes.cs#Routes.MapV2", "lib:EndpointRouteBuilderExtensions.MapGet", "call", 32, false],
    ["src/Api/Routes.cs#Routes.MapV3", "lib:EndpointRouteBuilderExtensions.MapGet", "call", 26, false],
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
    ["src/Ledger/Transfer.cs#Transfer.Run", "lib:InvalidOperationException", "new", 37, false],
    ["src/Ledger/Transfer.cs#Transfer.Run", "src/Ledger/Account.cs#Account.Add(Money)", "call", 40, false],
    ["src/Ledger/Transfer.cs#Transfer.Run", "src/Ledger/Account.cs#Account.Add(Money)", "call", 41, false],
    ["src/Ledger/Transfer.cs#Transfer.Run", "src/Ledger/Account.cs#Account.Balance", "getter", 44, false],
    ["src/Ledger/Transfer.cs#Transfer.constructor", "lib:ArgumentNullException", "new", 20, false],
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

  it("lists each HTTP endpoint with its method, route and handler: controller actions and minimal APIs (proves c1)", () => {
    const ref = (key: string) => facts.declarations.find((d) => d.key === key)!.ref;
    const file = (f: string) => facts.modules.find((m) => m.file === f)!.ref;
    const controller = (name: string) => ref(`src/Api/Controllers/AccountsController.cs#AccountsController.${name}`);
    const map = ref("src/Api/Routes.cs#Routes.Map");
    expect(facts.entry_points).toEqual([
      // The class route `api/[controller]` and the action's own, combined.
      { kind: "route", method: "GET", path: "/api/Accounts", handler: controller("Balance") },
      { kind: "route", method: "POST", path: "/api/Accounts", handler: controller("Add") },
      // `[action]` is the method's name.
      { kind: "route", method: "PUT", path: "/api/Accounts/Rename", handler: controller("Rename") },
      { kind: "route", method: "DELETE", path: "/api/Accounts/{id}", handler: controller("Remove") },
      { kind: "route", method: "GET", path: "/api/Accounts/{id}", handler: controller("Find") },
      // A top-level `MapGet` with a lambda: the handler is the file it is in.
      { kind: "route", method: "GET", path: "/balance", handler: file("src/Api/Program.cs") },
      // `~/` starts from the root, not from the controller's route.
      { kind: "route", method: "GET", path: "/health", handler: controller("Health") },
      // A lambda inside a method: the method that registers it.
      { kind: "route", method: "GET", path: "/ping", handler: map },
      // A method group names its handler.
      { kind: "route", method: "POST", path: "/transfers", handler: ref("src/Api/Routes.cs#Handlers.Create") },
      // `MapGroup("/v1")` in front, through a local variable.
      { kind: "route", method: "DELETE", path: "/v1/accounts/{id}", handler: ref("src/Api/Routes.cs#Handlers.Remove") },
      { kind: "route", method: "PATCH", path: "/v1/accounts/{id}", handler: map },
      // A group passed to a helper: `MapV2(app.MapGroup("/v2"))` keeps its prefix inside the helper.
      { kind: "route", method: "GET", path: "/v2/status", handler: ref("src/Api/Routes.cs#Routes.MapV2") },
    ]);
    // Not an action (no verb attribute) and not a constant route: neither is listed.
    expect(facts.entry_points!.some((e) => e.kind === "route" && ("handler" in e) && e.handler === controller("Health") && e.method !== "GET")).toBe(false);
    expect(JSON.stringify(facts.entry_points)).not.toContain("dynamic");
    expect(JSON.stringify(facts.entry_points)).not.toContain("NotAnAction");
    // Under a MapGroup whose prefix is not constant (directly, or through a helper): left out.
    expect(JSON.stringify(facts.entry_points)).not.toContain("groupless");
    expect(JSON.stringify(facts.entry_points)).not.toContain("helperless");
  });

  it("lists a library's public types and members as its boundary, with signatures and doc summaries (proves c2)", () => {
    const exp = (name: string) => facts.boundary.exports.find((e) => e.name === name)!;
    // Only public types: `Unlisted` is internal. The Api project is an app, so Greeter is not a boundary.
    expect(facts.boundary.exports.map((e) => e.name)).toEqual([
      "Account", "Init", "Money", "AuditLog", "IAudit", "IRule", "LimitRule", "Validator", "ZeroRule", "Stamp",
      "ITransferListener", "Outcome", "Transfer", "Widgets",
    ]);
    expect(facts.boundary.entries).toContain("src/Ledger/Transfer.cs");
    expect(facts.boundary.entries).not.toContain("src/Api/Program.cs");

    const transfer = exp("Transfer");
    expect(transfer.signature).toBe("public class Transfer");
    expect(transfer.summary).toBe("Moves money from one Account to another.");
    expect(transfer.ref).toMatch(/^src\/Ledger\/Transfer\.cs#Transfer@[0-9a-f]{6}$/);
    // Public members only: no private fields, no internal Reset, no protected Hidden.
    expect(transfer.members!.map((m) => [m.kind, m.name, m.signature])).toEqual([
      ["other", "Limit", "public const decimal Limit = 1000m"],
      ["constructor", "constructor", "public Transfer(Account from, Account to)"],
      ["property", "From", "public Account From { get; }"],
      ["property", "Runs", "public int Runs { get; }"],
      ["method", "Run", "public Money Run(Money amount, bool dryRun = false)"],
    ]);
    const run = transfer.members!.find((m) => m.name === "Run")!;
    // Summary: the first paragraph only. Throws: in the member's own body, at their lines.
    expect(run.summary).toBe("Moves amount and returns the new balance.");
    expect(run.throws).toEqual([{ what: "new InvalidOperationException", line: 37 }]);
    expect(run.type).toBe("Money");
    expect(run.ref).toBe(facts.declarations.find((d) => d.key === "src/Ledger/Transfer.cs#Transfer.Run")!.ref);
    expect(transfer.members!.find((m) => m.kind === "constructor")!.throws).toEqual([{ what: "new ArgumentNullException", line: 20 }]);
    expect(transfer.members!.find((m) => m.name === "Limit")!.summary).toBe("The largest amount one transfer may move.");

    // An interface's members are public and have no code, so no ref.
    expect(exp("ITransferListener").members).toEqual([
      expect.objectContaining({ name: "Done", signature: "void Done(Transfer transfer)", summary: "Called after each run.", ref: null }),
    ]);
    expect(exp("Outcome").kind).toBe("enum");
    expect(exp("Outcome").members!.map((m) => m.signature)).toEqual(["Moved", "Refused = 5"]);
    expect(exp("LimitRule").implements).toEqual(["IRule"]);
    expect(exp("IRule").signature).toBe("public interface IRule");
  });

  it("reads the code a boundary export's type ref cites, not stale (proves c2)", () => {
    for (const name of ["Transfer", "Outcome", "ITransferListener"]) {
      const e = facts.boundary.exports.find((x) => x.name === name)!;
      const got = readCitedCode(fixture, e.ref!);
      expect(got.stale, name).toBe(false);
      expect(got.startLine).toBeLessThanOrEqual(e.line!);
      expect(got.text).toContain(e.signature!.replace(/^public /, ""));
    }
  }, 120_000);

  it("gives byte-identical facts on two crawls of the same commit (proves c4)", () => {
    expect(factsText(crawl(fixture))).toBe(factsText(facts));
  }, 120_000);

  it("crawls the one project --solution names (proves c1)", () => {
    const one = crawl(fixture, { solution: "src/Ledger/Ledger.csproj" });
    expect(one.modules.map((m) => m.file)).toEqual(facts.modules.map((m) => m.file).filter((f) => f.startsWith("src/Ledger/")));
  }, 120_000);
});
