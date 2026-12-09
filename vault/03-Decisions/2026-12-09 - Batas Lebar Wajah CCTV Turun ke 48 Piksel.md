---
tags: [decision, detection, cctv]
date: 2026-12-09
status: accepted
---

# Batas Lebar Wajah CCTV Turun ke 48 Piksel

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** [[../04-Research/2026-12-09 - Backlight, Jarak 10-20 Meter, dan Kotak Wajah Tertinggal|Riset jarak dan cahaya]]; mengubah batas 80 px yang dipertahankan di [[2026-12-08 - Pencocokan Wajah dari Frame Asli dan Satu Suara per Buronan]] dan [[2026-12-08 - Batas Wajah per Frame Mengikuti Perangkat]]

## Konteks

Pemilik proyek ingin jangkauan kamera lebih jauh dan menerima akurasi yang sedikit turun. Dengan batas 80 px, Tapo C200 hanya mencocokkan wajah sampai sekitar 2,5 m.

## Opsi yang Dipertimbangkan

1. Tetap 80 px — paling aman, jangkauan tidak berubah.
2. 48 px — skor uji masih 0,80 (80 px: 0,89).
3. 40 px — skor uji 0,77 dan satu dari enam wajah sudah jatuh di bawah ambang 0,7.

## Keputusan

Opsi 2, hanya untuk frame CCTV (`MIN_CCTV_FACE_WIDTH_PX = 48`). Foto pendaftaran dan foto unggahan tetap 80 px (`MIN_ENROLL_FACE_WIDTH_PX`), karena semua pencocokan dibandingkan dengannya.

Ambang kecocokan, jumlah suara, dan batas wajah per frame tidak diubah.

## Hasil uji

Model asli di RX 580 (DirectML), frame tiruan 1080p berisi 6 wajah. Foto daftar dan frame uji berasal dari foto yang sama, jadi skor lapangan akan lebih rendah.

| Lebar wajah median | Dicocokkan | Skor rata-rata | Waktu per frame |
|---|---|---|---|
| 80 px | 6/6 | 0,89 | 88 ms |
| 56 px | 6/6 | 0,84 | 82 ms |
| 48 px | 4/6 (dua wajah di bawah 48 px dilewati) | 0,80 | 70 ms |
| 40 px | 0/6 | – | 24 ms |

26 tes unit lulus.

## Konsekuensi

- Tapo C200: jangkauan naik dari sekitar 2,5 m ke sekitar 4 m.
- Lebih banyak wajah dicocokkan per frame. Tambahan bebannya jatuh ke GPU; di CPU batas 5 wajah per frame tetap berlaku.
- Wajah kecil memberi skor lebih rendah dan lebih mirip satu sama lain, jadi kecocokan di tingkat kuning bisa bertambah. Pantau angka salah kenal per kamera setelah perubahan ini.
- Belum divalidasi dengan rekaman kamera asli.
- Mesin deteksi harus dinyalakan ulang agar batas baru berlaku.
