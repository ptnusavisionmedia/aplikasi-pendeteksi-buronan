import io
import uuid

import httpx
from minio import Minio

from app.config import settings

# Constructing the client opens no connection, so this is harmless in supabase mode.
client = Minio(
    settings.minio_endpoint,
    access_key=settings.minio_access_key,
    secret_key=settings.minio_secret_key,
    secure=settings.minio_use_ssl,
)


def _use_supabase() -> bool:
    return settings.storage_driver.lower() == "supabase"


def _supabase_base() -> str:
    return settings.supabase_url.rstrip("/")


def ensure_bucket() -> None:
    if _use_supabase():
        # The bucket is created (and made public) once in the Supabase dashboard; only fail fast
        # on missing config here instead of on the first detection.
        if not _supabase_base() or not settings.supabase_secret_key:
            raise RuntimeError("STORAGE_DRIVER=supabase butuh SUPABASE_URL dan SUPABASE_SECRET_KEY")
        return
    if not client.bucket_exists(settings.minio_bucket):
        client.make_bucket(settings.minio_bucket)


def _upload_supabase(object_name: str, data: bytes, content_type: str) -> str:
    bucket = settings.supabase_storage_bucket
    response = httpx.post(
        f"{_supabase_base()}/storage/v1/object/{bucket}/{object_name}",
        headers={
            "Authorization": f"Bearer {settings.supabase_secret_key}",
            "Content-Type": content_type,
        },
        content=data,
        timeout=30.0,
    )
    response.raise_for_status()
    return f"{_supabase_base()}/storage/v1/object/public/{bucket}/{object_name}"


def upload_snapshot(jpeg_bytes: bytes) -> str:
    object_name = f"{uuid.uuid4()}.jpg"
    if _use_supabase():
        return _upload_supabase(object_name, jpeg_bytes, "image/jpeg")

    client.put_object(
        settings.minio_bucket,
        object_name,
        io.BytesIO(jpeg_bytes),
        length=len(jpeg_bytes),
        content_type="image/jpeg",
    )
    # Dev bucket is publicly readable (s3mock default), so a direct URL works without signing,
    # matching apps/api/src/services/storage.ts's uploadEvidenceFile().
    scheme = "https" if settings.minio_use_ssl else "http"
    return f"{scheme}://{settings.minio_endpoint}/{settings.minio_bucket}/{object_name}"
