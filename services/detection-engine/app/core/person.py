"""Finds whole people (not faces) in a CCTV frame, and describes what each one is wearing.

Used only to keep following someone whose face already matched: a face disappears the moment the
person turns round or walks away, the body does not. The detector is YOLOX-s (Megvii, Apache 2.0),
loaded from models/yolox_s.onnx — see models/README.md for where that file comes from.
"""

import threading
from pathlib import Path

import cv2
import numpy as np
import onnxruntime

from app.core.device import CPU_PROVIDER, DIRECTML_PROVIDER, logger

MODEL_PATH = Path(__file__).resolve().parents[2] / "models" / "yolox_s.onnx"

_INPUT_SIZE = 640
_STRIDES = (8, 16, 32)
_PERSON_CLASS = 0  # COCO
# A box needs this much confidence to count as a person. Deliberately not low: a wrong box here
# would carry a wanted person's name onto a chair or a poster.
_MIN_SCORE = 0.5
_NMS_IOU = 0.45

_session: onnxruntime.InferenceSession | None = None
_unavailable = False
_load_lock = threading.Lock()
# DirectML does not allow one session to run on several threads at once.
_run_lock = threading.Lock()


def _load(provider: str | None, gpu_device_id: int) -> onnxruntime.InferenceSession | None:
    global _session, _unavailable
    if _session is not None or _unavailable:
        return _session
    with _load_lock:
        if _session is not None or _unavailable:
            return _session
        if not MODEL_PATH.exists():
            logger.warning("Model deteksi orang tidak ada di %s; orang tidak diikuti saat wajahnya hilang.", MODEL_PATH)
            _unavailable = True
            return None
        providers: list = [CPU_PROVIDER]
        if provider and provider != CPU_PROVIDER:
            providers.insert(0, (provider, {"device_id": gpu_device_id}))
        try:
            _session = onnxruntime.InferenceSession(str(MODEL_PATH), providers=providers)
        except Exception as exc:  # driver, memory, a damaged file
            logger.warning("Model deteksi orang gagal dimuat: %s", exc)
            _unavailable = True
            return None
        logger.info("Model deteksi orang memakai %s", _session.get_providers()[0])
    return _session


def _letterbox(frame: np.ndarray) -> tuple[np.ndarray, float]:
    """YOLOX's own preprocessing: fit into the top-left of a grey square, pixel values left 0-255."""
    ratio = min(_INPUT_SIZE / frame.shape[0], _INPUT_SIZE / frame.shape[1])
    resized = cv2.resize(frame, (int(frame.shape[1] * ratio), int(frame.shape[0] * ratio)))
    canvas = np.full((_INPUT_SIZE, _INPUT_SIZE, 3), 114, dtype=np.uint8)
    canvas[: resized.shape[0], : resized.shape[1]] = resized
    return canvas.transpose(2, 0, 1)[None].astype(np.float32), ratio


def _grids() -> tuple[np.ndarray, np.ndarray]:
    grids, strides = [], []
    for stride in _STRIDES:
        size = _INPUT_SIZE // stride
        xs, ys = np.meshgrid(np.arange(size), np.arange(size))
        grids.append(np.stack((xs, ys), 2).reshape(-1, 2))
        strides.append(np.full((size * size, 1), stride))
    return np.concatenate(grids).astype(np.float32), np.concatenate(strides).astype(np.float32)


_GRID, _STRIDE = _grids()


def decode_people(raw: np.ndarray, ratio: float) -> list[tuple[float, float, float, float]]:
    """Turns the model's raw output ([8400, 85]: box, objectness, 80 class scores) into person
    boxes (x1, y1, x2, y2) in pixels of the original frame, most confident first."""
    scores = raw[:, 4] * raw[:, 5 + _PERSON_CLASS]
    keep = scores >= _MIN_SCORE
    if not keep.any():
        return []
    centers = (raw[keep, :2] + _GRID[keep]) * _STRIDE[keep]
    sizes = np.exp(raw[keep, 2:4]) * _STRIDE[keep]
    top_left = (centers - sizes / 2) / ratio
    sizes = sizes / ratio
    kept = cv2.dnn.NMSBoxes(
        np.concatenate((top_left, sizes), 1).tolist(), scores[keep].tolist(), _MIN_SCORE, _NMS_IOU
    )
    return [
        (float(top_left[i][0]), float(top_left[i][1]), float(top_left[i][0] + sizes[i][0]), float(top_left[i][1] + sizes[i][1]))
        for i in np.array(kept).reshape(-1)
    ]


def detect_people(
    frame: np.ndarray, provider: str | None = DIRECTML_PROVIDER, gpu_device_id: int = 0
) -> list[tuple[float, float, float, float]]:
    """Every person in `frame` (BGR) as (x1, y1, x2, y2) in frame pixels. Empty when the model
    file is missing — following people is an extra, never a reason for detection to stop."""
    session = _load(provider, gpu_device_id)
    if session is None:
        return []
    blob, ratio = _letterbox(frame)
    with _run_lock:
        raw = session.run(None, {session.get_inputs()[0].name: blob})[0][0]
    return decode_people(raw, ratio)


def clothing_signature(frame: np.ndarray, box: tuple[float, float, float, float]) -> np.ndarray | None:
    """What the person in `box` is wearing, as two colour histograms (upper and lower half of the
    body, centre strip only so the background at the sides stays out). Good for telling people in
    one scene apart for a few minutes; it says nothing about who someone is."""
    height, width = frame.shape[:2]
    x1, y1, x2, y2 = box
    inset = (x2 - x1) * 0.2
    left, right = int(max(0, x1 + inset)), int(min(width, x2 - inset))
    top, bottom = int(max(0, y1)), int(min(height, y2))
    if right - left < 8 or bottom - top < 16:
        return None
    # Skip the head (top 15%) so the signature is clothing, not hair or a helmet.
    body_top = top + int((bottom - top) * 0.15)
    middle = (body_top + bottom) // 2
    parts = []
    for part in (frame[body_top:middle, left:right], frame[middle:bottom, left:right]):
        hsv = cv2.cvtColor(part, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1], None, [12, 6], [0, 180, 0, 256]).flatten()
        value = cv2.calcHist([hsv], [2], None, [6], [0, 256]).flatten()  # tells black from white
        part_signature = np.concatenate((hist, value))
        parts.append(part_signature / max(float(part_signature.sum()), 1.0))
    return np.concatenate(parts).astype(np.float32)


def clothing_similarity(a: np.ndarray, b: np.ndarray) -> float:
    """0..1, 1 = same colours in the same places (histogram intersection, averaged over the two
    body halves)."""
    return float(np.minimum(a, b).sum() / 2)
