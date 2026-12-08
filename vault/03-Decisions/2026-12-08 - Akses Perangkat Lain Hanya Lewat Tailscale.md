---
tags: [decision, tailscale, deployment]
date: 2026-12-08
status: superseded
---

> ⚠️ **Digantikan** pada hari yang sama oleh [[2026-12-08 - API dan Video Dibuka ke Internet Lewat Tailscale Funnel]].

# Akses Perangkat Lain Hanya Lewat Tailscale

- **Tanggal:** 2026-12-08
- **Status:** superseded
- **Konteks terkait:** [[2026-12-06 - Eksekusi PRD v3 Dual-Mode Lokal dan Cloud]] (compute tetap lokal), [[../07-Guides/Panduan Akses dari Perangkat Lain (Tailscale)|Panduan akses dari perangkat lain]]

## Konteks

Data sudah di Supabase, Upstash, dan Qdrant Cloud, tetapi API, mesin deteksi, dan MediaMTX tetap di komputer lokal. Pemilik produk ingin login, melihat video, dan fitur lain dari perangkat lain.

## Opsi yang Dipertimbangkan

1. **Tailscale saja** (`tailscale serve`, tailnet only) — tidak ada yang terbuka ke internet umum; setiap perangkat perlu Tailscale.
2. **Tailscale Funnel** — tanpa pasang apa pun di perangkat, tetapi siapa pun bisa mendaftar, dan video MediaMTX tidak meminta login.
3. **Pindahkan API ke hosting** — sudah ditunda karena biaya.

## Keputusan

Opsi 1. Web tetap di Vercel; alamat API, HLS, dan WHEP memakai nama `*.ts.net` komputer server.

## Konsekuensi

- Setiap perangkat memasang Tailscale; perangkat orang lain lewat fitur *Share*, bukan berbagi akun.
- Komputer server harus menyala. Layanan dinyalakan dengan `scripts/nyalakan-server.ps1` (belum otomatis saat boot).
- Browser berbasis Chromium menganggap alamat Tailscale sebagai jaringan lokal, jadi situs Vercel perlu diberi izin satu kali per browser.
- Aplikasi mobile Flutter perlu dibangun ulang dengan alamat `ts.net`.

## Hasil uji (2026-12-08, dari komputer server sendiri)

- Dari halaman situs Vercel: API menjawab 200; endpoint login terjangkau (permintaan kosong ditolak 400).
- Video HLS kedua kamera: potongan video terunduh lewat alamat Tailscale.
- Video WebRTC dipaksa hanya lewat IP Tailscale: tersambung dan frame diterima.
- Aturan firewall video hanya menerima alamat Tailscale.
- **Belum diuji:** dari perangkat kedua, login dengan akun asli, dan cabang skrip yang menyalakan layanan dari keadaan mati.
