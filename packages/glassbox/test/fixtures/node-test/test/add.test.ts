import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { add } from "../src/add.ts";

describe("add", () => {
  it("adds two numbers", () => {
    assert.equal(add(1, 2), 3);
  });

  describe("wrong on purpose", () => {
    it("fails", () => {
      assert.equal(add(2, 2), 5);
    });
  });

  it("is skipped", { skip: true }, () => {});
});
