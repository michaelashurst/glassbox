// Tests for the citation checker, against the crawler output committed for unjs/ufo @ f06c800.
// They need no ufo clone and no API key.
import { describe, expect, it } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { check, loadFacts, parseAnswer } from "./check.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const facts = loadFacts(path.join(root, "docs/research/map-approach/crawler-trial"));

const component = (behaviours, extra = {}) => ({
  name: "Base paths",
  purpose: "Adds and removes a base path",
  files: ["src/utils.ts"],
  symbols: ["src/utils.ts#withBase"],
  behaviours,
  ...extra,
});

describe("loadFacts", () => {
  it("reads files, symbols and tests from the crawler output", () => {
    expect(facts.files.has("src/utils.ts")).toBe(true);
    expect(facts.symbols.has("src/utils.ts#withBase")).toBe(true);
    expect(facts.tests.length).toBe(489);
  });
});

describe("parseAnswer", () => {
  it("reads JSON inside a ```json fence", () => {
    expect(parseAnswer('Here it is:\n```json\n{"components": []}\n```\n')).toEqual({ components: [] });
  });

  it("reads bare JSON with text around it", () => {
    expect(parseAnswer('Map: {"gaps": [1]} done')).toEqual({ gaps: [1] });
  });
});

describe("check", () => {
  it("accepts citations that exist, and a status that matches the cited tests", () => {
    const result = check(facts, {
      components: [
        component([
          {
            text: "Joining a base of / with / gives /",
            status: "verified",
            tests: [{ file: "test/base.test.ts", test: 'withBase › "/" + "/"' }],
          },
        ]),
      ],
    });
    expect(result.components).toBe(1);
    expect(result.behaviours).toBe(1);
    expect(result.citationsThatDontResolve).toEqual([]);
    expect(result.statusMismatch).toEqual([]);
  });

  it("resolves a describe group to every test under it", () => {
    const result = check(facts, {
      components: [
        component([{ text: "withBase joins paths", status: "verified", tests: [{ file: "test/base.test.ts", group: "withBase" }] }]),
      ],
    });
    expect(result.citationsThatDontResolve).toEqual([]);
    expect(result.testsLeftOutSilently).toBeLessThan(result.testsTotal);
  });

  it("flags files, symbols and tests that don't exist, and uncited behaviours", () => {
    const result = check(facts, {
      components: [
        component(
          [
            { text: "Made-up test", status: "verified", tests: [{ file: "test/base.test.ts", test: "no such test" }] },
            { text: "Made-up code", status: "unverified", code: ["src/utils.ts#noSuchFunction"] },
            { text: "No evidence", status: "unverified" },
          ],
          { files: ["src/utils.ts", "src/nowhere.ts"], symbols: ["src/utils.ts#ghost"] },
        ),
      ],
    });
    const kinds = result.citationsThatDontResolve.map((b) => `${b.kind}:${JSON.stringify(b.cite)}`);
    expect(kinds).toEqual([
      'file:"src/nowhere.ts"',
      'symbol:"src/utils.ts#ghost"',
      'test:{"file":"test/base.test.ts","test":"no such test"}',
      'symbol:"src/utils.ts#noSuchFunction"',
      "no citation:null",
    ]);
  });

  it("reports a status that the cited tests' results don't support", () => {
    const result = check(facts, {
      components: [
        component([{ text: "Untested claim", status: "verified", code: ["src/utils.ts#withBase"] }]),
      ],
    });
    expect(result.statusMismatch).toEqual([
      { component: "Base paths", behaviour: "Untested claim", said: "verified", implied: "unverified" },
    ]);
  });

  it("finds files in two components and files left out without being listed", () => {
    const result = check(facts, {
      components: [component([]), component([], { name: "Again" })],
      unassigned: [{ file: "src/index.ts", why: "re-exports only" }],
    });
    expect(result.filesInTwoComponents).toEqual([{ file: "src/utils.ts", components: ["Base paths", "Again"] }]);
    expect(result.filesLeftOutSilently).not.toContain("src/utils.ts");
    expect(result.filesLeftOutSilently).not.toContain("src/index.ts");
    expect(result.filesLeftOutSilently.length).toBe(facts.files.size - 2);
  });
});
