---
tags: [research, detection, cctv, backlight, jarak, latency]
date: 2026-12-09
status: belum-dikerjakan
---

# Backlight, Jarak 10–20 Meter, dan Kotak Wajah Tertinggal

> Terkait: [[../03-Decisions/2026-12-08 - Pencocokan Wajah dari Frame Asli dan Satu Suara per Buronan|Pencocokan dari frame asli]] · [[../03-Decisions/2026-12-08 - Batas Wajah per Frame Mengikuti Perangkat|Batas wajah per frame]] · [[2026-12-08 - Alat Open Source Pendukung Deteksi CCTV]] · [[2026-12-08 - Menyamakan Kecepatan Live CCTV dengan Aplikasi Tapo]]

- **Tanggal:** 2026-12-09
- **Sumber:** kode repo ini; uji sintetis dengan model asli (`services/detection-engine/scripts/uji_cahaya_jarak.py`); [spesifikasi Tapo C200](https://www.tapo.com/en/product/tapo-c200-security-camera/v3.20/1-pack/specs); [Axis, kerapatan piksel IEC 62676-4](https://whitepapers.axis.com/en/pixel-density-based-on-iec-62676-4-2014); [Reolink, WDR/BLC/HLC](https://reolink.com/blog/wdr-blc-hlc-in-cctv-camera-ip-camera/).

## Pertanyaan

1. Apakah wajah masih dikenali saat backlight atau gambar terlalu cerah?
2. Apakah bisa mengenali pada jarak 10–20 meter?
3. Mengapa kotak wajah kadang tidak mengikuti wajah atau tertinggal, dan bagaimana mengatasinya?

## Batas riset ini

Uji memakai foto contoh InsightFace (6 wajah) yang ditempel pada frame tiruan 1080p. Foto daftar dan frame uji berasal dari foto yang sama, jadi skornya **lebih tinggi daripada di CCTV nyata**; yang bisa dipercaya adalah arah penurunannya, bukan angka mutlaknya. Tidak ada silau lensa, buram gerak, atau kompresi H.264 pada area gelap. Jeda kotak wajah **tidak diukur** pada sistem berjalan; angkanya dijumlahkan dari kode dan pengukuran lama.

## Temuan

### 1. Backlight dan gambar terlalu cerah

Lebar wajah 120 px, model di CPU, kode sekarang:

| Kondisi | Wajah ditemukan | Skor rata-rata | Lolos ≥ 0,7 |
|---|---|---|---|
| Normal | 6/6 | 0,92 | 6/6 |
| Backlight, wajah menerima 1/4 cahaya | 6/6 | 0,88 | 6/6 |
| Backlight, 1/10 cahaya | 6/6 | 0,84 | 6/6 |
| Backlight, 1/25 cahaya | 6/6 | 0,77 | 5/6 |
| Backlight, 1/65 cahaya | 6/6 | 0,57 | 0/6 |
| Backlight, 1/170 cahaya | 6/6 | 0,31 | 0/6 |
| Terlalu cerah 2× | 6/6 | 0,85 | 6/6 |
| Terlalu cerah 4× | 6/6 | 0,73 | 5/6 |
| Terlalu cerah 8× | 6/6 | 0,64 | 1/6 |
| Terlalu cerah 16× | 5/6 | 0,49 | 0/6 |

- Detektor hampir selalu menemukan wajahnya. Yang turun adalah **skor kemiripan**.
- Backlight sedang masih aman. Backlight berat dan cahaya berlebih 8× ke atas jatuh di bawah ambang 0,7, jadi tidak tersimpan.
- Bagian yang sudah putih total atau hitam total tidak punya data lagi. Software tidak bisa mengembalikannya.
- `_normalize_lighting` (CLAHE + gamma) **tidak menaikkan skor** di uji ini; tanpa normalisasi skornya 0,00–0,05 lebih tinggi di kasus gelap. Prototipe "angkat bayangan" juga tidak membantu. Jangan dihapus dulu: uji ini bias, cek dengan rekaman nyata.
- Saringan buram tidak membuang satu wajah pun di semua kondisi di atas.

Jadi perbaikan utama ada di kamera dan penempatan:

- Jangan arahkan kamera ke pintu keluar, jendela, atau lampu. Sumber cahaya sebaiknya di belakang kamera.
- Untuk pintu masuk yang menghadap luar, pakai kamera dengan **true WDR**. Spesifikasi Tapo C200 tidak mencantumkan WDR (belum dipastikan dari aplikasinya).
- Gambar terlalu cerah di malam hari biasanya dari lampu inframerah yang memantul di wajah dekat: turunkan intensitasnya atau pakai fitur smart IR/HLC bila ada.
- Tambah lampu yang menyinari wajah di titik lewat.

Yang layak ditambah di software: **penilai mutu cahaya per wajah** (persentase piksel putih total dan hitam total pada potongan wajah). Wajah yang buruk diberi label "cahaya tidak layak", tidak dicocokkan, dan sistem menunggu frame yang lebih baik dari orang yang sama. Ini sejalan dengan usul pelacak + penilai kualitas di riset 2026-12-08.

### 2. Jarak 10–20 meter

Uji ukuran wajah (cahaya normal, JPEG mutu 70, batas 80 px dimatikan di skrip):

| Lebar wajah | Ditemukan (detektor 640) | Skor rata-rata | Lolos ≥ 0,7 | Ditemukan (detektor 1280) |
|---|---|---|---|---|
| 80 px | 6/6 | 0,89 | 6/6 | 6/6 |
| 60 px | 6/6 | 0,85 | 6/6 | 6/6 |
| 48 px | 6/6 | 0,80 | 6/6 | 6/6 |
| 40 px | 6/6 | 0,77 | 5/6 | 6/6 |
| 32 px | 6/6 | 0,62 | 2/6 | 6/6 |
| 24 px | 4/6 | 0,34 | 0/6 | 6/6 (skor 0,49) |
| 16 px | 0/6 | – | 0/6 | 6/6 (skor 0,27) |

- Identitas runtuh di bawah sekitar 40 px. Ini cocok dengan standar IEC 62676-4: identifikasi butuh 250 piksel per meter, yaitu 40 px per wajah (untuk operator manusia).
- Detektor yang lebih besar menemukan wajah sekecil 12 px, tetapi wajah itu tetap tidak bisa dikenali. Gunanya hanya untuk menggambar kotak atau memberi isyarat ke kamera zoom.

Lebar wajah (px) = lebar gambar × 0,16 m ÷ (2 × jarak × tan(sudut pandang ÷ 2)).

**Tapo C200** (1080p, sudut pandang mendatar 75,2°):

| Jarak | Lebar wajah | Hasil |
|---|---|---|
| 2,5 m | 80 px | Batas kode sekarang |
| 4–5 m | 48–40 px | Batas teoretis bila ambang ukuran diturunkan |
| 10 m | 20 px | Tidak bisa dikenali |
| 20 m | 10 px | Tidak bisa dikenali |

Sudut pandang mendatar paling lebar agar wajah tetap 80 px:

| Jarak | 1080p | 4K | Lebar area yang tercakup |
|---|---|---|---|
| 10 m | 22° (lensa sekitar 14 mm) | 42° (sekitar 10 mm) | 3,8 m / 7,7 m |
| 20 m | 11° (sekitar 28 mm) | 22° (sekitar 20 mm) | 3,8 m / 7,7 m |

Panjang lensa adalah perkiraan untuk sensor 1/2,8" (1080p) dan 1/1,8" (4K).

Kesimpulan: 10–20 m **bisa**, tetapi hanya dengan kamera 4K berlensa tele/varifocal atau PTZ dengan zoom optik, dan hanya untuk lorong selebar 4–8 m. Tidak bisa dengan Tapo C200 atau kamera sudut lebar lain. Pada jarak itu rana cepat, bitrate tinggi, dan fokus yang tepat ikut menentukan.

Pilihan di software, urut dari yang paling masuk akal:

1. Turunkan `MIN_FACE_WIDTH_PX` dari 80 ke 56–64 dengan syarat tambahan (penilai mutu, suara lebih banyak). Jangkauan C200 naik dari 2,5 m ke kira-kira 3–3,5 m. Meninjau keputusan 2026-12-08 yang mempertahankan 80 px; perlu uji rekaman nyata karena alarm palsu bisa naik.
2. PTZ zoom otomatis: kamera lebar menemukan orang, kamera zoom optik mengambil wajahnya. Kontrol ONVIF sudah ada, kamera zoom optik belum.
3. Penajam wajah AI tetap dihindari (mengarang detail).

### 3. Kotak wajah tertinggal

Kotak dan video berjalan di dua jalur terpisah yang tidak disinkronkan. Kotak adalah hasil satu frame lama yang digambar di atas video yang terus berjalan.

| # | Penyebab | Lokasi | Jeda |
|---|---|---|---|
| 1 | Klien mengambil hasil hanya tiap 1200 ms | `use-live-detection.ts`, `live_feed_player.dart` | 0–1,2 dtk, kotak diam di antaranya |
| 2 | Tiap pengambilan, API mencari kamera di Supabase lewat pooler 6543 dulu | `apps/api/src/routes/cctv.ts:250` | 0,5–1 dtk (diukur 2026-12-08) |
| 3 | Satu frame diproses 160–350 ms | `face.py` | 0,2–0,35 dtk |
| 4 | Kotak bergeser dengan animasi 300 ms | `cctv/live/[id]/page.tsx:461` | 0,3 dtk |
| 5 | Bila semua wajah buram (orang bergerak), kotak lama **dibiarkan di tempat** | `cctv_stream.py:423` | sampai 8 dtk |
| 6 | Kotak baru dianggap basi setelah 8 detik | `STALE_DETECTION_SECONDS` | sampai 8 dtk |
| 7 | Jawaban yang lambat bisa tiba setelah jawaban yang lebih baru (tanpa nomor urut) | kedua klien | kotak melompat mundur |
| 8 | Video sendiri tertunda berbeda: WebRTC di bawah 1 dtk, HLS beberapa detik | MediaMTX | di HLS/mobile kotak bisa **mendahului** wajah |
| 9 | Kartu daftar web memotong video (`object-cover`), kotak dihitung dari wadahnya | `live-feed-video.tsx:224` | kotak bergeser bila kamera bukan 16:9 |

Jumlah kasar nomor 1–4: kotak tertinggal **1–3 detik** dan diperbarui kurang dari sekali per detik. Orang berjalan 1,4 m/dtk sudah berpindah 1,5–4 m.

Urutan perbaikan:

| # | Perubahan | Usaha |
|---|---|---|
| 1 | Turunkan "interval poll Mode Fokus" di Pengaturan ke 300–400 ms | Tanpa kode |
| 2 | Hilangkan pencarian database dari `live-detection` (simpan daftar kamera di memori) | Kecil |
| 3 | Saat wajah buram, tetap kirim posisi kotaknya (tanpa skor) | Kecil |
| 4 | Batas basi 8 → 2–3 dtk, hitung umur dari waktu frame ditangkap, buang jawaban yang lebih tua | Kecil |
| 5 | Ganti poll dengan dorong (SSE/WebSocket) | Sedang |
| 6 | Pelacak: deteksi saja 10–15 kali per detik untuk posisi kotak, pengenalan hanya untuk orang baru | Sedang–besar |
| 7 | Sinkronkan kotak dengan waktu frame video yang sedang tampil | Besar |

Nomor 1–4 diperkirakan memangkas jeda menjadi sekitar 0,5–1 detik. Kotak yang benar-benar menempel butuh nomor 6.

### 4. Lanjutan: menggandakan jarak lewat software (5 m → 10 m di Tapo C200)

Pertanyaan lanjutan pemilik proyek: adakah cara, termasuk alat open source, agar jangkauan naik dua kali dengan akurasi yang boleh sedikit turun?

Di Tapo C200, 5 m berarti wajah 40 px dan 10 m berarti 20 px. Diuji dengan `services/detection-engine/scripts/uji_jarak_ganda.py` (10 frame per ukuran, detektor 1280, galeri hanya 6 orang):

| Cara | 28 px (7 m) | 24 px (8 m) | 20 px (10 m) | 16 px (12,5 m) |
|---|---|---|---|---|
| 1 frame, seperti sekarang | 0,60 | 0,47 | 0,42 | 0,25 |
| Rata-rata embedding 10 frame | 0,64 | 0,55 | 0,43 | 0,29 |
| 10 potongan wajah ditumpuk jadi satu gambar | 0,67 | 0,58 | 0,46 | 0,33 |
| 1 frame + galeri setara | 0,75 | 0,68 | 0,71 | 0,78 |
| 10 frame + galeri setara | 0,90 | 0,83 | 0,80 | 0,79 |
| Skor orang lain tertinggi (galeri biasa → setara) | 0,11 → 0,11 | 0,16 → 0,25 | 0,11 → 0,29 | 0,13 → 0,37 |

Angka = skor rata-rata orang yang benar. "Galeri setara" = foto daftar ikut diperkecil ke ukuran wajah yang sama sebelum dihitung embedding-nya.

- **Deteksi bukan penghalang, tetapi mahal.** Detektor 1280 menemukan semua wajah sampai 16 px. Di CPU waktunya naik dari 127 ms ke 591 ms per frame, jadi butuh GPU atau pemotongan gambar menjadi ubin.
- **Gabungan banyak frame hanya menambah 0,03–0,08.** Berguna, tetapi tidak cukup sendirian.
- **Galeri setara memberi lonjakan terbesar, tetapi angkanya belum bisa dipercaya.** Foto daftar dan frame uji adalah foto yang sama, jadi setelah sama-sama diperkecil keduanya hampir identik. Dengan foto daftar yang berbeda (kasus nyata) kenaikannya pasti lebih kecil; besarnya belum diukur.
- **Harga yang nyata:** skor orang lain ikut naik (0,11 → 0,29 di 20 px). Wajah kecil saling mirip, jadi salah kenal bertambah, apalagi dengan galeri ratusan buronan dan ribuan orang lewat.

Alat open source yang relevan:

| Alat | Fungsi | Catatan |
|---|---|---|
| [SAHI](https://github.com/obss/sahi) | Memotong gambar jadi ubin agar wajah kecil terdeteksi | Lisensi MIT menurut mirror, belum dicek di repo. Efek serupa didapat dari detektor 1280 |
| [AdaFace](https://github.com/mk-minchul/AdaFace) | Pengenal yang dilatih dengan gambar resolusi rendah, unggul di TinyFace | Bobot non-komersial (riset 2026-12-08); semua foto harus didaftarkan ulang |
| [PETALface](https://arxiv.org/html/2412.07771v1) | Penyesuaian model untuk wajah resolusi rendah | Kode dan lisensi belum dicek |
| Real-ESRGAN, GFPGAN, CodeFormer | Memperbesar/menajamkan wajah | Bukti campur: [satu studi](https://arxiv.org/html/2409.03530v1) melaporkan GFPGAN dan Real-ESRGAN mengubah bentuk wajah hingga mengganggu pencocokan; [studi lama](https://arxiv.org/pdf/1805.11529) menemukan pembesaran bicubic biasa mengalahkan penajam AI. Tetap dihindari untuk identifikasi |

Jalur yang disarankan:

1. **2,5 m → 5 m (hampir gratis):** turunkan `MIN_FACE_WIDTH_PX` ke 40–48. Skor rata-rata uji 0,77–0,80.
2. **5 m → sekitar 7–8 m (tingkat "jarak jauh"):** wajah 24–40 px diproses dengan detektor 1280 di GPU, pelacak + gabungan 5–10 frame, dan ambang sendiri. Hasilnya diberi label "kemiripan jarak jauh, wajib dicek petugas" dan tidak boleh memicu eskalasi otomatis.
3. **10 m di C200 (20 px):** hanya layak sebagai petunjuk untuk petugas, dan hanya bila galeri setara terbukti di rekaman nyata.
4. **Tanpa kehilangan akurasi:** ganti kamera. Kamera 4K dengan sudut pandang yang sama memberi 40 px di 10 m; kamera 4 MP memberi jangkauan 1,33 kali.

## Implikasi untuk Produk

- [[../01-Product/PRD|PRD]] perlu syarat pemasangan kamera: arah cahaya, WDR untuk pintu masuk, dan tabel jarak–lensa di atas.
- Janji "mengenali dari 10–20 m" hanya boleh dibuat untuk kamera tele/zoom di titik sempit.
- Menurunkan batas 80 px dan menambah pelacak masing-masing perlu catatan keputusan sendiri.
- Semua angka di atas perlu divalidasi dengan rekaman kamera asli (relawan, pintu berlatar terang, beberapa jarak).
