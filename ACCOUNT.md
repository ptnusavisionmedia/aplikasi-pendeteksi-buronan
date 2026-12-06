# Akun Testing — Aplikasi Pendeteksi Buronan

Akun-akun ini dibuat untuk kebutuhan development/testing lokal lewat `apps/api/prisma/seed.ts`.
Semua akun sudah `isVerified: true` (langsung bisa login, tidak perlu approval admin).

Password sama untuk semua akun: **`TestPassword123!`**

| Email | Role | Nama | 2FA |
|---|---|---|---|
| admin1@example.com | ADMIN | Admin Utama | Ya |
| admin2@example.com | ADMIN | Admin Dua | Ya |
| user1@example.com | USER | Budi Santoso | Tidak |

> PRD v3: role disederhanakan jadi 2 — **ADMIN** (web dashboard) dan **USER** (mobile). Akun lama
> (`aparat*`, `keamanan1`, `instansi1` → ADMIN; `masyarakat1` → USER) dipetakan otomatis oleh
> migration `20261206000000_role_admin_user` dan tetap bisa dipakai login.

## Catatan 2FA (semua ADMIN)

Semua akun `ADMIN` wajib OTP (TOTP) saat login (lihat `apps/api/src/services/auth.ts`). Secret TOTP
akun seed dicetak ke terminal saat `npx tsx prisma/seed.ts` dijalankan (seed ulang tidak mengganti
secret yang sudah ada).

- Admin yang **belum punya secret** (mis. akun lama yang dulu tidak wajib 2FA): `POST /auth/login`
  mengembalikan `requiresOtpSetup: true` beserta `otpSetup.secret` / `otpSetup.otpauthUrl` — masukkan
  ke aplikasi authenticator, lalu kirim kode pertama ke `POST /auth/login/verify-otp` seperti biasa.
- Generate kode OTP dari terminal (tanpa app authenticator), jalankan dari `apps/api`:
  ```bash
  npx tsx -e "import { authenticator } from 'otplib'; console.log(authenticator.generate('<SECRET>'))"
  ```

Role `USER` tidak perlu OTP — langsung dapat token setelah `/auth/login`.

## Membuat ulang / menambah akun

Seed bersifat idempotent (pakai `upsert` by email), jadi aman dijalankan ulang:

```bash
cd apps/api
npx tsx prisma/seed.ts
```

Untuk menambah akun baru, edit array `users` di `apps/api/prisma/seed.ts`, lalu jalankan lagi perintah di atas.

## Keamanan

File ini berisi kredensial **testing/dev saja**, bukan akun produksi. Jangan pakai password/secret di atas untuk lingkungan production.
