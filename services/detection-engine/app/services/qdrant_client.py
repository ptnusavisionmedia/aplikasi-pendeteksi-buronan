from qdrant_client import QdrantClient
from qdrant_client.http.models import Distance, PointStruct, VectorParams

from app.config import settings

client = QdrantClient(url=settings.qdrant_url, api_key=settings.qdrant_api_key or None)


def ensure_collection() -> None:
    collections = {c.name for c in client.get_collections().collections}
    if settings.qdrant_collection in collections:
        return

    client.create_collection(
        collection_name=settings.qdrant_collection,
        vectors_config=VectorParams(size=settings.embedding_size, distance=Distance.COSINE),
    )


def demographics_payload(male_prob: float | None, age: int | None) -> dict:
    """The gender/age guess for an enrolled photo, as stored next to its vector."""
    return {"male_prob": male_prob, "age": age} if male_prob is not None and age is not None else {}


def upsert_face(
    point_id: str, embedding: list[float], buronan_id: str, male_prob: float | None = None, age: int | None = None
) -> None:
    payload = {"buronan_id": buronan_id, **demographics_payload(male_prob, age)}
    client.upsert(
        collection_name=settings.qdrant_collection,
        points=[PointStruct(id=point_id, vector=embedding, payload=payload)],
    )


def set_demographics(point_id: str, male_prob: float, age: int) -> None:
    """Adds the gender/age guess to a photo enrolled before it was recorded."""
    client.set_payload(
        collection_name=settings.qdrant_collection,
        payload=demographics_payload(male_prob, age),
        points=[point_id],
    )


def search_face(embedding: list[float], limit: int = 5):
    return client.search(
        collection_name=settings.qdrant_collection,
        query_vector=embedding,
        limit=limit,
        with_payload=True,
    )


def delete_points(point_ids: list[str]) -> None:
    """Removes enrolled face vectors, e.g. when a Buronan record is deleted — otherwise a stale
    vector would keep matching against a person no longer in the database."""
    if not point_ids:
        return
    client.delete(collection_name=settings.qdrant_collection, points_selector=point_ids)
