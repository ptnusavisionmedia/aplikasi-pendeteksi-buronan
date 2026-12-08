# Detection Engine (FastAPI)

Internal-only face recognition service. Never exposed to Web/Mobile clients directly — only `apps/api` (Express) calls it, authenticated via `X-Internal-Api-Key`.

## Setup

```bash
python -m venv .venv
.venv\Scripts\activate   # Windows
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

On startup the service ensures the Qdrant collection (`QDRANT_COLLECTION`, default `buronan_faces`) and the MinIO evidence bucket exist.

## GPU or CPU

At startup the face models are loaded and timed on the GPU and the CPU, and the faster one is used; no usable GPU means CPU. On Windows `requirements.txt` installs DirectML (any DirectX 12 GPU). The choice is logged and returned by `GET /internal/health`. Set `FACE_DEVICE=cpu` or `gpu` to force it, and `FACE_GPU_DEVICE_ID` if there is more than one GPU.

## Endpoints

All under `/internal`, all requiring the `X-Internal-Api-Key` header:

- `POST /internal/enroll` — `{ buronanId, fotoUrl }` → extracts the face embedding, upserts it into Qdrant, returns `{ qdrantPointId }`.
- `POST /internal/detect` — `{ imageUrl }` → similarity search, returns `{ candidates: [{ buronanId, confidence }] }`.
- `POST /internal/cctv-feeds/{id}/start` — `{ rtspUrl }` → starts a background capture loop for that feed.
- `POST /internal/cctv-feeds/{id}/stop` — stops the capture loop.
- `GET /internal/health` — health check.

The CCTV capture loop (`app/services/cctv_stream.py`) takes the freshest frame of each feed. When a face stays above the report threshold for consecutive frames, the loop first asks `apps/api` whether the match would be stored (`POST EXPRESS_WEBHOOK_URL/precheck`). Only on a yes does it upload the snapshot and call the webhook (`EXPRESS_WEBHOOK_URL`). The confirmed-match threshold lives in `apps/api` (Pengaturan page), not here.
