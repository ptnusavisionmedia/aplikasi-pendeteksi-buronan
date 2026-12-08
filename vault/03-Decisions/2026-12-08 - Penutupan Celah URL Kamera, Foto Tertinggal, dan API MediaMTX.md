---
tags: [decision, security, privacy, cctv, mediamtx]
date: 2026-12-08
status: accepted
---

# Penutupan Celah URL Kamera, Foto Tertinggal, dan API MediaMTX

- **Tanggal:** 2026-12-08
- **Status:** accepted — sudah diterapkan dan diuji di Postgres, Redis, dan MediaMTX sementara di komputer dev
- **Konteks terkait:** [[2026-12-08 - Live CCTV Tetap Semua Akun, Foto Sensitif ke Bucket Privat]], [[2026-10-30 - Cek Koneksi CCTV dan Live Streaming via MediaMTX]], [[2026-11-01 - Auto-Reconnect Live Stream dan Ambang Simpan Deteksi 70 Persen]]

## Konteks
Riset penerapan di CCTV jalan menemukan tiga celah. Ketiganya dibuktikan dulu sebelum diperbaiki:

1. **URL kamera bocor.** `urlStream` memuat akun dan sandi kamera. Akun hasil registrasi publik menerimanya dari `GET /cctv-feeds`, `/detections`, `/detections/:id`, `/notifications`, dan `/escalations/:id`.
2. **Foto tertinggal tanpa catatan.** Detection engine mengunggah frame penuh sebelum memanggil webhook. Kalau webhook membuangnya (skor di bawah ambang, buronan sudah dihapus, API mati), foto orang yang lewat tetap tersimpan tanpa baris database.
3. **MediaMTX terbuka.** Tanpa login, dari komputer lain di jaringan yang sama, API konfigurasi bisa membaca daftar path, mengganti sumber kamera, menghapusnya, dan mengubah konfigurasi server. Publish ke path apa pun juga diterima.

## Opsi yang Dipertimbangkan

### URL kamera
1. **Menghapus `urlStream` dari hasil query sebelum dikirim** — mudah terlewat di endpoint baru.
2. **Daftar kolom yang boleh keluar (`select`)** — kolom baru tidak ikut terkirim kecuali ditambahkan dengan sengaja.

### Foto tertinggal
1. **Engine menyamakan ambangnya dengan API** — tetap bocor saat sinkronisasi belum jalan (fallback 0,9), ambang baru diubah, buronan dihapus, atau API mati.
2. **Webhook menerima file foto dan API yang mengunggah** — kontrak webhook berubah dan jalur unggah pindah layanan.
3. **Engine bertanya dulu ke API (`precheck`)** — satu tambahan permintaan, aturan simpan tetap di satu tempat.

### MediaMTX
1. **Pemutaran dan API sama-sama pakai login** — web, mobile, dan engine harus mengirim kredensial; keputusan "semua akun boleh menonton" tidak membutuhkannya.
2. **API saja pakai kredensial, port 9997 hanya di loopback** — pemutaran tidak berubah.

## Keputusan
- **URL kamera: opsi 2.** `apps/api/src/services/cctv-feed-view.ts` memuat daftar kolom publik. Hanya `ADMIN` yang menerima baris penuh, dan hanya dari `GET /cctv-feeds` (dipakai form edit). Detail error "Cek Koneksi" juga hanya untuk `ADMIN`, sebagai jaga-jaga.
- **Foto: opsi 3.** `POST /detections/webhook/precheck` menjawab `{ accept }`; engine mengunggah hanya kalau `true`. Cache `get_match_threshold()` dan `MATCH_THRESHOLD` di engine dihapus.
- **MediaMTX: opsi 2.** User `any` hanya boleh `read`, plus `publish` ke path berawalan `webcam` (trik webcam sebagai CCTV). User `sigap-api` memegang aksi `api`; `apps/api` mengirimnya lewat Basic Auth.

## Konsekuensi
- `apps/api` dan detection engine harus di-restart bersamaan. Engine baru dengan API lama tidak akan mengunggah apa pun, karena `precheck` belum ada.
- Container MediaMTX harus dibuat ulang: `docker compose -f infra/docker-compose.yml up -d mediamtx`.
- Kredensial bawaan ada di repo. Sebelum menyambungkan kamera asli, isi `MEDIAMTX_API_USER`/`MEDIAMTX_API_PASSWORD` yang sama di `apps/api/.env` dan `infra/.env`.
- Kalau `apps/api` kelak berjalan di mesin lain dari MediaMTX, port 9997 yang hanya di loopback tidak terjangkau. Perlu jalur privat, bukan dibuka lagi ke jaringan.
- Endpoint baru yang menyertakan data kamera harus memakai `CCTV_FEED_PUBLIC_SELECT`; ada tes yang menolak `cctvFeed: true` di `routes/`.

### Masih terbuka (ditemukan saat mengerjakan, belum diperbaiki)
- `requireAuth` menerima token `otp_pending` (baru lolos sandi, belum OTP) di endpoint non-admin.
- Foto dari `upload-check` dan `dev-simulate` tidak pernah mendapat baris `Evidence`.
- Audit log `UPDATE_CCTV_FEED` menyimpan `urlStream` beserta sandinya.
- Kecocokan di atas ambang tidak punya jeda: wajah yang diam di depan kamera menghasilkan foto baru tiap siklus.
- Pemutaran MediaMTX (HLS, WHEP, RTSP) tanpa login.
- Foto masih bisa tertinggal bila webhook gagal tepat setelah `precheck` menjawab ya (jarang).
- RLS Supabase pada tabel Prisma belum diperiksa.

### Belum diuji
Mobile di perangkat asli, form edit kamera di web (hanya lewat API dan typecheck), kamera fisik, dan mode cloud.
