# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/). Versi mengikuti SemVer:
MAJOR.MINOR.PATCH — MINOR untuk fitur baru yang backward-compatible, PATCH untuk perbaikan bug.
Scope saat ini: `apps/api` (backend Express). `apps/web` dan `apps/mobile` belum diperbarui untuk
mengkonsumsi perubahan v0.2.x — lihat "Known follow-ups" di bawah.

## [Unreleased]

### Fixed (kamera dipasang ulang sendiri — 2026-12-09)
- **Mesin deteksi yang dinyalakan setelah API, atau yang crash lalu dinyalakan lagi, kini mendapat kameranya
  kembali dalam ~15 detik** tanpa memulai ulang API. Sebelumnya kamera tetap tampil ACTIVE/"Terhubung" tetapi
  tidak ada yang memantau sampai API dimulai ulang. API menanyakan ke mesin kamera mana yang sedang berjalan
  (`GET /internal/cctv-feeds/running`) dan memasang yang kurang; kegagalan dicatat sekali, bukan tiap 15 detik.
  Mesin deteksi perlu dinyalakan ulang.

### Changed (mobile disamakan dengan web — 2026-12-09)
- **Mode Fokus di mobile kini seperti di web:** label kotak "persen · tingkat" (AMAN / INDIKASI KEMIRIPAN / MIRIP),
  "DIIKUTI · wajah tadi N%" untuk kotak badan (garis putus-putus), lencana "Berdiam N detik", garis lebih tebal,
  dan kotak bergeser halus ke posisi baru. Kartu kecil di daftar CCTV tetap hanya menampilkan persen.
  Perlu APK baru (sudah dipasang ke HP uji).

### Changed (tingkat kecocokan — 2026-12-09)
- **Tiga tingkat kecocokan di tayangan langsung:** hijau di bawah 20% (aman), kuning 20–50% (indikasi kemiripan),
  merah dari 50% (mirip). Foto baru disimpan mulai 55%. Label di Pengaturan menjadi "Ambang mirip" dan
  "Ambang simpan foto". Perlu deploy web dan APK baru.
- **Foto disimpan mulai 65%** (ambang simpan di Pengaturan dan bawaan kode; sebelumnya 0,10 di Pengaturan).

### Added (mengikuti badan — 2026-12-09)
- **Orang yang wajahnya cocok tetap diikuti saat wajahnya tidak terlihat** (menoleh, membelakangi kamera,
  menjauh), dalam satu kamera, paling lama 60 detik. Digambar sebagai kotak badan putus-putus berlabel
  "DIIKUTI"; tidak pernah disimpan atau dilaporkan. Butuh `services/detection-engine/models/yolox_s.onnx`
  (lihat `models/README.md`); tanpa berkas itu fitur ini mati dan sisanya tetap jalan. Mesin deteksi perlu
  dinyalakan ulang; label "DIIKUTI" perlu deploy web dan APK baru.

### Added (umur dan jenis kelamin — 2026-12-09)
- **Perkiraan umur dan jenis kelamin sebagai pemeriksaan silang.** Bila wajah di CCTV tampak berlawanan jenis
  kelamin atau terpaut sekitar 20 tahun dari foto buronan yang cocok, kecocokan itu baru disimpan pada skor
  10 poin lebih tinggi. Perkiraan foto pendaftaran dicatat di Qdrant; foto lama diisi dengan
  `services/detection-engine/scripts/isi_umur_kelamin.py`. Mesin deteksi dan API perlu dinyalakan ulang.

### Fixed (kotak wajah tertinggal — 2026-12-09)
- **Kotak wajah di Mode Fokus mengikuti orang yang bergerak.** Mesin deteksi tidak lagi berhenti membaca kamera
  selama menyimpan kecocokan (penyimpanan pindah ke latar belakang), dan wajah yang buram karena gerak tetap
  dikotaki. Mesin deteksi perlu dinyalakan ulang.
- Permintaan kotak wajah ke API tidak lagi menanyakan database setiap kali: 0,6–1,4 detik menjadi sekitar 5–25 ms.
- Web dan mobile menyembunyikan kotak yang berumur lebih dari 3 detik (sebelumnya 8) dan mengabaikan jawaban
  yang datang terlambat. Perlu deploy web dan APK baru.

### Changed (jangkauan CCTV — 2026-12-09)
- **Wajah CCTV dicocokkan mulai lebar 48 px** (sebelumnya 80 px), sehingga jangkauan kamera kira-kira 1,6 kali
  lebih jauh. Foto pendaftaran dan foto unggahan tetap minimal 80 px. Mesin deteksi perlu dinyalakan ulang.
- **Batas wajah per frame di GPU naik dari 20 ke 40** (CPU tetap 5). Di RX 580 frame 36 wajah terukur 559 ms,
  frame 20 wajah 287 ms. Mesin deteksi perlu dinyalakan ulang.
- **Batas lebar wajah CCTV turun lagi dari 48 px ke 32 px** (jangkauan Tapo C200 sekitar 6 m). Kecocokan pada
  wajah sekecil ini hanya petunjuk lemah: skor rata-rata uji 0,62 di 32 px. Mesin deteksi perlu dinyalakan ulang.

### Fixed (uji menyeluruh — 2026-12-08)
- **Eskalasi bisa dipakai dari aplikasi:** tombol Konfirmasi/Tolak di detail deteksi (web dan mobile); foto
  yang cocok dari Periksa Manual dan laporan warga kini tersimpan sebagai evidence.
- Periksa Manual dan laporan warga tidak lagi menyebut kandidat di bawah ambang lapor, dan menampilkan namanya.
- Foto close-up/pas foto tidak lagi ditolak "tidak ada wajah".
- Pilihan "tidak anonim" dan "bukan foto utama" tidak lagi terbaca sebagai "ya".
- Kesalahan isian dijawab dengan pesan jelas (404/409/422/503), bukan 500.
- Kamera yang dihapus berhenti disiarkan. "Bersihkan Data" tidak menghapus notifikasi selain kecocokan.
- Di balik Funnel, batas percobaan dihitung per pengunjung, bukan bersama.
- Web: gagal unggah foto kini terlihat, klik peta tidak lagi memicu "Lokasi saya", form Lapor tanpa foto
  memberi pesan, filter status eskalasi, daftar buronan langsung segar.
- Mobile: jam tampil sesuai zona HP, izin lokasi ditambahkan, sesi tidak terhapus saat server tak terjangkau,
  pemutar live pulih setelah galat. Tarik untuk muat ulang di Beranda juga memulihkan sesi.
- Warna dan keterangan kemiripan sama di web dan mobile: legenda Mode Fokus mobile dan lencana di Riwayat
  Deteksi web memakai ambang dari Pengaturan, bukan angka tetap 50%/70%.
- Deteksi kamera yang gagal diaktifkan saat API menyala kini dicoba lagi (5 kali, jeda makin panjang),
  tidak lagi diam tanpa pemantauan sampai API dinyalakan ulang.
- Lupa password tidak lagi mengaku mengirim email (belum ada penyedia email).
- Build Android: Android Gradle Plugin 9.1.1 (syarat minimum Flutter 3.50).

### Security (API terbuka lewat Funnel — 2026-12-08)
- Token sementara `otp_pending` tidak lagi diterima oleh `requireAuth`, `optionalAuth`, dan `/auth/me`.
- `ALLOW_PUBLIC_REGISTRATION=false` menutup `POST /auth/register` (403). Bawaannya tetap terbuka.

### Added (akses lewat Tailscale dan mobile — 2026-12-08)
- `scripts/nyalakan-server.ps1` menyalakan video, mesin deteksi, dan API; `scripts/bangun-apk.ps1`
  membangun APK dengan alamat server dari `PUBLIC_API_URL`.
- Mobile: Admin yang belum mengaktifkan 2FA kini mendapat kuncinya di layar OTP (sebelumnya hanya web), dan
  server yang tak terjangkau tidak lagi tampil sebagai "Email atau password salah".

### Changed (deteksi CCTV — 2026-12-08)
- **Wajah dikenali dari frame asli kamera** (`services/detection-engine/app/core/face.py`): deteksi tetap pada
  salinan 960 px, tetapi batas lebar wajah 80 px diukur pada gambar asli dan pengenalan memakai potongan asli.
  Cek buram kini per wajah, hanya model deteksi + pengenalan yang dimuat, dan frame tidak lagi diubah ke JPEG
  sebelum diproses.
- **Satu buronan paling banyak satu suara per frame**, sehingga dua wajah mirip dalam satu gambar tidak lagi
  langsung memenuhi syarat lapor.
- Pengujian baru: `.venv/Scripts/python.exe -m unittest discover tests` di `services/detection-engine`.

### Added (PRD v3 — 2026-12-06)
- **Dual-mode instalasi lokal/cloud dari source code yang sama.** `STORAGE_DRIVER=minio|supabase` dan
  `AUTH_PROVIDER=local|supabase` di `apps/api`; `QDRANT_API_KEY` + `STORAGE_DRIVER` di
  `services/detection-engine`; `DIRECT_URL` di Prisma. Lihat
  `vault/07-Guides/Panduan Instalasi (Lokal dan Cloud).md`.
- **Supabase Auth** (`apps/api/src/services/supabase-auth.ts`): verifikasi password + TOTP, impor hash
  bcrypt lama, lazy migration saat login. API tetap menerbitkan JWT sendiri (kontrak tidak berubah).
- **Setup 2FA dengan QR di web** (`login/verify-otp`), dependency baru `qrcode`.
- **Script migrasi data** `scripts/migrate-to-cloud/` (Postgres, pangkas riwayat, Qdrant, storage + remap URL, user → Supabase Auth).

### Changed (BREAKING)
- **Role disederhanakan jadi `ADMIN`/`USER`** (migration `20261206000000_role_admin_user`); scope wilayah
  dihapus dari otorisasi; 2FA wajib untuk semua Admin; dashboard web khusus Admin.
- `POST /auth/login` untuk Admin kini menyertakan `requiresOtpSetup` dan `otpSetup` (aditif).

### Security (2026-12-08)
- **`urlStream` kamera (berisi sandi) hanya dikirim ke `ADMIN`.** Endpoint lain yang menyertakan data kamera
  hanya mengirim kolom publik.
- **Snapshot CCTV diunggah hanya kalau API akan menyimpannya** (endpoint baru
  `POST /detections/webhook/precheck`). Restart API dan detection engine bersamaan.
- **API konfigurasi MediaMTX kini memakai kredensial** dan port 9997 hanya terbuka di komputer itu sendiri;
  publish tanpa login terbatas pada path `webcam*`. Buat ulang container: `docker compose -f
  infra/docker-compose.yml up -d mediamtx`. Ganti `MEDIAMTX_API_PASSWORD` sebelum menyambungkan kamera asli.

### Fixed
- **Deteksi CCTV live bisa mati diam-diam dan tidak bisa diaktifkan ulang** (`services/detection-engine/app/services/cctv_stream.py`).
  Worker deteksi tidak menangani error, jadi satu kegagalan (timeout Qdrant Cloud, upload Supabase,
  webhook API) mematikannya tanpa log. Task yang sudah mati tetap terdaftar sehingga `start_feed`
  menolak memulai ulang feed itu; hanya restart detection-engine yang memulihkan, sementara dashboard
  tetap menampilkan "Terhubung". Sekarang frame yang gagal dilewati (backoff 2 detik, traceback dicatat
  maksimal sekali per 30 detik per feed), `start_feed` memulai ulang loop yang sudah berhenti, dan
  cooldown laporan baru dihitung setelah webhook terkirim (sebelumnya laporan yang gagal ikut
  dibungkam selama cooldown).

### Security
- Mobile: `LogInterceptor` hanya aktif di debug dan tidak lagi mencatat body/header (sebelumnya bisa membocorkan password/token).

Scope: `apps/mobile` (Flutter, build number ke `1.0.0+3`), `apps/web` (`0.3.0` → `0.4.0`), `apps/api`
(`0.4.0` → `0.5.0`), root `0.4.0` → `0.5.0`.

### Added
- **Cek Koneksi & Mode Fokus (live streaming) untuk CCTV.** Tombol "Cek Koneksi" di setiap kartu
  feed (dashboard web) membuka stream RTSP sekali, baca 1 frame, dan menampilkan resolusi/fps/snapshot
  atau pesan error — lewat endpoint baru `POST /internal/cctv-feeds/check` di detection-engine
  (`services/detection-engine/app/services/cctv_stream.py`, `app/api/internal.py`) yang diteruskan
  oleh `apps/api` (`POST /cctv-feeds/:id/check`). OpenCV dipaksa pakai RTSP over TCP
  (`OPENCV_FFMPEG_CAPTURE_OPTIONS`) karena default UDP tidak reliable di lingkungan dev ini.
  "Mode Fokus" (`apps/web/src/app/(dashboard)/cctv/live/[id]/page.tsx`) memutar live video penuh
  lewat relay RTSP→HLS **MediaMTX** baru (`infra/docker-compose.yml`, `infra/mediamtx.yml`,
  `apps/api/src/services/mediamtx-client.ts`, endpoint `POST /cctv-feeds/:id/live`) dan hls.js di
  browser. Lihat `vault/03-Decisions/2026-10-30 - Cek Koneksi CCTV dan Live Streaming via MediaMTX.md`.
- **Diagram tren deteksi di dashboard.** Bar chart SVG custom (`apps/web/src/components/detections-trend-chart.tsx`,
  tanpa library tambahan) menampilkan jumlah deteksi 7 hari terakhir di halaman Overview.
- **Layar monitoring CCTV read-only di mobile.** Tab baru "CCTV" (`apps/mobile/lib/screens/cctv_screen.dart`,
  route `/cctv`) menampilkan daftar kamera dari `GET /cctv-feeds` (badge status, nama, lokasi, wilayah,
  tanggal terdaftar) via `cctvFeedsProvider` (Riverpod `FutureProvider.autoDispose`). Layar ini sengaja
  tidak punya tombol tambah, edit, hapus, atau toggle status apa pun — mengelola feed CCTV (tambah/kurangi)
  tetap eksklusif di web dashboard untuk admin, sesuai permintaan eksplisit pengguna. Model baru
  `apps/mobile/lib/models/cctv_feed.dart` sengaja tidak menyertakan `urlStream`/`ownerId` karena mobile
  tidak merender video dan tidak butuh metadata kepemilikan. Tidak ada perubahan backend — endpoint
  `GET /cctv-feeds` sudah terbuka untuk semua role yang login (`requireAuth` saja, tanpa pembatasan role).
  Lihat `vault/03-Decisions/2026-10-30 - Monitoring CCTV Read-Only di Mobile.md`.

### Changed
- **UX form "Tambah Feed" CCTV jadi modal fokus.** Sebelumnya form inline yang mendorong layout
  kartu lain; sekarang overlay terpusat (`apps/web/src/components/modal.tsx`, dipakai pertama kali
  di `cctv/page.tsx`) yang meredupkan background, auto-focus field pertama, dan punya tiga cara
  konsisten untuk batal: tombol X, tombol "Batal", atau Escape/klik area luar. Field dikelompokkan
  jadi "Identitas" dan "Koneksi Stream". Tombol "Kembali" di Mode Fokus (`cctv/live/[id]/page.tsx`)
  diperjelas jadi pill button dan selalu mengarah ke `/cctv` (bukan `router.back()` yang bisa nyasar
  tergantung riwayat browser); Escape juga menutupnya. Kartu feed CCTV dirapikan jadi grid responsif
  dan tombol aksi bergaya chip.
- **Registrasi publik sekarang Masyarakat-only di semua klien.** `apps/mobile/lib/screens/auth/register_screen.dart`
  kehilangan dropdown "Peran" dan field "Wilayah tugas" — form hanya nama/email/password, selalu
  mendaftar sebagai Masyarakat. Halaman registrasi publik di web (`apps/web/src/app/(auth)/register/page.tsx`)
  **dihapus total**; dashboard web khusus petugas yang akunnya diprovisioning operator, bukan tempat
  pendaftaran publik. `POST /auth/register` (`apps/api/src/routes/auth.ts`, `apps/api/src/services/auth.ts`)
  tidak lagi menerima field `role` dari client sama sekali — selalu membuat akun `MASYARAKAT` dengan
  `isVerified: true`, berlaku untuk semua klien (termasuk panggilan API langsung), menutup celah
  privilege-escalation lewat body request. Akun petugas (Aparat/Keamanan Swasta/Instansi Hukum/Admin)
  tetap diprovisioning lewat `apps/api/prisma/seed.ts` (lihat `ACCOUNT.md`), bukan lewat alur
  self-register + approval admin seperti sebelumnya. Lihat
  `vault/03-Decisions/2026-10-30 - Registrasi Publik Masyarakat-Only, Akun Petugas Lewat Provisioning Operator.md`.

## [0.3.0] - 2026-10-30

Scope: `apps/web` (dashboard) & `apps/mobile` (Flutter). `apps/web` version dinaikkan ke `0.2.0`,
`apps/mobile` build number ke `1.0.0+2`.

### Added
- **Dukungan preset merk kamera di form "Tambah Feed" CCTV.** `apps/web/src/app/(dashboard)/cctv/page.tsx`
  menambahkan daftar `CAMERA_PRESETS` (TP-Link Tapo C200 & seri Tapo lain, Hikvision, Dahua, Ezviz,
  Imou, Xiaomi/Mi Home, generik ONVIF/RTSP, manual) yang otomatis mengisi template URL RTSP dan
  menampilkan catatan cara mengaktifkan RTSP per merk. Backend (`apps/api/src/routes/cctv.ts`,
  `services/detection-engine/app/services/cctv_stream.py`) tidak berubah — sudah generik berbasis
  RTSP/OpenCV `VideoCapture`, jadi semua merk di atas (termasuk Tapo C200) sudah didukung begitu
  URL stream-nya benar.

### Changed
- **Penyempurnaan visual dashboard web**, melanjutkan perubahan yang sudah berjalan sebelum sesi ini
  (font Figtree → **Poppins**, aksen glassmorphism pada sidebar & header di
  `apps/web/src/app/(dashboard)/layout.tsx`): `bento-cell` sekarang punya `box-shadow` + hover-lift,
  dan kartu statistik/feed memakai badge ikon bertinta (`.icon-badge`) agar lebih hidup. Lihat
  `vault/03-Decisions/2026-10-30 - Migrasi Font Poppins dan Preset Multi-Merk CCTV.md`.
- **Aksen warna diganti dari emerald (`#0c6b4f`) ke biru (`#1d5fd1`)** atas permintaan pengguna
  ("lebih enak dilihat"). Diterapkan lewat token tema (`--color-primary*` di `globals.css`) sehingga
  seluruh pemakaian `bg-primary`/`text-primary`/`.glass-primary`/blob latar ikut berubah tanpa
  menyentuh komponen satu per satu.
- **Layout halaman Overview (`/dashboard`) ditata ulang**: kartu "Total Deteksi Tercatat" sekarang
  jadi banner hero penuh di baris paling atas (bukan kotak 2×2 di tengah grid), diikuti baris 4 kartu
  statistik ringkas, lalu panel detail (Deteksi Terbaru + Eskalasi/Status Anda) di bawahnya — alurnya
  jadi ringkasan → detail dari atas ke bawah.
- **`apps/mobile` (Flutter) disinkronkan dengan tema web baru** di `lib/core/theme.dart`: font
  Figtree → **Poppins** (file TTF di `assets/fonts/` diganti, bobot 400/500/600/700/800 sama seperti
  sebelumnya; `Figtree-*.ttf` lama dihapus karena tidak terpakai lagi) dan `AppColors.primary*`
  diganti emerald → biru (`#1D5FD1`) mengikuti token `--color-primary` di web. `BentoCell` dan warna
  sekunder (coral/amber) tidak berubah. Diverifikasi via `flutter analyze` (bersih) dan
  `flutter run -d web-server`: alur Lapor → Login → Home berjalan normal dengan tampilan baru.

### Fixed
- **Bug: seluruh font web dashboard diam-diam fallback ke serif browser (Times New Roman), bukan
  Poppins.** `apps/web/src/app/layout.tsx` menaruh `poppins.variable` (yang berisi custom property
  `--font-poppins`) pada elemen `<body>`, sementara `globals.css` mereferensikan `var(--font-poppins)`
  di dalam `--font-sans` yang didefinisikan pada `:root`/`<html>` — custom property anak (`<body>`)
  tidak mengalir ke induknya (`<html>`), jadi `--font-poppins` tidak pernah terlihat di titik
  `--font-sans` dihitung, membuat seluruh rantai font jadi *guaranteed-invalid* dan browser diam-diam
  memakai default serif-nya. Perbaikan: pindahkan `poppins.variable` ke elemen `<html>`. Bug ini sudah
  ada sejak font Figtree (pola yang sama), ditemukan saat menguji perubahan font Poppins di sesi ini.
- **Bug: utility Tailwind (`bg-primary`, `text-white`, dll) kalah total saat dipasangkan dengan kelas
  kustom (`.bento-cell`, dsb) dari `globals.css`.** Kelas kustom ditulis sebagai CSS polos di luar
  `@layer`, dan menurut spesifikasi cascade layers, style di luar layer SELALU menang atas style di
  dalam layer manapun — terlepas dari urutan penulisan atau spesifisitas. Tailwind v4 membungkus semua
  utility-nya dalam `@layer theme, base, components, utilities;`, jadi `.bento-cell { background: ... }`
  (tanpa layer) selalu mengalahkan `.bg-primary { background-color: ... }` (dalam layer `utilities`)
  pada elemen yang sama — kartu "Total Deteksi Tercatat" di dashboard jadi putih kosong tanpa teks
  terlihat (teks putih di atas latar putih). Perbaikan: bungkus seluruh kelas kustom di `globals.css`
  dalam `@layer base`/`@layer components` sesuai konvensi Tailwind v4.

## [0.2.1] - 2026-10-30

### Fixed
- **Bug: daftar deteksi produksi (`GET /detections`) menyembunyikan semua event tanpa CCTV feed.**
  Ditemukan saat testing filter baru untuk FR-25 (isolasi feed simulasi webcam). Filter awal
  memakai shorthand relasi Prisma `cctvFeed: { sourceType: { not: "DEV_SIMULATION" } }` pada
  relasi opsional — Prisma menerjemahkan ini jadi `is: {...}`, yang mensyaratkan ada baris relasi
  yang *cocok*. Event dari laporan masyarakat & upload manual (`cctvFeedId` null, tidak punya
  relasi CCTV sama sekali) ikut tersaring hilang, padahal seharusnya hanya event dari feed
  `DEV_SIMULATION` yang disembunyikan. Diperbaiki dengan `OR: [{ cctvFeedId: null }, { cctvFeed: { sourceType: { not: "DEV_SIMULATION" } } }]`.
  File: `apps/api/src/routes/detections.ts`.

## [0.2.0] - 2026-10-30

Implementasi [PRD v2](vault/01-Product/PRD-v2.md): penyempurnaan anti-salah-identifikasi dan mode
simulasi webcam untuk development, mengikuti keputusan di
`vault/03-Decisions/2026-10-30 - Lingkup PRD v2 Akurasi dan Webcam Dev.md`.

### Added
- **FR-19 — Verifikasi berlapis sebelum eskalasi.** `DetectionEvent` punya status baru
  `PENDING_CONFIRMATION` → `CONFIRMED_BY_OFFICER` / `REJECTED_FALSE_POSITIVE`. Endpoint baru
  `PATCH /detections/:id/confirm` dan `PATCH /detections/:id/reject` (role Aparat/Keamanan
  Swasta/Admin). `POST /escalations` sekarang menolak (422) eskalasi yang belum berstatus
  `CONFIRMED_BY_OFFICER` — tidak lagi cukup hanya punya evidence. Notifikasi internal (FR-13)
  tetap terkirim cepat seperti sebelumnya; yang digerbang hanya eskalasi ke kepolisian.
- **FR-20 — Liveness/anti-spoofing gate.** `assessLiveness()` (`apps/api/src/services/liveness.ts`)
  dan field `isLive` pada `DetectionEvent`/webhook. Webhook dari detection engine
  (`POST /detections/webhook`) kini menolak frame yang terindikasi spoof (foto-dari-foto/recapture)
  sebelum membuat evidence/notifikasi — dicatat sebagai `SPOOF_ATTEMPT_DETECTED` di audit log.
  Kontrak backward-compatible: jika engine belum mengirim sinyal liveness, frame tetap diproses
  seperti sebelumnya (lihat "Known follow-ups").
- **FR-21 — Quality gate & multi-angle wajib saat enrollment buronan.**
  `validatePhotoQuality()` / `isEnrollmentComplete()` (`apps/api/src/services/photo-quality.ts`).
  `POST /buronan/:id/foto` sekarang mewajibkan `angle` (FRONTAL/SAMPING_KIRI/SAMPING_KANAN) +
  `width`/`height`, menolak (422) foto di bawah resolusi minimum (480x480px), dan menandai
  `Buronan.enrollmentComplete = true` otomatis setelah ≥2 angle berbeda terdaftar.
- **FR-22 — Metrik akurasi per kamera.** `computeCameraAccuracy()`
  (`apps/api/src/services/camera-accuracy.ts`) + endpoint `GET /cctv-feeds/:id/accuracy`,
  menghitung false-positive rate berjalan dari keputusan confirm/reject (FR-19) dan menandai
  kamera `flagged: true` jika FP rate > 10% dengan sampel cukup (≥5 match ditinjau).
- **FR-23 — Kanal sanggahan (appeal).** Model `Appeal` baru + router
  `apps/api/src/routes/appeals.ts`: `POST /appeals` (publik, rate-limited, tanpa login — untuk
  pihak yang merasa salah terdeteksi), `GET /appeals` & `PATCH /appeals/:id/review` (staf).
  Sanggahan yang diterima otomatis menandai `DetectionEvent` terkait sebagai
  `REJECTED_FALSE_POSITIVE` (evidence tidak dihapus, tetap ada di audit trail, tapi tidak bisa
  dipakai lagi sebagai dasar tindakan).
- **FR-24 — Mode simulasi kamera (webcam dev).** `CCTVFeed.sourceType` (`PRODUCTION` |
  `DEV_SIMULATION`). `POST /cctv-feeds` menolak (403) pendaftaran feed `DEV_SIMULATION` jika
  `NODE_ENV=production`. Endpoint baru `POST /detections/dev-simulate` menjalankan deteksi pada
  frame webcam yang dikirim dari browser (`getUserMedia`), hanya untuk feed berstatus
  `DEV_SIMULATION`.
- **FR-25 — Isolasi feed simulasi dari produksi.** Match dari feed `DEV_SIMULATION` tidak pernah
  memicu `enqueueNotificationJob` (tidak ada notifikasi/eskalasi nyata) dan tidak membuat
  `Evidence`. `GET /detections` menyembunyikan event dari feed `DEV_SIMULATION` secara default
  (parameter `includeDevSimulation=true` untuk menampilkannya saat debugging).
- Env var baru: `env.nodeEnv` / `env.isProduction` (`apps/api/src/env.ts`) — dasar untuk semua
  guard dev/production di atas.
- Unit test (`node:test` via `tsx --test`, `pnpm --filter api test`) untuk tiga modul logika
  murni di atas: `liveness.test.ts`, `photo-quality.test.ts`, `camera-accuracy.test.ts` — 14 test,
  semua pass. Script `typecheck` (`tsc --noEmit`) ditambahkan untuk cek tipe seluruh API.

### Database
- Migration `20261030000000_v2_verifikasi_berlapis_dan_dev_simulasi`: enum `DetectionStatus`
  +3 value, enum baru `CCTVFeedSourceType`/`AppealStatus`/`FotoAngle`, kolom baru di `buronan`,
  `foto_buronan`, `cctv_feeds`, `detection_events`, tabel baru `appeals`.
  **Catatan:** ditulis manual (bukan hasil `prisma migrate dev`) karena tidak ada Postgres yang
  bisa diakses di environment pengembangan ini — jalankan
  `pnpm --filter api prisma:migrate deploy` lalu `prisma migrate status` saat infra (`infra:up`)
  aktif, sebelum deploy.

### Known follow-ups (belum dikerjakan di sesi ini)
- **`apps/web` & `apps/mobile`** belum diperbarui untuk memakai status/endpoint baru (tombol
  konfirmasi/tolak match, form sanggahan, UI badge "DEV/TEST", dashboard akurasi kamera). Backend
  sudah siap dipanggil; UI masih memakai alur v1.
- **Liveness model asli** belum diimplementasikan di `services/detection-engine` (Python). Kontrak
  (`isLive` di webhook) sudah siap menerima sinyal itu begitu model anti-spoofing terpasang di
  sana; sampai saat itu, gate liveness efektif selalu lolos (lihat `assessLiveness()`).
- End-to-end test (hit endpoint sungguhan lewat server + Postgres + Qdrant berjalan, seperti yang
  dilakukan untuk v1) belum bisa dijalankan di sesi ini karena tidak ada akses Docker/Postgres di
  environment ini. Yang sudah diverifikasi: `tsc --noEmit` bersih di seluruh `apps/api`, dan unit
  test murni (14/14 pass) untuk semua logika baru yang tidak butuh database.

## [0.1.0] - 2026-10-29
Rilis awal (V1): autentikasi & RBAC, database buronan (DPO), deteksi wajah real-time (CCTV &
upload), notifikasi & eskalasi, pelaporan masyarakat. Lihat [[vault/01-Product/PRD|PRD v1]] dan
`vault/Home.md` untuk detail lengkap.
