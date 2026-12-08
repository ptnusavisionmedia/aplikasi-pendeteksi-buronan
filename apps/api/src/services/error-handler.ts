import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler } from "express";

// Kode Prisma untuk "database tidak bisa dihubungi": server tidak terjangkau, habis waktu,
// sambungan ditutup, atau antrean koneksi penuh.
const DATABASE_UNAVAILABLE_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

export function isDatabaseUnavailable(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientInitializationError) return true;
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && DATABASE_UNAVAILABLE_CODES.has(code);
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  if (isDatabaseUnavailable(err)) {
    res.status(503).json({ error: "Database sedang tidak terjangkau. Coba lagi sebentar." });
    return;
  }
  res.status(500).json({ error: "Internal server error" });
};
