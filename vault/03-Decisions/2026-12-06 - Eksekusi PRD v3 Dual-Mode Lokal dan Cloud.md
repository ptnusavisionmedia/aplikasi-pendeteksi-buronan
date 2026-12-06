---
tags: [decision, v3, infra, auth]
date: 2026-12-06
status: accepted
---

# Eksekusi PRD v3: Dual-Mode (Lokal & Cloud) dari Source Code yang Sama

- **Tanggal:** 2026-12-06
- **Status:** accepted — sudah dieksekusi dan diuji end-to-end
- **Konteks terkait:** [[../01-Product/PRD-v3|PRD v3]] (FR-26–FR-35), [[../06-Tasks/Tasks-v3-Migrasi|Tasks v3]] (T-51–T-62), [[../07-Guides/Panduan Instalasi (Lokal dan Cloud)|Panduan Instalasi]]. Menggantikan bagian yang sudah usang di [[2026-12-06 - Rencana Migrasi ke DaaS dan Render, Penyederhanaan Role|rencana awal]] (storage tetap MinIO, `apps/api` ke Render).

## Konteks
PRD v3 memutuskan data pindah ke DaaS gratis dan role disederhanakan jadi Admin/User. Saat eksekusi, pemilik produk menambah satu syarat: **kode instalasi lokal tidak boleh dihapus** — harus ada dua opsi instalasi (lokal dan provider luar).

## Opsi yang Dipertimbangkan
1. **Ganti total ke provider cloud** — kode paling sedikit, tapi instalasi lokal/offline hilang dan terkunci ke vendor.
2. **Dua cabang kode (branch lokal vs cloud)** — cepat di awal, tapi tiap fitur baru harus dikerjakan dua kali.
3. **Satu source code, provider dipilih lewat env** — sedikit lebih banyak kode (cabang per provider), tapi satu basis kode dan bisa dicampur.

## Keputusan
Opsi 3.

- `STORAGE_DRIVER=minio|supabase` (`apps/api/src/services/storage.ts`, `services/detection-engine/app/services/storage.py`). Mode supabase mengembalikan URL publik Supabase; route `/evidence/:objectName` me-redirect ke sana supaya URL lama tetap hidup.
- `AUTH_PROVIDER=local|supabase` (`services/auth.ts` + `services/supabase-auth.ts`). **Supabase Auth memverifikasi password dan TOTP; `apps/api` tetap menerbitkan JWT sendiri.** Kontrak API ke web/mobile identik di kedua mode, jadi tidak perlu rilis mobile baru. `passwordHash` bcrypt tetap disimpan di tabel `users` supaya bisa kembali ke mode lokal; user yang belum ada di Supabase Auth dibuat otomatis saat login pertama (lazy migration).
- Postgres/Redis/Qdrant cukup ganti URL (+ `DIRECT_URL` untuk migrasi Prisma lewat pooler, `QDRANT_API_KEY`). Semua akses Supabase lewat REST `fetch` — tanpa dependency SDK baru.
- **Role: enum `Role` jadi `ADMIN`/`USER` di kedua mode** (migration `20261206000000_role_admin_user`, perubahan per user tercatat di `audit_logs` sebagai `ROLE_MIGRATION_V3`). Scope wilayah dihapus dari otorisasi; kolom `wilayahScope`/`instansiId` **dibiarkan** demi histori. 2FA wajib semua Admin, dengan setup QR saat login pertama. Web khusus Admin.
- **Kuota storage:** MinIO lokal berisi 1,36 GB (melebihi 1 GB gratis), 98% dari satu sesi uji kamera. Salinan cloud dipangkas ke 2.000 deteksi terbaru + semua yang sudah ditindaklanjuti (`scripts/migrate-to-cloud/01b-prune-target.ts`) → 138 MB. Data lokal utuh.
- Worker BullMQ diberi `drainDelay`/`stalledInterval` lebih longgar supaya worker idle tidak menghabiskan kuota perintah Upstash.

## Konsekuensi
- Setiap perubahan di storage/auth harus menjaga kedua cabang provider tetap jalan.
- Setiap Admin harus scan QR 2FA sekali setelah cutover (secret TOTP tidak bisa diimpor ke Supabase).
- Data mode lokal dan cloud terpisah sejak migrasi; tidak ada sinkronisasi dua arah.
- Sesi 2FA Supabase disimpan per user di Redis (`supabase-auth:session:{userId}`): dua login bersamaan untuk akun yang sama saling menimpa — diterima.
- Qdrant Cloud dibuat di region Eropa (bukan Singapore); berfungsi, latensi pencarian sedikit lebih tinggi.
- Belum diverifikasi: `flutter analyze` (SDK tidak terpasang di mesin eksekusi) dan deteksi CCTV live dengan kamera fisik pada mode cloud.
- Hosting compute (Render dsb.) tetap di luar scope, sesuai PRD v3.
