# Migrasi data lokal → cloud (PRD v3, T-60)

Menyalin data dari stack lokal (Docker Compose) ke Supabase Postgres + Supabase Storage + Qdrant Cloud + Supabase Auth.
Semua script **idempoten** (aman dijalankan ulang) dan punya `--dry-run` (hanya membaca & menghitung).

## Prasyarat
- Docker lokal hidup: `infra-postgres-1`, `infra-minio-1`, `infra-qdrant-1`.
- Kredensial cloud terisi di `apps/api/.env` & `services/detection-engine/.env`.
- Skema tujuan sudah dibuat: dari `apps/api`, jalankan `prisma migrate deploy` dengan `DATABASE_URL`/`DIRECT_URL` menunjuk Supabase.
- Hentikan `apps/api` & `detection-engine` selama migrasi (supaya tidak ada data baru yang tertinggal).

## Urutan (jalankan dari root repo)
```
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/01-postgres.ts --dry-run
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/01-postgres.ts
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/02-qdrant.ts
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/03-storage.ts
pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/04-users-to-supabase-auth.ts
```
| Script | Fungsi | Verifikasi |
|---|---|---|
| `01-postgres.ts` | Salin semua tabel (urut FK); role lama dipetakan ke ADMIN/USER bila enum tujuan sudah 2-role | tabel `sumber` vs `tujuan` per tabel harus `OK` |
| `02-qdrant.ts` | Salin point + payload, buat collection dengan konfigurasi vector yang sama | count `sumber` = `tujuan` |
| `03-storage.ts` | Salin objek MinIO → bucket Supabase, lalu remap URL foto di DB tujuan | `gagal` = 0; buka satu URL foto di browser |
| `04-users-to-supabase-auth.ts` | Buat akun Supabase Auth dengan `password_hash` bcrypt (tanpa reset password) | `gagal` = 0; login dengan password lama |

Opsi `03`: `--only-referenced` (hanya objek yang dirujuk DB tujuan — jalankan setelah `01`), `--skip-copy` (remap saja), `--skip-remap` (salin saja), env `STORAGE_CONCURRENCY` (default 8).

## Sumber/tujuan (override eksplisit)
Default dibaca dari `.env`. Setelah `.env` di-cutover ke cloud, set sumber secara eksplisit —
script menolak jalan bila sumber dan tujuan menunjuk host yang sama (kecuali `--force`).

| | Sumber (lokal) | Tujuan (cloud) |
|---|---|---|
| Postgres | `SOURCE_DATABASE_URL` → `LOCAL_DATABASE_URL` → `DATABASE_URL` | `TARGET_DATABASE_URL` → `DIRECT_URL` → `SUPABASE_DATABASE_URL` |
| Qdrant | `SOURCE_QDRANT_URL` → `LOCAL_QDRANT_URL` → `QDRANT_URL` | `TARGET_QDRANT_URL` → `QDRANT_CLOUD_URL`, `TARGET_QDRANT_API_KEY` → `QDRANT_API_KEY` |
| Storage | `SOURCE_MINIO_*` → `MINIO_*` | `TARGET_SUPABASE_*` → `SUPABASE_URL` / `SUPABASE_SECRET_KEY` / `SUPABASE_STORAGE_BUCKET` |

## Catatan
- **Kuota free tier.** Saat script ini ditulis bucket MinIO lokal berisi ±15.600 objek / ±1,36 GB, melebihi kuota Supabase Storage gratis (1 GB). Kurangi dulu (hapus deteksi/evidence lama di lokal, atau pakai `--only-referenced`) sebelum menjalankan `03`. DB lokal ±38 MB (aman, batas 500 MB).
- Jalankan `prisma generate` di `apps/api` sebelum `01` — pemetaan role mengikuti enum `Role` pada Prisma Client yang ter-generate.
- **2FA tidak ikut pindah.** Secret TOTP tidak bisa diimpor ke Supabase Auth — setiap akun yang memakai 2FA harus enroll ulang (scan QR) setelah cutover. Password lama tetap berlaku.
- `03` hanya me-remap URL yang objeknya memang ada di MinIO; sisanya dilaporkan di kolom `urlTanpaObjek` dan dibiarkan.
- Type-check: dari `apps/api`, `./node_modules/.bin/tsc -p ../../scripts/migrate-to-cloud/tsconfig.json`.
