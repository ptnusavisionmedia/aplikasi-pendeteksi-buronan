---
tags: [tasks, v3, migrasi]
status: done
---

# Task List v3 — Migrasi DaaS & Penyederhanaan Role

> [[../Home|⬅ Kembali ke Home]] · Sumber: [[../01-Product/PRD-v3|PRD v3]] · Lanjutan [[Tasks|Task List v1]] (T-01–T-50).

**Prinsip eksekusi:** source code mode lokal **tidak dihapus**. Setiap provider dipilih lewat env (`STORAGE_DRIVER`, `AUTH_PROVIDER`, `DATABASE_URL`, `REDIS_URL`, `QDRANT_URL`), sehingga ada dua opsi instalasi dari kode yang sama: **lokal** (Docker Compose) dan **cloud** (Supabase + Upstash + Qdrant Cloud).

| ID | Task | FR | Status | Depends on |
|----|------|----|--------|------------|
| T-51 | Env & config dual-mode di `apps/api/src/env.ts` (`STORAGE_DRIVER`, `AUTH_PROVIDER`, `SUPABASE_*`) | FR-26–29, 35 | Done | — |
| T-52 | Storage driver `apps/api`: MinIO (lama) + Supabase Storage (baru), route `/evidence` tetap jalan di kedua mode | FR-29 | Done | T-51 |
| T-53 | Detection-engine: `QDRANT_API_KEY`, storage driver MinIO/Supabase di `storage.py` | FR-28, 29 | Done | — |
| T-54 | Role 5 → 2 di API: enum `Role` (ADMIN/USER), migrasi Prisma + pemetaan data, `rbac.ts`, semua route, seed, fan-out notifikasi, `directUrl` di schema | FR-31, 32, 34 | Done | — |
| T-55 | 2FA wajib semua Admin (mode auth lokal) | FR-33 | Done | T-54 |
| T-56 | Modul Supabase Auth (`services/supabase-auth.ts`): sign-in, create user, MFA TOTP enroll/challenge/verify | FR-35 | Done | T-51 |
| T-57 | Sambungkan `AUTH_PROVIDER=supabase` ke `services/auth.ts` + `routes/auth.ts` | FR-35, 33 | Done | T-54, T-56 |
| T-58 | Web dashboard: sesuaikan ke 2 role (Admin-only), hapus UI scope wilayah/role lama | FR-32 | Done | T-54 |
| T-59 | Mobile Flutter: sesuaikan ke role USER/ADMIN | FR-32 | Done | T-54 |
| T-60 | Script migrasi data: Postgres lokal → Supabase, Qdrant lokal → Qdrant Cloud, MinIO → Supabase Storage + remap URL, user → Supabase Auth (`password_hash`) | FR-26, 28, 29, 31, 35 | Done | T-52–T-56 |
| T-61 | Jalankan migrasi + cutover `.env` ke cloud, verifikasi end-to-end (login, foto tampil, deteksi) | FR-26–29, 35 | Done | T-57, T-60 |
| T-62 | Dokumentasi: Panduan Instalasi (opsi lokal & opsi cloud), update Decision Record, Home, CHANGELOG | — | Done | T-61 |

## Catatan keputusan teknis saat eksekusi
- Kolom `wilayahScope`/`instansiId` di `users` **dibiarkan** (tidak dipakai untuk otorisasi lagi) demi histori/audit.
- Mode `AUTH_PROVIDER=supabase`: Supabase Auth memverifikasi password + TOTP; `apps/api` tetap menerbitkan JWT sendiri sesudahnya, supaya kontrak API ke web/mobile identik di kedua mode.

## Hasil eksekusi (2026-12-06)
- Semua task selesai dan diuji end-to-end di **kedua mode**: login + setup 2FA Admin, penolakan OTP salah, RBAC (User → 403 di endpoint admin), login User dengan password lama, foto tampil, dan pencocokan wajah (upload → Supabase Storage → Qdrant Cloud, confidence 1,0).
- Data termigrasi: 8 user, 2 buronan, 6 foto buronan, 3 feed CCTV, 2.001 deteksi (dipangkas dari 14.546 — lihat decision record), 8 vektor wajah, 2.006 objek foto (138 MB).
- Tambahan di luar daftar awal: T-58b (halaman setup 2FA + QR di web), `01b-prune-target.ts`, perbaikan `LogInterceptor` mobile yang mencatat body request.
- Belum terverifikasi: `flutter analyze` (SDK tidak ada di mesin ini), deteksi CCTV live dengan kamera fisik di mode cloud.
