import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { DetectionEngineError } from "./detection-engine-error";

// Kode Prisma untuk "database tidak bisa dihubungi": server tidak terjangkau, habis waktu,
// sambungan ditutup, atau antrean koneksi penuh.
const DATABASE_UNAVAILABLE_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

export function isDatabaseUnavailable(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientInitializationError) return true;
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && DATABASE_UNAVAILABLE_CODES.has(code);
}

/** Kesalahan yang berasal dari isian pengguna: dijawab dengan status dan pesan yang bisa ditindaklanjuti. */
export function userFacingError(err: unknown): { status: number; error: string } | null {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return { status: 413, error: "Ukuran file terlalu besar" };
    return { status: 400, error: "Unggahan ditolak: terlalu banyak file atau nama kolom file salah" };
  }

  if (err instanceof DetectionEngineError) {
    // 422 = mesin deteksi menolak fotonya (tidak ada wajah, wajah terlalu kecil).
    if (err.status === 422) return { status: 422, error: err.message };
    return { status: 503, error: "Mesin deteksi sedang tidak bisa dipakai. Coba lagi sebentar." };
  }

  const { code, meta, type } = (err ?? {}) as { code?: unknown; meta?: { target?: unknown }; type?: unknown };
  if (code === "P2025") return { status: 404, error: "Data tidak ditemukan" };
  if (code === "P2002") {
    const target = String(meta?.target ?? "");
    return { status: 409, error: target.includes("nomorKasus") ? "Nomor kasus sudah dipakai" : "Data tersebut sudah ada" };
  }
  if (code === "P2003") return { status: 400, error: "Data rujukan tidak ditemukan" };
  if (type === "entity.parse.failed") return { status: 400, error: "Isi permintaan bukan JSON yang valid" };
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  if (isDatabaseUnavailable(err)) {
    res.status(503).json({ error: "Database sedang tidak terjangkau. Coba lagi sebentar." });
    return;
  }
  const known = userFacingError(err);
  if (known) {
    res.status(known.status).json({ error: known.error });
    return;
  }
  res.status(500).json({ error: "Internal server error" });
};
