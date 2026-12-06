---
tags: [moc, home]
---

# 🏠 Aplikasi Pendeteksi Buronan — Vault

Pusat pengetahuan proyek. Semua keputusan, riset, dan spesifikasi disimpan di sini agar konteks proyek tidak hilang antar sesi — baik untuk tim maupun untuk Claude.

## 🎯 Ringkasan Proyek
Platform deteksi wajah berbasis AI yang menghubungkan jaringan CCTV publik/swasta dengan basis data buronan (DPO) resmi, untuk deteksi real-time dan pelaporan terverifikasi oleh aparat, keamanan swasta, instansi hukum, dan masyarakat.

- **Target pengguna:** Aparat/Kepolisian, Petugas keamanan swasta, Masyarakat umum, Instansi pemerintah/lembaga hukum
- **Pain point utama:** Tidak ada deteksi real-time di lapangan
- **Keunikan:** Integrasi jaringan CCTV + deteksi berbasis vector image / AI yang lebih kuat dari pencocokan manual

## 📚 Peta Konten (Map of Content)

### Produk
- [[01-Product/PRD|PRD]] — Product Requirement Document v1 (status: **selesai, 6/6 bagian**, sudah terimplementasi penuh)
- [[01-Product/PRD-v2|PRD v2]] — lanjutan v1 (status: **draft**). Fokus: anti-salah-identifikasi (verifikasi berlapis sebelum eskalasi, anti-spoofing, kanal sanggahan) + mode simulasi webcam untuk development
- [[01-Product/PRD-v3|PRD v3]] — lanjutan v1/v2 (status: **selesai dieksekusi 2026-12-06**). Data pindah ke managed services gratis (Supabase Postgres+Auth+Storage, Upstash Redis, Qdrant Cloud) dengan compute tetap lokal; role disederhanakan jadi Admin (web) / User (mobile). Mode lokal tetap didukung dari source code yang sama — lihat [[03-Decisions/2026-12-06 - Eksekusi PRD v3 Dual-Mode Lokal dan Cloud|Decision Record eksekusi]] dan [[06-Tasks/Tasks-v3-Migrasi|Tasks v3]].
- [[Persona - Bripka Andika]]
- [[Persona - Pak Herman]]

### Teknis
- [[02-Tech-Spec/Tech Spec|Tech Spec]] — selesai (5/5 bagian). Stack: Next.js + Flutter + Express + FastAPI + PostgreSQL + Qdrant
- [[06-Tasks/Tasks|Task List]] — 50 task, **semua selesai** (31 Backend, 12 Web, 7 Mobile Flutter)
- Desain UI: [[03-Decisions/2026-10-29 - Pemilihan Arah Desain UI Bento|Design 4 — Bento]] dipilih sebagai arah visual resmi

### Keputusan
- `03-Decisions/` — Decision log / ADR. Gunakan template [[Decision Record]] untuk setiap keputusan arsitektur/produk yang signifikan.

### Riset
- `04-Research/` — Catatan riset (regulasi DPO/UU PDP, vendor face-recognition, kompetitor, dll). Gunakan template [[Research Note]].

### Panduan
- [[07-Guides/Panduan Instalasi (Lokal dan Cloud)|Panduan Instalasi — Opsi Lokal & Opsi Cloud]] — **mulai dari sini**: dua cara memasang aplikasi (Docker lokal vs Supabase/Upstash/Qdrant Cloud), migrasi data, cara berpindah mode
- [[07-Guides/Prompt Setup di Komputer Baru (untuk AI)|Prompt Setup di Komputer Baru (untuk AI)]] — prompt siap-tempel untuk asisten AI saat project dipasang di komputer lain (mode cloud), lengkap dengan larangan dan hal yang harus ditanyakan
- [[07-Guides/Panduan Setup Development|Panduan Setup Development]] — cara menjalankan seluruh stack di lokal (infra, env, migrasi, troubleshooting)
- [[07-Guides/Panduan Install Flutter|Panduan Install Flutter]] — cara install Flutter SDK di Windows
- [[07-Guides/Cara Kerja Aplikasi|Cara Kerja Aplikasi]] — alur end-to-end tiap fitur, dipetakan ke file kode asli
- [[07-Guides/Tips dan Trik Pemakaian Aplikasi|Tips & Trik Pemakaian Aplikasi]] — tips praktis dari pengalaman langsung: role/login, setup CCTV (RTSP vs webcam dev), threshold deteksi, build/jalankan production, gotcha Windows/PowerShell

### Istilah
- [[Glossary]] — Daftar istilah domain (DPO, confidence score, dll)

## 🔄 Status & Langkah Berikutnya
- [x] PRD selesai (6/6 bagian)
- [x] Tech Spec selesai (5/5 bagian)
- [x] Task List dibuat (50 task: 31 Backend + 19 Frontend)
- [x] Desain UI dipilih: Design 4 — Bento
- [x] Backend selesai & teruji end-to-end (T-01–T-31): monorepo, Express API, FastAPI detection engine, Prisma schema, Qdrant, BullMQ, MinIO — lihat [[06-Tasks/Tasks|Task List]] untuk detail.
- [x] Frontend Web selesai (T-32–T-43): Next.js 15 + Tailwind v4 di `apps/web`, mengikuti sistem desain Bento, terhubung ke backend asli.
- [x] Mobile Flutter selesai (T-44–T-50): `apps/mobile`, Riverpod + Dio + go_router, mengikuti sistem desain Bento, diverifikasi via `flutter run -d chrome` terhubung ke backend asli. APK Android belum di-build (perlu Android SDK, lihat [[07-Guides/Panduan Install Flutter|Panduan Install Flutter]]).
- [x] Testing komprehensif selesai: seluruh endpoint backend (auth/2FA, RBAC, CRUD, notifikasi, eskalasi, laporan, rate limit, lockout) **dan ML pipeline asli** (enroll → embedding → Qdrant → detect, confidence 0.9999 pada test) teruji end-to-end lewat endpoint publik sungguhan. `flutter analyze` & `next build`/`tsc` bersih. Bug `uploadEvidenceFile()` (URL evidence tidak lengkap) ditemukan & diperbaiki.
- [ ] Riset awal: regulasi UU PDP untuk data wajah, opsi engine face-recognition (open-source vs vendor), ketersediaan API data DPO resmi
- [x] **v0.2.1** — [[01-Product/PRD-v2|PRD v2]] diimplementasi di backend (`apps/api`): verifikasi berlapis sebelum eskalasi, anti-spoofing gate, quality gate multi-angle, metrik akurasi per kamera, kanal sanggahan, mode simulasi webcam dev (FR-19–FR-25). Detail per-fitur & bug yang ditemukan+diperbaiki saat testing ada di [[../CHANGELOG|CHANGELOG]]. Web & mobile, serta model liveness asli di `services/detection-engine`, belum mengikuti — lihat "Known follow-ups" di CHANGELOG.
- [x] **2026-10-31** — [[03-Decisions/2026-10-31 - Perbaikan CCTV Multi-Wajah, Low-Light, dan UX Dashboard|Perbaikan CCTV multi-wajah, low-light, dan UX dashboard]]: deteksi hingga 5 wajah/frame, preprocessing low-light, root-cause timeout "CCTV stuck", persistensi MinIO, halaman Pengaturan, search global. Item kecerdasan buatan tambahan (kalibrasi akurasi + deteksi anomali) masih tahap diskusi, lihat [[04-Research/2026-10-31 - Rencana Kecerdasan Buatan Tambahan (Kalibrasi Akurasi + Deteksi Anomali)|riset terkait]].
- [x] **2026-10-31 (lanjutan)** — [[03-Decisions/2026-10-31 - Koreksi Mirror Kamera dan Live Thumbnail CCTV|Koreksi mirror kamera & live thumbnail CCTV]]: toggle mirror per-kamera, kartu `/cctv` memutar live video bukan snapshot statis. Rencana perbaikan latensi Mode Fokus sengaja baru didokumentasikan, belum dieksekusi — lihat [[04-Research/2026-10-31 - Rencana Perbaikan Latensi Mode Fokus (Belum Dikerjakan)|riset terkait]].
- [x] **2026-11-01** — [[03-Decisions/2026-11-01 - Unifikasi Ambang Deteksi, Optimasi Streaming, dan Fitur AI Advisory|Unifikasi ambang deteksi, optimasi streaming, dan fitur AI advisory]]: ambang tangkap-gambar diturunkan ke 70% & disatukan ke satu sumber kebenaran; Mode Fokus pindah ke WebRTC/WHEP real-time (fallback HLS otomatis); downscale frame + executor pool terpisah + blur gate + multi-frame voting untuk deteksi; reuse koneksi ONVIF untuk PTZ; fitur AI advisory-only (saran kalibrasi per-kamera, flag loitering) — ketiga dokumen riset 2026-10-31 yang sebelumnya ditunda kini sudah dieksekusi.
- [x] **2026-11-01 (lanjutan)** — Perbaikan bug kritis: webhook deteksi (`POST /detections/webhook`) tidak memvalidasi `buronanId` masih ada sebelum menulis `DetectionEvent`, sehingga embedding Qdrant usang (sisa buronan terhapus) bisa men-crash seluruh proses API (foreign key violation tak tertangani). Sekarang divalidasi dulu, dikembalikan 404 jika usang. [[03-Decisions/2026-11-01 - CMS Berita Acara di Web, Publik Lewat Status Terbit|CMS Berita Acara]], [[03-Decisions/2026-11-01 - Redesign Home Mobile, Navigasi Icon-Only Tanpa Bottom Bar|redesign Home mobile]], dan [[03-Decisions/2026-11-01 - CCTV Live-Streaming Mobile via HLS|CCTV live-streaming mobile]] diimplementasikan — ketiga permintaan besar sesi ini selesai (CMS Berita Acara ✅, redesign Home mobile ✅, CCTV live-streaming mobile ✅, meski playback HLS belum diverifikasi visual di perangkat Android/iOS sungguhan, lihat decision record-nya).
- [x] **2026-11-01 (lanjutan lagi)** — [[03-Decisions/2026-11-01 - Tombol Kembali Dashboard Web dan CMS Berita Acara Markdown|Tombol Kembali & CMS Berita Acara Markdown]]: tombol Kembali di header dashboard web untuk semua halaman sidebar, dan widget `AppBackButton` eksplisit di tiap layar mobile non-Home; isi Berita Acara sekarang ditulis dengan editor markdown (toolbar, pratinjau, sisip gambar) baik di web maupun dirender di mobile — diuji end-to-end di browser pane (web) dan `flutter run -d web-server` (mobile).
- [x] **2026-11-01 (lanjutan lagi #2)** — [[03-Decisions/2026-11-01 - Auto-Reconnect Live Stream dan Ambang Simpan Deteksi 70 Persen|Auto-Reconnect Live Stream & Ambang Simpan Deteksi 70%]]: perbaiki bug `setLooping(true)` di live stream mobile (penyebab stream terlihat "ketinggalan") + stall-watchdog; tambah auto-reconnect dengan backoff (dan tombol Coba Lagi) di WHEP/HLS Mode Fokus web & kartu live `/cctv`; webhook deteksi sekarang tidak menyimpan hasil di bawah ambang kecocokan 70% sama sekali, supaya daftar Deteksi tidak dibanjiri "Kemiripan Rendah".
- [x] **2026-11-01 (lanjutan lagi #3)** — [[03-Decisions/2026-11-01 - Perbaikan Sesi Mobile Tidak Terpulihkan Setelah Restart|Perbaikan Sesi Mobile Tidak Terpulihkan Setelah Restart]]: bug ditemukan — `AuthNotifier._restore()` tidak pernah mengisi ulang `user` setelah app restart, jadi menekan Profil selalu lempar ke login walau token masih valid ("terasa logout"). Diperbaiki dengan memanggil `GET /auth/me`, diverifikasi langsung di `flutter run -d web-server`.
- [x] **2026-11-06** — [[03-Decisions/2026-11-06 - Perbaikan 4 Bug Mobile (Login OTP, Crash Inisial, Galeri Foto, Reconnect Live)|Perbaikan 4 Bug Mobile]] (audit kode, bukan laporan spesifik): login APARAT/INSTANSI_HUKUM (wajib 2FA) selalu gagal — `GET /auth/me` sesudah verifikasi OTP tidak membawa token; crash total Home/Profil kalau `nama` user kosong/spasi (`RangeError` dari `''[0]`); form Lapor tidak ada opsi galeri meski teksnya bilang ada; UI live stream diam (tanpa indikator loading) saat auto-reconnect. `flutter analyze` bersih setelah perbaikan.
- [x] **2026-12-06** — [[01-Product/PRD-v3|PRD v3]] dieksekusi (T-51–T-62): dual-mode lokal/cloud lewat env, Supabase Auth + Storage, Upstash, Qdrant Cloud, role ADMIN/USER, 2FA wajib semua Admin dengan setup QR di web. Data lokal dimigrasi dan `.env` aktif sekarang mode cloud (konfigurasi lokal di `.env.local`). Lihat [[07-Guides/Panduan Instalasi (Lokal dan Cloud)|Panduan Instalasi]].

## 🧠 Catatan untuk Claude
Saat membantu proyek ini di sesi berikutnya, baca dulu `vault/Home.md` lalu [[PRD]] dan catatan di `03-Decisions/` sebelum mengusulkan sesuatu — supaya keputusan yang sudah diambil tidak diulang/dibantah tanpa alasan baru.
