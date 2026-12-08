import assert from "node:assert/strict";
import { test } from "node:test";
import jwt from "jsonwebtoken";

// env.ts menuntut dua nilai ini saat diimpor; diisi lebih dulu supaya tes tidak bergantung pada .env.
process.env.DATABASE_URL ??= "postgresql://test@localhost/test";
process.env.JWT_SECRET ??= "kunci-khusus-tes";

test("token sementara sebelum OTP bukan token sesi", async () => {
  const { verifySessionToken } = await import("../middleware/auth");
  const secret = process.env.JWT_SECRET!;
  const pending = jwt.sign({ id: "u1", purpose: "otp_pending" }, secret, { expiresIn: "5m" });
  const session = jwt.sign({ id: "u1", role: "ADMIN" }, secret);

  assert.throws(() => verifySessionToken(pending));
  assert.equal(verifySessionToken(session).role, "ADMIN");
});
