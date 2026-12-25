// `glassbox check-score` on sheets built in a temporary folder, in the format check-sample writes.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { main } from "../src/main.ts";

const top = mkdtempSync(path.join(tmpdir(), "glassbox-score-"));
afterAll(() => rmSync(top, { recursive: true, force: true }));

type V = "right" | "wrong" | "invented" | "" | "right+wrong";
interface Row {
  id: string;
  v: V;
  note?: string;
  gap?: boolean | "unmarked";
}

function sheetText(rows: Row[], hash = "abc"): string {
  const head = ["# Hand-check sheet", "", "- repo: ufo", "- commit: f06c800aaaa", "- seed: 1", "- size: 50", `- map.yaml sha256: ${hash}`, "- behaviours on this sheet: x of y"];
  const body = rows.flatMap((r) => {
    const m = (name: string) => `- [${r.v === name || (r.v === "right+wrong" && (name === "right" || name === "wrong")) ? "x" : " "}] ${name}`;
    return [
      "", `### ${r.id}`, "", `Claim: c`, "", "Code:", "", "```ts", "### not a heading", "- [x] wrong", "```", "",
      m("right"), m("wrong"), m("invented"),
      ...(r.gap === undefined ? [] : [`- [${r.gap === true ? "X" : " "}] real gap`]),
      "", `Notes: ${r.note ?? ""}`,
    ];
  });
  return [...head, ...body, ""].join("\n");
}

let n = 0;
function score(rows: Row[], ...args: string[]) {
  const file = path.join(top, `s${n++}.md`);
  writeFileSync(file, sheetText(rows));
  const out: string[] = [];
  const err: string[] = [];
  const code = main(["check-score", file, ...args], (s) => out.push(s), (s) => err.push(s));
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const many = (right: number, wrong: number, invented: number): Row[] => [
  ...Array.from({ length: right }, (_, i): Row => ({ id: `a/r${i}`, v: "right" })),
  ...Array.from({ length: wrong }, (_, i): Row => ({ id: `a/w${i}`, v: "wrong", note: `bad ${i}` })),
  ...Array.from({ length: invented }, (_, i): Row => ({ id: `a/i${i}`, v: "invented", note: `made up ${i}` })),
];

describe("glassbox check-score", () => {
  it("prints checked, percent, wrong and invented counts, with the notes listed (c1, c2)", () => {
    const r = score(many(46, 3, 1));
    expect(r.code).toBe(0);
    expect(r.out).toContain("ufo @ f06c800, seed 1: 50 checked, 46 right (92%), 3 wrong, 1 invented. Target 9 in 10: met.");
    expect(r.out).toContain("Wrong:\n- a/w0: bad 0");
    expect(r.out).toContain("Invented:\n- a/i0: made up 0");
  });

  it("counts 90% exactly as met and 89% as missed (c2)", () => {
    expect(score(many(9, 1, 0)).out).toContain("Target 9 in 10: met.");
    const r = score(many(8, 1, 1));
    expect(r.code).toBe(0);
    expect(r.out).toContain("Target 9 in 10: not met.");
    expect(score(many(89, 11, 0)).out).toContain("not met");
  });

  it("counts and lists real gaps among the unverified (c3)", () => {
    const rows: Row[] = [
      { id: "a/u1", v: "right", gap: true, note: "no test for retry" },
      { id: "a/u2", v: "right", gap: "unmarked" },
      { id: "a/v", v: "right" },
    ];
    const r = score(rows);
    expect(r.out).toContain("Real gaps: 1 of 2 unverified\n- a/u1: no test for retry");
    expect(JSON.parse(score(rows, "--json").out)).toMatchObject({ checked: 3, right: 3, percent: 100, met: true, unverified: 2, realGaps: [{ id: "a/u1" }] });
  });

  it("stops and names a behaviour left unmarked or marked twice (c4)", () => {
    const r = score([{ id: "a/ok", v: "right" }, { id: "a/none", v: "" }, { id: "a/two", v: "right+wrong" }]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("a/none: not marked");
    expect(r.err).toContain("a/two: marked 2 times");
    expect(r.err).not.toContain("a/ok");
    expect(r.out).toBe("");
  });

  it("exits 2 for a missing file or a sheet with no behaviours", () => {
    expect(main(["check-score", path.join(top, "nope.md")], () => {}, () => {}).valueOf()).toBe(2);
    const f = path.join(top, "empty.md");
    writeFileSync(f, "# nothing\n");
    expect(main(["check-score", f], () => {}, () => {})).toBe(2);
  });

  it("warns when the map beside the sheet has changed, and still scores", () => {
    const dir = mkdtempSync(path.join(top, "m-"));
    writeFileSync(path.join(dir, "map.yaml"), "changed: true\n");
    writeFileSync(path.join(dir, "sheet.md"), sheetText(many(1, 0, 0)));
    const out: string[] = [];
    expect(main(["check-score", path.join(dir, "sheet.md")], (s) => out.push(s), () => {})).toBe(0);
    expect(out[0]).toContain("warning:");
    expect(out.join("\n")).toContain("1 checked, 1 right (100%)");
  });
});
