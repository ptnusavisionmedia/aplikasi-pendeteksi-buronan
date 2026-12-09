import assert from "node:assert/strict";
import { test } from "node:test";
import { rankMatches } from "./face-matches";

const names = new Map([["a", "Andi"], ["b", "Budi"]]);

test("wajah yang tidak cukup mirip bukan kandidat", () => {
  assert.deepEqual(rankMatches([{ buronanId: "a", confidence: 0.12 }], names, 0.5), []);
});

test("satu entri per buronan, terkuat dulu, yang sudah dihapus dibuang", () => {
  const matches = rankMatches(
    [
      { buronanId: "b", confidence: 0.6 },
      { buronanId: "a", confidence: 0.7 },
      { buronanId: "a", confidence: 0.9 },
      { buronanId: "sudah-dihapus", confidence: 0.99 },
    ],
    names,
    0.5
  );
  assert.deepEqual(matches, [
    { buronanId: "a", nama: "Andi", confidence: 0.9 },
    { buronanId: "b", nama: "Budi", confidence: 0.6 },
  ]);
});
