---
tags: [research, detection, false-positive, behavior, multimodal]
date: 2026-12-09
status: riset-belum-dikerjakan
---

# Menekan Salah Tangkap, Gerakan Mencurigakan, dan Sinyal Selain Wajah

- **Tanggal:** 2026-12-09
- **Sumber:** data produksi (dibaca saja), uji model di [[2026-12-09 - Backlight, Jarak 10-20 Meter, dan Kotak Wajah Tertinggal]], dan sumber luar di bagian akhir
- **Terkait:** [[2026-10-31 - Rencana Kecerdasan Buatan Tambahan (Kalibrasi Akurasi + Deteksi Anomali)]], [[../03-Decisions/2026-12-09 - Batas Lebar Wajah CCTV Turun Lagi ke 32 Piksel]]

## Pertanyaan

1. Bagaimana supaya sistem tidak memotret/menyimpan orang yang sama sekali tidak mirip buronan?
2. Bagaimana menambah deteksi gerakan mencurigakan?
3. Sinyal apa selain wajah (suhu, struktur 3D, lainnya) yang bisa menaikkan ketepatan dan penilaian kecurigaan?

## Temuan

### 0. Kecocokan 100% tidak ada

Tidak ada sistem pengenal wajah yang benar 100%. NIST mengukur dua kesalahan yang saling tarik: salah kenal (FPIR) dan terlewat (FNIR). Menaikkan ambang mengurangi salah kenal tetapi menambah yang terlewat. Yang bisa dilakukan: memilih titik kerja, menambah bukti sebelum menyimpan, dan tetap memakai tinjauan petugas.

### 1. Mengapa orang yang tidak mirip ikut tersimpan

Penyebab utamanya pengaturan, bukan model. Dibaca dari database produksi pada 2026-12-09:

| Hal | Nilai |
|---|---|
| Ambang lapor / ambang cocok di Pengaturan | 0,10 / 0,10 (bawaan 0,50 / 0,70) |
| Buronan terdaftar | 4 |
| Deteksi CCTV tersimpan dalam 24 jam | 5.015 |
| Di antaranya berskor ≥ 0,70 | 54 |
| Berskor di bawah 0,50 | 2.195 |

Skor dua orang berbeda pada model ini biasanya 0–0,3 (uji kami: rata-rata 0,11 pada wajah besar, naik sampai 0,29 pada wajah sangat kecil). Dengan ambang 0,10 hampir setiap wajah yang lewat tersimpan sebagai "cocok" dengan salah satu buronan. Semua 5.066 deteksi masih berstatus menunggu tinjauan; belum ada yang dikonfirmasi atau ditolak petugas, sehingga belum ada data untuk kalibrasi per kamera.

Urutan perbaikan, dari yang termurah:

1. **Kembalikan ambang cocok ke 0,60–0,70.** Tanpa kode. Dokumentasi pihak ketiga memakai jarak kosinus 0,35 (≈ kemiripan 0,65) sebagai titik awal untuk model ini; panduan InsightFace menyarankan ambang dipilih dari target salah kenal pada data sendiri.
2. **Ambang mengikuti ukuran wajah.** Wajah 32–48 px hanya dikotaki, tidak disimpan, atau baru disimpan pada skor yang lebih tinggi. Alasannya: skor orang asing naik pada wajah kecil, skor orang yang benar turun (0,62 di 32 px).
3. **Saringan mutu sebelum mencocokkan.** Sekarang hanya ukuran dan buram. Tambahan murah: arah wajah dari 5 titik wajah yang sudah ada (menoleh/menunduk jauh → jangan disimpan). Tambahan lebih baik: model penilai mutu wajah (CR-FIQA, SER-FIQ); skornya tidak sebanding antar metode, jadi ambangnya harus diukur sendiri.
4. **Keputusan per orang, bukan per frame.** Sekarang 2 frame berturut-turut. Diganti: ikuti satu wajah beberapa detik, rata-ratakan ciri wajahnya, simpan hanya bila N dari M frame di atas ambang. Uji kami: rata-rata beberapa frame menaikkan skor orang yang benar 0,03–0,08.
5. **Foto pendaftaran lebih banyak per buronan** (depan, kiri, kanan, agak menunduk seperti sudut CCTV). Ini yang paling menaikkan skor orang yang benar, sehingga ambang bisa dipasang tinggi tanpa banyak yang terlewat.
6. **Pembanding orang asing (cohort).** Simpan beberapa ratus wajah bukan buronan; bila wajah di kamera lebih mirip orang asing itu daripada buronan, tolak. Berguna terutama karena daftar buronan kecil. Belum diuji di sini.
7. **Tinjauan petugas dipakai.** Saran kalibrasi per kamera sudah ada tetapi butuh keputusan Konfirmasi/Tolak; saat ini nol.

### 2. Gerakan mencurigakan

Yang sudah ada: tanda "berlama-lama" 60 detik, dihitung dari kotak wajah.

| Tingkat | Isi | Kematangan | Beban |
|---|---|---|---|
| A. Aturan di atas pelacak orang | Deteksi badan + pelacak, lalu aturan: berlama-lama (tanpa perlu wajah terlihat), masuk zona/garis terlarang, hadir di luar jam, berlari, mondar-mandir, kembali berulang kali, **badan terlihat lama tetapi wajah tidak pernah terdeteksi** (helm, masker, sengaja membelakangi) | Matang, dipakai produk CCTV umum | Satu model tambahan per frame; belum diukur di RX 580 |
| B. Aturan di atas kerangka tubuh (pose) | Jatuh, berkelahi, memanjat, mengendap | Bisa jalan, salah alarm nyata | Lebih berat dari A |
| C. Model anomali yang belajar sendiri | "Perilaku tidak biasa" tanpa aturan | Tingkat riset | Berat |

Catatan dari sumber:
- Model anomali berbasis pose memakai ambang tetap yang tidak pindah dengan baik antar lokasi; kegiatan langka tetapi wajar (berhenti mengikat sepatu, memakai ponsel) sering jadi salah alarm. Studi pencurian toko mencatat salah alarm pada orang yang hanya memakai ponsel, bahkan pada model terbaiknya.
- Survei menyebut "berlama-lama" hampir tidak punya dataset khusus; aturan sederhana lebih bisa diandalkan daripada model.
- Angka salah alarm dari pemasangan nyata tidak ditemukan; harus diukur sendiri per kamera.
- Lisensi: model Ultralytics YOLO berlisensi AGPL-3.0 (pemakaian tertutup butuh lisensi berbayar). Alternatif berlisensi longgar (RF-DETR Apache 2.0 menurut Roboflow; YOLOX, RTMPose, ByteTrack) **belum saya verifikasi lisensinya**.

Rekomendasi: tingkat A saja dulu, tetap sebagai tanda informasi (tidak menaikkan skor kecocokan, tidak memicu eskalasi), sesuai keputusan 2026-11-01.

### 3. Sinyal selain wajah

| Sinyal | Menaikkan ketepatan identitas? | Penilaian |
|---|---|---|
| **Suhu / kamera termal** | Tidak. Mencocokkan wajah termal dengan foto biasa lebih sulit daripada wajah biasa; kamera termal beresolusi rendah dan mahal. Suhu tubuh tidak berkaitan dengan status buronan | Tidak disarankan. Hanya berguna untuk "ada orang" di gelap total |
| **Struktur 3D wajah** | Hanya dengan sensor kedalaman, yang jangkauannya sekitar 0,1–3 m dan terlalu mahal untuk pengawasan luas. Membangun 3D dari satu gambar CCTV tidak menambah informasi baru (penalaran saya, sumbernya tidak ketemu) | Tidak disarankan. Pengganti praktis: foto pendaftaran banyak sudut (butir 1.5) |
| **Cara berjalan (gait)** | Bisa dari jauh tanpa wajah, tetapi terbaik di data dunia nyata baru sekitar 78–80% (peringkat 1, GREW/Gait3D) dan butuh rekaman berjalan si buronan | Belum layak |
| **Ciri badan/pakaian (re-ID)** | Tidak untuk identitas, tetapi bisa **meneruskan** identitas: setelah wajah cocok dari dekat, orang yang sama tetap diikuti saat menjauh atau membelakangi. Berlaku selama pakaian sama | Layak, menumpang pelacak orang tingkat A |
| **Umur/jenis kelamin** | Sebagai veto: bila berlawanan jauh dengan data buronan, turunkan atau tolak. Modelnya sudah ada di paket buffalo_l (sekarang dimatikan) | Layak sebagai veto lemah; ada risiko bias |
| **Liveness** | Sudah ada untuk foto unggahan | — |

### 4. Temuan samping: lisensi model wajah

Satu sumber menyebut paket model InsightFace (termasuk buffalo_l yang dipakai sistem ini) dirilis hanya untuk riset non-komersial, walau pustaka Python-nya MIT. Ini perlu dipastikan sebelum pemakaian resmi/komersial.

## Implikasi untuk Produk

Urutan yang disarankan:

1. Naikkan ambang di Pengaturan (keputusan pemilik; tanpa kode).
2. Aturan simpan yang sadar ukuran dan mutu wajah + keputusan per orang (butir 1.2–1.4).
3. Foto pendaftaran banyak sudut (butir 1.5).
4. Pelacak orang + aturan tingkat A, termasuk "wajah tidak terlihat", sebagai tanda informasi; ukur dulu bebannya di GPU.
5. Re-ID untuk meneruskan identitas; veto umur/jenis kelamin.

Tidak dikerjakan: kamera termal, 3D, gait, model anomali yang belajar sendiri.

Hal yang belum diukur: salah kenal pada orang asing sungguhan di kamera ini per ambang (butuh tinjauan petugas atau rekaman berlabel), beban model deteksi badan di RX 580, dan manfaat cohort.

## Sumber

- [NIST FRTE 1:N Identification](https://pages.nist.gov/frvt/html/frvt1N.html)
- [InsightFace — memilih dan mengevaluasi model](https://insightface.ai/guides/choose-face-recognition-model-and-evaluate)
- [LocalAI — Face Recognition (ambang buffalo_l, catatan lisensi)](https://localai.io/features/face-recognition/index.html)
- [CR-FIQA (CVPR 2023)](https://openaccess.thecvf.com/content/CVPR2023/papers/Boutros_CR-FIQA_Face_Image_Quality_Assessment_by_Learning_Sample_Relative_Classifiability_CVPR_2023_paper.pdf)
- [SER-FIQ](https://arxiv.org/pdf/2003.09373)
- [Beyond the Visible: survei pengenalan wajah lintas spektrum](https://arxiv.org/html/2201.04435v4)
- [VTF900: dataset wajah visible–thermal](https://arxiv.org/pdf/2610.24832)
- [TrackletGait](https://arxiv.org/abs/2508.02143v1)
- [OpenGait](https://arxiv.org/html/2405.09138v2)
- [A Survey of Single-Scene Video Anomaly Detection](https://arxiv.org/pdf/2004.05993)
- [Studi deteksi pencurian toko berbasis pose (PoseLift)](https://www.alphaxiv.org/overview/2501.06591)
- [ALFred: active learning untuk anomali berbasis pose](https://arxiv.org/html/2508.09058v1)
- [Sensor kedalaman untuk wajah (Sensors 2021)](https://cris.unibo.it/retrieve/7bc845c5-3fdd-4915-a064-f9e892abce82/sensors-21-00944-v2.pdf)
- [Lisensi Ultralytics YOLO](https://www.ultralytics.com/licensing)
