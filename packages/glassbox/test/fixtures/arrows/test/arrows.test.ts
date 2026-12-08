import { describe, expect, it } from "vitest";
import { Bag, evens, makeAdder, ops, total } from "../src/arrows.ts";

// Made while the file loads, so a test that calls it runs only makeAdder's inner arrow.
const addTwo = makeAdder(2);

describe("arrows", () => {
  it("runs only the inner arrow", () => {
    expect(addTwo(3)).toBe(5);
  });

  it("totals through a reduce callback", () => {
    expect(total([1, 2, 3])).toBe(6);
  });

  it("doubles the evens through a named nested function", () => {
    expect(evens([1, 2, 3, 4])).toEqual([4, 8]);
  });

  it("sorts a bag through a compare arrow", () => {
    expect(new Bag([3, 1, 2]).sorted()).toEqual([1, 2, 3]);
  });

  it("reads an export without calling it", () => {
    expect(typeof makeAdder).toBe("function");
  });

  it("calls an arrow in a top-level object", () => {
    expect(ops.inc(1)).toBe(2);
  });

  it("imports a module during the test", async () => {
    const lazy = await import("../src/lazy.ts");
    expect(lazy.ready).toEqual([2, 3]);
  });
});
