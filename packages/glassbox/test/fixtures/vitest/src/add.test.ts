import { expect, test } from "vitest";
import { add } from "./add.ts";

test("no describe around it", () => {
  expect(add(1, 1)).toBe(2);
});
