---
tags: [decision, detection, gpu]
date: 2026-12-09
status: accepted
---

# Batas Wajah per Frame di GPU Naik ke 40

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** mengubah angka di [[2026-12-08 - Batas Wajah per Frame Mengikuti Perangkat]]; berkaitan dengan [[2026-12-09 - Batas Lebar Wajah CCTV Turun ke 48 Piksel]]

## Konteks

Pemilik proyek meminta batas 20 wajah per frame dinaikkan menjadi 40 karena komputer server memakai GPU (Radeon RX 580, DirectML). Sejak batas lebar wajah turun ke 48 px, lebih banyak wajah kecil di latar yang lolos saringan ukuran, sehingga batas 20 lebih cepat tercapai di keramaian.

## Opsi yang Dipertimbangkan

1. Tetap 20 — frame ramai tetap sekitar 0,3 detik, tetapi wajah ke-21 dan seterusnya tidak pernah diperiksa.
2. 40 di GPU, CPU tetap 5.

## Keputusan

Opsi 2. `MAX_FACES_GPU = 40` di `services/detection-engine/app/core/face.py`; `MAX_FACES_CPU` tetap 5.

Hasil uji di RX 580 dengan model asli (foto contoh InsightFace disusun menjadi frame 1080p, lebar wajah median 50 px, batas ukuran diturunkan ke 30 px hanya di skrip uji; GPU saat itu juga sedang melayani dua kamera langsung):

| Batas | Wajah dicocokkan | Median per frame | Terlama |
|---|---|---|---|
| 20 | 20 | 287 ms | 502 ms |
| 40 | 36 (semua yang ada di frame) | 559 ms | 704 ms |

Frame uji hanya memuat 36 wajah, jadi angka untuk tepat 40 wajah belum diukur; dari selisih di atas kira-kira 15–17 ms per wajah tambahan.

## Konsekuensi

- Frame dengan 40 wajah memakan sekitar 0,6 detik, dua kali frame 20 wajah. Selama keramaian, kotak wajah diperbarui lebih jarang.
- Tiap wajah menambah satu pencarian ke Qdrant Cloud; 40 pencarian per frame belum diukur bebannya (waktu di tabel belum termasuk pencarian).
- Makin banyak wajah diperiksa, makin besar peluang salah mengenali bila ambang simpan rendah (saat keputusan ini dibuat, ambang di Pengaturan 20%).
- Frame dengan sedikit wajah tidak terpengaruh.
