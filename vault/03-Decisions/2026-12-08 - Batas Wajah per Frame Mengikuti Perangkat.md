---
tags: [decision, detection, gpu]
date: 2026-12-08
status: accepted
---

# Batas Wajah per Frame Mengikuti Perangkat

- **Tanggal:** 2026-12-08
- **Status:** accepted
- **Konteks terkait:** [[2026-12-08 - Model Wajah di GPU dengan Pilihan Otomatis ke CPU]]; mengganti batas 5 wajah di [[2026-10-31 - Perbaikan CCTV Multi-Wajah, Low-Light, dan UX Dashboard]]

## Konteks

Pemilik proyek bertanya apakah keramaian terdeteksi. Mesin hanya mencocokkan 5 wajah terbesar per frame, batas yang dibuat ketika model berjalan di CPU.

## Opsi yang Dipertimbangkan

1. Tetap 5 — murah, tetapi wajah keenam dan seterusnya tidak pernah diperiksa selama ada 5 yang lebih dekat.
2. 20 untuk semua perangkat — di CPU satu frame ramai bisa makan beberapa detik.
3. 20 di GPU, 5 di CPU.

## Keputusan

Opsi 3. Batas ukuran wajah 80 px **tidak** diubah.

Hasil uji di RX 580 dengan model asli (foto contoh disusun menjadi frame 1080p): 6 wajah dicocokkan semua dalam 190 ms; 24 wajah dicocokkan 20 dalam 357 ms (batas ukuran diturunkan ke 50 px hanya di skrip uji).

## Konsekuensi

- Frame ramai diproses lebih jarang di GPU, dan tiap wajah menambah satu pencarian ke Qdrant Cloud. Beban Qdrant saat 20 wajah belum diukur.
- Wajah di bawah 80 px tetap tidak dicocokkan, jadi untuk keramaian posisi kamera tetap yang paling menentukan.
- Makin banyak wajah diperiksa, makin besar peluang salah mengenali bila ambang rendah.
