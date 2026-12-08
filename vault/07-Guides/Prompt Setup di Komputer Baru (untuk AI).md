---
tags: [guide, prompt, setup, ai]
---

# Prompt Setup di Komputer Baru (untuk Asisten AI)

> [[../Home|⬅ Kembali ke Home]] · Terkait: [[Panduan Instalasi (Lokal dan Cloud)]]

Salin seluruh blok di bawah ke asisten AI (Claude Code atau sejenisnya) yang dijalankan **di dalam folder repo ini pada komputer baru**. Prompt ini sengaja tidak berisi kredensial apa pun.

**Sebelum menempel prompt**, siapkan sendiri:
1. Repo sudah di-clone: `git clone https://github.com/ptnusavisionmedia/aplikasi-pendeteksi-buronan.git`
2. Tiga file dari komputer lama sudah disalin ke tempat yang sama (lewat flashdisk; jangan lewat chat/email): `apps/api/.env`, `services/detection-engine/.env`, `apps/web/.env.local`.
   Alternatif bila file lama tidak bisa disalin: buat dari template `apps/api/.env.cloud.example`, `services/detection-engine/.env.cloud.example`, dan `apps/web/.env.local.example`, lalu isi sendiri kredensialnya (nilainya harus menunjuk project Supabase/Upstash/Qdrant yang sama).
3. Komputer lama **dimatikan** dulu service-nya (API + detection engine), supaya tidak ada dua mesin memproses kamera yang sama.

## Prompt

```text
Kamu membantu saya menyiapkan project "Aplikasi Pendeteksi Buronan" (Sigap Buronan) di komputer
baru. Repo sudah di-clone dan kamu sedang berada di folder root-nya.

KONTEKS PROJECT
- Monorepo pnpm: apps/api (Express + Prisma), apps/web (Next.js), apps/mobile (Flutter),
  services/detection-engine (FastAPI + InsightFace; GPU bila lebih cepat, selain itu CPU), infra/ (Docker Compose).
- Project berjalan dalam MODE CLOUD: data ada di Supabase (Postgres + Auth + Storage),
  Upstash Redis, dan Qdrant Cloud. Yang jalan di komputer ini hanya compute: apps/api,
  detection-engine, apps/web, dan MediaMTX (Docker) untuk live streaming CCTV.
- Skema database dan seluruh data SUDAH ADA di cloud. Tidak ada data yang perlu dipindah.
- Dokumentasi ada di vault/. Baca dulu, sebelum melakukan apa pun:
  1. vault/Home.md
  2. vault/07-Guides/Panduan Instalasi (Lokal dan Cloud).md
  3. vault/03-Decisions/2026-12-06 - Eksekusi PRD v3 Dual-Mode Lokal dan Cloud.md

TUGAS
1. Periksa prasyarat dan laporkan versi/yang belum ada: git, Node.js 20+, pnpm,
   Python 3.10 atau 3.11, Docker Desktop (sedang berjalan). Jangan memasang apa pun tanpa
   bertanya dulu.
2. Pastikan tiga file ini ada (saya salin manual dari komputer lama): apps/api/.env,
   services/detection-engine/.env, apps/web/.env.local. Kalau ada yang belum ada, BERHENTI
   dan beri tahu saya. Jangan membuat nilai rahasia sendiri dan jangan menyalin dari
   .env.example sebagai gantinya.
3. Dari root: pnpm install. (Jangan pernah npm install di subfolder — ini monorepo pnpm.)
4. Detection engine: di services/detection-engine buat venv (.venv) dan
   pip install -r requirements.txt.
5. Di apps/api: npx prisma generate.
6. Nyalakan MediaMTX saja: docker compose -f infra/docker-compose.yml up -d mediamtx
7. Jalankan service dengan URUTAN ini (penting — kalau API menyala sebelum detection engine,
   deteksi CCTV tidak aktif sampai API di-restart):
   a. detection engine: uvicorn app.main:app --port 8000 (pakai python dari .venv)
   b. apps/api: npm run dev
   c. apps/web: npm run dev
8. Verifikasi dan laporkan hasil tiap butir:
   - GET http://localhost:<PORT API>/health mengembalikan {"ok":true}
   - log apps/api tidak berisi "Gagal mengaktifkan ulang deteksi"
   - halaman login web terbuka. Login akan saya lakukan sendiri (Admin wajib kode OTP
     dari ponsel saya).

LARANGAN
- JANGAN menjalankan `prisma migrate dev`, `prisma migrate reset`, `prisma db push`, atau
  seed. Database-nya adalah database produksi di cloud yang sudah berisi data.
- JANGAN menjalankan apa pun di scripts/migrate-to-cloud/ — migrasi data sudah selesai.
- JANGAN mencetak, menyalin ke chat, atau meng-commit isi file .env (berisi kunci rahasia).
- JANGAN commit atau push tanpa saya minta.
- JANGAN mengubah STORAGE_DRIVER / AUTH_PROVIDER / URL provider di .env.

YANG PERLU KAMU TANYAKAN KE SAYA (jangan diputuskan sendiri)
- PUBLIC_API_URL, MEDIAMTX_HLS_BASE_URL, dan MEDIAMTX_WHEP_BASE_URL di apps/api/.env masih
  menunjuk alamat Tailscale komputer LAMA. Tanyakan alamat ts.net komputer baru, lalu
  perbarui tiga nilai itu. Ingatkan saya bahwa NEXT_PUBLIC_API_URL di Vercel dan alamat API
  di aplikasi mobile juga harus saya ganti.
- Apakah komputer ini berada di jaringan yang sama dengan kamera CCTV (alamat RTSP kamera
  adalah IP jaringan lokal).
- Apakah komputer lama sudah dimatikan service-nya. Hanya SATU mesin yang boleh menjalankan
  apps/api + detection engine pada satu waktu (deteksi dobel, kuota Upstash cepat habis).

FAKTA YANG SERING MENJEBAK
- Nama bucket Supabase Storage adalah "evidance" (salah ketik yang sengaja dipertahankan;
  nama bucket tidak bisa diganti). Jangan "memperbaikinya" menjadi "evidence".
- Hanya ada 2 role: ADMIN (dashboard web) dan USER (aplikasi mobile). Akun USER ditolak
  di web. 2FA wajib untuk semua Admin.
- Akun dan 2FA tersimpan di Supabase Auth, jadi pindah komputer TIDAK butuh scan QR ulang.
- `prisma generate` gagal EPERM berarti apps/api masih berjalan — matikan dulu.
- Flutter SDK tidak wajib untuk menjalankan web + API.

Setelah selesai, beri saya ringkasan: apa yang terpasang, apa yang berjalan dan di port
berapa, hasil verifikasi, dan apa yang masih harus saya lakukan sendiri.
```

## Catatan pemakaian
- Kalau yang diinginkan justru **instalasi lokal penuh** (Docker, tanpa provider luar) di komputer baru, jangan pakai prompt ini — ikuti Opsi A di [[Panduan Instalasi (Lokal dan Cloud)]]. Data mode lokal hanya ada di komputer lama.
- Perbarui prompt ini bila arsitektur berubah (mis. compute dipindah ke hosting, atau provider diganti).
