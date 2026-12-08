---
tags: [research, detection, cctv, open-source, lisensi, keamanan, uu-pdp]
date: 2026-12-08
status: sebagian-dikerjakan
---

# Alat Open Source Pendukung Deteksi CCTV

> **Update 2026-12-08:** sebagian besar "perbaikan gratis di kode" (bagian a) sudah dikerjakan, lihat [[../03-Decisions/2026-12-08 - Pencocokan Wajah dari Frame Asli dan Satu Suara per Buronan|catatan keputusannya]]. Isi di bawah menggambarkan kode sebelum perubahan itu.

> Terkait: [[2026-10-31 - Rekomendasi Optimasi Sistem Deteksi Buronan (Belum Dikerjakan)]] · [[2026-10-31 - Rencana Kecerdasan Buatan Tambahan (Kalibrasi Akurasi + Deteksi Anomali)]] · [[2026-12-08 - Menyamakan Kecepatan Live CCTV dengan Aplikasi Tapo]]

- **Tanggal:** 2026-12-08
- **Sumber:** tautan di tiap temuan dan pembacaan kode repo ini. Sistem tidak dijalankan.

## Jawaban singkat

Alat paling berguna untuk ditambah sekarang adalah **pelacak wajah** dan **penilai kualitas wajah**, tetapi keuntungan pertama datang dari memperbaiki kode yang sudah ada. Untuk **CCTV jalan umum, software tidak bisa menutup kekurangan piksel**: wajah terlalu kecil dan sering tertutup helm. Dua hal lebih mendesak daripada alat apa pun: model wajah yang dipakai sekarang **tidak boleh dipakai komersial**, dan identifikasi orang lewat CCTV publik **dilarang UU PDP kecuali untuk pencegahan tindak pidana dan penegakan hukum sesuai peraturan**.

Urutan kerja:

1. Tutup celah keamanan dan privasi.
2. Putuskan lisensi model wajah dan minta pendapat pengacara.
3. Kerjakan perbaikan gratis di kode.
4. Tambah pelacak dan penilai kualitas, lalu uji dengan relawan.
5. Baru pertimbangkan pembaca plat, detektor orang/kendaraan, atau kartu grafis.

## Pertanyaan

Selain mesin deteksi berbasis vector (mencocokkan **embedding**, deretan angka yang meringkas ciri wajah), alat open source apa lagi yang membantu aplikasi ini di CCTV jalan maupun CCTV lain?

Penanda keyakinan: **[V]** dibaca di sumber atau kode; **[P]** perkiraan atau hitungan; **[BV]** belum diverifikasi, atau hanya dari sumber sekunder.

## Temuan

### Kamera lebih menentukan daripada software

Panduan pengenalan wajah langsung menyarankan **64–128 piksel di antara kedua mata** ([NIST OSAC](https://www.nist.gov/document/osac-technical-guidance-document-framework-implementing-passive-live-facial-recognition-jan)) [V]. Kode sekarang mengecilkan gambar ke 960 piksel, lalu membuang wajah selebar kurang dari 80 piksel [V]. Akibatnya, wajah hanya lolos jika pandangan kamera di posisi orang itu **selebar paling banyak sekitar 1,9 meter** [P, asumsi lebar wajah 16 cm]. Kamera 4K tidak mengubah batas ini.

| Jenis CCTV | Pengenalan wajah | Yang membantu |
|---|---|---|
| Titik sempit tempat orang menghadap kamera: gerbang, pintu masuk, loket parkir | Paling realistis | Perbaikan kode, pelacak, penilai kualitas |
| Pandangan lebar: jalan umum, lapangan, lobi luas | Hampir tidak bisa [P] | Pencarian manual orang atau kendaraan |
| Kamera khusus plat di satu lajur | Bukan tujuannya | Pembaca plat nomor |

Helm tertutup penuh sebaiknya dianggap tidak bisa dikenali [P]. Pengendara 40 km/jam melewati zona 3 meter dalam sekitar 0,3 detik [P], sehingga mudah terlewat.

### Model wajah sekarang tidak boleh untuk komersial

Aplikasi memakai paket `buffalo_l` dari InsightFace. Kodenya berlisensi MIT, tetapi **bobotnya** (model yang sudah dilatih, lisensinya bisa berbeda dari kode) **hanya untuk riset non-komersial** ([InsightFace](https://github.com/deepinsight/insightface)) [V]. Pilihannya: membeli lisensi (harga belum diketahui, akurasi tetap) atau mengganti model (lihat bagian c).

### a. Perbaikan gratis di kode, tanpa alat baru

Kondisi di bawah dibaca dari `face.py` dan `cctv_stream.py` [V].

| Perbaikan | Masalah sekarang | Hasil |
|---|---|---|
| Muat hanya modul deteksi dan pengenalan (`allowed_modules`) | Model titik wajah dan gender-usia jalan pada tiap wajah, hasilnya tidak dipakai | Lebih ringan (belum diukur) |
| Maksimal satu suara per buronan per frame | Dua wajah dalam satu frame yang sama-sama mirip buronan A langsung memenuhi syarat 2 suara | Menutup jalur alarm palsu |
| Potong wajah dari frame asli **dan** ukur batas 80 piksel di frame asli | Keduanya memakai salinan 960 piksel | Kamera 1080p: lebar pandang naik ke sekitar 3,8 m [P] |
| Saring ukuran sebelum menghitung embedding | Batas 5 wajah dan 80 piksel diterapkan setelah semua dihitung | Hemat CPU saat ramai |
| Cek buram pada potongan wajah | Seluruh frame yang dicek; latar tajam meloloskan wajah buram | Saringan lebih tepat |
| Kirim gambar langsung ke model | Gambar diubah ke JPEG lalu dibaca lagi | Hemat sekitar 13 ms per frame (diukur di PC ini) |
| Cek gerak dulu (MOG2, bagian dari OpenCV, Apache-2.0) | Frame kosong ikut diproses | Biaya 0,7 ms (diukur); tidak membantu di jalan ramai; orang diam tetap perlu dicek berkala |
| Atur resolusi dan fps (gambar per detik) di kamera | PC membongkar semua frame yang dikirim | Lebih ringan ([panduan Frigate](https://docs.frigate.video/frigate/camera_setup)) |

Memperkecil masukan detektor dari 640 ke 320 piksel mempercepat proses, tetapi hanya cocok untuk kamera jarak dekat. Jangan digabung dengan target jarak lebih jauh.

Kode juga menjalankan 3 pekerja paralel per kamera, sehingga "2 frame berurutan" tidak terjamin urut [V]. Menggantinya dengan satu antrean berarti meninjau [[../03-Decisions/2026-10-31 - Kontrol PTZ via ONVIF dan Deteksi Multi-Worker|keputusan multi-worker]].

### b. Alat yang layak ditambah sekarang

"Boleh" berarti teks lisensinya mengizinkan komersial; asal-usul data latih tetap perlu diperiksa.

| Alat dan fungsi | Lisensi kode | Lisensi bobot | Komersial |
|---|---|---|---|
| [trackers](https://github.com/roboflow/trackers): **pelacak**, mengikuti satu wajah antar-frame (ByteTrack, OC-SORT) | Apache-2.0 | Tanpa bobot | Boleh |
| [eDifFIQA-tiny](https://github.com/opencv/opencv_zoo/tree/main/models/face_image_quality_assessment_ediffiqa): **penilai kualitas** potongan wajah | [MIT](https://github.com/LSIbabnikz/eDifFIQA) | CC-BY-4.0, wajib atribusi | Boleh; dilatih dengan VGGFace2 |
| [CVAT](https://github.com/cvat-ai/cvat): memberi label video uji | MIT | Sebagian model bantu non-komersial | Boleh untuk bagian inti |
| [FiftyOne](https://github.com/voxel51/fiftyone): memeriksa kesalahan hasil uji | Apache-2.0 | Tanpa bobot | Boleh |

Pelacak memungkinkan **satu orang menjadi satu keputusan**: ambil 1–3 potongan terbaik, gabungkan embedding-nya, cari sekali, beri paling banyak satu alarm. Gabungan banyak frame tetap tidak menggantikan piksel ([preprint](https://arxiv.org/html/2612.01644)).

Hambatan teknis: `trackers` meminta numpy 2.0.2 ke atas ([PyPI](https://pypi.org/project/trackers/)), sedangkan proyek mengunci 1.26.4 [V]. Uji pemasangannya dulu.

### c. Alat untuk nanti, dengan syarat

| Alat | Tambahkan bila | Lisensi kode | Lisensi bobot | Komersial |
|---|---|---|---|---|
| [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) (detektor) | Tidak membeli lisensi InsightFace | MIT | MIT | Boleh; data latih tidak disebut |
| [AuraFace](https://huggingface.co/fal/AuraFace-v1) atau [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) (pengenal) | Sama | Apache-2.0 | Apache-2.0 | Boleh; data latih tidak jelas, periksa tiap berkas AuraFace |
| [onnxruntime-directml](https://onnxruntime.ai/docs/execution-providers/DirectML-ExecutionProvider.html) | Perbaikan gratis belum cukup | MIT | Tanpa bobot | Boleh |
| [OFIQ](https://github.com/BSI-OFIQ/OFIQ-Project) (cek mutu foto buronan saat didaftarkan) | Foto pendaftaran sering buruk | MIT | Berkas model terpisah | Bobot belum jelas |
| [fast-alpr](https://github.com/ankandrew/fast-alpr) (plat) | Syarat plat terpenuhi | MIT | Tidak dinyatakan; keluarga YOLOv9 ([repo asli GPL-3.0](https://github.com/WongKinYiu/yolov9)) | Belum jelas |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) (baca teks plat) | Sama | Apache-2.0 | Belum dicek terpisah | Bobot belum jelas |
| [YOLOX](https://github.com/Megvii-BaseDetection/YOLOX) atau [D-FINE](https://github.com/Peterande/D-FINE) (detektor orang/kendaraan) | Perlu mencari orang atau kendaraan, setelah uji kecepatan | Apache-2.0 | Tidak terpisah; pakai bobot COCO saja | Belum jelas (ketentuan data COCO) |
| [Atribut PP-Human/PP-Vehicle](https://github.com/PaddlePaddle/PaddleDetection/blob/release/2.9/deploy/pipeline/README_en.md) (warna jaket, jenis mobil) | Hanya sebagai filter pencarian | Belum diverifikasi | Belum diverifikasi | Belum jelas |
| [torchreid](https://github.com/KaiyangZhou/deep-person-reid) atau [FastReID](https://github.com/JDAI-CV/fast-reid) (**re-ID**, mengenali ulang dari penampilan) | Pencarian manual setelah temuan terkonfirmasi | MIT / Apache-2.0 | Umumnya dari data khusus riset atau sudah ditarik | Bobot bawaan dilarang atau belum jelas |

**Ganti model wajah ada harganya.** Pada uji wajah menyamping, AuraFace melaporkan 95,19% dan `buffalo_l` 99,33% (dari halaman model berbeda, bukan uji berdampingan). Semua foto buronan juga harus didaftarkan ulang dan ambang dikalibrasi ulang.

**Kartu grafis.** Catatan proyek menyebut hanya CPU, tetapi riset ini menemukan **Radeon RX 580** terpasang di PC ini [V]. DirectML (cara menjalankan model di kartu grafis lewat Windows) **belum diuji**.

**Plat nomor** layak hanya bila (1) polisi bisa memberi plat yang terkait buronan, dan (2) ada kamera dengan lebar plat minimal sekitar 100 piksel, rana cepat, dan inframerah ([panduan vendor](https://platerecognizer.com/camera-setup-for-best-anpr/)). Pada 1080p itu berarti lebar jalan sekitar 5 meter [P]. Satu studi kecil plat Indonesia mencatat akurasi PaddleOCR naik dari 56% ke 81% setelah dilatih ulang ([ringkasan](https://scholarbro.com/p/489062-improving-indonesian-vehicle-license-plate-recognition-using-yolov8n-a)) [BV]. Plat bisa dipalsukan, jadi alarmnya berbunyi "kendaraan dicari", bukan "orang ditemukan".

Re-ID dan atribut mudah tertipu seragam, jaket ojek, helm, dan ganti baju. Keduanya tidak boleh memicu alarm sendiri.

### d. Alat yang sebaiknya dihindari

| Alat | Alasan | Lisensi kode / bobot | Komersial |
|---|---|---|---|
| Penajam wajah AI: [GFPGAN](https://github.com/TencentARC/GFPGAN), [CodeFormer](https://github.com/sczhou/CodeFormer) | Mengarang detail; akurasi cenderung turun ([preprint, belum ditinjau sejawat](https://arxiv.org/html/2612.01644)) | GFPGAN: Apache-2.0 / belum dicek. CodeFormer: S-Lab / non-komersial | GFPGAN belum jelas; CodeFormer dilarang |
| [OpenGait](https://github.com/ShiqiYu/OpenGait) (kenali cara berjalan) | Masih riset; video jalan buronan biasanya tidak ada | Akademik saja | Dilarang |
| [Ultralytics YOLO](https://www.ultralytics.com/license) | AGPL: wajib membuka kode sumber atau membeli lisensi | AGPL-3.0 / AGPL-3.0 | Dilarang untuk produk tertutup |
| [BoxMOT](https://github.com/mikel-brostrom/boxmot), [OpenALPR](https://github.com/openalpr/openalpr) | AGPL; OpenALPR tidak diperbarui sejak awal 2024 | AGPL-3.0 / belum dicek | Dilarang untuk produk tertutup |
| [AdaFace](https://github.com/mk-minchul/AdaFace), [EdgeFace](https://huggingface.co/Idiap/EdgeFace-Base), [CR-FIQA](https://github.com/fdbtrs/CR-FIQA) | Bagus untuk riset, bukan produk | MIT, BSD-3, CC BY-NC / bobot non-komersial | Dilarang tanpa izin |
| [CVLface](https://github.com/mk-minchul/CVLface) | Bobot dilatih dari data riset | MIT / tidak dinyatakan | Belum jelas |

Tidak perlu karena tidak cocok (bobot bawaannya tidak diperiksa): Frigate (MIT, Windows tidak didukung resmi), Savant (Apache-2.0, butuh NVIDIA), OpenVINO (Apache-2.0, CPU AMD tidak didukung), ZenDNN (lisensi belum diverifikasi, jalur Linux), go2rtc (MIT, menduplikasi MediaMTX), Roboflow Inference (Apache-2.0 kecuali bagian enterprise, berlebihan).

### Ambang 0,7 kemungkinan terlalu ketat

Skor kemiripan bukan persentase peluang. InsightFace menyebut ambang lazim **0,30–0,45** untuk membandingkan dua foto ([panduan](https://insightface.ai/guides/choose-face-recognition-model-and-evaluate)), dan pustaka DeepFace memakai setara sekitar 0,45 untuk `buffalo_l` ([kode](https://raw.githubusercontent.com/serengil/deepface/master/deepface/config/threshold.py)) [V]. Mencari di daftar besar memang butuh ambang lebih tinggi, tetapi 0,7 kemungkinan besar membuang banyak kecocokan benar [P].

**Jangan diubah dulu.** [[../03-Decisions/2026-11-01 - Auto-Reconnect Live Stream dan Ambang Simpan Deteksi 70 Persen|Keputusan 70%]] diambil untuk menghentikan banjir hasil 51–63%. Periksa apakah hasil seperti itu orang yang benar atau salah, lalu kalibrasi lewat uji coba:

- Relawan dengan persetujuan tertulis, di area tertutup. Sebagian masuk daftar buronan tiruan, sebagian tidak.
- Foto pendaftaran seburuk foto DPO nyata. Rekam siang dan malam di kamera asli.
- Hitung per lintasan orang: berapa yang terlewat dan berapa alarm palsu.
- Untuk membuktikan target [[../01-Product/PRD-v2|PRD v2]] (alarm palsu di bawah 1%), perlu sekitar 300 lintasan orang di luar daftar tanpa satu pun alarm palsu; untuk di bawah 0,1% sekitar 3.000 [P].
- Sertakan variasi warna kulit, usia, kacamata, hijab, dan masker. InsightFace tidak menerbitkan akurasi untuk kelompok Asia Tenggara ([daftar model](https://github.com/deepinsight/insightface/blob/master/model_zoo/README.md)).

### Kapasitas satu PC: semua angka perkiraan

Gambar yang diproses per detik **per kamera** pada Ryzen 5 5500 [P, bukan pengukuran]:

| Kondisi | 10 kamera | 20 kamera | 30 kamera |
|---|---|---|---|
| Kode sekarang | 0,9–1,5 | 0,45–0,75 | 0,3–0,5 |
| Setelah optimasi | 2,8–4,3 | 1,4–2,1 | 0,9–1,4 |

Asumsinya 30% frame berisi satu wajah, detektor 320 piksel setelah optimasi, dan sekitar 3,5 dari 6 inti CPU tersedia untuk deteksi. Beban membongkar video belum diukur dan pada 30 kamera bisa menghabiskan jatah itu. Keramaian atau detektor 640 piksel juga menurunkan angka. Sebelum menjanjikan jumlah kamera, putar rekaman sebagai banyak kamera sekaligus dan ukur.

### Masalah keamanan dan privasi di kode

Diverifikasi dengan membaca kode, **bukan** menguji sistem berjalan.

1. **Siapa pun bisa mendaftar dan langsung aktif.** `GET /cctv-feeds` hanya meminta login dan mengirim data kamera utuh, termasuk `urlStream` yang bisa berisi kata sandi kamera. Tampilan live dan deteksi live juga hanya meminta login.
2. **Foto orang yang kemungkinan tak bersalah tersimpan tanpa jejak.** Foto frame penuh diunggah **sebelum** API dipanggil, untuk skor mulai 0,5. API membuang skor di bawah 0,7, sehingga foto tertinggal tanpa catatan database dan tanpa masa kedaluwarsa. Di mode Supabase, bucket-nya publik.
3. **MediaMTX terbuka.** `infra/mediamtx.yml` memberi pengguna anonim semua izin, termasuk API konfigurasi, dan `docker-compose.yml` membuka port 9997.

Tambahan yang terlihat saat laporan ini disusun: daftar Deteksi juga hanya meminta login dan ikut membawa data kamera serta tautan bukti; tautan bukti di mode lokal bisa dibuka tanpa login; dan tidak ditemukan proses yang menghapus berkas setelah masa retensi 90 hari.

Arah perbaikan: jangan kirim `urlStream` ke selain Admin (tetap sejalan dengan [[../03-Decisions/2026-10-30 - Monitoring CCTV Read-Only di Mobile|monitoring mobile read-only]]), unggah foto hanya setelah API menerima, pakai bucket privat dengan tautan berbatas waktu, dan kunci MediaMTX.

### Hukum: bukan nasihat hukum, minta pengacara mengonfirmasi

- Data biometrik adalah data pribadi spesifik. Pasal 17 UU 27/2022 melarang kamera di tempat umum dipakai **mengidentifikasi orang**, kecuali untuk pencegahan tindak pidana dan penegakan hukum sesuai peraturan ([teks UU](https://pasal.id/akn/id/act/uu/2022/27)).
- Penilaian dampak pelindungan data (DPIA) wajib untuk pemrosesan berisiko tinggi ([Pasal 34](https://pasal.id/peraturan/uu/uu-no-27-tahun-2022/pasal-34)), termasuk sebelum uji coba.
- **PP 33/2026 berlaku 16 Januari 2027** dan mengatur antara lain papan pemberitahuan, DPIA, dan masa retensi. Rinciannya dari sumber sekunder, teks resmi belum dibaca ([KRES](https://www.kres.id/pp-33-2026-aturan-pelaksana-uu-pdp), [Hukumonline](https://www.hukumonline.com/klinik/a/pemrosesan-data-visual-tidak-sah-ini-sanksinya-lt63368386819ef/)) [BV].
- Analisis kami: posisi paling aman adalah **polisi sebagai pengendali data** dan perusahaan sebagai pemroses, dengan perjanjian tertulis. Perusahaan swasta yang jalan sendiri berpijak lemah.
- [[../03-Decisions/2026-12-06 - Eksekusi PRD v3 Dual-Mode Lokal dan Cloud|Mode cloud]] bisa membawa data wajah ke luar negeri. Bila penggunanya instansi publik, aturan penyimpanan di Indonesia ([PP 71/2019](https://peraturan.go.id/files/LN185-PP71.pdf)) mengarah ke mode lokal [BV].

## Implikasi untuk Produk

- Posisikan produk sebagai **alat bantu petugas di titik sempit**, bukan pemindai jalan raya. [[../01-Product/PRD|PRD]] perlu syarat penempatan kamera (lebar pandang, tinggi, cahaya).
- Setiap alarm tetap harus diperiksa petugas.
- Perlu catatan keputusan baru untuk: lisensi model wajah; hak akun publik melihat CCTV (meninjau [[../03-Decisions/2026-10-30 - Registrasi Publik Masyarakat-Only, Akun Petugas Lewat Provisioning Operator|registrasi publik]]); penyimpanan bukti; ambang setelah kalibrasi; pemakaian RX 580; jadi tidaknya pembaca plat.
- Pertanyaan untuk calon mitra polisi: dasar hukumnya apa, kamera mana, dan apakah tersedia plat yang terkait DPO?
- **Belum diriset:** alat anti-spoofing (menolak foto yang disodorkan ke kamera). Syarat FR-20 belum aktif karena mesin deteksi tidak mengirim sinyalnya, sehingga API menganggap semua wajah asli [V].
