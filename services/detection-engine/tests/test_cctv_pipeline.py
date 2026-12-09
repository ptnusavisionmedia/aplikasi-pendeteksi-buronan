"""Live-CCTV face pipeline and multi-frame voting, with the InsightFace models, Qdrant, storage
and the API webhook faked — no model download or running service needed.

Run from services/detection-engine:  .venv/Scripts/python.exe -m unittest discover tests
"""

import threading
import unittest
from types import SimpleNamespace
from unittest import mock

import cv2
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
        matches, _, recognition = self.run_pipeline(noise(1920, 1080), [(800, 400, 828, 436)])

        self.assertEqual(matches, [])
        self.assertEqual(recognition.regions, [])

    def test_a_thirty_five_pixel_face_is_matched(self):
        matches, _, _ = self.run_pipeline(noise(1920, 1080), [(800, 400, 835, 444)])

        self.assertEqual(len(matches), 1)

    def test_enrolment_photos_keep_the_stricter_size_limit(self):
        found = mock.Mock()
        found.bbox = np.array([100, 100, 160, 170], dtype=np.float32)  # 60 px wide
        app = SimpleNamespace(get=lambda image: [found])
        ok, encoded = cv2.imencode(".png", noise(640, 480))
        self.assertTrue(ok)

        with mock.patch.object(face, "get_face_app", return_value=app):
            with self.assertRaises(face.LowQualityFaceError):
                face.extract_embedding(encoded.tobytes())

    def test_only_the_five_largest_faces_are_embedded_on_cpu(self):
        boxes = [(i * 250, 100, i * 250 + 90 + i * 10, 220) for i in range(7)]

        with mock.patch.object(face, "_choice", SimpleNamespace(device="cpu")):
            matches, _, recognition = self.run_pipeline(noise(1920, 1080), boxes)

        self.assertEqual(len(recognition.regions), face.MAX_FACES_CPU)
        widths = [round(m.bbox[2] - m.bbox[0]) for m in matches]
        self.assertEqual(widths, [150, 140, 130, 120, 110])

    def test_gpu_embeds_up_to_forty_faces(self):
        boxes = [(x * 200, y * 200, x * 200 + 100, y * 200 + 130) for y in range(5) for x in range(9)]

        with mock.patch.object(face, "_choice", SimpleNamespace(device="gpu")):
            matches, _, _ = self.run_pipeline(noise(1920, 1080), boxes)

        self.assertEqual(len(boxes), 45)
        self.assertEqual(len(matches), 40)

    def test_face_touching_the_frame_edge(self):
        matches, _, _ = self.run_pipeline(noise(1280, 720), [(-10, -5, 110, 130)])

        self.assertEqual(len(matches), 1)

    def test_a_blurry_face_keeps_its_box_but_is_not_embedded(self):
        flat = np.full((1080, 1920, 3), 128, dtype=np.uint8)

        matches, _, recognition = self.run_pipeline(flat, [(800, 400, 920, 540)])

        self.assertEqual(len(matches), 1)
        self.assertIsNone(matches[0].embedding)
        np.testing.assert_allclose(matches[0].bbox, (800, 400, 920, 540), atol=0.5)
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

        self.assertEqual(
            analysis.call_args.kwargs["allowed_modules"], ["detection", "recognition", "genderage"]
        )


class DemographicsTest(unittest.TestCase):
    def probe(self, male_prob, age, width=100.0):
        return face.FaceMatch(np.zeros(1, dtype=np.float32), (0.0, 0.0, width, width), male_prob, age)

    def test_opposite_sex_counts_only_when_both_guesses_are_sure(self):
        self.assertTrue(face.demographics_contradict(self.probe(0.97, 30), 0.03, 30))
        self.assertFalse(face.demographics_contradict(self.probe(0.97, 30), 0.30, 30))
        self.assertFalse(face.demographics_contradict(self.probe(0.60, 30), 0.03, 30))

    def test_a_generation_apart_in_age(self):
        self.assertTrue(face.demographics_contradict(self.probe(0.97, 15), 0.97, 45))
        self.assertFalse(face.demographics_contradict(self.probe(0.97, 35), 0.97, 45))

    def test_age_is_ignored_on_a_small_face(self):
        self.assertFalse(face.demographics_contradict(self.probe(0.97, 15, width=40.0), 0.97, 45))

    def test_photo_enrolled_without_a_guess_never_contradicts(self):
        self.assertFalse(face.demographics_contradict(self.probe(0.97, 30), None, None))
        self.assertFalse(face.demographics_contradict(self.probe(None, None), 0.03, 60))

    def test_the_model_output_becomes_a_probability_and_years(self):
        model = SimpleNamespace(
            input_size=(96, 96),
            input_std=1.0,
            input_mean=0.0,
            input_name="data",
            output_names=["out"],
            session=SimpleNamespace(run=lambda names, feed: [np.array([[-3.0, 3.0, 0.41]], dtype=np.float32)]),
        )
        app = SimpleNamespace(models={"genderage": model})

        male_prob, age = face._estimate_demographics(app, noise(640, 480), np.array([100, 100, 200, 220]))

        self.assertAlmostEqual(male_prob, 1 / (1 + np.exp(-6.0)), places=5)
        self.assertEqual(age, 41)


class VotingTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        for state in (
            cctv_stream._vote_counts,
            cctv_stream._latest_detection,
            cctv_stream._latest_detection_frame_ts,
            cctv_stream._last_declined,
            cctv_stream._dwell_tracking,
            cctv_stream._person_tracks,
            cctv_stream._reports_in_flight,
            cctv_stream._error_log_state,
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
        self.people = []
        for target, replacement in (
            ("extract_embeddings", lambda frame: self.faces),
            ("search_face", self.search),
            ("get_report_threshold", lambda: 0.5),
            ("_find_people", lambda frame: self.people),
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
        payload = {"buronan_id": "buronan-a", **getattr(self, "enrolled", {})}
        return [SimpleNamespace(score=self.scores[int(embedding[0])], payload=payload)]

    def two_faces_matching_the_same_buronan(self):
        self.scores = [0.75, 0.82]
        self.faces = [
            face.FaceMatch(np.array([i], dtype=np.float32), (100.0 + i * 500, 100.0, 220.0 + i * 500, 240.0))
            for i in range(2)
        ]

    async def test_two_faces_in_one_frame_are_one_vote(self):
        self.two_faces_matching_the_same_buronan()

        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream.wait_for_reports()

        self.assertEqual(self.reports, [])

    async def test_second_frame_reports_once_with_the_best_score(self):
        self.two_faces_matching_the_same_buronan()

        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream.wait_for_reports()
        await cctv_stream._process_frame("feed", self.frame, 2.0)
        await cctv_stream.wait_for_reports()

        self.assertEqual([r["confidence"] for r in self.reports], [0.82])
        # Overlay boxes stay normalized to 0..1 of the native frame.
        np.testing.assert_allclose(
            cctv_stream._latest_detection["feed"][0]["bbox"],
            [100 / 1920, 100 / 1080, 220 / 1920, 240 / 1080],
        )

    async def test_a_match_that_looks_like_someone_else_is_reported_as_such(self):
        self.scores = [0.8]
        self.faces = [face.FaceMatch(np.array([0], dtype=np.float32), (100.0, 100.0, 220.0, 240.0), 0.02, 30)]
        self.enrolled = {"male_prob": 0.98, "age": 30}

        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream._process_frame("feed", self.frame, 2.0)
        await cctv_stream.wait_for_reports()

        self.assertEqual([r["demographicMismatch"] for r in self.reports], [True])

    async def test_blurry_frame_moves_the_box_and_empty_frame_clears_it(self):
        self.two_faces_matching_the_same_buronan()
        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream.wait_for_reports()

        # The first person walks 100 px to the right and is motion-blurred; the second is gone.
        self.faces = [face.FaceMatch(None, (200.0, 100.0, 320.0, 240.0))]
        await cctv_stream._process_frame("feed", self.frame, 2.0)
        await cctv_stream.wait_for_reports()
        overlay = cctv_stream._latest_detection["feed"]
        self.assertEqual(len(overlay), 1)
        np.testing.assert_allclose(overlay[0]["bbox"], [200 / 1920, 100 / 1080, 320 / 1920, 240 / 1080])
        self.assertEqual(overlay[0]["confidence"], 0.75)  # still the score from the sharp frame

        self.faces = []
        await cctv_stream._process_frame("feed", self.frame, 3.0)
        await cctv_stream.wait_for_reports()
        self.assertNotIn("feed", cctv_stream._latest_detection)

    async def test_a_blurry_face_nobody_matched_before_shows_no_score(self):
        self.faces = [face.FaceMatch(None, (200.0, 100.0, 320.0, 240.0))]

        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream.wait_for_reports()

        overlay = cctv_stream._latest_detection["feed"]
        self.assertEqual((overlay[0]["confidence"], overlay[0]["buronan_id"]), (0.0, None))
        self.assertEqual(self.reports, [])

    async def test_a_borrowed_score_expires(self):
        self.two_faces_matching_the_same_buronan()
        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream.wait_for_reports()
        for entry in cctv_stream._latest_detection["feed"]:
            entry["scored_at"] -= cctv_stream._FOLLOW_SCORE_MAX_AGE_SECONDS + 1

        self.faces = [face.FaceMatch(None, (110.0, 100.0, 230.0, 240.0))]
        await cctv_stream._process_frame("feed", self.frame, 2.0)
        await cctv_stream.wait_for_reports()

        self.assertEqual(cctv_stream._latest_detection["feed"][0]["confidence"], 0.0)

    async def test_a_blurry_frame_does_not_reset_the_vote(self):
        self.two_faces_matching_the_same_buronan()
        sharp = self.faces
        await cctv_stream._process_frame("feed", self.frame, 1.0)
        await cctv_stream.wait_for_reports()

        self.faces = [face.FaceMatch(None, (110.0, 100.0, 230.0, 240.0))]
        await cctv_stream._process_frame("feed", self.frame, 2.0)
        await cctv_stream.wait_for_reports()
        self.faces = sharp
        await cctv_stream._process_frame("feed", self.frame, 3.0)
        await cctv_stream.wait_for_reports()

        self.assertEqual([r["confidence"] for r in self.reports], [0.82])

    async def test_saving_a_match_does_not_hold_up_the_next_frame(self):
        self.two_faces_matching_the_same_buronan()
        # The upload stays busy until the test lets it go, so "still being saved" does not depend
        # on how fast this machine happens to be.
        upload_may_finish = threading.Event()

        def slow_upload(jpeg):
            upload_may_finish.wait(10)
            return "http://storage/snapshot.jpg"

        patcher = mock.patch.object(cctv_stream, "upload_snapshot", slow_upload)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(upload_may_finish.set)
        await cctv_stream._process_frame("feed", self.frame, 1.0)

        # Frames 2 and 3 arrive before the first report has been saved.
        await cctv_stream._process_frame("feed", self.frame, 2.0)
        self.assertEqual(self.reports, [])  # back at the camera, saving still under way
        await cctv_stream._process_frame("feed", self.frame, 3.0)
        upload_may_finish.set()
        await cctv_stream.wait_for_reports()

        self.assertEqual(len(self.reports), 1)  # the same sighting is not saved twice at once


if __name__ == "__main__":
    unittest.main()
