"""Uji sintetis: trik software untuk wajah sangat kecil (setara 2x jarak), tanpa model baru.

Jalankan dari services/detection-engine:
  FACE_DEVICE=cpu .venv/Scripts/python.exe scripts/uji_jarak_ganda.py <path t1.jpg>
Tidak menyentuh Qdrant, storage, atau API.

Trik yang diuji:
  1 frame        : satu frame, seperti sekarang
  rata-N         : rata-rata embedding dari N frame orang yang sama (butuh pelacak)
  tumpuk-N       : N potongan wajah yang sudah diluruskan dirata-rata jadi satu gambar, lalu di-embed
  galeri-setara  : foto daftar ikut diperkecil ke ukuran yang sama sebelum di-embed
"""
import os
import sys
import time

sys.path.insert(0, os.getcwd())

import cv2
import numpy as np
from insightface.utils import face_align

from app.core import face

SAMPLE = sys.argv[1]
W, H = 1920, 1080
N_FRAMES = 10
rng = np.random.default_rng(11)

src = cv2.imread(SAMPLE)
app = face.get_face_app()
det, rec = app.det_model, app.models["recognition"]

ref_faces = app.get(face._normalize_lighting(src))
ref_boxes = [f.bbox.copy() for f in ref_faces]
ref_embs = np.stack([f.normed_embedding for f in ref_faces])
median_w = float(np.median([b[2] - b[0] for b in ref_boxes]))
n_people = len(ref_boxes)


def degrade(img):
    lin = (img.astype(np.float32) / 255.0) ** 2.2
    lin = lin + rng.normal(0, 0.004, lin.shape).astype(np.float32)
    img = (np.clip(lin, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)
    return cv2.imdecode(cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 70])[1], cv2.IMREAD_COLOR)


def build_frame(face_w, shift=(0, 0)):
    """Frame 1080p dengan wajah selebar face_w. `shift` menggeser foto sumber beberapa piksel
    sebelum diperkecil, sehingga tiap frame jatuh di kisi piksel yang sedikit berbeda."""
    s = face_w / median_w
    shifted = np.roll(src, shift, axis=(1, 0))
    small = cv2.resize(shifted, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    sh, sw = small.shape[:2]
    frame = np.full((H, W, 3), 128, np.uint8)
    ox, oy = (W - sw) // 2, (H - sh) // 2
    frame[oy:oy + sh, ox:ox + sw] = small
    return degrade(frame), s, (ox + shift[0] * s, oy + shift[1] * s)


def faces_in(frame, s, offset):
    """Per orang referensi: (potongan lurus 112x112, embedding) atau None bila tak terdeteksi."""
    boxes, kps = det.detect(face._normalize_lighting(frame), max_num=0, metric="default")
    out = [None] * n_people
    for i, rb in enumerate(ref_boxes):
        cx = (rb[0] + rb[2]) / 2 * s + offset[0]
        cy = (rb[1] + rb[3]) / 2 * s + offset[1]
        for box, kp in zip(boxes, kps):
            if box[0] <= cx <= box[2] and box[1] <= cy <= box[3]:
                region, origin = face._cut_face_region(frame, box[:4])
                aligned = face_align.norm_crop(face._normalize_lighting(region), landmark=kp - origin)
                out[i] = aligned
    return out


def embed(aligned):
    e = rec.get_feat(aligned).flatten()
    return e / np.linalg.norm(e)


def report(label, probe_embs, gallery):
    """probe_embs: list per orang (embedding atau None). Skor asli vs skor orang lain."""
    genuine, impostor, rank1 = [], [], 0
    for i, e in enumerate(probe_embs):
        if e is None:
            continue
        sims = gallery @ e
        genuine.append(sims[i])
        impostor.append(np.max(np.delete(sims, i)))
        rank1 += int(np.argmax(sims) == i)
    found = len(genuine)
    if not found:
        print(f"  {label:26s} tidak ada wajah terdeteksi")
        return
    g, im = np.array(genuine), np.array(impostor)
    print(f"  {label:26s} terdeteksi {found}/{n_people} | orang benar: rata2 {g.mean():.2f} min {g.min():.2f} | "
          f"orang lain tertinggi {im.max():.2f} | peringkat-1 benar {rank1}/{n_people} | "
          f">=0.5: {(g >= 0.5).sum()} | >=0.4: {(g >= 0.4).sum()} | >=0.3: {(g >= 0.3).sum()}")


def mean_embedding(embs):
    embs = [e for e in embs if e is not None]
    if not embs:
        return None
    m = np.mean(embs, axis=0)
    return m / np.linalg.norm(m)


face.DETECTION_MAX_DIM = 1920
print(f"{n_people} wajah, {N_FRAMES} frame per ukuran")

for det_size in ((640, 640), (1280, 1280)):
    det.input_size = det_size
    frame, _, _ = build_frame(24)
    t = time.perf_counter()
    for _ in range(5):
        det.detect(frame, max_num=0, metric="default")
    print(f"waktu deteksi {det_size[0]}px di CPU: {(time.perf_counter() - t) / 5 * 1000:.0f} ms per frame")

det.input_size = (1280, 1280)
for face_w in (40, 28, 24, 20, 16):
    print(f"\n=== wajah {face_w}px (Tapo C200: sekitar {5 * 40 / face_w:.1f} m) ===")
    per_frame = []  # [frame][orang] -> aligned crop / None
    for _ in range(N_FRAMES):
        shift = tuple(int(v) for v in rng.integers(0, int(median_w / face_w) + 1, 2))
        per_frame.append(faces_in(*build_frame(face_w, shift)))

    single = [embed(a) if a is not None else None for a in per_frame[0]]
    all_embs = [[embed(a) if a is not None else None for a in fr] for fr in per_frame]
    avg5 = [mean_embedding([all_embs[f][i] for f in range(5)]) for i in range(n_people)]
    avg10 = [mean_embedding([all_embs[f][i] for f in range(N_FRAMES)]) for i in range(n_people)]
    stacked = []
    for i in range(n_people):
        crops = [per_frame[f][i] for f in range(N_FRAMES) if per_frame[f][i] is not None]
        stacked.append(embed(np.mean(crops, axis=0).astype(np.uint8)) if crops else None)

    # Galeri setara: foto daftar diperkecil ke ukuran wajah yang sama, lalu lewat jalur yang sama.
    low_gallery_crops = faces_in(*build_frame(face_w))
    low_gallery = np.stack([embed(a) if a is not None else np.zeros(512, np.float32) for a in low_gallery_crops])

    report("1 frame", single, ref_embs)
    report("rata-5 frame", avg5, ref_embs)
    report("rata-10 frame", avg10, ref_embs)
    report("tumpuk-10 gambar", stacked, ref_embs)
    report("1 frame + galeri-setara", single, low_gallery)
    report("rata-10 + galeri-setara", avg10, low_gallery)
