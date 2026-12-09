"""Uji sintetis: pengaruh backlight / overexposure dan ukuran wajah (jarak) pada pipeline CCTV asli.

Jalankan dari services/detection-engine:
  FACE_DEVICE=cpu .venv/Scripts/python.exe <file ini> <path t1.jpg>
Tidak menyentuh Qdrant, storage, atau API.
"""
import os
import sys

sys.path.insert(0, os.getcwd())

import cv2
import numpy as np

from app.core import face

SAMPLE = sys.argv[1]
W, H = 1920, 1080
rng = np.random.default_rng(7)
ORIGINAL_NORMALIZE = face._normalize_lighting

src = cv2.imread(SAMPLE)
app = face.get_face_app()
print("device:", face.current_device())

# Referensi ("foto terdaftar"): wajah pada foto asli, lewat jalur enrolment biasa.
ref_faces = app.get(ORIGINAL_NORMALIZE(src))
refs = [(f.bbox.copy(), f.normed_embedding.copy()) for f in ref_faces]
median_w = float(np.median([b[2] - b[0] for b, _ in refs]))
print(f"foto contoh {src.shape[1]}x{src.shape[0]}, {len(refs)} wajah, lebar median {median_w:.0f}px")


def exposure(img, k, noise=0.004):
    """Mengalikan cahaya di domain linear (seperti sensor), tambah derau, potong di putih."""
    lin = (img.astype(np.float32) / 255.0) ** 2.2
    lin = lin * k + rng.normal(0, noise, lin.shape).astype(np.float32)
    return (np.clip(lin, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)


def build_frame(target_face_w, k=1.0, background=128, jpeg_q=None):
    s = target_face_w / median_w
    scaled = cv2.resize(src, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    sh, sw = scaled.shape[:2]
    # potong tengah bila lebih besar dari frame
    cx0, cy0 = max(0, (sw - W) // 2), max(0, (sh - H) // 2)
    scaled = scaled[cy0:cy0 + H, cx0:cx0 + W]
    sh, sw = scaled.shape[:2]
    if k != 1.0:
        scaled = exposure(scaled, k)
    frame = np.full((H, W, 3), background, np.uint8)
    ox, oy = (W - sw) // 2, (H - sh) // 2
    frame[oy:oy + sh, ox:ox + sw] = scaled
    if jpeg_q:
        frame = cv2.imdecode(cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, jpeg_q])[1], cv2.IMREAD_COLOR)
    return frame, s, (ox - cx0, oy - cy0)


def evaluate(frame, s, offset):
    """Mengembalikan (terdeteksi, skor per wajah referensi) dari pipeline asli."""
    matches = [m for m in face.extract_embeddings(frame) if m.embedding is not None]
    scores = []
    for bbox, emb in refs:
        cx = (bbox[0] + bbox[2]) / 2 * s + offset[0]
        cy = (bbox[1] + bbox[3]) / 2 * s + offset[1]
        if not (0 <= cx < W and 0 <= cy < H):
            continue  # wajah ini terpotong keluar frame
        best = None
        for m in matches:
            x1, y1, x2, y2 = m.bbox
            if x1 <= cx <= x2 and y1 <= cy <= y2:
                best = float(np.dot(m.embedding, emb))
        scores.append(best)
    return scores


def summarize(scores):
    found = [x for x in scores if x is not None]
    n = len(scores)
    mean = np.mean(found) if found else float("nan")
    return (f"cocok {len(found)}/{n} | skor rata2 {mean:.2f} | "
            f">=0.5: {sum(x >= 0.5 for x in found)}/{n} | >=0.7: {sum(x >= 0.7 for x in found)}/{n}")


def shadow_lift(image):
    """Prototipe: CLAHE + gamma yang dihitung dari bagian GELAP gambar, bukan rata-rata seluruh
    gambar, supaya wajah gelap di depan latar terang tetap diangkat."""
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    l = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8)).apply(l)
    dark = l[l <= l.mean()]
    m = float(np.median(dark)) if dark.size else 128.0
    if 2 < m < 70:
        g = max(0.3, np.log(110 / 255) / np.log(m / 255))
        lut = (np.linspace(0, 1, 256) ** g * 255).astype(np.uint8)
        l = cv2.LUT(l, lut)
    return cv2.cvtColor(cv2.merge((l, a, b)), cv2.COLOR_LAB2BGR)


VARIANTS = {"sekarang": ORIGINAL_NORMALIZE, "tanpa-normalisasi": lambda x: x, "angkat-bayangan": shadow_lift}

print("\n=== A. CAHAYA (lebar wajah ~120px, frame 1080p) ===")
face.max_faces_per_frame = lambda: 20
face._FACE_BLUR_VARIANCE_THRESHOLD = 25.0
cases = [("normal", 1.0, 128)]
cases += [(f"backlight: wajah {k:g}x cahaya, latar putih", k, 250) for k in (0.25, 0.1, 0.04, 0.015, 0.006)]
cases += [(f"overexposure {k:g}x", k, 250) for k in (2, 4, 8, 16)]
for label, k, bg in cases:
    frame, s, off = build_frame(120, k, bg)
    luma = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    print(f"\n{label}  (luma rata-rata frame {luma.mean():.0f})")
    for name, fn in VARIANTS.items():
        face._normalize_lighting = fn
        print(f"  {name:18s} {summarize(evaluate(frame, s, off))}")
    # berapa wajah yang dibuang saringan buram pada kode sekarang?
    face._normalize_lighting = ORIGINAL_NORMALIZE
    face._FACE_BLUR_VARIANCE_THRESHOLD = 0.0
    print(f"  {'sekarang, tanpa saringan buram':18s} {summarize(evaluate(frame, s, off))}")
    face._FACE_BLUR_VARIANCE_THRESHOLD = 25.0

print("\n=== B. JARAK / UKURAN WAJAH (cahaya normal, JPEG q70, batas 80px dimatikan) ===")
face._normalize_lighting = ORIGINAL_NORMALIZE
face.MIN_CCTV_FACE_WIDTH_PX = 0
face._FACE_BLUR_VARIANCE_THRESHOLD = 0.0
for det, maxdim in (((640, 640), 960), ((1280, 1280), 1920)):
    app.det_model.input_size = det
    face.DETECTION_MAX_DIM = maxdim
    print(f"\ndetektor {det[0]}px, salinan deteksi maks {maxdim}px")
    for fw in (120, 80, 60, 48, 40, 32, 24, 16, 12):
        frame, s, off = build_frame(fw, jpeg_q=70)
        print(f"  wajah {fw:3d}px  {summarize(evaluate(frame, s, off))}")
