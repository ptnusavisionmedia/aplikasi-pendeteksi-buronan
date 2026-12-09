"""A snapshot may only be uploaded for a match apps/api will keep, as answered by
POST /detections/webhook/precheck — otherwise a passer-by's photo stays in storage with no database
row pointing at it. Models, Qdrant, storage and the API are faked.

Run from services/detection-engine:  .venv/Scripts/python.exe -m unittest discover tests
"""

import unittest
from types import SimpleNamespace
from unittest import mock

import numpy as np

from app.core.face import FaceMatch
from app.services import cctv_stream


class SnapshotUploadTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        for state in (
            cctv_stream._vote_counts,
            cctv_stream._latest_detection,
            cctv_stream._latest_detection_frame_ts,
            cctv_stream._last_declined,
            cctv_stream._dwell_tracking,
            cctv_stream._reports_in_flight,
        ):
            state.clear()
        # Full of fine detail, so nothing in it counts as blurry.
        self.frame = np.random.default_rng(0).integers(0, 255, (480, 640, 3), dtype=np.uint8)
        self.score = 0.8
        self.answer = True  # what apps/api says to the precheck; None = unreachable
        self.asked, self.uploads, self.reports = [], [], []
        self.ticks = 0
        test = self

        class FakeClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *exc):
                return False

            async def post(self, url, **kwargs):
                if not url.endswith("/precheck"):
                    test.reports.append(kwargs["json"])
                    return None
                if test.answer is None:
                    raise cctv_stream.httpx.ConnectError("API mati")
                test.asked.append(kwargs["json"])
                return SimpleNamespace(raise_for_status=lambda: None, json=lambda: {"accept": test.answer})

        face = FaceMatch(np.zeros(512), (10.0, 10.0, 100.0, 100.0))
        for target, replacement in (
            ("extract_embeddings", lambda _image: [face]),
            ("search_face", lambda *_: [SimpleNamespace(score=self.score, payload={"buronan_id": "buronan-a"})]),
            ("get_report_threshold", lambda: 0.5),
            ("_find_people", lambda frame: []),
            ("upload_snapshot", lambda jpeg: self.uploads.append(jpeg) or "http://storage/snapshot.jpg"),
        ):
            patcher = mock.patch.object(cctv_stream, target, replacement)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch.object(cctv_stream.httpx, "AsyncClient", FakeClient)
        patcher.start()
        self.addCleanup(patcher.stop)

    async def tick(self, times=1):
        for _ in range(times):
            self.ticks += 1
            await cctv_stream._process_frame("feed", self.frame, float(self.ticks))
            await cctv_stream.wait_for_reports()  # saving runs in the background

    async def test_accepted_match_is_uploaded_and_reported(self):
        await self.tick(2)

        self.assertEqual(len(self.uploads), 1)
        self.assertEqual([r["snapshotUrl"] for r in self.reports], ["http://storage/snapshot.jpg"])

    async def test_declined_match_uploads_nothing(self):
        self.answer = False

        await self.tick(2)

        self.assertEqual(len(self.asked), 1)
        self.assertEqual((self.uploads, self.reports), ([], []))

    async def test_unreachable_api_uploads_nothing(self):
        self.answer = None

        with self.assertLogs("cctv_stream", level="ERROR"):
            await self.tick(2)

        self.assertEqual((self.uploads, self.reports), ([], []))
        # The match is free to be reported again once apps/api is back.
        self.answer = True
        await self.tick()
        self.assertEqual(len(self.reports), 1)

    async def test_declined_match_is_asked_again_only_when_the_score_rises(self):
        self.answer, self.score = False, 0.6
        await self.tick(5)
        self.assertEqual(len(self.asked), 1)

        self.answer, self.score = True, 0.8
        await self.tick()

        self.assertEqual(len(self.asked), 2)
        self.assertEqual(len(self.uploads), 1)


if __name__ == "__main__":
    unittest.main()
