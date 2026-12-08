---
tags: [decision, tailscale, security, deployment]
date: 2026-12-08
status: accepted
---

# API dan Video Dibuka ke Internet Lewat Tailscale Funnel

- **Tanggal:** 2026-12-08
- **Status:** accepted
- **Konteks terkait:** menggantikan [[2026-12-08 - Akses Perangkat Lain Hanya Lewat Tailscale]]; [[2026-12-08 - Live CCTV Tetap Semua Akun, Foto Sensitif ke Bucket Privat]]

## Konteks

Pemilik produk ingin web di Vercel bisa dipakai dari perangkat dan jaringan mana pun tanpa memasang apa pun, seperti di komputer server lama (yang memakai Funnel). Keputusan "hanya Tailscale" diambil sebelum perbedaan Serve dan Funnel dijelaskan.

## Opsi yang Dipertimbangkan

1. **Tetap Serve** — aman, tetapi tiap perangkat perlu Tailscale.
2. **Funnel apa adanya** — siapa pun bisa mendaftar lalu melihat deteksi dan kamera.
3. **Funnel setelah dua celah ditutup** — hanya akun yang sudah ada yang bisa masuk.

## Keputusan

Opsi 3.

- Funnel hanya untuk port 443 (API) dan 8443 (video HLS). Port 10000 (WHEP) tetap tailnet only: media WebRTC tidak lewat Funnel.
- `ALLOW_PUBLIC_REGISTRATION="false"` di `apps/api/.env` server.
- Token sementara `otp_pending` tidak lagi diterima sebagai token sesi.

## Konsekuensi

- Penonton tanpa Tailscale memakai HLS (tertunda beberapa detik). Funnel punya batas bandwidth.
- **Risiko yang diterima:** video MediaMTX tidak meminta login; siapa pun yang memegang tautan kamera bisa menontonnya. Tautannya hanya diberikan kepada akun yang sudah login.
- Endpoint publik yang memang tanpa login (kirim laporan, sanggahan, berita acara terbit) kini terjangkau dari internet.
- Akun baru: nyalakan pendaftaran sementara atau buat lewat operator.
- Mematikan akses publik: `tailscale funnel --https=443 off` dan `tailscale funnel --https=8443 off`, lalu atur ulang dengan `tailscale serve`.
