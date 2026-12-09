import assert from "node:assert/strict";
import { test } from "node:test";
import { requiredConfidence } from "./save-threshold";

test("a match is saved from the save threshold", () => {
  assert.equal(requiredConfidence(0.65), 0.65);
  assert.equal(requiredConfidence(0.65, false), 0.65);
});

test("a face that looks like someone else needs a higher score", () => {
  assert.equal(requiredConfidence(0.65, true), 0.75);
});

test("the required score never exceeds a perfect match", () => {
  assert.equal(requiredConfidence(0.95, true), 1);
});
