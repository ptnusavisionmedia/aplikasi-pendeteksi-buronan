---
tags: [decision, detection, cctv]
date: 2026-12-09
status: accepted
---

# Batas Lebar Wajah CCTV Turun Lagi ke 32 Piksel

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** melanjutkan [[2026-12-09 - Batas Lebar Wajah CCTV Turun ke 48 Piksel]]; riset di [[2026-12-09 - Backlight, Jarak 10-20 Meter, dan Kotak Wajah Tertinggal]]

## Konteks

Setelah batas turun ke 48 px, orang yang berdiri di ambang pintu (sekitar 6 m dari Tapo C200, wajah kira-kira 30–35 px) tetap tidak diberi kotak. Pemilik proyek meminta jangkauan itu dicoba walau ketepatannya lebih rendah.

Rencana awalnya detektor 1280 ditambah batas 32 px. Pengukuran di RX 580 menunjukkan detektor 640 yang sekarang sudah menemukan wajah sekecil itu, jadi yang menahan hanya batas ukuran.

## Opsi yang Dipertimbangkan

1. Tetap 48 px — skor lebih bisa dipercaya, jangkauan sekitar 4 m.
2. 32 px dengan detektor 640 (tanpa biaya tambahan).
3. 32 px dengan detektor 1280 — tidak menambah apa pun pada 28–35 px, dan DirectML menolak mengganti ukuran masukan pada sesi yang sudah berjalan (perlu sesi model kedua).

## Keputusan

Opsi 2. `MIN_CCTV_FACE_WIDTH_PX = 32`. Foto pendaftaran dan unggahan tetap minimal 80 px. Detektor tetap 640.

Hasil uji di RX 580, model asli, foto contoh InsightFace diperkecil lalu ditempel di frame 1080p (foto yang sama dipakai sebagai pembanding, jadi skor lebih tinggi daripada kondisi nyata):

| Lebar wajah | Ditemukan | Skor rata-rata | Skor terendah | Waktu per frame |
|---|---|---|---|---|
| 48 px | 6/6 | 0,80 | 0,71 | 104 ms |
| 40 px | 6/6 | 0,77 | 0,70 | 107 ms |
| 35 px | 6/6 | 0,70 | 0,58 | 129 ms |
| 32 px | 6/6 | 0,62 | 0,44 | 96 ms |
| 28 px | 5/6 | 0,60 | 0,56 | 92 ms |
| 24 px | 4/6 | 0,34 | 0,08 | 78 ms |

## Konsekuensi

- Jangkauan Tapo C200 (1080p, 75°) naik dari sekitar 4 m ke sekitar 6 m.
- Kecocokan pada wajah 32–40 px hanya petunjuk lemah, bukan identifikasi. Dengan ambang cocok 0,7, sebagian wajah buronan asli di ukuran ini tidak akan lolos; dengan ambang simpan rendah (20% saat keputusan ini dibuat), deteksi salah yang tersimpan bertambah.
- Backlight dan wajah menunduk menurunkan skor lebih jauh; uji ini tidak mencakup keduanya.
- Belum diuji dengan orang sungguhan di jarak 6 m.
- Tidak ada beban tambahan per frame selain wajah kecil yang kini ikut dicocokkan.
