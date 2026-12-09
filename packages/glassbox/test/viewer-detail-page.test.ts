// viewer/app.js's behaviour and test detail on the geometry fixture map, run against the stand-in DOM:
// the failing, skipped, stale and code-unavailable states ufo has none of, and a test that verifies
// nothing stated, opened from the gaps list. /code is answered from a table here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseMapText } from "../src/map/map.ts";
import type { GlassboxMap } from "../src/map/map.ts";
import type { CodeAnswer } from "./fake-dom.ts";
import { stubPage } from "./fake-dom.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const map: GlassboxMap = parseMapText(readFileSync(path.join(here, "fixtures", "map", "geometry.map.yaml"), "utf8"));
// A group with a failed and a skipped case, as ufo has none.
map.tests.push(
  { id: "test/geometry.test.ts::area › negative", file: "test/geometry.test.ts", name: "area › negative", status: "failed", verifies: [], covers: ["src/geometry.ts#area@0e3ce0"] },
  { id: "test/geometry.test.ts::area › huge", file: "test/geometry.test.ts", name: "area › huge", status: "skipped", verifies: [], covers: [] },
);
map.components[0]!.behaviours.find((b) => b.id === "geometry/multiplies-width-by-height")!.status = "failing";

const code = (ref: string, startLine: number, text: string, stale = false): CodeAnswer => ({
  status: 200,
  body: { ref, path: "src/geometry.ts", startLine, endLine: startLine + text.split("\n").length - 1, text, hash: "000000", stale },
});
const ANSWERS: Record<string, CodeAnswer> = {
  "src/geometry.ts#area@0e3ce0": code("src/geometry.ts#area@0e3ce0", 9, "export function area(w: number, h: number): number {\n  return w * h;\n}", true),
  "src/geometry.ts#Box.size@9d53dc": { status: 410, body: { error: "The code can't be loaded: src/geometry.ts is not in the working copy any more." } },
  "src/geometry.ts#add@fb598a": code("src/geometry.ts#add@fb598a", 1, "export const add = (a: number, b: number) => a + b;"),
  "src/geometry.ts#Box.constructor@a25b41": "down",
};
const { app, go, codeAsked } = stubPage(map, (ref) => ANSWERS[ref] ?? { status: 404, body: { error: `The map doesn't cite ${ref}.` } }, "#/c/geometry/b/geometry%2Fmultiplies-width-by-height");
const panel = () => app.querySelectorAll(".drawer")[0]!;
const block = (ref: string) => panel().querySelectorAll(".refslot").find((e) => e.getAttribute("data-ref") === ref)!;

beforeAll(async () => {
  await import("../viewer/app.js");
  await vi.waitFor(() => expect(app.querySelectorAll(".drawer").length).toBe(1));
});
afterAll(() => vi.unstubAllGlobals());

describe("viewer/app.js's behaviour detail: failing, skipped, stale and code that can't be loaded", () => {
  it("opens straight from its URL, marked failing in word, symbol and colour", () => {
    expect(panel().getAttribute("data-b")).toBe("geometry/multiplies-width-by-height");
    const headline = panel().querySelectorAll(".chip")[0]!;
    expect(headline.textContent).toBe("✗ Failing: a test fails");
    expect(headline.className).toBe("chip big failing");
  });

  it("marks a ref whose code has changed since the map, and says it is today's code", async () => {
    const ref = "src/geometry.ts#area@0e3ce0";
    await vi.waitFor(() => expect(block(ref).querySelectorAll("pre").length).toBe(1));
    expect(block(ref).querySelectorAll(".tag").map((t) => t.textContent)).toEqual(["from coverage", "⚠ code changed since the map"]);
    expect(block(ref).querySelectorAll(".warnbox")[0]!.textContent).toBe(
      "This is today's code, not the code the map was made from. It may no longer match what the map says or its test results. Run glassbox map again.",
    );
    expect(block(ref).querySelectorAll("header")[0]!.textContent).toContain("lines 9–11");
    expect(block(ref).querySelectorAll(".more").length).toBe(0);
  });

  it("says plainly when a ref's code can't be loaded", async () => {
    const ref = "src/geometry.ts#Box.size@9d53dc";
    await vi.waitFor(() => expect(block(ref).querySelectorAll(".cant").length).toBe(1));
    expect(block(ref).textContent).toBe(
      "Can't show this code. src/geometry.ts#Box.size (from coverage): src/geometry.ts is not in the working copy any more. The tests below are still the map's record. Check the repo is the one the map was made from.",
    );
    expect(block(ref).querySelectorAll("pre").length).toBe(0);
  });

  it("shows a group with its case count and passed/failed/skipped summary counted from the map's tests, open to its cases", () => {
    const group = panel().querySelectorAll("details")[0]!;
    expect(group.hasAttribute("open")).toBe(true);
    expect(group.className).toBe("grp failing");
    const summary = group.querySelectorAll("summary")[0]!;
    expect(summary.querySelectorAll("code")[0]!.textContent).toBe("test/geometry.test.ts::area › *");
    expect(summary.querySelectorAll("small")[0]!.textContent).toBe("group · 4 cases");
    expect(summary.querySelectorAll(".chip").map((c) => `${c.className}|${c.textContent}`)).toEqual([
      "chip failing|✗ 1 failed",
      "chip verified|✓ 2 passed",
      "chip skipped|– 1 skipped",
    ]);
    const rows = group.querySelectorAll(".trow");
    expect(rows.map((r) => r.textContent)).toEqual(["✗area › negativeFailed", "–area › hugeSkipped", "✓area › squaresPassed", "✓area › zeroPassed"]);
    expect(rows.map((r) => r.querySelectorAll(".dot")[0]!.className)).toEqual(["dot failing", "dot skipped", "dot verified", "dot verified"]);
    const solo = panel().querySelectorAll(".trow").filter((r) => r.classList.contains("solo"));
    expect(solo.map((r) => r.textContent)).toEqual(["✓test/geometry.test.ts::box › sizePassed"]);
  });

  it("marks a behaviour whose only test was skipped, and says so when the server isn't answering", async () => {
    go("#/c/geometry/b/geometry%2Fis-not-written-yet");
    expect(panel().querySelectorAll(".chip")[0]!.textContent).toBe("– Skipped: every test that checks it is skipped");
    expect(panel().querySelectorAll(".trow").map((r) => r.textContent)).toEqual(["–test/geometry.test.ts::laterSkipped"]);
    const ref = "src/geometry.ts#Box.constructor@a25b41";
    await vi.waitFor(() => expect(block(ref).querySelectorAll(".cant").length).toBe(1));
    expect(block(ref).textContent).toContain("The glassbox view server isn't answering");
  });

  it("asks /code once per ref, however often the detail opens", () => {
    go("#/c/geometry/b/geometry%2Fmultiplies-width-by-height");
    go("#/c/geometry/b/geometry%2Ffails-on-purpose");
    expect(codeAsked.filter((r) => r === "src/geometry.ts#Box.size@9d53dc")).toHaveLength(1);
  });
});

describe("viewer/app.js's test detail, from a test that verifies nothing stated", () => {
  it("links the gap to the test, and shows its name, status and the code it covers", async () => {
    const gap = app.querySelectorAll(".gaps a").find((a) => a.textContent.includes("snapshot"))!;
    expect(gap.getAttribute("href")).toBe("#/t/test%2Fgeometry.test.ts%3A%3Asnapshot");
    go(gap.getAttribute("href")!);
    expect(gap.getAttribute("aria-current")).toBe("true");
    const p = panel();
    expect(p.getAttribute("data-t")).toBe("test/geometry.test.ts::snapshot");
    expect(p.querySelectorAll("h2")[0]!.textContent).toBe("snapshot");
    expect(p.querySelectorAll(".file")[0]!.textContent).toBe("test/geometry.test.ts");
    expect(p.querySelectorAll(".chip")[0]!.textContent).toBe("✓ Passed");
    expect(p.querySelectorAll(".nobox")[0]!.textContent).toMatch(/^This test verifies nothing the map states\./);
    expect(app.querySelectorAll(".body")[0]!.classList.contains("open")).toBe(true);
    const ref = "src/geometry.ts#add@fb598a";
    await vi.waitFor(() => expect(block(ref).querySelectorAll("pre").length).toBe(1));
    expect(block(ref).querySelectorAll("header")[0]!.textContent).toBe("src/geometry.tsline 1·add");
    expect(block(ref).querySelectorAll(".t")[0]!.textContent).toBe("export const add = (a: number, b: number) => a + b;");
  });
});
