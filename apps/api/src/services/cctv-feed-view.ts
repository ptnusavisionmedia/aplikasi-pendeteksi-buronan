import type { Prisma } from "@prisma/client";

/**
 * Kolom kamera yang boleh dikirim ke akun mana pun. `urlStream` memuat akun dan kata sandi kamera
 * (rtsp://user:pass@host/...), sedangkan registrasi publik menghasilkan akun USER yang langsung bisa
 * login — jadi kolom itu hanya untuk ADMIN lewat endpoint kelola kamera (/cctv-feeds).
 *
 * Sengaja berupa daftar izin: kolom baru di model tidak ikut terkirim kecuali ditambahkan di sini.
 * Pakai ini di setiap `include` relasi kamera, jangan `cctvFeed: true`.
 */
export const CCTV_FEED_PUBLIC_SELECT = {
  id: true,
  nama: true,
  lokasi: true,
  lat: true,
  lng: true,
  wilayah: true,
  status: true,
  sourceType: true,
  ptzSupported: true,
  mirror: true,
  createdAt: true,
} satisfies Prisma.CCTVFeedSelect;

/** Argumen `findMany` untuk daftar kamera: ADMIN menerima baris utuh (dipakai form Edit Feed). */
export function cctvFeedSelectFor(role: string | undefined) {
  return role === "ADMIN" ? undefined : CCTV_FEED_PUBLIC_SELECT;
}
