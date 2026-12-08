from typing import Literal

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    internal_api_key: str = "change-this-internal-key"
    qdrant_url: str = "http://localhost:6333"
    # Diisi hanya untuk Qdrant Cloud; Qdrant self-hosted lokal tidak memakai auth.
    qdrant_api_key: str | None = None
    qdrant_collection: str = "buronan_faces"
    express_webhook_url: str = "http://localhost:4000/detections/webhook"
    evidence_public_base_url: str = "http://localhost:9000/evidence"
    embedding_size: int = 512
    # Floor above which a live CCTV match counts towards the consecutive-frame vote (yellow tier
    # and up). Whether it is then stored, photo included, is decided by apps/api's confirmed-match
    # threshold (SystemSetting.detectionMatchThreshold).
    cctv_report_threshold: float = 0.5
    minio_endpoint: str = "localhost:9000"
    minio_access_key: str = "buronan"
    minio_secret_key: str = "buronan_dev_password"
    minio_bucket: str = "evidence"
    minio_use_ssl: bool = False
    # "minio" (lokal, default) atau "supabase" (Supabase Storage, bucket publik).
    storage_driver: str = "minio"
    supabase_url: str = ""
    supabase_secret_key: str = ""
    supabase_storage_bucket: str = "evidence"
    # Perangkat untuk model wajah: "auto" memakai GPU bila ada dan lebih cepat daripada CPU,
    # "cpu" selalu CPU, "gpu" memakai GPU tanpa membandingkan.
    face_device: Literal["auto", "cpu", "gpu"] = "auto"
    # Nomor GPU bila komputer punya lebih dari satu (0 = adapter utama).
    face_gpu_device_id: int = 0
    cctv_capture_interval_seconds: float = 2.0
    # Number of concurrent detection workers per feed. Each worker independently pulls whatever
    # frame is freshest and processes it, so with N>1 several frames are mid-pipeline (encode ->
    # embed -> Qdrant search) at once instead of one at a time. Combined with the frame grabber
    # always discarding stale frames, this is what lets a feed catch back up to the live edge of
    # the stream after a slow tick, instead of chewing through a backlog in capture order.
    cctv_worker_count: int = 3
    # After apps/api declines to keep a match for a given buronan, wait this long before asking
    # again unless the score has gone up — see _last_declined in cctv_stream.py.
    cctv_report_cooldown_seconds: float = 20.0

    class Config:
        env_file = ".env"
        # .env juga memuat kunci yang bukan field di sini (mis. QDRANT_CLOUD_URL saat persiapan
        # cutover) — jangan gagal start karena itu.
        extra = "ignore"


settings = Settings()
