import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";
import { ClaimsError, parseClaims, readClaims, resolveClaims, slug } from "../src/map/claims.ts";
import type { ResolvedClaims } from "../src/map/claims.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const trialOutput = path.join(here, "..", "..", "..", "docs", "research", "map-approach", "claude-trial", "output.json");
const fixtureClaims = path.join(here, "fixtures", "claims", "geometry.claims.json");
// The claims cite the refs fixture: src/geometry.ts and src/index.ts.
const facts: Facts = crawl(path.join(here, "fixtures", "refs"));

const ref = (key: string): string => {
  const found =
    facts.declarations.find((d) => d.key === key)?.ref ??
    facts.modules.find((m) => `${m.file}#*` === key)?.ref ??
    facts.modules.flatMap((m) => m.exports).find((e) => e.ref?.startsWith(`${key}@`))?.ref;
  if (!found) throw new Error(`no ref for ${key}`);
  return found;
};

describe("reading the claims file", () => {
  it("reads the Claude trial's output.json as it is", () => {
    const claims = readClaims(trialOutput);
    expect(claims.components).toHaveLength(5);
    expect(claims.components.flatMap((c) => c.behaviours)).toHaveLength(61);
    expect(claims.components[0]!.name).toBe("Text encoding and decoding");
    expect(claims.components[0]!.behaviours[0]!.tests).toEqual([{ file: "test/encoding.test.ts", group: "encode" }]);
    expect(claims.unassigned).toEqual([
      { file: "src/index.ts", why: "Package entry point that only re-exports the other modules; it has no logic or symbols of its own." },
    ]);
    expect(claims.unlinkedTests).toEqual([]);
    expect(claims.gaps).toHaveLength(6);
    expect(claims.connections).toBeUndefined();
    expect(claims.generator).toBeUndefined();
  });

  it("reads the optional ids, inputs, outputs, connections and generator", () => {
    const claims = readClaims(fixtureClaims);
    expect(claims.generator).toEqual({ model: "claude-opus-5-5", prompt: "5f137275d5287f28" });
    expect(claims.components[0]!.inputs).toHaveLength(2);
    expect(claims.components[0]!.outputs).toEqual([{ id: "area", name: "The area", type: "number", evidence: ["src/geometry.ts#area"] }]);
    expect(claims.components[0]!.behaviours[3]!.id).toBe("geometry/works-out-an-area");
    expect(claims.connections!.map((c) => [c.from, c.to, c.kind])).toEqual([
      ["geometry-2", "Geometry", "call"],
      ["Ghost", "Geometry", "call"],
      ["Geometry", "geometry-2", "event"],
    ]);
  });

  it("lists every problem in a file that doesn't fit, and reads no part of it", () => {
    const bad = {
      components: [
        { name: 3, purpose: "p", files: "src/a.ts", behaviours: [{ text: "t", tests: [{ file: "f" }], code: [1] }] },
      ],
      connections: [{ from: "a", to: "b", carries: "c", type: "t", kind: "smoke", evidence: [] }],
      gaps: [{ note: "not a string" }],
    };
    let error: unknown;
    try {
      parseClaims(bad);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ClaimsError);
    expect((error as ClaimsError).problems).toEqual([
      "/components/0/name must be a string",
      "/components/0/files must be a list",
      "/components/0/behaviours/0/tests/0 must have one of test or group",
      "/components/0/behaviours/0/code/0 must be a string",
      "/gaps/0 must be a string",
      "/connections/0/kind must be one of call, http, event, queue, db",
    ]);
    expect(() => parseClaims([])).toThrow(ClaimsError);
    expect(() => parseClaims({})).toThrow("/components must be a list");
  });

  it("says when the file isn't JSON", () => {
    expect(() => readClaims(path.join(here, "fixtures", "map", "ufo-query-strings.map.yaml"))).toThrow(/is not JSON/);
  });
});

describe("slug", () => {
  it("is lowercase ASCII words joined by '-', cut at a word end to at most 48 characters", () => {
    expect(slug("Text encoding and decoding")).toBe("text-encoding-and-decoding");
    expect(slug("URL object (deprecated)")).toBe("url-object-deprecated");
    expect(slug("Drops the special keys '__proto__' and 'constructor' to prevent prototype pollution.")).toBe(
      "drops-the-special-keys-proto-and-constructor-to",
    );
    expect(slug("Café → naïve")).toBe("cafe-naive");
    expect(slug("…")).toBe("item");
  });
});

describe("resolving the claims against the facts", () => {
  const resolved: ResolvedClaims = resolveClaims(readClaims(fixtureClaims), facts);
  const component = (id: string) => resolved.components.find((c) => c.id === id)!;

  it("gives components and behaviours slug ids, -2 and -3 on clashes, keeping the ids the claims give", () => {
    expect(resolved.components.map((c) => c.id)).toEqual(["geometry", "geometry-2"]);
    expect(component("geometry").behaviours.map((b) => b.id)).toEqual([
      "geometry/adds-two-numbers",
      "geometry/adds-two-numbers-2",
      "geometry/adds-two-numbers-3",
      "geometry/works-out-an-area",
    ]);
    expect(component("geometry").inputs.map((p) => p.id)).toEqual(["width-and-height"]);
    expect(component("geometry").outputs.map((p) => p.id)).toEqual(["area"]);
  });

  it("resolves every cited file#symbol to its facts ref with @hash, and files to path#*, each once", () => {
    expect(component("geometry").code).toEqual([
      ref("src/geometry.ts#*"),
      ref("src/geometry.ts#add"),
      "src/geometry.ts#area@000000",
      ref("src/geometry.ts#Shape"),
      ref("src/geometry.ts#Box.size"),
    ]);
    expect(component("geometry-2").code).toEqual([ref("src/index.ts#*"), ref("src/index.ts#four")]);
    expect(component("geometry").behaviours.map((b) => b.evidence)).toEqual([
      [ref("src/geometry.ts#add")],
      [],
      [ref("src/geometry.ts#add"), ref("src/geometry.ts#*")],
      [ref("src/geometry.ts#area")],
    ]);
    expect(component("geometry").inputs[0]).toEqual({ id: "width-and-height", name: "Width and height", type: "number", evidence: [ref("src/geometry.ts#area")] });
    for (const r of [...resolved.components.flatMap((c) => c.code)]) expect(r).toMatch(/#[^@]+@[0-9a-f]{6}$/);
  });

  it("carries tests, Claude's status, unassigned files, unlinked tests and the generator through", () => {
    const [first, second] = component("geometry").behaviours;
    expect(first!.tests).toEqual([{ file: "test/geometry.test.ts", test: "add › 1 + 2" }]);
    expect(second!.tests).toEqual([{ file: "test/geometry.test.ts", group: "add" }]);
    expect(first!.claimedStatus).toBe("verified");
    expect(resolved.unassigned).toEqual([]);
    expect(resolved.unlinkedTests).toEqual([{ file: "test/geometry.test.ts", test: "snapshot" }]);
    expect(resolved.generator).toEqual({ model: "claude-opus-5-5", prompt: "5f137275d5287f28" });
  });

  it("drops a ref that resolves to nothing, and logs it with rule 1", () => {
    const dropped = resolved.log.filter((l) => l.rule === 1 && l.action === "dropped").map((l) => [l.at, l.ref, l.note]);
    expect(dropped).toEqual([
      ["geometry", "src/geometry.ts#nothing", "src/geometry.ts has no symbol nothing in facts.json"],
      ["geometry/inputs/nothing-at-all", "src/geometry.ts#missing", "src/geometry.ts has no symbol missing in facts.json"],
      ["geometry/works-out-an-area", "src/gone.ts#area", "src/gone.ts is not a source file in facts.json"],
      ["ghost", "src/ghost.ts", "src/ghost.ts is not a source file in facts.json"],
      ["ghost", "src/geometry.ts#nope", "src/geometry.ts has no symbol nope in facts.json"],
      ["geometry--geometry-2--elsewhere", "src/nowhere.ts#x", "src/nowhere.ts is not a source file in facts.json"],
    ]);
  });

  it("keeps a ref whose hash no longer matches, with one stale-evidence gap, and logs it", () => {
    const now = ref("src/geometry.ts#area");
    expect(resolved.gaps.filter((g) => g.kind === "stale-evidence")).toEqual([
      { kind: "stale-evidence", ref: "src/geometry.ts#area@000000", note: `The code has changed since this was cited: it is ${now} now.` },
    ]);
    expect(resolved.log.filter((l) => l.action === "kept")).toEqual([
      { rule: 1, action: "kept", what: "ref", at: "geometry", ref: "src/geometry.ts#area@000000", note: `the code has changed since it was cited: it is ${now} now` },
    ]);
  });

  it("keeps a ref cited with its current hash as it is", () => {
    const add = ref("src/geometry.ts#add");
    const claims = parseClaims({ components: [{ name: "Adder", purpose: "Adds.", files: [], symbols: [add], behaviours: [] }] });
    const out = resolveClaims(claims, facts);
    expect(out.components[0]!.code).toEqual([add]);
    expect(out.gaps).toEqual([]);
    expect(out.log).toEqual([]);
  });

  it("drops a component left with no code, with its behaviours, and logs it with rule 2", () => {
    expect(resolved.components.some((c) => c.name === "Ghost")).toBe(false);
    expect(resolved.log.filter((l) => l.what === "component")).toEqual([
      { rule: 2, action: "dropped", what: "component", at: "ghost", note: '"Ghost" cites no code that resolves; dropped with its 1 behaviour' },
    ]);
  });

  it("drops an input or a connection left with no evidence (rule 2), and a connection to a component not kept (rule 3)", () => {
    expect(resolved.log.filter((l) => l.what !== "ref" && l.what !== "component").map((l) => [l.rule, l.what, l.at])).toEqual([
      [2, "input", "geometry/inputs/nothing-at-all"],
      [3, "connection", "ghost--geometry--nothing"],
      [2, "connection", "geometry--geometry-2--elsewhere"],
    ]);
    expect(resolved.connections).toEqual([
      {
        id: "geometry-2--geometry--a-number-to-double",
        from: "geometry-2",
        to: "geometry",
        carries: "A number to double",
        type: "number",
        kind: "call",
        evidence: [ref("src/index.ts#*"), ref("src/geometry.ts#double")],
      },
    ]);
  });

  it("turns the claims' gaps into open questions", () => {
    expect(resolved.gaps.filter((g) => g.kind === "open-question")).toEqual([{ kind: "open-question", note: "Nothing says whether pick is tested." }]);
  });
});

describe("resolving citations in a C# repo", () => {
  const decl = (key: string) => ({ key, ref: `${key}@abc123` });
  const csharp = {
    language: "csharp",
    modules: [{ file: "src/Plan.cs", ref: "src/Plan.cs#*@aaaaaa", exports: [] }],
    declarations: [decl("src/Plan.cs#Calc.Run(int)"), decl("src/Plan.cs#Calc.Run(string)"), decl("src/Plan.cs#Calc.Add"), decl("src/Plan.cs#Other.Go")],
    boundary: { entries: [], exports: [] },
  } as unknown as Facts;
  const cite = (symbols: string[], f: Facts) =>
    resolveClaims(parseClaims({ components: [{ name: "Plan", purpose: "p", files: [], symbols, behaviours: [] }] }), f).components[0]?.code ?? [];

  it("takes a bare method name for all its overloads, and a type name for the members it has code for", () => {
    expect(cite(["src/Plan.cs#Calc.Run"], csharp)).toEqual(["src/Plan.cs#Calc.Run(int)@abc123", "src/Plan.cs#Calc.Run(string)@abc123"]);
    expect(cite(["src/Plan.cs#Calc"], csharp)).toEqual(["src/Plan.cs#Calc.Run(int)@abc123", "src/Plan.cs#Calc.Run(string)@abc123", "src/Plan.cs#Calc.Add@abc123"]);
    expect(cite(["src/Plan.cs#Calc.Add"], csharp)).toEqual(["src/Plan.cs#Calc.Add@abc123"]);
  });

  it("keeps a citation of a declared type with no method bodies, and drops one the file doesn't declare", () => {
    const withUser = {
      ...csharp,
      modules: [{ file: "src/Plan.cs", ref: "src/Plan.cs#*@aaaaaa", exports: [{ name: "User", kind: "class", ref: "src/Plan.cs#User@bbbbbb" }] }],
    } as unknown as Facts;
    expect(cite(["src/Plan.cs#User"], withUser)).toEqual(["src/Plan.cs#User@bbbbbb"]);
    expect(cite(["src/Plan.cs#Invented"], withUser)).toEqual([]);
    expect(cite(["src/Plan.cs#User"], csharp)).toEqual([]);
    expect(cite(["src/Plan.cs#user.x"], csharp)).toEqual([]);
    expect(cite(["src/Nope.cs#User"], csharp)).toEqual([]);
  });

  it("takes top-level statements cited as `file#<module>` for the file's own ref", () => {
    expect(cite(["src/Plan.cs#<module>"], csharp)).toEqual(["src/Plan.cs#*@aaaaaa"]);
    expect(cite(["src/Nope.cs#<module>"], csharp)).toEqual([]);
  });

  it("leaves a TypeScript repo's citations exact: a name that is not a symbol is dropped", () => {
    expect(cite(["src/Plan.cs#Calc"], { ...csharp, language: undefined } as unknown as Facts)).toEqual([]);
  });
});
