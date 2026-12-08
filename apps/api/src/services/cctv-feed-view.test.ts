import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { cctvFeedSelectFor } from "./cctv-feed-view";

test("hanya ADMIN yang menerima urlStream", () => {
  assert.equal(cctvFeedSelectFor("ADMIN"), undefined);
  for (const role of ["USER", undefined]) {
    const select = cctvFeedSelectFor(role);
    assert.ok(select);
    assert.ok(!("urlStream" in select));
  }
});

test("tidak ada route yang menyertakan baris kamera utuh lewat relasi", () => {
  const routes = path.join(__dirname, "../routes");
  for (const file of readdirSync(routes)) {
    assert.doesNotMatch(readFileSync(path.join(routes, file), "utf8"), /cctvFeed:\s*true/, file);
  }
});
