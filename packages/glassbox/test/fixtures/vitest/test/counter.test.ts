import { describe, expect, it } from "vitest";
import { add } from "../src/add.ts";
import { Counter, double, loaded } from "../src/counter.ts";

describe("Counter", () => {
  it("counts up from its start", () => {
    const c = new Counter(1);
    c.bump();
    expect(c.value).toBe(2);
  });

  it("can be set", () => {
    const c = new Counter(0);
    c.value = 5;
    expect(c.value).toBe(5);
  });
});

it("doubles a sum", () => {
  expect(double(add(1, 2))).toBe(6);
  expect(loaded).toBe(1);
});
