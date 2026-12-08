---
tags: [decision, detection, cctv]
date: 2026-12-08
status: accepted
---

# Pencocokan Wajah dari Frame Asli dan Satu Suara per Buronan

- **Tanggal:** 2026-12-08
- **Status:** accepted
- **Konteks terkait:** [[../04-Research/2026-12-08 - Alat Open Source Pendukung Deteksi CCTV|Riset alat open source pendukung deteksi CCTV]] (bagian "Perbaikan gratis di kode"), melanjutkan [[2026-11-01 - Unifikasi Ambang Deteksi, Optimasi Streaming, dan Fitur AI Advisory]]

## Konteks

Frame CCTV diperkecil ke 960 piksel, lalu dipakai untuk deteksi **dan** pengenalan. Batas lebar wajah 80 piksel juga diukur pada salinan itu, sehingga di kamera 1080p wajah harus selebar 160 piksel pada gambar asli. Selain itu, dua wajah dalam satu frame yang sama-sama mirip satu buronan terhitung dua suara dan langsung memenuhi syarat lapor.

## Opsi yang Dipertimbangkan

1. Menaikkan batas pengecilan (mis. 1920) — sederhana, tetapi semua frame jadi lebih berat, termasuk yang kosong.
2. Deteksi tetap pada salinan 960, lalu potong wajah dari frame asli untuk pengenalan — hanya frame berisi wajah yang membayar biaya tambahan.

Untuk normalisasi cahaya pada gambar asli: seluruh frame (diukur 18 ms di 1080p, 65 ms di 4K) atau hanya area sekitar wajah (jauh lebih murah).

## Keputusan

Opsi 2, dengan normalisasi cahaya hanya pada area wajah.

- Batas 80 piksel diukur pada gambar asli kamera.
- Wajah disaring (ukuran, lalu buram) sebelum dihitung embedding-nya; maksimal 5 per frame.
- Cek buram dilakukan per wajah, bukan seluruh frame. Ambang 25 sengaja longgar; dikalibrasi hanya pada 5 wajah contoh.
- Hanya model deteksi dan pengenalan `buffalo_l` yang dimuat.
- Frame dikirim langsung ke model, tanpa diubah ke JPEG lebih dulu.
- Satu buronan paling banyak satu suara per frame (diambil wajah dengan skor tertinggi).

Tidak dikerjakan: cek gerak (MOG2), karena berisiko melewatkan orang yang diam dan perlu rekaman nyata untuk disetel; pengaturan resolusi/fps di kamera (bukan perubahan kode); masukan detektor 320 piksel (mengurangi jangkauan).

## Hasil uji dengan model asli

6 orang dari gambar contoh InsightFace, ditempel pada frame tiruan 1080p dan 4K. Foto daftar dan frame uji berasal dari foto yang sama, jadi skor kemiripannya **jauh lebih tinggi daripada di CCTV nyata**. Uji ini membuktikan jalurnya bekerja, bukan akurasi lapangan.

| Lebar wajah di gambar asli | Lama 1080p | Baru 1080p | Lama 4K | Baru 4K |
|---|---|---|---|---|
| 60 px | 0/6 | 0/6 | 0/6 | 0/6 |
| 85–130 px | 0/6 | 6/6 | 0/6 | 6/6 |
| 170–220 px | 6/6 | 6/6 | 0/6 | 6/6 |
| 320 px | 6/6 | 6/6 | 3/6 | 6/6 |

Skor orang lain tertinggi 0,19 (hanya di antara 6 orang itu).

Waktu per frame di Ryzen 5 5500 (median 9 kali, PC sedang dipakai hal lain): satu wajah 1080p 249 → 159 ms; satu wajah 4K 242 → 160 ms; frame ramai 791 ms (0 wajah dicocokkan) → 349 ms (5 wajah).

## Konsekuensi

- Wajah yang lebih jauh sekarang ikut dicocokkan. Beban CPU di tempat ramai bisa naik, dan kandidat yang dinilai bertambah. Ambang kecocokan tidak diubah.
- Foto buronan yang sudah terdaftar tetap berlaku (model pengenal sama).
- Perlu divalidasi dengan rekaman kamera asli sebelum dianggap terbukti di lapangan.
- Sekitar 160 ms per frame berarti kira-kira 6 frame per detik untuk **semua** kamera (hitungan kasar dari pengukuran satu per satu). Perkiraan kapasitas di catatan riset kemungkinan terlalu optimis; ukur dengan banyak kamera sekaligus.
- Masih terbuka: hitungan suara tidak direset oleh frame tanpa wajah, jadi "2 frame berurutan" belum benar-benar berurutan.
