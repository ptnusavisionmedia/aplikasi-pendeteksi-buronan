---
tags: [research, latency, cctv, tapo, mediamtx]
date: 2026-12-08
status: sebagian-dikerjakan
---

# Menyamakan Kecepatan Live CCTV dengan Aplikasi Tapo

> **Update 2026-12-08:** rencana nomor 1 dan 2 sudah diterapkan, lihat [[../03-Decisions/2026-12-08 - Port Media WebRTC dan Target Low-Latency HLS|Decision Record]]. Nomor 3 (jarak jauh) belum. Temuan di bawah menggambarkan kondisi sebelum perbaikan.

> Lanjutan dari [[2026-10-31 - Rencana Perbaikan Latensi Mode Fokus (Belum Dikerjakan)]] dan [[../03-Decisions/2026-11-01 - Unifikasi Ambang Deteksi, Optimasi Streaming, dan Fitur AI Advisory|Decision Record 2026-11-01]].

- **Tanggal:** 2026-12-08
- **Sumber:** [MediaMTX WebRTC](https://mediamtx.org/docs/features/webrtc-specific-features), [mediamtx.yml bawaan](https://raw.githubusercontent.com/bluenviron/mediamtx/main/mediamtx.yml), [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel), [go2rtc sumber Tapo](https://raw.githubusercontent.com/AlexxIT/go2rtc/HEAD/internal/tapo/README.md), [forum TP-Link soal delay RTSP](https://community.tp-link.com/en/home/forum/topic/824292), kode repo ini, sumber `hls.js` yang terpasang.

## Pertanyaan
Video CCTV di web terasa lebih lambat daripada aplikasi TP-Link. Bagaimana menyamakannya?

## Batas riset ini
Belum ada pengukuran. Komputer tempat riset dilakukan belum punya file `.env` dan layanan tidak berjalan. Temuan berasal dari pembacaan konfigurasi, kode, dan dokumentasi.

## Temuan

### Jalurnya berbeda
- **Aplikasi Tapo:** memakai protokol milik TP-Link sendiri ke kamera.
- **Web:** kamera → RTSP → MediaMTX (Docker) → WebRTC, atau HLS bila WebRTC gagal → browser (bisa lewat Tailscale).

### 1. Port media WebRTC tidak dibuka di Docker
- `infra/docker-compose.yml` membuka 8554, 8888, 8889, 9997. **Tidak ada `8189/udp`.**
- `infra/mediamtx.yml` tidak mengisi `webrtcAdditionalHosts`.
- Dokumentasi MediaMTX meminta keduanya bila server berjalan di Docker. Port 8889 hanya untuk jabat tangan, videonya lewat 8189.
- Decision Record 2026-11-01 mencatat WHEP berhasil saat itu. **Dugaan (belum diverifikasi):** sambungannya lewat STUN/hole punching, yang bergantung pada router dan jaringan.

### 2. HLS cadangan tidak memakai target low-latency
- `apps/web/src/components/live-feed-video.tsx:95` dan `apps/web/src/app/(dashboard)/cctv/live/[id]/page.tsx:212` memanggil `new Hls({ liveSyncDurationCount: 2, ... })`.
- Di `hls.js/src/controller/latency-controller.ts`, bila `liveSyncDurationCount` diisi pengguna, target delay = 2 × durasi segmen, dan `PART-HOLD-BACK` dari server (low-latency) **diabaikan**.
- Durasi segmen mengikuti jarak keyframe kamera. Jarak keyframe kamera ini belum diukur.

### 3. Perpindahan ke HLS memakan waktu
Pemutar menunggu ICE sampai 3 detik, lalu frame pertama sampai 5 detik, sebelum pindah ke HLS. Bila WebRTC gagal, video baru muncul setelah jeda ini.

### 4. Akses jarak jauh lewat Tailscale Funnel (bila dipakai)
Funnel hanya proxy TCP (port 443/8443/10000) dengan batas bandwidth yang tidak bisa diatur. Media WebRTC (UDP) tidak lewat Funnel, sehingga penonton jarak jauh kemungkinan besar mendapat HLS. Apakah `.env` aktif memakai Funnel atau `tailscale serve` belum dicek.

### 5. Yang bukan prioritas
- Delay RTSP dari kamera: ada laporan pengguna di forum TP-Link sekitar 1 detik atau lebih (bukan pengukuran khusus C200).
- go2rtc punya sumber `tapo://`, tetapi tidak ditemukan bukti lebih cepat daripada RTSP. Jangan ganti relay dulu.
- Kotak deteksi punya jeda sendiri (dipoll tiap 1200 ms), terpisah dari video.

## Cara memastikan sebelum mengubah apa pun
1. Chrome → Mode Fokus → F12 → tab Network → saring `m3u8`. Ada permintaan = jalur HLS (lambat). Hanya `whep` = WebRTC.
2. Ukur delay: jalankan stopwatch di layar HP di depan kamera, lalu potret satu gambar berisi stopwatch asli, tampilan web, dan aplikasi Tapo. Ulangi 5 kali.

## Rencana perbaikan (urut)
| # | Perubahan | Untuk | Usaha |
|---|---|---|---|
| 1 | Tambah `"8189:8189/udp"` di `docker-compose.yml`, isi `webrtcAdditionalHosts` (IP LAN dan IP Tailscale komputer server), restart MediaMTX | Jaringan sama dan Tailscale | Kecil |
| 2 | Hapus `liveSyncDurationCount: 2` di kedua pemutar. Risiko: lebih mudah tersendat di jaringan lemah | Cadangan HLS | Kecil |
| 3 | Penonton jarak jauh: ikut tailnet dan pakai `tailscale serve` (HTTPS), bukan Funnel. Penonton publik tanpa Tailscale butuh server TURN | Jarak jauh | Sedang |

**Sebelum membuka akses ke jaringan lain:** `infra/mediamtx.yml` memberi siapa pun izin penuh termasuk API (port 9997). Batasi dulu.

## Target realistis
Perkiraan: dengan WebRTC aktif di jaringan yang sama, tambahan delay dari aplikasi ini di bawah 1 detik, jadi mendekati aplikasi Tapo. Persis sama tidak bisa dijanjikan karena ada perantara dan delay RTSP kamera.

## Implikasi untuk Produk
- Keputusan "WHEP utama, HLS cadangan" tetap berlaku. Yang perlu dibereskan adalah konfigurasi pemasangannya.
- Aplikasi mobile sengaja hanya memakai HLS ([[../03-Decisions/2026-11-01 - CCTV Live-Streaming Mobile via HLS|DR mobile]]), jadi akan tetap lebih lambat kecuali keputusan itu ditinjau ulang.
