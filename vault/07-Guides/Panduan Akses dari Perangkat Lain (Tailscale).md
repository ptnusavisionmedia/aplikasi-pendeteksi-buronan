---
tags: [guide, tailscale]
---

# Panduan Akses dari Perangkat Lain (Tailscale)

> [[../Home|⬅ Kembali ke Home]] · Keputusan terkait: [[../03-Decisions/2026-12-08 - API dan Video Dibuka ke Internet Lewat Tailscale Funnel|API dan video lewat Funnel]]

API dan video di komputer server terbuka ke internet lewat **Tailscale Funnel**. Perangkat lain tidak perlu memasang apa pun. Komputer server harus tetap menyala.

## 1. Di HP atau komputer lain

1. Buka https://aplikasi-pendeteksi-buronan.vercel.app
2. Login dengan akun yang sudah ada (web ini khusus Admin).

Kalau perangkat itu kebetulan memakai Tailscale akun yang sama: browser bisa meminta izin akses jaringan lokal (pilih **Izinkan**), dan videonya lebih cepat.

## 2. Di komputer server

Setelah komputer dinyalakan ulang (atau layanan mati), jalankan dari folder proyek:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\nyalakan-server.ps1
```

Dua jendela akan terbuka (mesin deteksi dan API). Jangan ditutup.

Supaya perangkat lain tidak kehilangan sambungan:

- **Matikan tidur otomatis** saat tersambung listrik:

```powershell
powercfg /change standby-timeout-ac 0
```

```powershell
powercfg /change hibernate-timeout-ac 0
```

- **Matikan masa berlaku kunci** komputer server: halaman admin Tailscale → Machines → komputer ini → *Disable key expiry*.

## 3. Keamanan

- Pendaftaran mandiri dimatikan (`ALLOW_PUBLIC_REGISTRATION="false"` di `apps/api/.env`). Nyalakan hanya sementara saat perlu membuat akun, lalu matikan lagi.
- **Video tidak meminta login.** Jangan bagikan tautan videonya.
- Pakai kata sandi yang kuat untuk semua akun, dan ganti kata sandi kamera bila masih mudah ditebak.
- Menutup akses dari internet:

```powershell
tailscale funnel --https=443 off
```

```powershell
tailscale funnel --https=8443 off
```

Setelah itu, untuk akses khusus perangkat sendiri: `tailscale serve --bg --https=443 http://127.0.0.1:4001` dan `tailscale serve --bg --https=8443 http://127.0.0.1:8888`.

## 4. Kalau tidak bisa

Di perangkat lain, buka `https://<nama-komputer>.<tailnet>.ts.net/health` (alamat lengkapnya ada di `PUBLIC_API_URL` pada `apps/api/.env`).

| Hasil | Artinya |
|---|---|
| Muncul `{"ok":true}` tetapi login gagal | Email/kata sandi salah, atau akun terkunci 15 menit karena terlalu sering salah |
| Tidak bisa dibuka | Komputer server tidur/mati, API belum jalan, atau Funnel belum aktif |
| Login bisa tetapi video tidak muncul | Jalankan lagi skrip di bagian 2 dan lihat baris yang `GAGAL`; cek juga kameranya menyala |

## 5. Aplikasi mobile (APK)

Alamat server tertanam saat APK dibangun, jadi APK lama harus dibangun ulang. Butuh Flutter dan Android SDK ([[Panduan Install Flutter]]):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\bangun-apk.ps1
```

Skrip mengambil alamat dari `PUBLIC_API_URL`. Kalau pemasangan ditolak karena HP sudah punya versi lama (tanda tangan berbeda), hapus dulu aplikasinya.

## Yang belum tercakup

- Layanan **belum menyala otomatis** saat komputer dihidupkan.
