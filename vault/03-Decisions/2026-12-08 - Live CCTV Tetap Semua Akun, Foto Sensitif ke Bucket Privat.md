---
tags: [decision, privacy, cctv, storage]
date: 2026-12-08
status: accepted
---

# Live CCTV Tetap untuk Semua Akun, Foto Sensitif Pindah ke Bucket Privat

- **Tanggal:** 2026-12-08
- **Status:** accepted — live: berlaku (tanpa perubahan kode); bucket privat: **belum dikerjakan**
- **Konteks terkait:** [[2026-12-08 - Penutupan Celah URL Kamera, Foto Tertinggal, dan API MediaMTX]], [[2026-11-01 - CCTV Live-Streaming Mobile via HLS]], [[2026-12-06 - Eksekusi PRD v3 Dual-Mode Lokal dan Cloud]]

## Konteks
Riset penerapan di CCTV jalan memunculkan dua pertanyaan privasi yang harus diputuskan pemilik produk sebelum kamera asli disambungkan:

1. Registrasi publik membuat akun yang langsung aktif, dan akun itu bisa menonton semua CCTV (video live, cuplikan dari "Cek Koneksi", kotak deteksi wajah).
2. Mode cloud menyimpan semua foto (bukti CCTV, laporan warga, sanggahan, foto buronan, gambar berita acara) di satu bucket Supabase **publik**: siapa pun yang memegang tautannya bisa membukanya tanpa login, tanpa batas waktu.

## Opsi yang Dipertimbangkan

### Live CCTV
1. **Hanya Admin** — paling melindungi warga yang terekam; layar live di mobile hilang untuk masyarakat.
2. **Tetap semua akun** — tidak ada perubahan perilaku.

### Penyimpanan foto
1. **Foto sensitif saja jadi privat** — bukti CCTV, laporan warga, sanggahan lewat tautan berbatas waktu; foto buronan dan berita acara (memang untuk disebarkan) tetap publik.
2. **Semua foto privat** — termasuk gambar yang tertanam di markdown berita acara; penandatanganan tautan di lebih banyak tempat.
3. **Tetap publik.**

## Keputusan
Dipilih pemilik produk (2026-12-08):

- **Live CCTV: tetap semua akun.**
- **Foto: opsi 1** — foto sensitif pindah ke bucket privat, dikerjakan terpisah.

## Konsekuensi
- Siapa pun yang mendaftar bisa menonton kamera jalan yang tersambung. Ini perlu ditinjau lagi bila ada dasar hukum (UU PDP) atau permintaan pemilik kamera yang melarangnya.
- Pemutaran MediaMTX (HLS, WHEP, RTSP) juga tetap tanpa login, jadi yang mengetahui alamat sebuah stream bisa menontonnya tanpa akun sama sekali.
- Pekerjaan bucket privat yang belum dikerjakan:
  - Pemilik produk membuat bucket **privat** kedua di dashboard Supabase.
  - `apps/api` dan `services/detection-engine` mengunggah foto sensitif ke bucket itu, dan API menandatangani tautan berbatas waktu saat mengirim data.
  - Route `/evidence/:objectName` tidak boleh jadi jalan pintas: saat ini ia tanpa login dan, di mode cloud, mengalihkan ke URL publik.
  - Foto sensitif yang sudah ada dipindahkan, lalu dihapus dari bucket publik.
  - Mode lokal (MinIO) perlu perlakuan setara karena proxy `/evidence` juga tanpa login.
