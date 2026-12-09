// Tests for the boundary types the prompt shows, against the crawler output committed for unjs/ufo @ f06c800.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { boundaryTypes } from "./boundary-types.mjs";
import { loadFacts } from "./check.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const crawlerDir = path.join(root, "docs/research/map-approach/crawler-trial");
const boundary = JSON.parse(readFileSync(path.join(crawlerDir, "boundary.json"), "utf8"));
const lines = boundaryTypes(boundary).split("\n");

describe("boundaryTypes", () => {
  it("gives a function's parameters, defaults, generics and return type", () => {
    expect(lines).toContain('- src/query.ts#parseQuery: <T extends ParsedQuery = ParsedQuery>(parametersString: string = "") => T');
  });

  it("gives a type alias as written and an interface's properties", () => {
    expect(lines).toContain("- src/query.ts#ParsedQuery: type = Record<string, string | string[]>");
    expect(lines).toContain("- src/parse.ts#ParsedAuth: interface { username: string; password: string }");
  });

  it("gives a class's properties on the class, and its constructor and accessors as their own lines", () => {
    expect(lines.find((l) => l.startsWith("- src/url.ts#$URL: class {"))).toContain("query: QueryObject");
    expect(lines.find((l) => l.startsWith("- src/url.ts#$URL.constructor: new "))).toContain("=> $URL");
    expect(lines).toContain("- src/url.ts#$URL.search: getter string");
  });

  it("leads every line with a file#symbol the citation check accepts", () => {
    const facts = loadFacts(crawlerDir);
    const keys = lines.map((l) => l.slice(2, l.indexOf(": ")));
    expect(keys.filter((k) => !facts.symbols.has(k))).toEqual([]);
  });
});
