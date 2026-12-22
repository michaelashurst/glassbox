// style.css on a phone and a tablet: the arrow canvas is a wide fixed-size drawing, so it must only
// show where it fits. Below DESKTOP_MIN (phones and tablets) the page is the stacked list, whose cards
// cannot overlap; the old breakpoint (760px) left tablets with a canvas wider than the screen.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(here, "..", "viewer", "style.css"), "utf8");

/** The widest viewport that still gets the stacked list. */
function listMax(): number {
  const m = /@media \(max-width: (\d+)px\) \{\s*\.top/.exec(css);
  return m ? Number(m[1]) : 0;
}

describe("the viewer's layout on small screens", () => {
  it("stacks the cards as a list on a tablet (1024px) as well as a phone", () => {
    expect(listMax()).toBeGreaterThanOrEqual(1024);
  });

  it("switches the canvas back on exactly one pixel above the list's range", () => {
    const m = /@media \(min-width: (\d+)px\) \{ \.sec/.exec(css);
    expect(Number(m?.[1])).toBe(listMax() + 1);
  });

  it("stretches the stacked sections to the screen's width", () => {
    const block = css.slice(css.indexOf(`@media (max-width: ${listMax()}px)`));
    expect(block).toMatch(/\.body, \.body\.open \{[^}]*align-items: stretch/);
  });
});
