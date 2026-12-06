---
tags: [prd, product, v3]
status: approved
bagian-selesai: 2/2
supersedes: "[[PRD]] (v1) dan [[PRD-v2]] (v2) tetap berlaku; v3 ini tambahan infrastruktur & penyederhanaan akses, bukan pengganti"
---

# PRD v3: Migrasi ke Managed Services (DaaS) & Penyederhanaan Role Akses

> [[../Home|⬅ Kembali ke Home]] · Status: **Disetujui, siap dieksekusi.** Sudah melalui sesi stress-test (`/grill-me`) — lihat "Keputusan Final" untuk hasil lengkapnya. Lihat [[../03-Decisions/2026-12-06 - Rencana Migrasi ke DaaS dan Render, Penyederhanaan Role|Decision Record]] untuk konteks arsitektur awal. Task list eksekusi: [[../06-Tasks/Tasks-v3-Migrasi|Tasks v3]].

## Latar Belakang
V1 dan v2 sudah berjalan end-to-end dengan seluruh infrastruktur (Postgres, Redis, Qdrant, MinIO, MediaMTX) self-hosted lewat Docker Compose di satu mesin, diakses dari luar lewat tunnel Tailscale. Setup ini terbukti rapuh — restart mesin/sesi membuat seluruh stack mati bersamaan tanpa sinyal yang jelas. Masalah konkret yang jadi pemicu langsung: **foto evidence/buronan kadang gagal tampil di dashboard**, diduga karena domain Tailscale Funnel (`*.ts.net`) dianggap "tidak dikenal" oleh browser sehingga permintaan HTTPS-nya kadang tidak diizinkan.

Dua kebutuhan mendorong PRD v3 ini, sengaja dipisah dari v1/v2 karena sifatnya infrastruktur & model akses, bukan fitur deteksi:

1. **Ketahanan infrastruktur & keandalan tampilan foto** — pindahkan database, cache, vector-store, storage foto, dan auth ke managed services (DaaS) dengan domain publik standar (bukan tunnel), supaya tidak ada lagi masalah trust/permission di browser. **Compute** (`apps/api`, `services/detection-engine`, `mediamtx`) **sengaja tetap jalan lokal untuk sekarang** — prioritasnya gratis dulu, bukan buru-buru pindah hosting berbayar.
2. **Model akses yang lebih sederhana** — role saat ini (ADMIN, APARAT, KEAMANAN_SWASTA, INSTANSI_HUKUM, MASYARAKAT) disederhanakan jadi 2: **Admin** (akses web dashboard) dan **User** (akses mobile).

Tidak ada keputusan v1/v2 yang dibantah di sini — modul ini murni infrastruktur hosting dan penyederhanaan model akses, dieksekusi terpisah dan belakangan dari fitur deteksi yang sudah ada.

---

## Bagian 1: Tujuan & Prinsip

### Tujuan Utama v3
1. **Tidak ada single point of failure untuk data** — Postgres+Auth ke Supabase, Redis ke Upstash, Qdrant ke Qdrant Cloud, Storage foto ke Supabase Storage — **semua di tier gratis**. *Indikator: restart/matinya mesin lokal tidak membuat data (database/cache/vector/foto) ikut hilang atau tidak bisa diakses.*
2. **Foto evidence/buronan tampil andal di dashboard** — pindah dari domain Tailscale Funnel ke domain publik standar (Supabase Storage). *Indikator: tidak ada lagi laporan foto gagal tampil karena masalah trust HTTPS.*
3. **Model akses lebih sederhana untuk dikelola** — 2 role (Admin/User) menggantikan 5 role saat ini. *Indikator: seluruh pengguna existing termigrasi ke salah satu dari 2 role tanpa kehilangan akses yang semestinya.*
4. **Biaya nol untuk fase ini** — seluruh migrasi gelombang pertama memakai free tier provider, tanpa biaya hosting compute baru. *Indikator: tidak ada tagihan baru sampai `apps/api`/`detection-engine` benar-benar dipindah ke hosting berbayar di fase selanjutnya.*

### Prinsip Desain
- **Migrasi infra tidak mengubah perilaku fitur deteksi** — v1/v2 tetap berjalan seperti sebelumnya, hanya pindah tempat data disimpan.
- **`apps/api` tetap custom Express, bukan diganti Supabase atau Vercel** — karena kontrol PTZ (ONVIF), worker queue (BullMQ), dan logic boot-time (`armActiveCctvFeeds`) butuh proses yang selalu nyala, tidak cocok dengan model serverless Supabase Edge Functions maupun Vercel Functions manapun (lihat [[../03-Decisions/2026-12-06 - Rencana Migrasi ke DaaS dan Render, Penyederhanaan Role|Decision Record]]). Supabase dipakai **sebagai layanan** (database + Auth) yang dipanggil dari dalam `apps/api`, bukan menggantikan `apps/api` itu sendiri.
- **Compute (`apps/api`, `detection-engine`, `mediamtx`) tetap lokal untuk fase ini** — hosting Render (atau sejenisnya) ditunda ke fase berikutnya, bukan bagian dari v3. Alasannya murni biaya: Render free tier tidur saat idle (tidak cocok untuk server yang harus selalu responsif), sementara Supabase/Upstash/Qdrant Cloud free tier tidak punya masalah itu.
- **Penyederhanaan role adalah migrasi data, bukan cuma ubah enum** — setiap user existing harus dipetakan eksplisit ke Admin atau User, dengan audit trail perubahannya.
- **Realtime (Supabase) sengaja di luar scope v3** — tidak ada use case yang matang untuk dibangun sekarang; dibahas lagi sebagai inisiatif terpisah kalau diperlukan.

---

## Bagian 2: User Stories

### Modul 8: Migrasi Infrastruktur ke DaaS (Gratis)
- Sebagai pemilik produk, saya ingin database, cache, vector-store, dan storage foto berjalan di layanan terkelola gratis, agar tidak bergantung pada satu mesin lokal yang bisa mati kapan saja, tanpa biaya tambahan.
- Sebagai petugas, saya ingin foto evidence/buronan selalu tampil di dashboard, agar tidak terganggu masalah teknis saat meninjau deteksi.
- Sebagai developer, saya ingin login web memakai Supabase Auth, agar tidak perlu memelihara sendiri logic hashing password/JWT/2FA di `apps/api`.
- Sebagai developer, saya ingin proses migrasi data (Postgres lama → Supabase, re-index Qdrant, pemindahan foto ke Supabase Storage) terdokumentasi dan bisa diverifikasi, agar tidak ada data hilang saat pindah.

### Modul 9: Penyederhanaan Role Akses (Admin/User)
- Sebagai pemilik produk, saya ingin hanya ada 2 role (Admin untuk web, User untuk mobile), agar model akses lebih sederhana dikelola.
- Sebagai admin, saya ingin seluruh akun existing (Aparat, Keamanan Swasta, Instansi Hukum) otomatis menjadi Admin, agar tidak kehilangan akses yang sudah mereka miliki saat migrasi.
- Sebagai pengguna masyarakat existing, saya ingin akun saya otomatis menjadi role User, agar tetap bisa memakai aplikasi mobile seperti biasa.

---

## Bagian 3: Functional Requirements

### Modul 8: Migrasi Infrastruktur
- **FR-26: Migrasi Postgres ke Supabase** — `DATABASE_URL` diarahkan ke Supabase Postgres (free tier), dijalankan via `prisma migrate deploy`, dump+restore terverifikasi sebelum cutover.
- **FR-27: Migrasi Redis ke Upstash** — `REDIS_URL` diarahkan ke Upstash (free tier); job BullMQ yang sedang berjalan dipastikan selesai sebelum cutover.
- **FR-28: Migrasi Qdrant ke Qdrant Cloud** — seluruh face embedding buronan di-index ulang ke collection baru di Qdrant Cloud (free tier); verifikasi jumlah vector cocok sebelum mengalihkan trafik produksi.
- **FR-29: Migrasi Storage Evidence ke Supabase Storage** — foto evidence/buronan dipindah dari MinIO ke Supabase Storage (free tier); `services/storage.ts` diubah dari MinIO client ke Supabase Storage client; URL foto lama di `detection_events`/`evidence`/`foto_buronan` dipetakan ulang ke URL Supabase Storage baru. Ini yang menyelesaikan masalah foto gagal tampil (lihat Latar Belakang).
- **FR-35: Integrasi Supabase Auth untuk Login Web** — endpoint `POST /auth/login`/`/auth/register` di `apps/api` memanggil Supabase Auth, bukan bcrypt+JWT custom di `middleware/auth.ts`. Password existing dipindah langsung lewat `password_hash` (bcrypt, tanpa reset — dikonfirmasi lewat riset, Supabase Auth menerima hash bcrypt apa adanya). 2FA/MFA pakai TOTP bawaan Supabase Auth; **setiap akun yang sudah aktifkan 2FA wajib scan ulang QR code sekali setelah cutover** (secret TOTP lama tidak bisa dipindah, dikonfirmasi tidak ada mekanisme importnya di Supabase).
- **Region**: semua akun Supabase/Upstash/Qdrant Cloud dibuat di region yang sama (rekomendasi: **Singapore**, terdekat dari Indonesia) untuk meminimalkan latensi dari `apps/api` yang masih lokal.
- `apps/api`, `services/detection-engine`, `mediamtx` **TIDAK ikut dipindah ke hosting baru manapun di fase ini** — tetap lokal, tetap pakai Tailscale untuk akses `apps/api → detection-engine`. Migrasi ke Render (atau platform always-on lain) adalah **fase terpisah di masa depan**, di luar scope v3.

### Modul 9: Penyederhanaan Role
- **FR-31: Migrasi Data Role** — script migrasi memetakan `ADMIN/APARAT/KEAMANAN_SWASTA/INSTANSI_HUKUM → Admin`, `MASYARAKAT → User`; dicatat di audit log. Tidak ada atribut wilayah/instansi yang dibawa — semua Admin punya akses yang sama ke semua data.
- **FR-32: Penyesuaian RBAC** — `middleware/rbac.ts` disederhanakan ke 2 pemeriksaan (Admin/User). Seluruh route yang sebelumnya cek role spesifik (mis. FR-15 "hanya Instansi Hukum/Admin boleh tambah buronan", FR-19 "eskalasi hanya role terverifikasi") disatukan jadi cukup "Admin-only".
- **FR-33: 2FA Wajib untuk Semua Admin** — perluasan FR-02: 2FA yang sebelumnya cuma wajib untuk Aparat/Instansi sekarang wajib untuk **seluruh akun Admin**.
- **FR-34: Verifikasi Laporan & Sanggahan oleh Admin Mana Pun** — FR-16/17 (verifikasi laporan masyarakat) dan kanal sanggahan (PRD v2 Modul 6) tidak lagi mensyaratkan role hukum spesifik; Admin mana pun boleh menindaklanjuti.

---

## Keputusan Final (hasil sesi stress-test `/grill-me`)
1. **Scope wilayah/instansi**: dihapus total. Semua Admin melihat semua data.
2. **2FA**: wajib untuk seluruh role Admin — lihat FR-33.
3. **Verifikasi laporan & sanggahan**: ditangani Admin mana pun — lihat FR-34.
4. **Jaringan kamera**: `services/detection-engine` + `mediamtx` tetap lokal, terhubung lewat Tailscale milik sendiri — **tidak masalah**, karena akses ke keduanya tidak melibatkan browser langsung (beda dengan masalah foto evidence yang justru dialami lewat browser).
5. **Storage evidence**: **dipindah ke Supabase Storage** (membatalkan keputusan sebelumnya yang sempat memutuskan tetap MinIO) — karena inilah akar masalah foto gagal tampil lewat domain Tailscale Funnel di browser.
6. **Supabase Realtime**: di-drop dari scope v3. Tidak dibangun sekarang.
7. **Hosting compute (`apps/api`)**: **tetap lokal untuk fase ini** (menunda Render) — prioritas gratis dulu; Render free tier tidak cocok karena auto-sleep, sedangkan semua DaaS data (Supabase/Upstash/Qdrant Cloud) punya free tier yang memang cocok untuk beban kerja ini.
8. **Downtime migrasi**: jendela maintenance singkat saat cutover (restart `apps/api` dengan env baru) dapat diterima — tidak perlu zero-downtime.
9. **Region**: satu region yang sama untuk semua provider DaaS, direkomendasikan Singapore.

## Konsekuensi
- Modul 8 (infra) dan Modul 9 (role) bisa dieksekusi terpisah, tapi keputusan role sebaiknya final sebelum menulis ulang `middleware/rbac.ts` + `middleware/auth.ts` sekaligus (keduanya sama-sama disentuh FR-32 & FR-35).
- Password user existing **tidak perlu direset** (migrasi `password_hash` langsung ke Supabase Auth), tapi **2FA wajib di-setup ulang** oleh setiap Admin yang sudah pakai 2FA — perlu dikomunikasikan ke seluruh Admin sebelum cutover (mis. email "siapkan ulang 2FA Anda di tanggal X").
- Menghapus scope wilayah/instansi berarti data historis `wilayahScope`/`instansiId` di tabel `users` jadi tidak terpakai lagi — perlu diputuskan saat eksekusi apakah kolomnya dihapus dari skema atau dibiarkan (unused) untuk kebutuhan audit/histori.
- Perlu dipastikan dulu volume data existing (jumlah buronan/foto/embedding/riwayat deteksi) cukup di dalam batas free tier Qdrant Cloud & Upstash sebelum eksekusi FR-27/FR-28 — belum terverifikasi di sesi ini (Docker lokal sempat mati saat hendak dicek).
- Karena `apps/api` tetap lokal (Keputusan #7), migrasi gelombang pertama ini **tidak** memerlukan rilis APK/app mobile baru (API base URL tidak berubah) — itu ditunda sampai fase hosting compute (Render) benar-benar dieksekusi nanti.
