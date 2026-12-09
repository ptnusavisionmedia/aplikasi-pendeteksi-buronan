---
tags: [decision, detection, false-positive]
date: 2026-12-09
status: accepted
---

# Perkiraan Umur dan Jenis Kelamin sebagai Pemeriksaan Silang

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** riset [[2026-12-09 - Menekan Salah Tangkap, Gerakan Mencurigakan, dan Sinyal Selain Wajah]]; ambang di [[2026-12-09 - Tiga Tingkat Kecocokan dan Foto Disimpan Mulai 55 Persen]]

## Konteks

Pemilik proyek meminta umur/jenis kelamin dipasang di mesin deteksi untuk menekan salah tangkap. Tabel `Buronan` tidak punya kolom jenis kelamin atau tanggal lahir, dan skema database produksi tidak diubah.

## Opsi yang Dipertimbangkan

1. Menambah kolom jenis kelamin/tanggal lahir di `Buronan` dan membandingkannya dengan tebakan model — butuh migrasi produksi dan pengisian data manual.
2. Membandingkan tebakan model pada wajah CCTV dengan tebakan model yang sama pada foto pendaftaran, disimpan di samping vektor wajah di Qdrant.
3. Menolak langsung kecocokan yang berlawanan.

## Keputusan

Opsi 2, dan tidak menolak langsung (bukan opsi 3): kecocokan yang berlawanan baru disimpan bila skornya 0,10 di atas ambang simpan.

- Model: `genderage.onnx` dari paket buffalo_l yang sudah terpasang (tidak ada unduhan baru).
- "Berlawanan" berarti: kedua tebakan yakin ≥ 0,9 pada jenis kelamin yang berbeda, **atau** umur terpaut ≥ 20 tahun (umur hanya dipakai bila wajah ≥ 48 px).
- Mesin deteksi mengirim `demographicMismatch`; `apps/api` yang menaikkan skor yang dibutuhkan (`requiredConfidence`), karena hanya API yang memegang ambang simpan.
- Foto yang didaftarkan sebelum ini diisi lewat `scripts/isi_umur_kelamin.py` (8 foto, semua terisi pada 2026-12-09).

Hasil uji di RX 580, foto contoh InsightFace (6 wajah) dibandingkan dengan tebakan pada ukuran aslinya:

| Lebar wajah | Jenis kelamin sama | Selisih umur rata-rata | Selisih umur terbesar |
|---|---|---|---|
| 80 px | 6/6 | 1,5 th | 5 th |
| 48 px | 6/6 | 3,0 th | 5 th |
| 40 px | 6/6 | 4,1 th | 6 th |
| 32 px | 6/6 | 8,3 th | 16 th |

Beban: 1,3 ms per wajah.

## Konsekuensi

- Ini tebakan model, bukan fakta tentang orangnya. Dua dari delapan foto pendaftaran mendapat keyakinan jenis kelamin di bawah 0,9, jadi untuk foto itu pemeriksaan jenis kelamin tidak pernah berlaku.
- Uji hanya 6 wajah dan tidak mengukur ketepatan terhadap umur/jenis kelamin sebenarnya; model semacam ini diketahui lebih sering salah pada sebagian kelompok orang, wajah tertutup, dan sudut ekstrem.
- Buronan yang fotonya lama (umur berubah) atau menyamar bisa terkena kenaikan 0,10; karena itu tidak ada penolakan langsung.
- Perkiraan tidak ditampilkan di layar dan tidak disimpan di database.
- Belum diuji dengan orang sungguhan di kamera.
