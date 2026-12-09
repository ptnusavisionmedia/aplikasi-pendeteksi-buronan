"""Face detection + embedding extraction, backed by InsightFace (ArcFace)."""

import threading
from typing import NamedTuple

import cv2
import numpy as np
from insightface.app import FaceAnalysis
from insightface.app.common import Face
from insightface.utils import face_align

from app.config import settings
from app.core.device import DeviceChoice, choose_device, logger

_choice: DeviceChoice | None = None
# Several detection workers ask for the models at once right after a start; load them only once.
_load_lock = threading.Lock()

# Smallest face an enrolment / uploaded photo may have. Kept strict: every later match is compared
# against this embedding, so it has to come from a face with real detail in it.
MIN_ENROLL_FACE_WIDTH_PX = 80

# Smallest face a live CCTV frame is matched for, measured in pixels of the image the camera
# actually sent, not of the downscaled copy that detection runs on. Lowered from 80 to 48, then to
# 32 to reach a doorway about 6 m from a 1080p camera with a 75° view. On InsightFace's sample
# faces the mean score against the enrolled photo was 0.89 at 80 px, 0.80 at 48 px, 0.70 at 35 px
# and 0.62 at 32 px (lowest single face 0.44), so a match on a face this small is a weak hint, not
# an identification. Below about 28 px the detector starts missing faces and scores collapse
# (0.34 at 24 px). See vault/04-Research/2026-12-09 - Backlight, Jarak 10-20 Meter, dan Kotak
# Wajah Tertinggal.md.
MIN_CCTV_FACE_WIDTH_PX = 32

# Longest side (px) of the copy that face *detection* runs on. Faces that are found are then
# cropped from the original frame for recognition, so this cap costs no recognition detail.
DETECTION_MAX_DIM = 960

# Laplacian variance of the aligned 112x112 face below which a face is too blurry/motion-smeared to
# trust a match from. Deliberately low, so only badly smeared faces are skipped: on InsightFace's
# bundled sample photos sharp faces scored 200+ (80+ when dimmed) and heavy blur under 45. Tune
# with real camera footage.
_FACE_BLUR_VARIANCE_THRESHOLD = 25.0

# Margin kept around a detected face, as a fraction of its size on each side, when it's cut from the
# original frame — enough that alignment never reaches outside the cut-out.
_FACE_REGION_PADDING = 0.5

# Caps how many simultaneous faces one CCTV frame is matched for — every extra face costs an
# embedding and a Qdrant search, so the cap follows what the device running the models can carry.
# Measured on an RX 580 (while it was also serving two live feeds), a frame with 20 faces matched
# took 287 ms and one with 36 took 559 ms; on a CPU each face costs far more, so a crowd there
# would stall the feed.
MAX_FACES_GPU = 40
MAX_FACES_CPU = 5


def _build_face_app(providers: list) -> FaceAnalysis:
    # buffalo_l also ships two landmark models that would otherwise run on every face for results
    # nothing reads. Gender/age is kept: it is the cross-check in demographics_contradict().
    face_app = FaceAnalysis(
        name="buffalo_l", allowed_modules=["detection", "recognition", "genderage"], providers=providers
    )
    face_app.prepare(ctx_id=0, det_size=(640, 640))
    return face_app


def get_face_app() -> FaceAnalysis:
    global _choice
    if _choice is None:
        with _load_lock:
            if _choice is None:
                choice = choose_device(_build_face_app, settings.face_device, settings.face_gpu_device_id)
                logger.info(
                    "Model wajah memakai %s (%s): %s", choice.device.upper(), choice.provider, choice.reason
                )
                _choice = choice
    return _choice.app


def current_device() -> dict | None:
    """Which device the models run on, or None while they haven't been loaded yet."""
    if _choice is None:
        return None
    return {"device": _choice.device, "provider": _choice.provider, "reason": _choice.reason}


def max_faces_per_frame() -> int:
    return MAX_FACES_GPU if _choice is not None and _choice.device == "gpu" else MAX_FACES_CPU


# Below this mean-luminance (0-255), a frame is dark enough that gamma brightening kicks in on
# top of CLAHE — CCTV footage at dusk/indoors under weak lighting routinely sits in this range,
# which is exactly where face detection/embedding quality falls off a cliff.
_DARK_FRAME_LUMA_THRESHOLD = 90.0


def _normalize_lighting(image: np.ndarray) -> np.ndarray:
    """Evens out poor/uneven lighting before detection+embedding, instead of feeding InsightFace
    the raw frame as-is. Two cheap, CPU-only steps (no model change, no extra inference pass):

    1. CLAHE (contrast-limited adaptive histogram equalization) on the L channel in LAB space —
       pulls local contrast back into faces that are under-lit or back-lit relative to the rest
       of the frame, without blowing out already well-lit regions the way global histogram
       equalization would.
    2. Gamma correction, applied only when the frame's mean luminance is actually low — brightens
       genuinely dark footage (dusk, indoor CCTV under weak lighting) without over-brightening
       frames that are merely low-contrast rather than dark.

    This only ever feeds a brightened *copy* into detection/embedding — the original bytes
    (used for the stored evidence snapshot) are never touched, so evidence photos stay a
    faithful capture of what the camera actually saw.
    """
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    l_channel, a_channel, b_channel = cv2.split(lab)

    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
    l_channel = clahe.apply(l_channel)

    mean_luma = float(np.mean(l_channel))
    if mean_luma < _DARK_FRAME_LUMA_THRESHOLD:
        # Brighten more aggressively the darker the frame is, capped so near-black frames don't
        # get pushed into a blown-out, noisy mess.
        gamma = min(2.2, 1.0 + (_DARK_FRAME_LUMA_THRESHOLD - mean_luma) / 60.0)
        inv_gamma = 1.0 / gamma
        lut = np.array([((i / 255.0) ** inv_gamma) * 255 for i in range(256)], dtype=np.uint8)
        l_channel = cv2.LUT(l_channel, lut)

    enhanced = cv2.merge((l_channel, a_channel, b_channel))
    return cv2.cvtColor(enhanced, cv2.COLOR_LAB2BGR)


class NoFaceDetectedError(Exception):
    pass


class LowQualityFaceError(Exception):
    pass


class FaceMatch(NamedTuple):
    """Embedding plus the pixel bounding box it was detected at, so callers that only need
    the vector (enroll/detect from a static photo) can ignore `.bbox`, while the live CCTV
    loop can use it to draw the on-screen confidence box.

    `embedding` is None only for a live-CCTV face that was too blurry to judge (see
    extract_embeddings): where the face is remains known, who it is does not."""

    embedding: np.ndarray | None
    bbox: tuple[float, float, float, float]  # x1, y1, x2, y2 in source image pixels
    # The gender/age model's guess for this face, or None when it wasn't run. A guess, never a fact.
    male_prob: float | None = None
    age: int | None = None


# Both guesses must be at least this sure of opposite sexes before they count as a contradiction.
_SEX_CERTAINTY = 0.9
# Guessed ages this far apart count as a contradiction. On InsightFace's sample faces the guess
# moved by at most 6 years between a large face and the same face at 40 px.
_AGE_GAP_YEARS = 20
# Below this width the age guess is not used: at 32 px it drifted by up to 16 years.
_MIN_WIDTH_FOR_AGE_PX = 48


def _estimate_demographics(face_app, image: np.ndarray, bbox) -> tuple[float | None, int | None]:
    """Runs buffalo_l's gender/age model on the face at `bbox` (pixels of `image`). Returns
    (probability the face is male, age in years), or (None, None) when the model isn't loaded."""
    model = getattr(face_app, "models", {}).get("genderage")
    if model is None:
        return None, None
    width, height = bbox[2] - bbox[0], bbox[3] - bbox[1]
    center = (bbox[2] + bbox[0]) / 2, (bbox[3] + bbox[1]) / 2
    size = model.input_size[0]
    aligned, _ = face_align.transform(image, center, size, size / (max(width, height) * 1.5), 0)
    blob = cv2.dnn.blobFromImage(
        aligned, 1.0 / model.input_std, model.input_size, (model.input_mean,) * 3, swapRB=True
    )
    female, male, age = model.session.run(model.output_names, {model.input_name: blob})[0][0][:3]
    return float(1.0 / (1.0 + np.exp(float(female) - float(male)))), int(round(float(age) * 100))


def demographics_contradict(
    probe: "FaceMatch", enrolled_male_prob: float | None, enrolled_age: int | None
) -> bool:
    """Whether a CCTV face looks like a different kind of person than the enrolled photo it
    matched: the opposite sex with both guesses sure of it, or about a generation apart in age.

    Both sides are the same model's guess (the enrolled one was stored at enrolment), so its
    systematic errors largely cancel. It is still only a guess — the caller raises the score a
    match needs, it never rejects a match outright on this."""
    if probe.male_prob is not None and enrolled_male_prob is not None:
        sure = (probe.male_prob, enrolled_male_prob)
        if min(sure) <= 1 - _SEX_CERTAINTY and max(sure) >= _SEX_CERTAINTY:
            return True
    wide_enough = probe.bbox[2] - probe.bbox[0] >= _MIN_WIDTH_FOR_AGE_PX
    if wide_enough and probe.age is not None and enrolled_age is not None:
        return abs(probe.age - enrolled_age) >= _AGE_GAP_YEARS
    return False


def extract_embedding(image_bytes: bytes) -> FaceMatch:
    """Detects the most prominent face in the image and returns its normalized embedding.

    Raises NoFaceDetectedError / LowQualityFaceError when the photo doesn't meet
    the minimum requirements for enrollment/matching (per Tech Spec Bagian 4).
    """
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    image = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if image is None:
        raise NoFaceDetectedError("File bukan gambar yang valid")

    face_app = get_face_app()
    searched = _normalize_lighting(image)
    faces = face_app.get(searched)
    offset = 0
    if not faces:
        # The detector misses a face that fills the whole picture (ID photo, close selfie); with
        # empty space around it, it finds it.
        offset = max(image.shape[:2]) // 2
        searched = cv2.copyMakeBorder(searched, offset, offset, offset, offset, cv2.BORDER_CONSTANT)
        faces = face_app.get(searched)
    if not faces:
        raise NoFaceDetectedError("Tidak ada wajah terdeteksi pada foto")

    face = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
    width = face.bbox[2] - face.bbox[0]
    if width < MIN_ENROLL_FACE_WIDTH_PX:
        raise LowQualityFaceError("Resolusi wajah terlalu kecil, mohon unggah foto yang lebih jelas")

    embedding = face.normed_embedding.astype(np.float32)
    male_prob, age = _estimate_demographics(face_app, searched, face.bbox)
    return FaceMatch(embedding, tuple(float(v) - offset for v in face.bbox), male_prob, age)


def _downscale_for_detection(frame: np.ndarray) -> np.ndarray:
    """Shrinks `frame` so its longest side is at most DETECTION_MAX_DIM, preserving aspect
    ratio. Returns the frame unchanged if it's already at or below the cap."""
    height, width = frame.shape[:2]
    longest = max(height, width)
    if longest <= DETECTION_MAX_DIM:
        return frame
    scale = DETECTION_MAX_DIM / longest
    return cv2.resize(frame, (int(width * scale), int(height * scale)), interpolation=cv2.INTER_AREA)


def _cut_face_region(frame: np.ndarray, bbox: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Cuts the face at `bbox` (frame pixels) plus padding out of `frame`. Returns the cut-out and
    its top-left corner, for translating frame coordinates into cut-out coordinates."""
    x1, y1, x2, y2 = bbox
    pad_x = (x2 - x1) * _FACE_REGION_PADDING
    pad_y = (y2 - y1) * _FACE_REGION_PADDING
    height, width = frame.shape[:2]
    left, top = max(0, int(x1 - pad_x)), max(0, int(y1 - pad_y))
    right, bottom = min(width, int(x2 + pad_x)), min(height, int(y2 + pad_y))
    return frame[top:bottom, left:right], np.array([left, top], dtype=np.float32)


def _is_too_blurry(aligned_face: np.ndarray) -> bool:
    gray = cv2.cvtColor(aligned_face, cv2.COLOR_BGR2GRAY)
    return cv2.Laplacian(gray, cv2.CV_64F).var() < _FACE_BLUR_VARIANCE_THRESHOLD


def extract_embeddings(frame: np.ndarray) -> list[FaceMatch]:
    """Live-CCTV counterpart to extract_embedding(): returns every face in the frame worth
    matching (up to max_faces_per_frame(), largest first), instead of only the single most
    prominent one. Used by the capture loop so a frame with several people in it reports a
    box + match per person rather than collapsing them into one.

    `frame` is the camera's BGR image at its native resolution. Faces are located on a downscaled
    copy (cheap), then size-filtered and cut from the native frame, so recognition sees every
    pixel the camera captured and only faces that will be matched pay for an embedding.
    Bounding boxes are in native frame pixels.

    Returns an empty list when there is no face big enough to match — the normal case for a CCTV
    feed, not an error the way an enrollment photo with no face is. A face too blurry to judge
    (someone moving) is still returned, with `embedding=None`: the caller can keep its on-screen
    box following the person without matching a smeared face against the database."""
    face_app = get_face_app()
    small = _downscale_for_detection(frame)
    detected, keypoints = face_app.det_model.detect(_normalize_lighting(small), max_num=0, metric="default")
    if detected.shape[0] == 0:
        return []

    to_native = np.array(
        [frame.shape[1] / small.shape[1], frame.shape[0] / small.shape[0]], dtype=np.float32
    )
    boxes = detected[:, :4] * np.tile(to_native, 2)
    large_enough = [i for i, box in enumerate(boxes) if box[2] - box[0] >= MIN_CCTV_FACE_WIDTH_PX]
    large_enough.sort(key=lambda i: (boxes[i][2] - boxes[i][0]) * (boxes[i][3] - boxes[i][1]), reverse=True)

    recognition = face_app.models["recognition"]
    limit = max_faces_per_frame()
    matches: list[FaceMatch] = []
    blurry: list[FaceMatch] = []
    for i in large_enough:
        if len(matches) == limit:
            break
        region, origin = _cut_face_region(frame, boxes[i])
        region = _normalize_lighting(region)
        landmarks = keypoints[i] * to_native - origin
        if _is_too_blurry(face_align.norm_crop(region, landmark=landmarks)):
            blurry.append(FaceMatch(embedding=None, bbox=tuple(float(v) for v in boxes[i])))
            continue
        face = Face(kps=landmarks)
        recognition.get(region, face)
        male_prob, age = _estimate_demographics(face_app, region, boxes[i] - np.tile(origin, 2))
        matches.append(
            FaceMatch(
                embedding=face.normed_embedding.astype(np.float32),
                bbox=tuple(float(v) for v in boxes[i]),
                male_prob=male_prob,
                age=age,
            )
        )

    return matches + blurry
