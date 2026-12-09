---
tags: [decision, detection, reid, tracking]
date: 2026-12-09
status: accepted
---

# Mengikuti Badan Setelah Wajah Cocok (Re-ID Satu Kamera)

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** riset [[2026-12-09 - Menekan Salah Tangkap, Gerakan Mencurigakan, dan Sinyal Selain Wajah]]; [[2026-12-09 - Perkiraan Umur dan Jenis Kelamin sebagai Pemeriksaan Silang]]

## Konteks

Kecocokan wajah hilang begitu orangnya menoleh, membelakangi kamera, atau menjauh. Pemilik proyek meminta re-ID ciri badan dipasang di mesin deteksi, dan mengizinkan unduhan model deteksi orang.

## Opsi yang Dipertimbangkan

1. Model re-ID khusus (mis. OSNet) untuk mengenali orang lintas kamera — berkas ONNX yang ada hanya dari pihak ketiga, lisensi data latihnya tidak jelas.
2. Deteksi badan + pelacakan posisi dalam satu kamera, dengan warna pakaian sebagai penyambung saat orang sempat tertutup.
3. Tanpa model baru (mengikuti warna saja dari posisi wajah terakhir) — rapuh.

## Keputusan

Opsi 2.

- **Model:** YOLOX-s dari rilis resmi Megvii (Apache 2.0), 35,9 MB, di `services/detection-engine/models/yolox_s.onnx` (tidak masuk git; sumber dan SHA-256 di `models/README.md`). Berjalan di GPU yang sama lewat DirectML.
- **Kapan berjalan:** hanya bila ada wajah berskor ≥ ambang mirip di frame itu, atau masih ada orang yang sedang diikuti. Frame biasa tidak menjalankan deteksi badan.
- **Cara kerja** (`app/services/person_tracks.py`): kecocokan wajah ditempelkan ke kotak badan pemilik wajah itu; kotak badan diteruskan antar frame lewat tumpang-tindih posisi (IoU ≥ 0,3). Orang yang hilang lebih dari 2 detik hanya disambung lagi bila warna pakaiannya sangat mirip (≥ 0,8) dan jelas lebih mirip daripada calon lain; setelah 20 detik dilupakan.
- **Batas waktu:** kecocokan menempel paling lama 60 detik tanpa wajah yang menegaskannya lagi. Wajah tajam di badan yang sama dengan skor di bawah 0,20 langsung melepasnya.
- **Hanya tampilan:** orang yang diikuti digambar dengan kotak badan bergaris putus-putus berlabel "DIIKUTI". Ia tidak pernah disimpan, tidak dihitung dalam syarat dua frame, dan tidak memicu notifikasi; itu tetap hanya dari wajah.

Hasil uji di RX 580 dengan model asli (foto contoh InsightFace, 6 orang, satu dijadikan "cocok"):

| Keadaan | Hasil | Waktu per frame |
|---|---|---|
| Tidak ada yang mirip | deteksi badan tidak jalan | 112–122 ms |
| Satu wajah cocok, wajah terlihat | 6 kotak wajah | 148–175 ms |
| Semua wajah ditutup | 1 kotak "diikuti", pada orang yang benar | 55 ms |
| Ditutup dan digeser | kotak ikut bergeser | 50 ms |

Deteksi badan sendiri: 31–36 ms per frame; 6 dari 6 orang ditemukan di foto contoh.

## Konsekuensi

- Hanya dalam satu kamera. Orang yang pindah ke kamera lain tidak dikenali dari badannya.
- Warna pakaian adalah bukti lemah: di foto contoh, orang berbeda saling mirip 0,55–0,79 dan orang yang sama 0,81. Karena itu ia hanya dipakai untuk menyambung, dengan syarat ketat; salah sambung ke orang berpakaian serupa tetap mungkin.
- Bila dua orang berpapasan rapat, kotak bisa tertukar; batas 60 detik dan pelepasan oleh wajah membatasi akibatnya.
- Uji memakai foto diam yang wajahnya ditutup, bukan orang sungguhan yang berbalik di depan kamera.
- Tambahan beban GPU sekitar 35–50 ms per frame selama ada yang diikuti.
- Bila berkas model tidak ada (komputer baru), mesin deteksi tetap jalan dan hanya fitur ini yang mati; ada peringatan di log.
