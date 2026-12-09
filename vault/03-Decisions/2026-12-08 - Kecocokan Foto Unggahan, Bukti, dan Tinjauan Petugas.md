---
tags: [decision]
date: 2026-12-08
status: proposed
---

# Kecocokan Foto Unggahan, Bukti, dan Tinjauan Petugas

- **Tanggal:** 2026-12-08
- **Status:** proposed (sudah diterapkan di kode saat uji menyeluruh; menunggu persetujuan pemilik)
- **Konteks terkait:** [[PRD]] FR-10, FR-12, FR-19

## Konteks
Uji menyeluruh menemukan tiga hal yang membuat alur "periksa foto → eskalasi" tidak bisa dipakai:

1. Periksa Manual dan laporan warga menyebut kandidat terdekat berapa pun rendahnya kemiripan, karena
   pencarian vektor selalu mengembalikan tetangga terdekat.
2. Foto yang cocok sudah diunggah ke penyimpanan tetapi tidak dicatat sebagai evidence, sehingga petugas
   tidak bisa membandingkannya dan eskalasi selalu ditolak.
3. Tidak ada tombol konfirmasi/tolak di web maupun mobile, padahal eskalasi mewajibkan konfirmasi (FR-19).

## Keputusan
- Kandidat hanya disebut bila kemiripannya minimal **ambang lapor** (`detectionReportThreshold`, bawaan 50%),
  ambang yang sama dengan yang diatur di Pengaturan.
- Foto yang cocok dari Periksa Manual dan laporan warga disimpan sebagai evidence (retensi 90 hari).
- Halaman detail deteksi (web dan mobile) punya **Konfirmasi Cocok** dan **Tolak** (wajib beralasan) untuk
  Admin. Form eskalasi muncul setelah dikonfirmasi.

## Konsekuensi
- Kemiripan di bawah ambang lapor tidak lagi muncul sebagai kandidat maupun riwayat deteksi.
- Deteksi lama tanpa evidence tetap tidak bisa dieskalasi.
- Foto Periksa Manual ikut dalam rencana pemindahan foto sensitif ke bucket privat
  ([[2026-12-08 - Live CCTV Tetap Semua Akun, Foto Sensitif ke Bucket Privat]]).
