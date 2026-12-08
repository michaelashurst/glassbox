// glassbox crawl on unjs/ufo at f06c800, checked against the crawler trial's modules.json.
// It needs the gitignored clone in .trial/ufo at the top of this repo, and is skipped without it:
//   git clone https://github.com/unjs/ufo .trial/ufo && git -C .trial/ufo checkout f06c800
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { crawl } from "../src/crawl.ts";
import type { ImportedName } from "../src/modules.ts";

const top = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ufo = path.join(top, ".trial", "ufo");
const COMMIT = "f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6";

interface TrialModule {
  file: string;
  lines: number;
  imports: { kind: string; specifier: string; resolved: string | null; external: boolean; names: string[]; typeOnly: boolean; at: string }[];
  exports: { name: string; kind: string; declaredAt: string | null; reExported: boolean }[];
}

// The trial wrote names as local names, "* as ns" for a namespace and "*" for `export *`.
const trialName = (n: ImportedName): string => (n.name === "*" ? (n.as ? `* as ${n.as}` : "*") : (n.as ?? n.name));

describe.skipIf(!existsSync(path.join(ufo, "package.json")))("glassbox crawl on unjs/ufo", () => {
  const trial: TrialModule[] = JSON.parse(
    readFileSync(path.join(top, "docs", "research", "map-approach", "crawler-trial", "modules.json"), "utf8"),
  ).files.filter((m: TrialModule) => m.file.startsWith("src/"));
  const facts = crawl(ufo);

  it("is at the trial's commit", () => {
    expect(facts.commit).toBe(COMMIT);
  });

  it("lists the same source files as the trial, and no tests", () => {
    expect(facts.modules.map((m) => m.file)).toEqual(trial.map((m) => m.file));
  });

  it("finds the trial's imports and exports in every file", () => {
    for (const want of trial) {
      const got = facts.modules.find((m) => m.file === want.file)!;
      expect(got.lines, want.file).toBe(want.lines);
      expect(
        got.imports.map((i) => ({
          kind: i.kind,
          specifier: i.specifier,
          resolved: i.resolved,
          external: i.external,
          names: i.names.map(trialName),
          typeOnly: i.typeOnly,
          at: `${want.file}:${i.line}`,
        })),
        want.file,
      ).toEqual(want.imports);
      expect(
        got.exports.map((e) => ({
          name: e.name,
          kind: e.kind,
          declaredAt: e.file === null ? null : `${e.file}:${e.line}`,
          reExported: e.reExported,
        })),
        want.file,
      ).toEqual(want.exports);
    }
  });

  it("resolves the 60 public exports of src/index.ts through export *", () => {
    const index = facts.modules.find((m) => m.file === "src/index.ts")!;
    expect(index.exports).toHaveLength(60);
    expect(index.exports.every((e) => e.reExported && e.file !== null && e.line !== null)).toBe(true);
  });
});
