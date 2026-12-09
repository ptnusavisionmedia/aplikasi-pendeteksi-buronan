---
tags: [decision, detection, cctv, live-view]
date: 2026-12-09
status: accepted
---

# Kotak Wajah Mengikuti Orang yang Bergerak

- **Tanggal:** 2026-12-09
- **Status:** accepted
- **Konteks terkait:** [[../04-Research/2026-12-09 - Backlight, Jarak 10-20 Meter, dan Kotak Wajah Tertinggal|Riset kotak wajah tertinggal]] (bagian 3)

## Konteks

Di Mode Fokus (web dan mobile) kotak wajah sering tertinggal di posisi lama saat orangnya bergerak. Uji langsung 2026-12-09: dua tangkapan layar HP berjarak 3 detik menunjukkan kotak di tempat yang sama padahal orangnya sudah menoleh, dan permintaan kotak ke API butuh 0,6–1,4 detik.

Penyebab yang ditemukan di kode:

1. `GET /cctv-feeds/:id/live-detection` menanyakan database (Supabase lewat pooler) pada setiap permintaan, padahal dipanggil sekitar sekali per detik per pemutar.
2. Worker deteksi menunggu penyimpanan kecocokan selesai (tanya API, unggah foto resolusi penuh, kirim webhook) sebelum mengambil frame berikutnya. Selama ada wajah di atas ambang simpan, ketiga worker sibuk menyimpan dan kotak berhenti diperbarui beberapa detik. Makin rendah ambang simpan di Pengaturan, makin sering ini terjadi.
3. Wajah yang buram karena gerak tidak dikirim sama sekali, sehingga kotak lama dibiarkan di tempatnya.
4. Klien menganggap kotak masih berlaku sampai umur 8 detik, dan jawaban yang datang terlambat bisa menimpa jawaban yang lebih baru.

## Opsi yang Dipertimbangkan

1. Hanya mempercepat polling di Pengaturan — tidak menyentuh penyebab 1–3.
2. Mengganti polling dengan WebSocket/SSE — perubahan besar di tiga aplikasi; penyebab 2 dan 3 tetap ada.
3. Memperbaiki keempat penyebab di tempatnya, protokol tetap sama.

## Keputusan

Opsi 3.

- **API:** keberadaan feed diingat 60 detik di memori (`feedExists` di `apps/api/src/routes/cctv.ts`); dihapus dari ingatan saat feed dihapus.
- **Mesin deteksi, penyimpanan:** kecocokan disimpan oleh tugas latar belakang (`_report_matches`), worker langsung kembali ke kamera. Satu pasangan (kamera, buronan) hanya punya satu penyimpanan berjalan; penampakan berikutnya dilewati sampai yang itu selesai. Bila API atau storage mati, kegagalan dicatat di log dan orang itu dilaporkan lagi dari frame berikutnya.
- **Mesin deteksi, wajah buram:** `extract_embeddings` tetap mengembalikan kotak wajah buram dengan `embedding=None`. Wajah itu tidak dicocokkan ke database dan tidak dihitung sebagai suara; kotaknya meminjam skor kotak terdekat sebelumnya (jarak pusat ≤ 0,15 lebar frame) selama skor itu berumur paling lama 3 detik, setelah itu tampil 0%.
- **Web dan mobile:** kotak berumur lebih dari 3 detik disembunyikan (sebelumnya 8), dan jawaban polling yang terlambat diabaikan.

Ambang kecocokan, aturan dua suara, dan isi yang disimpan ke database tidak diubah.

## Konsekuensi

- Skor pada kotak wajah buram adalah skor pinjaman dari frame tajam terakhir, bukan hasil pencocokan frame itu.
- Jumlah kecocokan tersimpan untuk orang yang sama sedikit berkurang, karena tiga worker tidak lagi bisa menyimpan orang yang sama bersamaan. Belum ada jeda (cooldown) setelah kecocokan diterima: selama orangnya terlihat, kecocokan baru tetap dibuat setiap kali penyimpanan sebelumnya selesai.
- Perubahan web baru berlaku setelah di-deploy ke Vercel, dan perubahan mobile setelah APK dibangun ulang.

## Hasil uji

- 30 tes unit mesin deteksi lulus; `tsc --noEmit` API dan web bersih; `flutter analyze` berkas yang diubah tanpa temuan baru.
- Langsung di server: waktu jawab `live-detection` dari browser turun dari 0,6–1,4 detik menjadi sekitar 5–25 ms.
- Belum diuji dengan orang bergerak di depan kamera: saat pengukuran tidak ada wajah di kedua kamera.
