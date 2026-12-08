import asyncio
import os

from fastapi import FastAPI

from app.api.internal import router as internal_router
from app.core.device import logger
from app.core.face import get_face_app
from app.services.qdrant_client import ensure_collection
from app.services.settings_sync import run_settings_sync_loop
from app.services.storage import ensure_bucket

# OpenCV's FFmpeg backend defaults to UDP for RTSP, which is unreliable across
# NAT/firewalls (observed hanging reads through Docker port mapping in dev).
# Force TCP so cv2.VideoCapture behaves the same in every environment this
# runs in, without depending on how the process happens to be launched.
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")

app = FastAPI(title="Buronan Detection Engine", docs_url=None, redoc_url=None)
app.include_router(internal_router)


def _load_face_models() -> None:
    try:
        get_face_app()
    except Exception:
        logger.exception("Gagal memuat model wajah; dicoba lagi saat pertama dipakai")


@app.on_event("startup")
async def on_startup() -> None:
    ensure_collection()
    ensure_bucket()
    # Memilih GPU/CPU butuh beberapa detik: lakukan sekarang di belakang, bukan pada frame pertama.
    asyncio.get_running_loop().run_in_executor(None, _load_face_models)
    asyncio.create_task(run_settings_sync_loop())
