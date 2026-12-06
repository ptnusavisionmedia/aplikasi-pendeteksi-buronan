---
tags: [template, decision]
date: 2026-12-06
status: proposed
---

> ⚠️ **Sebagian sudah digantikan.** Dua poin di catatan ini tidak lagi berlaku: storage evidence **pindah** ke Supabase Storage (bukan tetap MinIO), dan `apps/api` **tetap lokal** (Render ditunda). Keadaan final ada di [[2026-12-06 - Eksekusi PRD v3 Dual-Mode Lokal dan Cloud]] dan [[../01-Product/PRD-v3|PRD v3]].

# Rencana Migrasi ke DaaS + Render, dan Penyederhanaan Role (Admin/User)

- **Tanggal:** 2026-12-06
- **Status:** proposed
- **Konteks terkait:** [[01-Product/PRD|PRD]], [[07-Guides/Panduan Deployment ke Production|Panduan Deployment ke Production]]

## Konteks
Stack saat ini jalan self-hosted di satu mesin lokal: Postgres, Redis, Qdrant, MinIO, dan MediaMTX semua via `infra/docker-compose.yml`, diakses dari luar lewat tunnel Tailscale (`PUBLIC_API_URL` memakai domain `*.ts.net`). Ini bikin seluruh sistem bergantung pada mesin ini tetap menyala dan tunnel tetap aktif — terbukti rapuh (lihat insiden restart Docker/API/web berulang di sesi ini).

Pemilik produk ingin pindah ke managed services (DaaS) untuk data store, dan mempertimbangkan apakah backend (`apps/api`) bisa diganti Supabase langsung, serta apakah `services/detection-engine` bisa di-hosting di luar jaringan lokal.

Pemilik produk juga berniat menyederhanakan model role dari 5 (ADMIN, APARAT, KEAMANAN_SWASTA, INSTANSI_HUKUM, MASYARAKAT — lihat PRD FR-01/FR-01b/FR-03) menjadi 2 (**Admin** untuk akses web dashboard, **User** untuk akses mobile), tapi perombakan ini sengaja ditunda sampai saat migrasi Supabase dieksekusi, bukan sekarang.

## Opsi yang Dipertimbangkan

### A. Hosting compute (`apps/api` + `services/detection-engine`)
1. **Tetap self-host + Tailscale** — status quo, rapuh, satu titik kegagalan di mesin lokal.
2. **Render.com Web Service** — proses selalu nyala (bukan serverless cold-start), dapat domain publik, cocok untuk Express maupun FastAPI. `detection-engine` dependensinya CPU-only (`onnxruntime`, bukan `onnxruntime-gpu`), jadi tidak perlu instance GPU.
3. **Vercel untuk semuanya** — ditolak sebelumnya: Vercel serverless tidak cocok untuk proses capture-loop CCTV yang harus jalan 24/7 di `detection-engine`.

### B. Backend `apps/api`: custom Express vs diganti Supabase langsung
1. **Diganti penuh ke Supabase** (PostgREST + Edge Functions + Supabase Auth) — ditolak untuk kondisi role saat ini: `middleware/rbac.ts` (5 role + scope wilayah/instansi), `services/ptz-client.ts` (kontrol ONVIF ke hardware kamera, butuh koneksi TCP/UDP persisten — tidak cocok di Edge Function), `jobs/notification-queue.ts` + `jobs/notification-worker.ts` (BullMQ worker, butuh proses listener yang selalu nyala), dan `armActiveCctvFeeds()` saat boot server (tidak ada analog di model serverless per-request). Mengganti ini jadi Supabase berarti menulis ulang backend dari nol dengan arsitektur berbeda, bukan migrasi konfigurasi.
2. **Tetap custom Express, Supabase cuma jadi database + storage** — dipilih untuk sekarang.

### C. Data store
| Data store | DaaS pilihan |
|---|---|
| Postgres | Supabase (atau Neon/Railway) |
| Redis | Upstash |
| Qdrant | Qdrant Cloud |
| Evidence photo (ganti MinIO) | Supabase Storage |

### D. Jaringan kamera (NAT rumah)
Kamera CCTV (Tapo C200) ada di jaringan rumah di belakang NAT. Pemindahan `detection-engine` + `mediamtx` ke cloud (Render) butuh jembatan jaringan rumah↔cloud (stream RTSP tidak bisa ditarik langsung dari internet ke kamera ber-NAT). Dua opsi:
- **A (direkomendasikan, langkah pertama):** `detection-engine` + `mediamtx` tetap di mesin lokal/rumah; hanya `apps/api` + semua data store yang pindah ke cloud. Tailscale tetap dipakai, tapi cuma untuk expose `apps/api`, bukan lagi untuk database.
- **B (full cloud, belum final):** perlu jembatan jaringan tambahan (tetap pakai tunnel kecil di rumah, atau ganti kamera yang bisa push RTMP/SRT langsung ke cloud).

## Keputusan
- Compute (`apps/api`, `services/detection-engine`) dipindah ke **Render.com** (Web Service, Docker).
- `apps/api` **tetap custom Express** — tidak diganti Supabase langsung, karena kompleksitas RBAC/PTZ/worker queue saat ini.
- Data store pindah ke DaaS: **Supabase (Postgres + Storage)**, **Upstash (Redis)**, **Qdrant Cloud**.
- Jaringan kamera: mulai dari **Opsi A** (detection-engine tetap di rumah dulu), full-cloud (Opsi B) ditunda sampai ada keputusan soal kamera.
- Urutan migrasi: Postgres → Redis → Qdrant (perlu re-index embedding) → Storage evidence → `apps/api` ke Render → (belakangan) `detection-engine`+`mediamtx` kalau Opsi B jadi diambil.

## Follow-up yang Ditunda (belum dieksekusi)
**Penyederhanaan role dari 5 (ADMIN/APARAT/KEAMANAN_SWASTA/INSTANSI_HUKUM/MASYARAKAT) menjadi 2 (Admin = akses web dashboard, User = akses mobile, menggabung semua role non-admin).** Ini perubahan scope produk yang signifikan terhadap PRD FR-01, FR-01b, FR-02, FR-03, FR-15, FR-19 (2FA wajib per role, scope wilayah/instansi, siapa yang boleh tambah buronan/verifikasi laporan/eskalasi). Sengaja ditunda — baru dikerjakan bersamaan dengan eksekusi migrasi ke Supabase, bukan sekarang. Saat momen itu tiba, perlu direvisit apakah Supabase Auth + RLS jadi pilihan yang lebih masuk akal untuk `apps/api` (karena modelnya jadi lebih simpel, cuma 2 tier) dibanding tetap custom Express — keputusan di atas (apps/api tetap custom) perlu ditinjau ulang saat itu.

## Konsekuensi
- Butuh akun & kredensial baru di Render, Supabase, Upstash, Qdrant Cloud — harus dibuat & diisi sendiri oleh pemilik produk (bukan oleh Claude).
- Migrasi Qdrant berarti re-index ulang seluruh face embedding buronan yang ada.
- Migrasi MinIO → Supabase Storage berarti foto evidence lama perlu dipindah juga, bukan cuma ganti config.
- Selama Opsi A (kamera tetap di rumah) berlaku, Tailscale belum sepenuhnya hilang — cuma berkurang cakupannya (tidak lagi untuk database).
- Penyederhanaan role nanti akan butuh migrasi data user (role lama → role baru) dan peninjauan ulang semua RBAC check di `middleware/rbac.ts` serta semua FR terkait di PRD.
