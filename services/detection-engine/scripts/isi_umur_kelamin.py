"""Mengisi perkiraan umur/jenis kelamin untuk foto buronan yang didaftarkan sebelum perkiraan itu
dicatat. Hanya menambah dua nilai di samping vektor wajah di Qdrant; vektornya tidak diubah.

Daftar foto diambil dari database lewat apps/api (mesin deteksi tidak punya akses database):

    [{"pointId": "<FotoBuronan.qdrantPointId>", "url": "<FotoBuronan.urlFoto>"}, ...]

Jalankan dari services/detection-engine:

    .venv\\Scripts\\python.exe scripts\\isi_umur_kelamin.py <berkas-daftar.json>
"""

import json
import os
import sys

sys.path.insert(0, os.getcwd())

import httpx

from app.core.face import LowQualityFaceError, NoFaceDetectedError, extract_embedding
from app.services.qdrant_client import set_demographics


def main(list_path: str) -> None:
    with open(list_path, encoding="utf-8") as handle:
        photos = json.load(handle)

    filled = 0
    for number, photo in enumerate(photos, start=1):
        try:
            response = httpx.get(photo["url"], timeout=20.0)
            response.raise_for_status()
            face = extract_embedding(response.content)
        except (httpx.HTTPError, NoFaceDetectedError, LowQualityFaceError) as error:
            print(f"foto {number}: dilewati ({type(error).__name__})")
            continue
        if face.male_prob is None or face.age is None:
            print(f"foto {number}: model umur/jenis kelamin tidak termuat")
            continue
        set_demographics(photo["pointId"], face.male_prob, face.age)
        filled += 1
        sex = "laki-laki" if face.male_prob >= 0.5 else "perempuan"
        print(f"foto {number}: {sex} (keyakinan {max(face.male_prob, 1 - face.male_prob):.2f}), umur ~{face.age}")

    print(f"terisi {filled} dari {len(photos)} foto")


if __name__ == "__main__":
    main(sys.argv[1])
