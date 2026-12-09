"""Keeps following a person whose face matched a buronan once the face is no longer visible.

A face match says who someone probably is; it is lost the moment they turn round or walk away.
Their body is still in the picture, so the match is attached to the body box and travels with it
from frame to frame (same camera only). Purely for the live overlay: a followed person is never
saved, voted on or reported — only a face can do that.

All boxes are (x1, y1, x2, y2) normalized to 0..1 of the frame.
"""

from dataclasses import dataclass

import numpy as np

from app.core.person import clothing_similarity

# A body box continues a track when it overlaps where the track last was by at least this much.
_MIN_IOU = 0.3
# A track not seen for longer than this is "lost": it can only be picked up again by clothing.
_ACTIVE_SECONDS = 2.0
# ...and after this long it is forgotten.
_LOST_SECONDS = 20.0
# How long a face match stays attached to a body without the face confirming it again.
CARRY_SECONDS = 60.0
# Picking a lost track up again needs clothing this similar, and clearly more similar than the
# runner-up. On a sample photo different people scored 0.55-0.79 against each other and the same
# person 0.81, so clothing alone is weak evidence: it is only ever used for this.
_MIN_CLOTHING_SIMILARITY = 0.8
_CLOTHING_MARGIN = 0.1
# A sharp face on a followed body scoring below this says "not them": the match is dropped.
_CLEARLY_SOMEONE_ELSE = 0.2

Box = tuple[float, float, float, float]


@dataclass
class _Track:
    box: Box
    signature: np.ndarray | None
    last_seen: float
    buronan_id: str | None = None
    confidence: float = 0.0
    identified_at: float = 0.0

    def identified(self, now: float) -> bool:
        return self.buronan_id is not None and now - self.identified_at <= CARRY_SECONDS


def _iou(a: Box, b: Box) -> float:
    width = min(a[2], b[2]) - max(a[0], b[0])
    height = min(a[3], b[3]) - max(a[1], b[1])
    if width <= 0 or height <= 0:
        return 0.0
    overlap = width * height
    return overlap / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - overlap)


def _holds_face(body: Box, face: Box) -> bool:
    """Whether `face` is this body's own face: its centre lies in the upper half of the body box."""
    cx, cy = (face[0] + face[2]) / 2, (face[1] + face[3]) / 2
    return body[0] <= cx <= body[2] and body[1] <= cy <= (body[1] + body[3]) / 2


class FeedTracks:
    """The people being followed on one camera."""

    def __init__(self) -> None:
        self._tracks: list[_Track] = []

    def following(self, now: float) -> bool:
        """Whether anyone with a face match is still being followed, i.e. whether it is worth
        looking for bodies in the next frame at all."""
        return any(t.identified(now) and now - t.last_seen <= _LOST_SECONDS for t in self._tracks)

    def update(
        self,
        people: list[tuple[Box, np.ndarray | None]],
        faces: list[dict],
        similar_threshold: float,
        now: float,
    ) -> list[dict]:
        """`people`: this frame's body boxes with their clothing signature. `faces`: this frame's
        faces as overlay entries (`bbox`, `confidence`, `buronan_id`; blurry ones have
        `scored_at` 0). Returns overlay entries for followed people whose face is not visible."""
        self._tracks = [t for t in self._tracks if now - t.last_seen <= _LOST_SECONDS]
        active = [t for t in self._tracks if now - t.last_seen <= _ACTIVE_SECONDS]
        lost = [t for t in self._tracks if now - t.last_seen > _ACTIVE_SECONDS and t.identified(now)]

        # 1. Continue tracks by position, best overlaps first.
        pairs = sorted(
            ((_iou(t.box, box), ti, pi) for ti, t in enumerate(active) for pi, (box, _) in enumerate(people)),
            reverse=True,
        )
        assigned: dict[int, _Track] = {}
        taken: set[int] = set()
        for overlap, ti, pi in pairs:
            if overlap < _MIN_IOU:
                break
            if ti in taken or pi in assigned:
                continue
            taken.add(ti)
            assigned[pi] = active[ti]

        # 2. A body nobody continued may be a followed person coming back into view.
        for pi, (_, signature) in enumerate(people):
            if pi in assigned or signature is None:
                continue
            scored = sorted(
                ((clothing_similarity(signature, t.signature), i) for i, t in enumerate(lost) if t.signature is not None),
                reverse=True,
            )
            if not scored or scored[0][0] < _MIN_CLOTHING_SIMILARITY:
                continue
            if len(scored) > 1 and scored[0][0] - scored[1][0] < _CLOTHING_MARGIN:
                continue
            assigned[pi] = lost.pop(scored[0][1])

        seen: list[_Track] = []
        for pi, (box, signature) in enumerate(people):
            track = assigned.get(pi)
            if track is None:
                track = _Track(box=box, signature=signature, last_seen=now)
                self._tracks.append(track)
            else:
                track.box, track.last_seen = box, now
                if signature is not None:
                    track.signature = signature
            seen.append(track)

        # 3. Faces decide who a body is: a match attaches, a clear non-match detaches. People
        # standing close have overlapping boxes, so each face goes to one body only: the one whose
        # head position (top centre) is nearest to it.
        faces_of: dict[int, list[dict]] = {}
        for face in faces:
            bbox = tuple(face["bbox"])
            holders = [t for t in seen if _holds_face(t.box, bbox)]
            if holders:
                cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
                owner = min(holders, key=lambda t: ((t.box[0] + t.box[2]) / 2 - cx) ** 2 + (t.box[1] - cy) ** 2)
                faces_of.setdefault(id(owner), []).append(face)

        faceless = []
        for track in seen:
            own_faces = faces_of.get(id(track), [])
            sharp = [f for f in own_faces if f.get("scored_at", 0.0) == now]
            if sharp:
                best = max(sharp, key=lambda f: f["confidence"])
                if best["buronan_id"] is not None and best["confidence"] >= similar_threshold:
                    track.buronan_id, track.confidence, track.identified_at = (
                        best["buronan_id"],
                        best["confidence"],
                        now,
                    )
                elif best["confidence"] < _CLEARLY_SOMEONE_ELSE:
                    track.buronan_id = None
            if not own_faces and track.identified(now):
                faceless.append(track)

        return [
            {
                "bbox": list(t.box),
                "confidence": t.confidence,
                "buronan_id": t.buronan_id,
                "seen_at": now,
                "tracked": True,
            }
            for t in faceless
        ]
