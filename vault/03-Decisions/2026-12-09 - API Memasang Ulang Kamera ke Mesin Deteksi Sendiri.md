---
tags: [decision, detection, cctv, api]
date: 2026-12-09
status: accepted
---

# API Memasang Ulang Kamera ke Mesin Deteksi Sendiri

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** [[2026-12-09 - Kotak Wajah Mengikuti Orang yang Bergerak]]

## Konteks

Loop pembacaan kamera hanya hidup di memori mesin deteksi. API memasangnya satu kali saat API menyala (dengan lima percobaan ulang bila gagal). Bila mesin deteksi dinyalakan setelah API, atau crash lalu dinyalakan lagi, tidak ada yang memantau kamera, padahal dashboard tetap menampilkan ACTIVE dan "Terhubung" karena status itu hanya menguji kamera dan database. Pemulihannya harus memulai ulang API.

## Opsi yang Dipertimbangkan

1. Tetap manual: nyalakan mesin, lalu mulai ulang API (cara sebelumnya; skrip penyalaan hanya memberi peringatan).
2. Mesin deteksi menarik daftar kamera dari database sendiri saat menyala — butuh akses database di Python dan menggandakan aturan "kamera mana yang aktif".
3. API memeriksa berkala kamera mana yang sedang dijalankan mesin, lalu memasang yang kurang.

## Keputusan

Opsi 3. Tiap 15 detik API membaca kamera ACTIVE dari database, menanyakan `GET /internal/cctv-feeds/running` ke mesin, dan memasang (daftarkan ke MediaMTX, lalu mulai loop) kamera yang belum berjalan. Logikanya ada di `apps/api/src/services/cctv-feed-watch.ts` supaya bisa diuji tanpa Express, Prisma, atau jaringan.

- Pemeriksaan tidak pernah bertumpuk: bila satu putaran masih memasang, putaran berikutnya dilewati.
- Mesin mati, database mati, atau satu kamera gagal dipasang: dicatat sekali di log, dan sekali lagi saat pulih, bukan tiap 15 detik.
- Pemasangan awal saat API menyala menjadi putaran pertama pemeriksaan yang sama; percobaan ulang lima kali dihapus karena pemeriksaan berkala sudah menggantikannya.

## Konsekuensi

- Satu kueri `findMany` kecil dan satu permintaan lokal ke mesin tiap 15 detik.
- Kamera yang sengaja dihentikan lewat tombol Nonaktifkan tidak ikut dipasang, karena yang dibaca hanya yang berstatus ACTIVE.
- Bila MediaMTX dimulai ulang sendirian (mesin tetap hidup), jalur videonya tidak didaftarkan ulang oleh pemeriksaan ini, karena mesin masih mengaku menjalankan kameranya. Belum ditangani.

## Hasil uji

- 7 tes baru untuk pemeriksa (32 tes API lulus); `tsc --noEmit` bersih; 54 tes mesin deteksi lulus.
- Dua kali mesin dimatikan lalu dinyalakan tanpa menyentuh API: kedua kamera kembali ada di `running` dalam 3 detik setelah mesin siap dan tanpa langkah manual.
