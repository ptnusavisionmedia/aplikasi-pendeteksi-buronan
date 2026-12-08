---
tags: [guide, tailscale]
---

# Panduan Akses dari Perangkat Lain (Tailscale)

> [[../Home|⬅ Kembali ke Home]] · Keputusan terkait: [[../03-Decisions/2026-12-08 - Akses Perangkat Lain Hanya Lewat Tailscale|Akses hanya lewat Tailscale]]

Login, data, dan video hanya bisa dipakai oleh perangkat yang menyalakan Tailscale dan diizinkan masuk ke jaringan Tailscale Anda. Komputer server harus tetap menyala.

## 1. Di HP atau komputer lain (milik sendiri)

1. Pasang aplikasi **Tailscale** (Play Store, App Store, atau https://tailscale.com/download).
2. Masuk dengan **akun yang sama** seperti di komputer server, lalu nyalakan.
3. Buka https://aplikasi-pendeteksi-buronan.vercel.app
4. Kalau browser meminta izin mengakses **jaringan lokal** atau perangkat lain, pilih **Izinkan**. Tanpa izin ini login gagal.
5. Login dengan akun Admin.

## 2. Perangkat milik orang lain

Jangan berbagi akun Tailscale Anda. Di halaman admin Tailscale, pilih komputer server → **Share**, lalu kirim tautannya. Orang itu memakai akun Tailscale sendiri.

## 3. Di komputer server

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

- **Matikan masa berlaku kunci** komputer server: halaman admin Tailscale → Machines → komputer ini → *Disable key expiry*. Kalau tidak, sambungan putus saat kuncinya habis.

## 4. Kalau tidak bisa

Di perangkat lain, buka `https://<nama-komputer>.<tailnet>.ts.net/health` (alamat lengkapnya ada di `PUBLIC_API_URL` pada `apps/api/.env`).

| Hasil | Artinya |
|---|---|
| Muncul `{"ok":true}` tetapi login gagal | Izin jaringan lokal diblokir browser (ubah di pengaturan situs), atau email/kata sandi salah |
| Tidak bisa dibuka | Tailscale mati di salah satu sisi, komputer server tidur/mati, atau API belum jalan |
| Login bisa tetapi video tidak muncul | Jalankan lagi skrip di bagian 3 dan lihat baris yang `GAGAL`; cek juga kameranya menyala |

## 5. Aplikasi mobile (APK)

Alamat server tertanam saat APK dibangun, jadi APK lama harus dibangun ulang. Butuh Flutter dan Android SDK ([[Panduan Install Flutter]]):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\bangun-apk.ps1
```

Skrip mengambil alamat dari `PUBLIC_API_URL`. Kalau pemasangan ditolak karena HP sudah punya versi lama (tanda tangan berbeda), hapus dulu aplikasinya. HP tetap harus menyalakan Tailscale.

## Yang belum tercakup

- Layanan **belum menyala otomatis** saat komputer dihidupkan.
