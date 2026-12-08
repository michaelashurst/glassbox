import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { entryModules } from "../src/boundary.ts";
import { crawl } from "../src/crawl.ts";
import type { Facts } from "../src/crawl.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const facts: Facts = crawl(path.join(here, "fixtures", "calls"));
const edges = (from: string) =>
  facts.calls.filter((c) => c.from === from).map((c) => `${c.kind} ${c.to} :${c.line}${c.loose ? " loose" : ""}`);
const exported = (name: string) => {
  const e = facts.boundary.exports.find((x) => x.name === name);
  if (!e) throw new Error(`no export ${name}`);
  return e;
};

describe("crawl: declarations", () => {
  it("lists module-level functions, function consts and class members, sorted by key", () => {
    expect(facts.declarations.map((d) => `${d.key} ${d.kind} ${d.line}-${d.endLine}${d.exported ? " exported" : ""}`)).toEqual([
      "src/parse.ts#each function 25-30 exported",
      "src/parse.ts#empty variable 38-38 exported",
      "src/parse.ts#isPositive function 40-42",
      "src/parse.ts#parse function 17-21 exported",
      "src/parse.ts#point variable 36-36 exported",
      "src/point.ts#Point.constructor constructor 6-10 exported",
      "src/point.ts#Point.length getter 12-14 exported",
      "src/point.ts#Point.length(set) setter 16-18 exported",
      "src/point.ts#Point.normal getter 20-22 exported",
      "src/point.ts#Point.reset method 28-30 exported",
      "src/point.ts#Point.scaled method 24-26 exported",
    ]);
    expect(facts.declarations.every((d) => d.file === d.key.split("#")[0])).toBe(true);
  });
});

describe("crawl: call graph", () => {
  it("records calls, `new` and references, citing each method name's own line in a chain", () => {
    expect(edges("src/parse.ts#each")).toEqual([
      "call lib:Array.filter :29",
      "call lib:Array.map :28",
      "call lib:String :26",
      "call src/parse.ts#fn<Parameter:25> :26 loose",
      "reference src/parse.ts#isPositive :29",
    ]);
    expect(edges("src/parse.ts#point")).toEqual(["new src/point.ts#Point.constructor :36"]);
  });

  it("marks calls through a const holding a library function, and unresolved calls, as loose", () => {
    expect(edges("src/parse.ts#parse")).toEqual([
      "call lib:NumberConstructor.isNaN :19",
      "new lib:RangeError :19",
      "call lib:parseInt :18",
      "call src/parse.ts#floor :20 loose",
    ]);
    expect(edges("src/parse.ts#<module>")).toEqual(["call unresolved:mystery.go :45 loose", "call unresolved:z.string :23 loose"]);
  });

  it("records getter reads, but not writes, and `new` on a class with no constructor", () => {
    expect(edges("src/point.ts#Point.normal")).toEqual([
      "new src/point.ts#Point.constructor :21",
      "getter src/point.ts#Point.length :21",
      "getter src/point.ts#Point.length :21",
    ]);
    expect(edges("src/point.ts#Point.scaled")).toEqual(["new src/point.ts#Point.constructor :25", "getter src/point.ts#Point.normal :25"]);
    expect(edges("src/point.ts#Point.reset")).toEqual([]);
    expect(edges("src/parse.ts#empty")).toEqual(["new src/point.ts#Empty :38"]);
  });

  it("cites each edge in the file of the declaration it comes from", () => {
    expect(facts.calls.every((c) => c.file === c.from.split("#")[0])).toBe(true);
  });
});

describe("crawl: public boundary", () => {
  it("takes the entry from package.json's exports, mapping dist/ back to src/", () => {
    expect(facts.boundary.entries).toEqual(["src/index.ts"]);
    expect(facts.boundary.exports.map((e) => `${e.name} ${e.kind} ${e.file}:${e.line}`)).toEqual([
      "Options interface src/options.ts:5",
      "Point class src/point.ts:2",
      "each function src/parse.ts:25",
      "empty variable src/parse.ts:38",
      "parse function src/parse.ts:17",
      "point variable src/parse.ts:36",
      "schema variable src/parse.ts:23",
    ]);
  });

  it("reads every overload, with docs, tags and throws from the implementation", () => {
    const parse = exported("parse");
    expect(parse.summary).toBe("Reads a whole number from text.");
    expect(parse.tags).toEqual([
      { name: "param", text: "the text to read" },
      { name: "throws", text: "when it is not a number" },
    ]);
    expect(parse.signatures!.map((s) => s.params.map((p) => `${p.name}: ${p.type}`))).toEqual([
      ["text: string"],
      ["text: string", "radix: number"],
    ]);
    expect(parse.implementation!.params[1]).toEqual({
      name: "radix",
      declared: null,
      type: "number",
      optional: true,
      rest: false,
      default: "10",
    });
    expect(parse.throws).toEqual([{ what: "new RangeError", line: 19 }]);
    expect(parse.schemaImports).toEqual([{ specifier: "zod", line: 1 }]);
  });

  it("reads parameters' declared and resolved types, optional and rest flags, and the return type", () => {
    expect(exported("each").signatures).toEqual([
      {
        typeParameters: [],
        params: [
          { name: "items", declared: "string[]", type: "string[]", optional: false, rest: false, default: null },
          { name: "fn", declared: "(s: string) => number", type: "(s: string) => number", optional: false, rest: false, default: null },
          { name: "options", declared: "Options[]", type: "Options[]", optional: true, rest: true, default: null },
        ],
        returns: { declared: "number[]", type: "number[]" },
      },
    ]);
    const point = exported("point");
    expect(point.signatures![0].params[1]).toMatchObject({ name: "y", declared: "number", type: "number | undefined", optional: true });
    expect(point.tags).toEqual([{ name: "deprecated", text: "use `new Point`" }]);
  });

  it("reads classes and interfaces with their members", () => {
    const pt = exported("Point");
    expect(pt.summary).toBe("A point on a plane.");
    expect(pt.constructors!.map((s) => s.params.map((p) => p.name))).toEqual([["x", "y"]]);
    expect(pt.members!.map((m) => `${m.kind} ${m.name}: ${m.type}`)).toEqual([
      "property x: number",
      "property y: number",
      "constructor constructor: null",
      "getter length: number",
      "setter length: number",
      "getter normal: Point",
      "method scaled: Point",
      "method reset: void",
    ]);
    expect(pt.throws).toEqual([{ what: "new Error", line: 7 }]);
    expect(pt.schemaImports).toEqual([]);
    const options = exported("Options");
    expect(options.extends).toEqual(["Base"]);
    expect(options.members).toEqual([
      { name: "strict", kind: "property", type: "boolean | undefined", optional: true },
      { name: "check", kind: "method", type: "(value: string) => boolean", optional: false },
    ]);
  });
});

describe("entryModules", () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "glassbox-entry-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const withPackage = (name: string, pkg: unknown): string => {
    const dir = path.join(tmp, name);
    mkdirSync(dir);
    if (pkg !== undefined) writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
    return dir;
  };
  const listed = new Set(["src/index.ts", "src/cli.ts", "src/extra/index.ts", "index.ts"]);

  it("maps main, bin and subpath exports to source files", () => {
    const dir = withPackage("many", {
      main: "./dist/index.cjs",
      bin: { tool: "src/cli.ts" },
      exports: { "./extra": { import: "./lib/extra/index.mjs" }, "./*": "./*" },
    });
    expect(entryModules(dir, listed)).toEqual(["src/cli.ts", "src/extra/index.ts", "src/index.ts"]);
  });

  it("falls back to src/index.ts, then index.ts, without a usable package.json", () => {
    expect(entryModules(withPackage("none", undefined), listed)).toEqual(["src/index.ts"]);
    expect(entryModules(withPackage("dist-only", { main: "dist/other.js" }), new Set(["index.ts"]))).toEqual(["index.ts"]);
    expect(entryModules(withPackage("nothing", undefined), new Set(["src/a.ts"]))).toEqual([]);
  });
});
