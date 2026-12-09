"""Per-feed background capture loop: grab frame -> detect -> search Qdrant -> callback Express on match."""

import asyncio
import base64
import logging
import socket
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit

import cv2
import httpx

from app.config import settings
from app.core import person
from app.core.face import current_device, demographics_contradict, extract_embeddings
from app.services.settings_sync import get_report_threshold
from app.services.person_tracks import FeedTracks
from app.services.qdrant_client import search_face
from app.services.storage import upload_snapshot

logger = logging.getLogger("cctv_stream")

# check_feed() and the detection workers (_process_frame) both run blocking cv2/CPU work via
# loop.run_in_executor(None, ...), which defaults to one shared pool across the whole process.
# With cctv_worker_count workers per active feed all doing face embedding + Qdrant search on that
# same default pool, a one-shot "Cek Koneksi" call can sit queued behind them for its whole
# timeout budget and report a false "RTSP negotiation timed out" even though the camera answered
# in milliseconds. Giving the one-shot check its own pool keeps it responsive regardless of how
# busy detection is. Sized generously (not just cctv_worker_count-sized) because a single
# unreachable/misconfigured feed's cv2.VideoCapture() open call keeps its worker thread blocked
# for its own OS-level connect timeout even after our asyncio-level `timeout` gives up waiting on
# it — a handful of simultaneously-broken feeds shouldn't be able to starve checks for the
# cameras that *are* fine.
_check_executor = ThreadPoolExecutor(max_workers=16, thread_name_prefix="cctv-check")

# Detection's own CPU-bound work (downscale, blur check, CLAHE+embedding, Qdrant search) used to
# run on asyncio's shared default executor — the same pool every other run_in_executor(None, ...)
# call in this process uses. With cctv_worker_count workers per feed, across several feeds, all
# doing that work concurrently, the default pool's thread count (CPU count by default) becomes a
# bottleneck shared with unrelated blocking calls elsewhere in the process. A dedicated pool, sized
# to comfortably cover every feed's workers, keeps detection throughput isolated from anything else
# that happens to use run_in_executor(None, ...).
_detection_executor = ThreadPoolExecutor(max_workers=32, thread_name_prefix="cctv-detect")

# Consecutive capture ticks a (feed, buronan) match must persist at >= report threshold before
# it's treated as "reportable" at all (webhook/evidence/notification) — a single-frame blip (motion
# blur ghosting, a near-duplicate stranger, a transient Qdrant near-match) no longer creates a
# database row by itself.
_VOTES_REQUIRED = 2

# Per-(feed, buronan) consecutive-match streak, reset the moment a tick doesn't see that pair.
_vote_counts: dict[tuple[str, str], int] = {}

# Rule-based loitering/dwell-time flag: a face bbox persisting at roughly the same position across
# capture ticks for at least this long is flagged "lingering" on the live-detection response — no
# ML involved, no auto-escalation, purely informational (see vault/04-Research/2026-10-31 -
# Rencana Kecerdasan Buatan Tambahan). An officer decides whether that's worth acting on.
_LOITER_SECONDS = 60.0
# Two bbox centers (normalized 0..1 of frame width/height) within this distance are treated as
# "the same person, roughly still in the same spot" between ticks — generous enough to tolerate
# normal fidgeting/shifting, not so generous it conflates two different people standing nearby.
_LOITER_CENTROID_TOLERANCE = 0.1
# A dwell entry survives this many seconds without being matched to any face in a tick before
# it's dropped (brief occlusion/missed tick shouldn't reset the whole dwell timer).
_LOITER_MAX_GAP_SECONDS = 6.0

# Per-feed list of active dwell entries: [{"cx", "cy", "first_seen", "last_seen"}, ...].
_dwell_tracking: dict[str, list[dict]] = {}


def _update_dwell_tracking(feed_id: str, matches: list[dict], now: float) -> None:
    """Matches this tick's face bboxes against tracked dwell entries by nearest centroid,
    extends/creates entries, drops stale ones, and sets `loiter_seconds` on each match whose
    tracked presence has crossed _LOITER_SECONDS."""
    entries = _dwell_tracking.setdefault(feed_id, [])
    entries[:] = [e for e in entries if now - e["last_seen"] <= _LOITER_MAX_GAP_SECONDS]

    for match in matches:
        x1, y1, x2, y2 = match["bbox"]
        cx, cy = (x1 + x2) / 2, (y1 + y2) / 2

        best_entry, best_dist = None, _LOITER_CENTROID_TOLERANCE
        for entry in entries:
            dist = ((entry["cx"] - cx) ** 2 + (entry["cy"] - cy) ** 2) ** 0.5
            if dist <= best_dist:
                best_entry, best_dist = entry, dist

        if best_entry is None:
            best_entry = {"cx": cx, "cy": cy, "first_seen": now, "last_seen": now}
            entries.append(best_entry)
        else:
            best_entry["cx"], best_entry["cy"], best_entry["last_seen"] = cx, cy, now

        dwell = now - best_entry["first_seen"]
        match["loiter_seconds"] = dwell if dwell >= _LOITER_SECONDS else None


# A face too blurry to match (someone walking) still gets a box, so the overlay follows the person
# instead of staying where they last held still. Its score is borrowed from the box it most likely
# continues: the previous box whose centre is within this distance (normalized 0..1 of the frame).
_FOLLOW_CENTROID_TOLERANCE = 0.15
# A borrowed score is shown for at most this long after the face was last actually matched; after
# that the box keeps following but says 0, since nothing recent backs the number up.
_FOLLOW_SCORE_MAX_AGE_SECONDS = 3.0


def _follow_blurry_faces(blurry_boxes: list[list[float]], previous: list[dict], now: float) -> list[dict]:
    """Overlay entries for this frame's blurry faces, each carrying over the score of the nearest
    previous box when that score is recent enough. Each previous box is continued at most once."""
    available = [p for p in previous if now - p.get("scored_at", 0.0) <= _FOLLOW_SCORE_MAX_AGE_SECONDS]
    entries = []
    for bbox in blurry_boxes:
        cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
        nearest, nearest_dist = None, _FOLLOW_CENTROID_TOLERANCE
        for candidate in available:
            px = (candidate["bbox"][0] + candidate["bbox"][2]) / 2
            py = (candidate["bbox"][1] + candidate["bbox"][3]) / 2
            dist = ((px - cx) ** 2 + (py - cy) ** 2) ** 0.5
            if dist <= nearest_dist:
                nearest, nearest_dist = candidate, dist
        if nearest is None:
            entries.append({"bbox": bbox, "confidence": 0.0, "buronan_id": None, "seen_at": now, "scored_at": 0.0})
            continue
        available.remove(nearest)
        entries.append(
            {
                "bbox": bbox,
                "confidence": nearest["confidence"],
                "buronan_id": nearest["buronan_id"],
                "seen_at": now,
                "scored_at": nearest["scored_at"],
            }
        )
    return entries


_running_tasks: dict[str, asyncio.Task] = {}
_grabbers: dict[str, "_FrameGrabber"] = {}

# People being followed per feed after their face matched (see person_tracks).
_person_tracks: dict[str, FeedTracks] = {}


def _find_people(frame) -> list[tuple[tuple, object]]:
    """Body boxes (normalized 0..1) with clothing signatures. Runs in the detection executor."""
    device = current_device() or {}
    height, width = frame.shape[:2]
    return [
        ((x1 / width, y1 / height, x2 / width, y2 / height), person.clothing_signature(frame, (x1, y1, x2, y2)))
        for x1, y1, x2, y2 in person.detect_people(frame, device.get("provider"), settings.face_gpu_device_id)
    ]


async def _followed_people(feed_id: str, frame, face_entries: list[dict], now: float) -> list[dict]:
    """Overlay entries for people still being followed although their face is not visible in this
    frame. Bodies are only looked for while it can matter: someone in this frame looks like a
    buronan, or someone who did is still being followed — an ordinary frame pays nothing."""
    tracks = _person_tracks.setdefault(feed_id, FeedTracks())
    threshold = get_report_threshold()
    someone_similar = any(f["buronan_id"] is not None and f["confidence"] >= threshold for f in face_entries)
    if not someone_similar and not tracks.following(now):
        return []
    people = await asyncio.get_running_loop().run_in_executor(_detection_executor, _find_people, frame)
    return tracks.update(people, face_entries, threshold, now)

# Latest faces seen per feed (up to max_faces_per_frame()), for the live bbox overlay (Mode Fokus) —
# independent of whether any of them was confident enough to get written to the database. Cleared
# whenever a capture tick sees no face, so the overlay disappears instead of showing a stale box.
_latest_detection: dict[str, list[dict]] = {}

# Capture timestamp of the frame currently reflected in _latest_detection, per feed. With several
# workers processing frames concurrently, an older frame can finish its (slower) pipeline after a
# newer one already updated _latest_detection — this stops that older result from clobbering the
# newer one.
_latest_detection_frame_ts: dict[str, float] = {}

# (time, score) of the last match apps/api declined to keep, per (feed, buronan) — so a lingering
# look-alike below the confirmed threshold isn't asked about again on every capture tick.
_last_declined: dict[tuple[str, str], tuple[float, float]] = {}


async def _api_will_keep(client: httpx.AsyncClient, match: dict) -> bool:
    """Asks apps/api whether the webhook would store this match, before any photo is uploaded.

    Only apps/api knows the answer: the admin-editable threshold as it is right now, and whether
    the feed and buronan still exist. Raises when apps/api can't be asked, so nothing is uploaded.
    """
    response = await client.post(
        f"{settings.express_webhook_url}/precheck",
        headers={"X-Internal-Api-Key": settings.internal_api_key},
        json=match,
        timeout=10.0,
    )
    response.raise_for_status()
    return response.json()["accept"] is True


def get_latest_detections(feed_id: str) -> list[dict] | None:
    detections = _latest_detection.get(feed_id)
    if detections is None:
        return None
    now = time.time()
    return [{**d, "age_seconds": now - d["seen_at"]} for d in detections]


def running_feed_ids() -> list[str]:
    """Feeds whose capture loop is alive right now. apps/api asks this every few seconds and
    re-arms the ones missing, which is how a freshly started (or crashed) engine gets its cameras
    back without anyone restarting the API."""
    return [feed_id for feed_id, task in _running_tasks.items() if not task.done()]


async def start_feed(feed_id: str, rtsp_url: str) -> None:
    existing = _running_tasks.get(feed_id)
    if existing is not None:
        if not existing.done():
            return
        # The capture loop for this feed already ended (crashed, or finished unexpectedly) but was
        # never removed from the registry. Without this, every later re-arm (feed toggled back on,
        # API reboot via armActiveCctvFeeds) returned early here and the feed silently stayed
        # without detection until detection-engine itself was restarted.
        logger.warning("Capture loop untuk feed %s sudah berhenti; memulai ulang.", feed_id)
        await stop_feed(feed_id)
    grabber = _FrameGrabber(rtsp_url)
    grabber.start()
    _grabbers[feed_id] = grabber
    task = asyncio.create_task(_capture_loop(feed_id, grabber))
    task.add_done_callback(lambda t, fid=feed_id: _log_capture_loop_exit(fid, t))
    _running_tasks[feed_id] = task


def _log_capture_loop_exit(feed_id: str, task: asyncio.Task) -> None:
    """Surfaces a capture loop that dies on its own. Workers already catch per-frame errors, so
    reaching here with an exception means something unexpected — it must not stay invisible."""
    if task.cancelled():
        return
    exc = task.exception()
    if exc is not None:
        logger.error("Capture loop untuk feed %s berhenti karena error", feed_id, exc_info=exc)
    else:
        logger.warning("Capture loop untuk feed %s berhenti tanpa diminta", feed_id)


async def stop_feed(feed_id: str) -> None:
    task = _running_tasks.pop(feed_id, None)
    if task:
        task.cancel()
    grabber = _grabbers.pop(feed_id, None)
    if grabber:
        grabber.stop()
    _latest_detection.pop(feed_id, None)
    _latest_detection_frame_ts.pop(feed_id, None)
    _person_tracks.pop(feed_id, None)
    for key in [k for k in _vote_counts if k[0] == feed_id]:
        del _vote_counts[key]
    for key in [k for k in _last_declined if k[0] == feed_id]:
        del _last_declined[key]
    _dwell_tracking.pop(feed_id, None)
    _error_log_state.pop(feed_id, None)


def _preflight_error(rtsp_url: str, timeout: float = 4.0) -> str | None:
    """Raw TCP connect test before handing the URL to OpenCV/ffmpeg.

    cv2.VideoCapture collapses every network-layer failure (bad hostname, closed port,
    unreachable LAN) into the same generic open-timeout, which leaves the operator with
    no idea which of those it actually is. A plain socket connect distinguishes them
    cheaply and fast, so "Cek Koneksi" can say something actionable. Returns None when
    the TCP handshake succeeds (caller should proceed to the real RTSP check via OpenCV).
    """
    parsed = urlsplit(rtsp_url)
    host = parsed.hostname
    port = parsed.port or 554
    if not host:
        return "URL RTSP tidak valid — periksa formatnya (contoh: rtsp://user:pass@192.168.1.10:554/stream1)"

    try:
        with socket.create_connection((host, port), timeout=timeout):
            return None
    except socket.gaierror:
        return f"Host/IP '{host}' tidak ditemukan — periksa kembali alamat IP atau domain kamera"
    except ConnectionRefusedError:
        return f"Kamera menolak koneksi di port {port} — port RTSP salah, atau layanan streaming di kamera sedang mati"
    except (TimeoutError, OSError):
        return (
            f"Kamera di {host}:{port} tidak merespons — kemungkinan kamera mati, "
            "beda jaringan (LAN) dengan server ini, atau diblokir firewall/VPN"
        )


async def check_feed(rtsp_url: str, timeout: float = 12.0) -> dict:
    """One-shot connectivity test: open the stream, read a single frame, release.

    Separate from the long-running capture loop in _capture_loop — this is meant
    to answer "is this URL reachable right now" for the dashboard's "Cek Koneksi"
    button, not to start detection. Bounded by `timeout` because cv2.VideoCapture
    on a bad RTSP URL (wrong host, closed port) can hang far longer than a human
    waiting on a button click should.
    """
    loop = asyncio.get_running_loop()

    preflight_error = await loop.run_in_executor(_check_executor, _preflight_error, rtsp_url)
    if preflight_error:
        return {"ok": False, "error": preflight_error}

    try:
        capture = await asyncio.wait_for(
            loop.run_in_executor(_check_executor, cv2.VideoCapture, rtsp_url), timeout=timeout
        )
    except asyncio.TimeoutError:
        return {
            "ok": False,
            "error": (
                "Waktu habis saat negosiasi stream RTSP — jaringan ke kamera tersambung, tapi kamera "
                "tidak kunjung membalas. Kemungkinan ada koneksi RTSP lain yang masih memegang stream "
                "ini (mis. Mode Fokus atau aplikasi lain), atau kamera sedang sibuk. Coba lagi sesaat lagi."
            ),
        }

    try:
        opened = await loop.run_in_executor(_check_executor, capture.isOpened)
        if not opened:
            return {
                "ok": False,
                "error": (
                    "Jaringan ke kamera berhasil tersambung, tapi stream RTSP ditolak — periksa kembali "
                    "username, password, atau path URL-nya (contoh: /stream1)"
                ),
            }

        try:
            ok, frame = await asyncio.wait_for(loop.run_in_executor(_check_executor, capture.read), timeout=timeout)
        except asyncio.TimeoutError:
            return {
                "ok": False,
                "error": (
                    "Stream berhasil dibuka tapi tidak kunjung mengirim data — koneksi ke kamera ini sedang "
                    "terganggu. Coba tutup Mode Fokus/aplikasi lain yang mungkin sedang menonton kamera "
                    "yang sama, lalu cek koneksi lagi."
                ),
            }

        if not ok or frame is None:
            return {
                "ok": False,
                "error": "Stream terbuka tapi gagal membaca frame — coba cek koneksi lagi, atau restart kamera",
            }

        height, width = frame.shape[:2]
        fps = await loop.run_in_executor(_check_executor, capture.get, cv2.CAP_PROP_FPS)
        encode_ok, jpeg = await loop.run_in_executor(_check_executor, cv2.imencode, ".jpg", frame)
        snapshot_base64 = base64.b64encode(jpeg.tobytes()).decode("ascii") if encode_ok else None

        return {
            "ok": True,
            "width": int(width),
            "height": int(height),
            "fps": float(fps) if fps else None,
            "snapshotBase64": snapshot_base64,
        }
    finally:
        await loop.run_in_executor(_check_executor, capture.release)


class _FrameGrabber:
    """Continuously pulls frames from the RTSP stream on a dedicated thread, keeping
    only the most recent one.

    cv2.VideoCapture buffers decoded frames internally. If we only call .read() once
    every cctv_capture_interval_seconds (the detection cadence), the buffer fills up
    faster than we drain it and every read returns an increasingly stale, queued-up
    frame instead of the live picture — the bbox overlay then looks "stuck" on
    wherever the subject was several seconds ago. Draining continuously here and
    handing _capture_loop only the latest frame keeps detection on the live frame.
    """

    def __init__(self, rtsp_url: str) -> None:
        self._rtsp_url = rtsp_url
        self._lock = threading.Lock()
        self._latest_frame = None
        self._latest_frame_ts = 0.0
        self._stop_event = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True)

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        self._thread.join(timeout=5)

    def take_latest_frame(self):
        """Returns (frame, captured_at) for the most recent frame and clears it, so the
        same frame is never claimed by two workers. Returns (None, 0.0) when nothing new
        has arrived since the last call."""
        with self._lock:
            frame, ts = self._latest_frame, self._latest_frame_ts
            self._latest_frame = None
        return frame, ts

    def _run(self) -> None:
        capture: cv2.VideoCapture | None = None
        while not self._stop_event.is_set():
            if capture is None:
                capture = cv2.VideoCapture(self._rtsp_url)
                if not capture.isOpened():
                    capture.release()
                    capture = None
                    self._stop_event.wait(settings.cctv_capture_interval_seconds)
                    continue

            ok, frame = capture.read()
            if not ok:
                capture.release()
                capture = None
                self._stop_event.wait(1.0)
                continue

            with self._lock:
                self._latest_frame = frame
                self._latest_frame_ts = time.time()

        if capture is not None:
            capture.release()


async def _capture_loop(feed_id: str, grabber: "_FrameGrabber") -> None:
    """Runs cctv_worker_count workers concurrently against the same grabber.

    Each worker just grabs whatever frame is currently freshest and processes it, with no
    fixed cadence of its own — when one worker is mid-pipeline on an older frame, another
    worker is already free to pick up whatever arrived since. Combined with the grabber
    discarding frames nobody claimed in time, this is what lets detection catch back up to
    the live edge of the stream after a slow tick, instead of working through a backlog in
    capture order.
    """
    worker_count = max(1, settings.cctv_worker_count)
    try:
        await asyncio.gather(*(_detection_worker(feed_id, grabber) for _ in range(worker_count)))
    except asyncio.CancelledError:
        pass


# After a frame fails to process (Qdrant/storage/webhook unreachable, etc.), the worker pauses this
# long before taking the next frame, so an outage doesn't turn into a hot loop of failing calls.
_ERROR_BACKOFF_SECONDS = 2.0
# Full tracebacks for repeated failures on the same feed are logged at most this often; failures in
# between are only counted, so a sustained outage doesn't flood the log every frame.
_ERROR_LOG_INTERVAL_SECONDS = 30.0
# Per-feed (last time a traceback was logged, failures suppressed since then).
_error_log_state: dict[str, tuple[float, int]] = {}


def _log_frame_error(feed_id: str) -> None:
    """Must be called from inside an `except` block (uses logger.exception)."""
    now = time.time()
    last_logged, suppressed = _error_log_state.get(feed_id, (0.0, 0))
    if now - last_logged >= _ERROR_LOG_INTERVAL_SECONDS:
        extra = f" ({suppressed} error lain sejak log terakhir)" if suppressed else ""
        logger.exception("Gagal memproses frame untuk feed %s%s", feed_id, extra)
        _error_log_state[feed_id] = (now, 0)
    else:
        _error_log_state[feed_id] = (last_logged, suppressed + 1)


async def _detection_worker(feed_id: str, grabber: "_FrameGrabber") -> None:
    idle_poll_seconds = min(0.5, settings.cctv_capture_interval_seconds)
    while True:
        frame, captured_at = grabber.take_latest_frame()
        if frame is None:
            await asyncio.sleep(idle_poll_seconds)
            continue
        try:
            await _process_frame(feed_id, frame, captured_at)
        except Exception:
            # Previously any single failure here (e.g. a Qdrant Cloud timeout, a Supabase upload
            # error, the API webhook being unreachable) killed this worker with no log at all,
            # and once every worker had died the feed had no detection while the dashboard still
            # showed it as connected. One bad frame is now skipped; the worker keeps going.
            # (CancelledError is not an Exception subclass, so stop_feed still works.)
            _log_frame_error(feed_id)
            await asyncio.sleep(_ERROR_BACKOFF_SECONDS)


def _encode_full_res(frame) -> bytes:
    ok, jpeg = cv2.imencode(".jpg", frame)
    if not ok:
        raise RuntimeError("Gagal encode frame CCTV ke JPEG untuk evidence")
    return jpeg.tobytes()


async def _process_frame(feed_id: str, frame, captured_at: float) -> None:
    loop = asyncio.get_running_loop()

    faces = await loop.run_in_executor(_detection_executor, extract_embeddings, frame)
    frame_height, frame_width = frame.shape[:2]
    if not faces:
        # Only clear the overlay if this is the newest frame processed so far for this feed —
        # otherwise a faster worker on an older, face-less frame could blank out a fresher
        # worker's still-in-flight detection.
        if captured_at >= _latest_detection_frame_ts.get(feed_id, 0.0):
            # No face, but someone whose face matched a moment ago may still be there, turned away.
            followed = await _followed_people(feed_id, frame, [], time.time())
            if followed:
                _latest_detection[feed_id] = followed
            else:
                _latest_detection.pop(feed_id, None)
            _latest_detection_frame_ts[feed_id] = captured_at
        return

    # Search Qdrant for every face in the frame concurrently — each person gets independently
    # matched against the buronan database, not just the single most prominent face.
    # Faces too blurry to judge (embedding None) are never matched; they only move the overlay.
    sharp = [face for face in faces if face.embedding is not None]
    search_results = await asyncio.gather(
        *(loop.run_in_executor(_detection_executor, search_face, face.embedding.tolist(), 1) for face in sharp)
    )

    def normalized(bbox) -> list[float]:
        x1, y1, x2, y2 = bbox
        return [x1 / frame_width, y1 / frame_height, x2 / frame_width, y2 / frame_height]

    matches = []
    for face, results in zip(sharp, search_results):
        best = results[0] if results else None
        matches.append(
            {
                "bbox": normalized(face.bbox),
                "confidence": float(best.score) if best else 0.0,
                "buronan_id": best.payload["buronan_id"] if best else None,
                # The face looks like the other sex, or a generation older/younger, than the
                # enrolled photo it matched: apps/api then asks for a higher score before saving.
                "demographic_mismatch": bool(best)
                and demographics_contradict(face, best.payload.get("male_prob"), best.payload.get("age")),
            }
        )

    if captured_at < _latest_detection_frame_ts.get(feed_id, 0.0):
        # A worker on a newer frame already finished and updated the overlay; don't regress it
        # with this slower, now-stale result. The match-reporting logic below still runs, since
        # a real match is worth recording even if it's no longer the newest frame on screen.
        pass
    else:
        now = time.time()
        scored = [{**m, "seen_at": now, "scored_at": now} for m in matches]
        moved = _follow_blurry_faces(
            [normalized(face.bbox) for face in faces if face.embedding is None],
            _latest_detection.get(feed_id, []),
            now,
        )
        overlay = scored + moved
        _update_dwell_tracking(feed_id, overlay, now)
        followed = await _followed_people(feed_id, frame, overlay, now)
        # Another worker may have finished a newer frame while this one looked for bodies.
        if captured_at >= _latest_detection_frame_ts.get(feed_id, 0.0):
            # Live overlay (Mode Fokus): every face gets a box, regardless of match confidence —
            # the green/yellow/red tiering happens client-side purely from this score.
            _latest_detection[feed_id] = overlay + followed
            _latest_detection_frame_ts[feed_id] = captured_at

    if not matches:
        # Only blurry faces this frame: nothing new is known about who is there, so the streaks
        # below are left as they are rather than reset by one smeared frame.
        return

    candidates = [m for m in matches if m["buronan_id"] is not None and m["confidence"] >= get_report_threshold()]
    if not candidates:
        # Nobody above the report floor this tick — every streak for this feed resets, since a
        # match has to persist across *consecutive* ticks to count (see _VOTES_REQUIRED below).
        for key in [k for k in _vote_counts if k[0] == feed_id]:
            del _vote_counts[key]
        return

    # Multi-frame voting: a (feed, buronan) pair only becomes reportable once it's shown up at
    # >= report threshold for _VOTES_REQUIRED consecutive ticks — a single blip (motion-blur
    # ghosting, a momentary near-duplicate stranger) no longer creates a database row by itself.
    # One vote per buronan per frame (its best face): two faces in the same frame resembling the
    # same person must not count as two consecutive sightings.
    best_per_buronan: dict[str, dict] = {}
    for match in candidates:
        best = best_per_buronan.get(match["buronan_id"])
        if best is None or match["confidence"] > best["confidence"]:
            best_per_buronan[match["buronan_id"]] = match

    seen_pairs = set()
    reportable = []
    for match in best_per_buronan.values():
        pair = (feed_id, match["buronan_id"])
        seen_pairs.add(pair)
        streak = _vote_counts[pair] = _vote_counts.get(pair, 0) + 1
        if streak >= _VOTES_REQUIRED:
            reportable.append(match)
    for key in [k for k in _vote_counts if k[0] == feed_id and k not in seen_pairs]:
        del _vote_counts[key]

    if not reportable:
        return  # seen, but not yet for enough consecutive ticks to trust

    now = time.time()
    to_report = []
    for match in reportable:
        report_key = (feed_id, match["buronan_id"])
        if report_key in _reports_in_flight:
            continue  # the previous sighting of this person is still being saved
        # A match apps/api just declined is only asked about again once the cooldown has
        # passed, or straight away if the face now scores higher than the declined attempt.
        declined = _last_declined.get(report_key)
        if declined and now - declined[0] < settings.cctv_report_cooldown_seconds and match["confidence"] <= declined[1]:
            continue
        _reports_in_flight.add(report_key)
        to_report.append(match)
    if not to_report:
        return

    # Saving a match means asking apps/api, uploading a full-resolution photo and posting the
    # webhook: seconds of network time. Awaiting that here kept this worker away from the camera
    # for as long, and with every worker doing it the on-screen boxes stopped following the face.
    task = asyncio.create_task(_report_matches(feed_id, to_report, frame, now))
    _report_tasks.add(task)
    task.add_done_callback(_report_tasks.discard)


# (feed, buronan) pairs whose match is being saved right now, and the tasks doing it.
_reports_in_flight: set[tuple[str, str]] = set()
_report_tasks: set[asyncio.Task] = set()


async def wait_for_reports() -> None:
    """Waits until every match being saved has finished (or failed)."""
    while _report_tasks:
        await asyncio.gather(*_report_tasks, return_exceptions=True)


async def _report_matches(feed_id: str, matches: list[dict], frame, now: float) -> None:
    loop = asyncio.get_running_loop()
    snapshot_url: str | None = None
    try:
        async with httpx.AsyncClient() as client:
            for match in matches:
                buronan_id = match["buronan_id"]
                score = match["confidence"]
                report = {
                    "cctvFeedId": feed_id,
                    "buronanId": buronan_id,
                    "confidence": score,
                    "demographicMismatch": match.get("demographic_mismatch", False),
                }

                if not await _api_will_keep(client, report):
                    _last_declined[(feed_id, buronan_id)] = (now, score)
                    continue

                if snapshot_url is None:
                    # Evidence snapshot uses the original full-resolution frame, not the downscaled
                    # copy detection ran on — this is the image an officer later reviews.
                    full_res_jpeg = await loop.run_in_executor(None, _encode_full_res, frame)
                    snapshot_url = await loop.run_in_executor(None, upload_snapshot, full_res_jpeg)

                await client.post(
                    settings.express_webhook_url,
                    headers={"X-Internal-Api-Key": settings.internal_api_key},
                    json={**report, "snapshotUrl": snapshot_url},
                    timeout=10.0,
                )
    except Exception:
        # apps/api, storage or the network is down: nothing is saved for these matches, and the
        # person is reported again from a later frame while they stay in view.
        _log_frame_error(feed_id)
    finally:
        for match in matches:
            _reports_in_flight.discard((feed_id, match["buronan_id"]))
