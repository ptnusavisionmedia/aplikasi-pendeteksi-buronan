"""Live-CCTV face pipeline and multi-frame voting, with the InsightFace models, Qdrant, storage
and the API webhook faked — no model download or running service needed.

Run from services/detection-engine:  .venv/Scripts/python.exe -m unittest discover tests
"""

import unittest
from types import SimpleNamespace
from unittest import mock

import numpy as np
from insightface.utils.face_align import arcface_dst

from app.core import face
from app.services import cctv_stream


def noise(width: int, height: int) -> np.ndarray:
    """A frame full of fine detail, so nothing in it counts as blurry."""
    return np.random.default_rng(0).integers(0, 255, (height, width, 3), dtype=np.uint8)


class FakeDetector:
    """Reports the given native-frame face boxes in the coordinates of whatever image it is
    handed, the way the real detector does."""

    def __init__(self, native_boxes, native_width):
        self.native_boxes = native_boxes
        self.native_width = native_width
        self.seen_shape = None

    def detect(self, image, max_num=0, metric="default"):
        self.seen_shape = image.shape
        scale = image.shape[1] / self.native_width
        boxes = np.array([[*box, 0.9] for box in self.native_boxes], dtype=np.float32).reshape(-1, 5)
        boxes[:, :4] *= scale
        keypoints = np.array(
            [arcface_dst / 112 * [x2 - x1, y2 - y1] + [x1, y1] for x1, y1, x2, y2 in self.native_boxes],
            dtype=np.float32,
        )
        return boxes, keypoints * scale


class FakeRecognition:
    def __init__(self):
        self.regions = []
        self.landmarks = []

    def get(self, image, detected_face):
        self.regions.append(image.shape)
        self.landmarks.append(detected_face.kps)
        detected_face.embedding = np.ones(512, dtype=np.float32)


class ExtractEmbeddingsTest(unittest.TestCase):
    def run_pipeline(self, frame, boxes):
        detector = FakeDetector(boxes, frame.shape[1])
        recognition = FakeRecognition()
        app = SimpleNamespace(det_model=detector, models={"recognition": recognition})
        with mock.patch.object(face, "get_face_app", return_value=app):
            return face.extract_embeddings(frame), detector, recognition

    def test_face_size_is_measured_on_the_native_frame(self):
        # 100 px wide on a 1080p camera is only 50 px on the 960 px detection copy.
        matches, detector, recognition = self.run_pipeline(noise(1920, 1080), [(800, 400, 900, 520)])

        self.assertEqual(detector.seen_shape, (540, 960, 3))
        self.assertEqual(len(matches), 1)
        np.testing.assert_allclose(matches[0].bbox, (800, 400, 900, 520), atol=0.5)
        self.assertEqual(matches[0].embedding.shape, (512,))
        # Recognition got the face plus padding at native resolution, with landmarks inside it.
        height, width = recognition.regions[0][:2]
        self.assertAlmostEqual(width, 200, delta=2)
        self.assertAlmostEqual(height, 240, delta=2)
        self.assertTrue((recognition.landmarks[0] >= 0).all())
        self.assertTrue((recognition.landmarks[0] <= [width, height]).all())

    def test_too_small_faces_never_reach_recognition(self):
        matches, _, recognition = self.run_pipeline(noise(1920, 1080), [(800, 400, 870, 480)])

        self.assertEqual(matches, [])
        self.assertEqual(recognition.regions, [])

    def test_only_the_five_largest_faces_are_embedded_on_cpu(self):
        boxes = [(i * 250, 100, i * 250 + 90 + i * 10, 220) for i in range(7)]

        with mock.patch.object(face, "_choice", SimpleNamespace(device="cpu")):
            matches, _, recognition = self.run_pipeline(noise(1920, 1080), boxes)

        self.assertEqual(len(recognition.regions), face.MAX_FACES_CPU)
        widths = [round(m.bbox[2] - m.bbox[0]) for m in matches]
        self.assertEqual(widths, [150, 140, 130, 120, 110])

    def test_gpu_embeds_up_to_twenty_faces(self):
        boxes = [(x * 200, y * 200, x * 200 + 100, y * 200 + 130) for y in range(3) for x in range(8)]

        with mock.patch.object(face, "_choice", SimpleNamespace(device="gpu")):
            matches, _, _ = self.run_pipeline(noise(1920, 1080), boxes)

        self.assertEqual(len(boxes), 24)
        self.assertEqual(len(matches), 20)

    def test_face_touching_the_frame_edge(self):
        matches, _, _ = self.run_pipeline(noise(1280, 720), [(-10, -5, 110, 130)])

        self.assertEqual(len(matches), 1)

    def test_all_faces_blurry_is_not_the_same_as_no_face(self):
        flat = np.full((1080, 1920, 3), 128, dtype=np.uint8)

        matches, _, recognition = self.run_pipeline(flat, [(800, 400, 920, 540)])

        self.assertIsNone(matches)
        self.assertEqual(recognition.regions, [])

    def test_no_face(self):
        matches, _, _ = self.run_pipeline(noise(640, 480), [])

        self.assertEqual(matches, [])

    def test_only_detection_and_recognition_models_are_loaded(self):
        with (
            mock.patch.object(face, "_choice", None),
            mock.patch.object(face.settings, "face_device", "cpu"),
            mock.patch.object(face, "FaceAnalysis") as analysis,
        ):
            face.get_face_app()

        self.assertEqual(analysis.call_args.kwargs["allowed_modules"], ["detection", "recognition"])


class VotingTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        for state in (
            cctv_stream._vote_counts,
            cctv_stream._latest_detection,
            cctv_stream._latest_detection_frame_ts,
            cctv_stream._last_declined,
            cctv_stream._dwell_tracking,
        ):
            state.clear()
        self.frame = np.zeros((1080, 1920, 3), dtype=np.uint8)
        self.reports = []
        reports = self.reports

        class FakeClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *exc):
                return False

            async def post(self, url, **kwargs):
                if url.endswith("/precheck"):  # apps/api keeps matches from its threshold up
                    accept = kwargs["json"]["confidence"] >= 0.7
                    return SimpleNamespace(raise_for_status=lambda: None, json=lambda: {"accept": accept})
                reports.append(kwargs["json"])

        self.faces = []
        self.scores = []
        for target, replacement in (
            ("extract_embeddings", lambda frame: self.faces),
            ("search_face", self.search),
            ("get_report_threshold", lambda: 0.5),
            ("upload_snapshot", lambda jpeg: "http://storage/snapshot.jpg"),
        ):
            patcher = mock.patch.object(cctv_stream, target, replacement)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch.object(cctv_stream.httpx, "AsyncClient", FakeClient)
        patcher.start()
        self.addCleanup(patcher.stop)

    def search(self, embedding, limit):
        # The fake embedding's first value says which score this face gets.
        return [SimpleNamespace(score=self.scores[int(embedding[0])], payload={"buronan_id": "buronan-a"})]

    def two_faces_matching_the_same_buronan(self):
        self.scores = [0.75, 0.82]
        self.faces = [
            face.FaceMatch(np.array([i], dtype=np.float32), (100.0 + i * 500, 100.0, 220.0 + i * 500, 240.0))
            for i in range(2)
        ]

    async def test_two_faces_in_one_frame_are_one_vote(self):
        self.two_faces_matching_the_same_buronan()

        await cctv_stream._process_frame("feed", self.frame, 1.0)

        self.assertEqual(self.reports, [])

    async def test_second_frame_reports_once_with_the_best_score(self):
        self.two_faces_matching_the_same_buronan()

        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream._process_frame("feed", self.frame, 2.0)

        self.assertEqual([r["confidence"] for r in self.reports], [0.82])
        # Overlay boxes stay normalized to 0..1 of the native frame.
        np.testing.assert_allclose(
            cctv_stream._latest_detection["feed"][0]["bbox"],
            [100 / 1920, 100 / 1080, 220 / 1920, 240 / 1080],
        )

    async def test_blurry_frame_keeps_the_overlay_and_empty_frame_clears_it(self):
        self.two_faces_matching_the_same_buronan()
        await cctv_stream._process_frame("feed", self.frame, 1.0)

        self.faces = None
        await cctv_stream._process_frame("feed", self.frame, 2.0)
        self.assertIn("feed", cctv_stream._latest_detection)

        self.faces = []
        await cctv_stream._process_frame("feed", self.frame, 3.0)
        self.assertNotIn("feed", cctv_stream._latest_detection)


if __name__ == "__main__":
    unittest.main()
