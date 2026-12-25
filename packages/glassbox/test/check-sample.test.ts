// `glassbox check-sample` on a temporary repo holding the ufo Query strings map (6 behaviours) and a
// small src/query.ts for its refs to read.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { main } from "../src/main.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const mapText = readFileSync(path.join(here, "fixtures", "map", "ufo-query-strings.map.yaml"), "utf8").replace(/\r\n/g, "\n");
const top = mkdtempSync(path.join(tmpdir(), "glassbox-check-"));
afterAll(() => rmSync(top, { recursive: true, force: true }));

const query = `export function parseQuery(input = "") {
  return {};
}
export function stringifyQuery(query: Record<string, string>) {
  return Object.keys(query).join("&");
}
`;

const repo = path.join(top, "repo");
mkdirSync(path.join(repo, ".glassbox"), { recursive: true });
mkdirSync(path.join(repo, "src"));
writeFileSync(path.join(repo, ".glassbox", "map.yaml"), mapText);
writeFileSync(path.join(repo, "src", "query.ts"), query);

function sheet(...args: string[]): { code: number; text: string; out: string[]; err: string[] } {
  const file = path.join(top, `sheet-${Math.random().toString(36).slice(2)}.md`);
  const out: string[] = [];
  const err: string[] = [];
  const code = main(["check-sample", repo, ...args, "--out", file], (s) => out.push(s), (s) => err.push(s));
  return { code, text: code === 0 ? readFileSync(file, "utf8") : "", out, err };
}

const ids = (text: string) => [...text.matchAll(/^### (.+)$/gm)].map((m) => m[1]!);

describe("glassbox check-sample", () => {
  it("gives the same sheet for the same seed, and another set for another seed (c1)", () => {
    const a = sheet("--seed", "7", "--size", "3");
    const b = sheet("--seed", "7", "--size", "3");
    expect(a.code).toBe(0);
    expect(ids(a.text)).toHaveLength(3);
    expect(b.text).toBe(a.text);
    const sets = new Set([1, 2, 3, 4, 5].map((s) => ids(sheet("--seed", String(s), "--size", "3").text).join(",")));
    expect(sets.size).toBeGreaterThan(1);
    // Sheet keeps map order.
    const all = ids(sheet("--size", "6").text);
    const order = (list: string[]) => list.map((x) => all.indexOf(x));
    expect(order(ids(a.text))).toEqual([...order(ids(a.text))].sort((x, y) => x - y));
  });

  it("shows claim, status, cited code with file and lines, and tests (c2)", () => {
    const { text } = sheet("--size", "6");
    expect(text).toContain("- repo: unjs/ufo");
    expect(text).toContain("- commit: f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6");
    expect(text).toContain("- model: claude-opus-5-5");
    expect(text).toMatch(/- map\.yaml sha256: [0-9a-f]{64}/);
    expect(text).toContain("### query-strings/bare-key-and-undefined-values");
    expect(text).not.toMatch(/^### ([^/\n]+)\/\1\//m);
    expect(text).toContain("Claim: Keys with no value are written as a bare key");
    expect(text).toContain("Status: verified");
    expect(text).toContain("- `src/query.ts:4-6`");
    expect(text).toContain("export function stringifyQuery(query: Record<string, string>) {");
    expect(text).toContain("- test/query.test.ts::withQuery › /?foo=1 with {}");
  });

  it("has verdict lines and a note place, and a real-gap line only for unverified ones (c3)", () => {
    const { text } = sheet("--size", "6");
    const sections = text.split(/^### /m).slice(1);
    expect(sections).toHaveLength(6);
    for (const s of sections) {
      for (const line of ["- [ ] right", "- [ ] wrong", "- [ ] invented", "Notes:"]) expect(s).toContain(line);
      expect(s.includes("- [ ] real gap")).toBe(/^Status: unverified$/m.test(s));
    }
    expect(sections.some((s) => /^Status: unverified$/m.test(s))).toBe(true);
  });

  it("puts every behaviour on the sheet and says so when asked for more than there are (c4)", () => {
    const r = sheet("--size", "50");
    expect(ids(r.text)).toHaveLength(6);
    expect(r.text).toContain("every behaviour is on this sheet");
    expect(r.out.join("\n")).toContain("every behaviour is on the sheet");
    expect(sheet("--size", "3").text).not.toContain("every behaviour is on this sheet");
  });

  it("writes <repo>/.glassbox/check-sheet.md by default and exits 2 without a map", () => {
    const out: string[] = [];
    expect(main(["check-sample", repo], (s) => out.push(s), () => {})).toBe(0);
    expect(readFileSync(path.join(repo, ".glassbox", "check-sheet.md"), "utf8")).toContain("- seed: 1");
    const empty = path.join(top, "empty");
    mkdirSync(empty);
    const err: string[] = [];
    expect(main(["check-sample", empty], () => {}, (s) => err.push(s))).toBe(2);
    expect(err.join("\n")).toContain("no map");
    expect(main(["check-sample", repo, "--size", "0"], () => {}, () => {})).toBe(2);
  });
});
