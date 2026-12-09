import uuid

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app.config import settings
from app.core.face import LowQualityFaceError, NoFaceDetectedError, current_device, extract_embedding
from app.services.cctv_stream import check_feed, get_latest_detections, running_feed_ids, start_feed, stop_feed
from app.services.qdrant_client import delete_points, search_face, upsert_face


def require_internal_api_key(x_internal_api_key: str = Header(...)) -> None:
    if x_internal_api_key != settings.internal_api_key:
        raise HTTPException(status_code=401, detail="Unauthorized")


router = APIRouter(prefix="/internal", dependencies=[Depends(require_internal_api_key)])


async def _fetch_image(image_url: str) -> bytes:
    async with httpx.AsyncClient() as client:
        resp = await client.get(image_url, timeout=10.0)
        resp.raise_for_status()
        return resp.content


class EnrollRequest(BaseModel):
    buronanId: str
    fotoUrl: str


class EnrollResponse(BaseModel):
    qdrantPointId: str


@router.post("/enroll", response_model=EnrollResponse)
async def enroll(body: EnrollRequest):
    image_bytes = await _fetch_image(body.fotoUrl)
    try:
        face = extract_embedding(image_bytes)
    except NoFaceDetectedError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except LowQualityFaceError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    point_id = str(uuid.uuid4())
    upsert_face(point_id, face.embedding.tolist(), body.buronanId, face.male_prob, face.age)
    return EnrollResponse(qdrantPointId=point_id)


class DeleteEmbeddingsRequest(BaseModel):
    pointIds: list[str]


@router.post("/embeddings/delete")
async def delete_embeddings(body: DeleteEmbeddingsRequest):
    """Called when a Buronan record is deleted, so its enrolled face vectors don't linger in
    Qdrant and keep matching against someone no longer in the database."""
    delete_points(body.pointIds)
    return {"ok": True}


class DetectRequest(BaseModel):
    imageUrl: str


class DetectCandidate(BaseModel):
    buronanId: str
    confidence: float


class DetectResponse(BaseModel):
    candidates: list[DetectCandidate]


@router.post("/detect", response_model=DetectResponse)
async def detect(body: DetectRequest):
    image_bytes = await _fetch_image(body.imageUrl)
    try:
        face = extract_embedding(image_bytes)
    except NoFaceDetectedError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except LowQualityFaceError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    results = search_face(face.embedding.tolist(), limit=5)
    candidates = [
        DetectCandidate(buronanId=r.payload["buronan_id"], confidence=r.score) for r in results
    ]
    return DetectResponse(candidates=candidates)


class CctvFeedStartRequest(BaseModel):
    rtspUrl: str


class RunningFeedsResponse(BaseModel):
    feedIds: list[str]


@router.get("/cctv-feeds/running", response_model=RunningFeedsResponse)
async def cctv_running():
    return RunningFeedsResponse(feedIds=running_feed_ids())


@router.post("/cctv-feeds/{feed_id}/start")
async def cctv_start(feed_id: str, body: CctvFeedStartRequest):
    await start_feed(feed_id, body.rtspUrl)
    return {"ok": True}


@router.post("/cctv-feeds/{feed_id}/stop")
async def cctv_stop(feed_id: str):
    await stop_feed(feed_id)
    return {"ok": True}


class CctvCheckRequest(BaseModel):
    rtspUrl: str


class CctvCheckResponse(BaseModel):
    ok: bool
    width: int | None = None
    height: int | None = None
    fps: float | None = None
    error: str | None = None
    snapshotBase64: str | None = None


@router.post("/cctv-feeds/check", response_model=CctvCheckResponse)
async def cctv_check(body: CctvCheckRequest):
    result = await check_feed(body.rtspUrl)
    return CctvCheckResponse(**result)


class DetectedFace(BaseModel):
    bbox: list[float]  # [x1, y1, x2, y2] normalized to 0..1 of the source frame
    confidence: float
    buronanId: str | None = None
    ageSeconds: float
    # Rule-based dwell-time flag (seconds this face has lingered roughly in place), or None if it
    # hasn't crossed the loitering threshold — informational only, see cctv_stream._LOITER_SECONDS.
    loiterSeconds: float | None = None
    # True when this is a body, not a face: someone whose face matched earlier and who is still
    # being followed with the face out of view. `confidence` is then that earlier face score.
    tracked: bool = False


class LiveDetectionResponse(BaseModel):
    active: bool
    faces: list[DetectedFace] = []


@router.post("/cctv-feeds/{feed_id}/live-detection", response_model=LiveDetectionResponse)
async def cctv_live_detection(feed_id: str):
    """Polled by the dashboard's Mode Fokus view (~1x/sec) to draw a confidence bounding box per
    face in frame (up to max_faces_per_frame()). Reflects the capture loop's own periodic frame
    grab, not the exact instant shown in the HLS player — the two run as separate pulls from the
    camera, so there's a small, expected lag."""
    detections = get_latest_detections(feed_id)
    if not detections:
        return LiveDetectionResponse(active=False)
    return LiveDetectionResponse(
        active=True,
        faces=[
            DetectedFace(
                bbox=d["bbox"],
                confidence=d["confidence"],
                buronanId=d["buronan_id"],
                ageSeconds=d["age_seconds"],
                loiterSeconds=d.get("loiter_seconds"),
                tracked=d.get("tracked", False),
            )
            for d in detections
        ],
    )


@router.get("/health")
async def health():
    return {"ok": True, "faceDevice": current_device()}
