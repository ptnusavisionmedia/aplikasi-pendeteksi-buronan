import "express-async-errors";
import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { errorHandler } from "./error-handler";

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
