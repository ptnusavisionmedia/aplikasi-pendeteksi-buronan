---
tags: [decision, cctv, latency, mediamtx]
date: 2026-12-08
status: accepted
---

# Port Media WebRTC dan Target Low-Latency HLS

- **Tanggal:** 2026-12-08
- **Status:** accepted
- **Konteks terkait:** [[../04-Research/2026-12-08 - Menyamakan Kecepatan Live CCTV dengan Aplikasi Tapo|Riset kecepatan live vs aplikasi Tapo]], [[2026-11-01 - Unifikasi Ambang Deteksi, Optimasi Streaming, dan Fitur AI Advisory]]

## Konteks
Live video di web lebih lambat daripada aplikasi TP-Link. Port media WebRTC tidak diteruskan keluar Docker, dan setelan `liveSyncDurationCount` membuat HLS cadangan mengabaikan target low-latency.

## Opsi yang Dipertimbangkan
1. Buka `8189/udp` dan isi `webrtcAdditionalHosts` — perubahan kecil, memperbaiki jalur utama yang sudah ada.
2. `network_mode: host` — tidak perlu daftar alamat, tetapi perilakunya di Docker Desktop Windows berbeda dari Linux.
3. Ganti relay (mis. go2rtc dengan sumber `tapo://`) — belum ada bukti lebih cepat, scope jauh lebih besar.

## Keputusan
Opsi 1. Alamat komputer diisi per mesin di `infra/.env` (`MEDIAMTX_ADDITIONAL_HOSTS`, tidak di-commit; contoh di `infra/.env.example`). `liveSyncDurationCount` dihapus dari kedua pemutar web.

## Hasil verifikasi (2026-12-08, di komputer server, aliran uji dari browser)
- Sebelum: WebRTC macet di status `connecting`; server hanya menawarkan alamat internal.
- Sesudah: kirim dan terima `connected`, frame video diterima lewat UDP 8189.
- `tsc --noEmit` di `apps/web` bersih.
- **Belum diuji:** kamera asli, delay terukur, perubahan HLS saat diputar, dan akses dari perangkat lain.

## Konsekuensi
- IP komputer berubah (DHCP) berarti `infra/.env` harus diperbarui dan MediaMTX dijalankan ulang.
- HLS cadangan bisa lebih mudah tersendat di jaringan lemah.
- API MediaMTX (port 9997) sekarang hanya diterbitkan ke `127.0.0.1` dan memakai kata sandi (lihat [[2026-12-08 - Penutupan Celah URL Kamera, Foto Tertinggal, dan API MediaMTX]]).
- **Video dari perangkat lain hanya lewat Tailscale** (diputuskan pemilik proyek, diterapkan 2026-12-08 di komputer server), karena menonton belum memakai kata sandi. Aturan Windows Firewall "Sigap Buronan - video TCP/UDP" mengizinkan TCP 8888/8889 dan UDP 8189 hanya dari `100.64.0.0/10` dan `fd7a:115c:a1e0::/48`. Aturan lama `com.docker.backend.exe` (semua port, dari mana saja) dinonaktifkan, tidak dihapus.

## Uji ulang (2026-12-08, container sementara dengan port lain, konfigurasi sama)
- Lewat `127.0.0.1` dan lewat IP Wi-Fi komputer: tersambung dalam 0,32 detik, tanpa paket hilang, penyangga sekitar 9 ms.
- Container asli `infra-mediamtx-1` (setelah digabung dengan penutupan celah API): tersambung lewat `127.0.0.1`, IP Wi-Fi, dan IP Tailscale dalam 0,32–0,91 detik, tanpa paket hilang. API tanpa kata sandi ditolak (401) dan tidak terjangkau lewat IP Wi-Fi.