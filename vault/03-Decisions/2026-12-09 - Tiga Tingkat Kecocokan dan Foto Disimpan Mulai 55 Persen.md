---
tags: [decision, detection, threshold, ui]
date: 2026-12-09
status: accepted
---

# Tiga Tingkat Kecocokan dan Foto Disimpan Mulai 55%

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** riset [[2026-12-09 - Menekan Salah Tangkap, Gerakan Mencurigakan, dan Sinyal Selain Wajah]]; mengubah arti tingkatan di [[2026-11-01 - Unifikasi Ambang Deteksi, Optimasi Streaming, dan Fitur AI Advisory]]

## Konteks

Ambang di Pengaturan tersetel 0,10 / 0,10, sehingga dalam 24 jam tersimpan 5.015 deteksi untuk 4 buronan, 2.195 di antaranya berskor di bawah 0,50. Pemilik proyek menetapkan tiga tingkat dan meminta foto tidak diambil tepat di 0,50.

## Opsi yang Dipertimbangkan

1. Menambah kolom pengaturan ketiga di database — butuh migrasi skema pada database produksi.
2. Memakai dua pengaturan yang ada untuk garis "mirip" (0,50) dan "simpan foto" (0,55), dan batas hijau/kuning 0,20 sebagai tetapan di kode web dan mobile.

## Keputusan

Opsi 2.

| Skor | Tingkat | Warna | Disimpan? |
|---|---|---|---|
| 0 – 0,20 | Aman | hijau | tidak |
| 0,20 – 0,50 | Indikasi kemiripan | kuning | tidak |
| 0,50 – 1 | Mirip | merah | ya, mulai 0,55 |

- "Ambang mirip" = `detectionReportThreshold` = 0,50 (sebelumnya berlabel "ambang laporkan"). Mesin deteksi juga memakainya untuk syarat dua frame berturut-turut.
- "Ambang simpan foto" = `detectionMatchThreshold` = 0,55 (sebelumnya "ambang terkonfirmasi"; bawaan kode turun dari 0,70 ke 0,55).
- Batas hijau/kuning 0,20: `INDICATION_THRESHOLD` di `apps/web/src/lib/detection-tier.ts` dan `indicationThreshold` di `apps/mobile/lib/models/detected_face.dart`. Tidak bisa diubah dari Pengaturan.
- Nilai di database produksi diubah langsung ke 0,50 / 0,55 pada 2026-12-09 atas permintaan pemilik.

## Konsekuensi

- Wajah berskor 0,50–0,549 tampil merah "mirip" tetapi fotonya tidak disimpan.
- Simpanan salah turun tajam, tetapi 0,55 masih di bawah titik awal umum model ini (sekitar 0,65) dan di bawah bawaan lama 0,70; orang yang mirip sekilas masih bisa tersimpan, terutama pada wajah kecil (32–48 px).
- Kandidat untuk foto unggahan kini disebut mulai 0,50 (sebelumnya mengikuti 0,10).
- Tingkat kuning mulai 0,20 baru terlihat setelah web di-deploy dan APK baru dipasang; sebelum itu tampilan lama menunjukkan hijau < 50%, kuning 50–55%, merah ≥ 55%.
- 5.066 deteksi lama yang tersimpan dengan ambang 0,10 tidak dihapus.

## Pembaruan 2026-12-09 (sore): ambang simpan naik ke 0,65

Pemilik proyek meminta ambang dinaikkan bila masih longgar. Ambang simpan foto kini **0,65** (Pengaturan produksi dan bawaan kode), sama dengan titik awal umum model ini. Tingkat tampilan tidak berubah; wajah berskor 0,50–0,649 tampil merah "mirip" tanpa disimpan. Lihat juga [[2026-12-09 - Perkiraan Umur dan Jenis Kelamin sebagai Pemeriksaan Silang]].
