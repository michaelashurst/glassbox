import { describe, expect, it } from "vitest";
import { add } from "../src/add.ts";

describe("add", () => {
  it("adds two numbers", () => {
    expect(add(1, 2)).toBe(3);
  });

  // Two cases with the same name: the second gets #2.
  it.each([
    [0, 0],
    [0, 0],
  ])("adds %i and %i", (a, b) => {
    expect(add(a, b)).toBe(0);
  });

  describe("wrong on purpose", () => {
    it("fails", () => {
      expect(add(2, 2)).toBe(5);
    });
  });

  it.skip("is skipped", () => {});
  it.todo("is to do");
});
