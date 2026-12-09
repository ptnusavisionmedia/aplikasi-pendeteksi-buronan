# Model untuk mesin deteksi

Berkas model tidak disimpan di git (lihat `.gitignore`).

| Berkas | Sumber | Ukuran | SHA-256 | Lisensi |
|---|---|---|---|---|
| `yolox_s.onnx` | https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx | 35.858.002 byte | `c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063` | Apache 2.0 |

Dipakai `app/core/person.py` untuk menemukan badan orang. Bila berkasnya tidak ada, mesin deteksi tetap jalan; hanya fitur "diikuti" yang mati.
