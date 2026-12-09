import "express-async-errors";
import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { DetectionEngineError } from "./detection-engine-error";
import { errorHandler, userFacingError } from "./error-handler";

async function statusFor(failure: unknown): Promise<number> {
  const app = express();
  app.get("/", async () => {
    throw failure;
  });
  app.use(errorHandler);

  const server = app.listen(0);
  const { port } = server.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) });
    return res.status;
  } finally {
    server.close();
  }
}

test("database yang tidak terjangkau dijawab 503, bukan mematikan proses", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(await statusFor(Object.assign(new Error("Can't reach database server"), { code: "P1001" })), 503);
});

test("kegagalan lain pada rute async tetap dijawab 500", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(await statusFor(new Error("boom")), 500);
});

test("kesalahan isian dijawab dengan status dan pesan yang jelas", () => {
  assert.deepEqual(userFacingError({ code: "P2002", meta: { target: ["nomorKasus"] } }), {
    status: 409,
    error: "Nomor kasus sudah dipakai",
  });
  assert.equal(userFacingError({ code: "P2025" })?.status, 404);
  assert.deepEqual(userFacingError(DetectionEngineError.fromResponse(422, '{"detail":"Tidak ada wajah"}')), {
    status: 422,
    error: "Tidak ada wajah",
  });
  assert.equal(userFacingError(new DetectionEngineError(503, "mati"))?.status, 503);
  assert.equal(userFacingError(new Error("bug lain")), null);
});
