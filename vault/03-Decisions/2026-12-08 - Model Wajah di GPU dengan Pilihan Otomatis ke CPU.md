---
tags: [decision, detection, gpu]
date: 2026-12-08
status: accepted
---

# Model Wajah di GPU dengan Pilihan Otomatis ke CPU

- **Tanggal:** 2026-12-08
- **Status:** accepted
- **Konteks terkait:** [[../04-Research/2026-12-08 - Alat Open Source Pendukung Deteksi CCTV|Riset alat open source]] (bagian "Kartu grafis"), [[2026-12-08 - Pencocokan Wajah dari Frame Asli dan Satu Suara per Buronan]]

## Konteks

Mesin deteksi selalu memakai CPU, padahal komputer yang menjalankannya punya AMD Radeon RX 580 8 GB. Pemilik proyek meminta GPU dipakai bila mumpuni, dan CPU bila tidak.

## Opsi yang Dipertimbangkan

1. **CUDA (`onnxruntime-gpu`)** — hanya untuk NVIDIA, tidak berlaku untuk kartu AMD ini.
2. **DirectML (`onnxruntime-directml`)** — semua GPU DirectX 12 di Windows (AMD, Intel, NVIDIA), tanpa memasang toolkit tambahan.
3. Menentukan "GPU mumpuni" dari nama atau memori kartu — perlu daftar yang cepat usang.
4. Menentukannya dengan mengukur kecepatan saat mesin menyala.

## Keputusan

Opsi 2 dan 4.

- Windows memasang `onnxruntime-directml` (CPU tetap tersedia di paket yang sama); sistem lain tetap `onnxruntime`. Kode juga memakai CUDA bila `onnxruntime-gpu` dipasang.
- Saat menyala, model dimuat di GPU dan CPU, diukur, lalu yang lebih cepat dipakai. GPU yang tidak ada, gagal disiapkan, atau lebih lambat berarti CPU.
- `FACE_DEVICE=auto|cpu|gpu` untuk memaksa; `FACE_GPU_DEVICE_ID` bila ada lebih dari satu GPU.
- Pada DirectML, model dijalankan satu per satu (satu kunci), karena DirectML tidak mengizinkan satu sesi dipakai beberapa thread sekaligus.
- Perangkat yang dipakai tampil di log mesin dan di `GET /internal/health` (`faceDevice`).

## Hasil uji

AMD Radeon RX 580 2048SP dan Ryzen 5 5500. **Blender sedang memakai hampir semua inti CPU saat diukur**, jadi angka CPU jauh lebih buruk daripada saat komputer kosong (catatan keputusan sebelumnya: sekitar 160 ms per frame satu wajah di CPU jenis yang sama).

| Pengukuran | CPU | GPU |
|---|---|---|
| Deteksi (640 px) | 458 ms | 60 ms |
| Pengenalan per wajah | 866 ms | 16 ms |
| Frame 1080p berisi 5 wajah (kode asli) | 4243 ms | 174 ms |

- Vektor wajah GPU dan CPU sama (kemiripan 0,999999 atau lebih), jadi foto yang sudah terdaftar tidak perlu didaftarkan ulang dan ambang tidak berubah.
- 70 permintaan serentak dari 8 thread: tanpa galat.

## Konsekuensi

- GPU mempercepat pemrosesan, **tidak** mengubah akurasi.
- Memuat dan membandingkan butuh waktu: 30 detik pada uji skrip, dan beberapa menit saat mesin benar-benar dinyalakan ketika Blender sedang bekerja.
- Pilihan dibuat sekali saat menyala. Kalau driver GPU bermasalah di tengah jalan, nyalakan ulang mesin atau set `FACE_DEVICE=cpu`.
- Venv lama harus `pip uninstall -y onnxruntime` sebelum `pip install -r requirements.txt`.
- Belum diukur: banyak kamera sekaligus, dan GPU lain selain RX 580.
