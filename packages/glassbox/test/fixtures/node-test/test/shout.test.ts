import assert from "node:assert/strict";
import { test } from "node:test";
import { shout } from "../src/shout.ts";

test("shouts", () => {
  assert.equal(shout("hi"), "HI!");
});
