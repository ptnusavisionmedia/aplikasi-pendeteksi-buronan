---
tags: [guide, instalasi, setup, v3]
---

# Panduan Instalasi — Opsi Lokal & Opsi Cloud

> [[../Home|⬅ Kembali ke Home]] · Terkait: [[../01-Product/PRD-v3|PRD v3]], [[../03-Decisions/2026-12-06 - Eksekusi PRD v3 Dual-Mode Lokal dan Cloud|Decision Record eksekusi v3]], [[Panduan Setup Development]] (detail prasyarat & troubleshooting).

Sejak PRD v3, **source code yang sama** bisa dipasang dengan dua cara. Yang membedakan hanya isi file `.env`:

| Komponen | Opsi A — Lokal | Opsi B — Cloud (provider luar) |
|---|---|---|
| Database Postgres | Docker (`infra-postgres-1`) | **Supabase** Postgres |
| Login / 2FA | bcrypt + TOTP di `apps/api` (`AUTH_PROVIDER=local`) | **Supabase Auth** (`AUTH_PROVIDER=supabase`) |
| Storage foto | MinIO Docker (`STORAGE_DRIVER=minio`) | **Supabase Storage** (`STORAGE_DRIVER=supabase`) |
| Redis (antrian BullMQ, lockout login) | Docker (`infra-redis-1`) | **Upstash** Redis |
| Vector wajah | Qdrant Docker | **Qdrant Cloud** |
| `apps/api`, `detection-engine`, `mediamtx`, `apps/web` | jalan di mesin sendiri | **tetap** jalan di mesin sendiri |

Di kedua opsi, compute (`apps/api`, `services/detection-engine`, MediaMTX) tetap jalan di mesin Anda. Opsi B hanya memindahkan **data** ke layanan terkelola, sehingga foto tampil dari domain publik standar (`*.supabase.co`) dan data tidak hilang saat mesin mati.

Boleh juga dicampur (mis. database Supabase tapi storage MinIO) — tiap baris tabel di atas berdiri sendiri.

## Prasyarat (kedua opsi)
- Node.js 20+, pnpm (`npm i -g pnpm`), Python 3.10/3.11.
- Docker Desktop — wajib untuk Opsi A; untuk Opsi B hanya dipakai MediaMTX (live streaming CCTV).
- Dari root repo: `pnpm install`.
- Detection engine: `cd services/detection-engine && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt`.

> ⚠️ Repo ini monorepo pnpm. Jangan `npm install` di subfolder.

---

## Opsi A — Instalasi Lokal (Docker Compose)

1. **Nyalakan infra:** `docker compose -f infra/docker-compose.yml up -d` (Postgres, Redis, Qdrant, MinIO, MediaMTX).
2. **Env:**
   ```bash
   cp apps/api/.env.example apps/api/.env
   cp services/detection-engine/.env.example services/detection-engine/.env
   ```
   Pastikan di `apps/api/.env`: `DIRECT_URL` **sama dengan** `DATABASE_URL`, `STORAGE_DRIVER="minio"`, `AUTH_PROVIDER="local"`. Web: `apps/web/.env.local` berisi `NEXT_PUBLIC_API_URL=http://localhost:4001`.
3. **Skema database:** `cd apps/api && npx prisma migrate deploy && npx prisma generate`.
4. **Akun awal (opsional):** `npx tsx prisma/seed.ts` — lihat `ACCOUNT.md`.
5. **Jalankan** (urutan penting — detection engine dulu, baru API, supaya deteksi CCTV aktif otomatis):
   ```bash
   cd services/detection-engine && .venv/Scripts/python.exe -m uvicorn app.main:app --port 8000
   cd apps/api && npm run dev
   cd apps/web && npm run dev
   ```

## Opsi B — Instalasi Cloud (Supabase + Upstash + Qdrant Cloud)

Semua provider di bawah punya free tier yang cukup untuk aplikasi ini.

### B1. Siapkan akun & kredensial

| Provider | Yang dibuat | Yang dicatat |
|---|---|---|
| **Supabase** | 1 project | *Connect → Connection string*: **Transaction pooler** (port 6543) dan **Session pooler** (port 5432). *Settings → API Keys*: Project URL + **Secret key** (`sb_secret_…`) |
| Supabase → **Storage** | 1 bucket, toggle **Public bucket = ON** | nama bucket persis (tidak bisa diganti setelah dibuat) |
| Supabase → **Authentication** | pastikan MFA **TOTP** aktif (default aktif) | — |
| **Upstash** | 1 database **Redis** (bukan Vector) | connection string TCP `rediss://default:<token>@<nama>.upstash.io:6379` — **bukan** REST URL/Token |
| **Qdrant Cloud** | 1 cluster free | Cluster endpoint (`https://….cloud.qdrant.io`) + API key |

Pilih region yang sama/berdekatan untuk semuanya (disarankan Singapore).

### B2. Isi `.env`

Template kosong siap-isi sudah ada di repo — salin lalu isi nilai bertanda `<...>`:
```bash
cp apps/api/.env.cloud.example apps/api/.env
cp services/detection-engine/.env.cloud.example services/detection-engine/.env
cp apps/web/.env.local.example apps/web/.env.local
```
Nilai kuncinya (ringkas):

`apps/api/.env`:
```
DATABASE_URL="postgresql://postgres.<ref>:<password>@<region>.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.<ref>:<password>@<region>.pooler.supabase.com:5432/postgres"
REDIS_URL="rediss://default:<token>@<nama>.upstash.io:6379"
STORAGE_DRIVER="supabase"
AUTH_PROVIDER="supabase"
SUPABASE_URL="https://<ref>.supabase.co"
SUPABASE_SECRET_KEY="sb_secret_..."
SUPABASE_STORAGE_BUCKET="<nama-bucket>"
```
(variabel lain — `PORT`, `JWT_SECRET`, `DETECTION_ENGINE_*`, `MEDIAMTX_*`, `PUBLIC_API_URL` — sama seperti Opsi A.)

`services/detection-engine/.env`:
```
QDRANT_URL=https://<cluster>.cloud.qdrant.io
QDRANT_API_KEY=<api-key>
STORAGE_DRIVER=supabase
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
SUPABASE_STORAGE_BUCKET=<nama-bucket>
```

> Kesalahan yang sering terjadi: menempel perintah `redis-cli --tls -u redis://…` utuh ke `REDIS_URL` (ambil URL-nya saja, skema `rediss://`); memakai REST URL Upstash; salah ketik nama bucket.

### B3. Buat skema & jalankan
```bash
cd apps/api && npx prisma migrate deploy && npx prisma generate
```
Lalu jalankan service seperti langkah 5 Opsi A. Docker hanya perlu untuk MediaMTX: `docker compose -f infra/docker-compose.yml up -d mediamtx`.

- Instalasi **baru** (belum ada data): jalankan `npx tsx prisma/seed.ts` untuk akun awal. Di mode `AUTH_PROVIDER=supabase`, akun otomatis dibuat di Supabase Auth saat login pertama (password dari seed tetap berlaku).
- Sudah punya data di instalasi lokal: lanjut ke B4.

### B4. Memindahkan data lokal → cloud (opsional)

Script ada di `scripts/migrate-to-cloud/` (lihat `README.md` di sana). Semua idempoten dan punya `--dry-run`. Docker lokal harus hidup; hentikan `apps/api` dan detection engine selama migrasi.

```bash
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/01-postgres.ts
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/01b-prune-target.ts --keep-latest 2000   # opsional, hemat kuota
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/02-qdrant.ts
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/03-storage.ts --only-referenced
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/04-users-to-supabase-auth.ts
```
Bila `.env` sudah berisi nilai cloud, sumber lokal dibaca dari `LOCAL_DATABASE_URL` (api) dan `LOCAL_QDRANT_URL` (detection-engine).

Yang perlu diketahui:
- **Password lama tetap berlaku** (hash bcrypt diimpor ke Supabase Auth). **2FA tidak ikut pindah** — setiap Admin scan ulang QR saat login pertama.
- **Kuota Supabase Storage gratis 1 GB.** `01b-prune-target.ts` memangkas riwayat deteksi di salinan cloud (data lokal tidak disentuh) supaya fotonya muat.

## Berpindah antara dua opsi
Di mesin pengembang proyek ini kedua konfigurasi disimpan berdampingan:

| File | Isi |
|---|---|
| `apps/api/.env`, `services/detection-engine/.env` | konfigurasi **aktif** (saat ini: cloud) |
| `apps/api/.env.local`, `services/detection-engine/.env.local` | konfigurasi mode lokal |

Untuk kembali ke lokal: simpan `.env` aktif dengan nama lain (mis. `.env.cloud`), salin `.env.local` → `.env`, nyalakan Docker, restart API & detection engine. Data kedua mode **terpisah** — perubahan setelah migrasi tidak otomatis tersinkron.

## Live video cepat (WebRTC) — kedua opsi
Salin `infra/.env.example` menjadi `infra/.env`, isi `MEDIAMTX_ADDITIONAL_HOSTS` dengan IP komputer yang menjalankan MediaMTX, lalu jalankan `docker compose -f infra/docker-compose.yml up -d mediamtx`. Tanpa ini, perangkat lain jatuh ke HLS yang lebih lambat. Untuk menonton dari perangkat lain, izinkan TCP 8888/8889 dan UDP 8189 di Windows Firewall **hanya dari Tailscale** (`100.64.0.0/10`), karena menonton belum memakai kata sandi.

## Role & login (berlaku di kedua opsi)
- Hanya ada 2 role: **Admin** (dashboard web) dan **User** (aplikasi mobile). Akun User ditolak di web.
- **2FA wajib untuk semua Admin.** Login pertama menampilkan QR; scan dengan Google Authenticator/Authy, masukkan 6 digit. Setup 2FA Admin dilakukan lewat web.
- Registrasi publik (mobile) selalu menghasilkan role User. Menjadikan seseorang Admin: menu **Pengguna** di dashboard.
- Admin kehilangan ponsel 2FA: mode lokal — kosongkan kolom `users.twoFactorSecret`; mode Supabase — hapus factor user itu di *Supabase → Authentication → Users*.

## Verifikasi setelah instalasi
1. `curl http://localhost:4001/health` → `{"ok":true}`.
2. Login web sebagai Admin → setup/isi OTP → semua menu sidebar tampil.
3. Buka **Deteksi**/**Database Buronan** → foto tampil (Opsi B: URL gambar berdomain `supabase.co`).
4. **Deteksi → Periksa Manual**, unggah foto buronan terdaftar → hasil cocok.

## Troubleshooting ringkas
| Gejala | Penyebab umum |
|---|---|
| `Environment variable not found: DIRECT_URL` | `DIRECT_URL` belum diisi (mode lokal: samakan dengan `DATABASE_URL`) |
| Kotak deteksi CCTV tidak muncul | API dinyalakan sebelum detection engine — restart API |
| Foto tidak tampil (Opsi B) | bucket bukan *public*, atau nama bucket di `.env` tidak persis |
| Login 503 (Opsi B) | Supabase tidak terjangkau / `SUPABASE_SECRET_KEY` salah |
| `prisma generate` gagal EPERM | API masih jalan dan mengunci engine — matikan dulu |
| Kuota perintah Upstash cepat habis | banyak instance API/worker menyala sekaligus; cukup satu |
