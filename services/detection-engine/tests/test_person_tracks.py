"""Following a person by their body after their face matched.

    .venv/Scripts/python.exe -m unittest discover -s tests
"""

import unittest
from unittest import mock

import numpy as np

from app.core import person
from app.services import cctv_stream
from app.services.person_tracks import CARRY_SECONDS, FeedTracks

RED = np.array([1.0, 0.0, 1.0, 0.0], dtype=np.float32)
BLUE = np.array([0.0, 1.0, 0.0, 1.0], dtype=np.float32)
PURPLE = np.array([0.5, 0.5, 0.5, 0.5], dtype=np.float32)


def face_in(body, confidence, buronan_id="buronan-a", now=0.0, sharp=True):
    """A face at the top centre of `body`."""
    x1, y1, x2, y2 = body
    cx, width = (x1 + x2) / 2, (x2 - x1) / 4
    return {
        "bbox": [cx - width / 2, y1 + 0.01, cx + width / 2, y1 + 0.01 + width],
        "confidence": confidence,
        "buronan_id": buronan_id,
        "scored_at": now if sharp else 0.0,
    }


class FeedTracksTest(unittest.TestCase):
    def setUp(self):
        self.tracks = FeedTracks()
        self.body = (0.40, 0.30, 0.50, 0.80)

    def match(self, now=0.0, confidence=0.8):
        return self.tracks.update([(self.body, RED)], [face_in(self.body, confidence, now=now)], 0.5, now)

    def test_a_visible_face_needs_no_body_box(self):
        self.assertEqual(self.match(), [])
        self.assertTrue(self.tracks.following(0.0))

    def test_the_match_stays_on_the_body_when_the_face_is_gone(self):
        self.match()
        moved = (0.43, 0.30, 0.53, 0.80)

        followed = self.tracks.update([(moved, RED)], [], 0.5, 1.0)

        self.assertEqual(len(followed), 1)
        self.assertEqual(followed[0]["bbox"], list(moved))
        self.assertEqual(followed[0]["buronan_id"], "buronan-a")
        self.assertEqual(followed[0]["confidence"], 0.8)
        self.assertTrue(followed[0]["tracked"])

    def test_someone_who_never_matched_is_not_followed(self):
        self.tracks.update([(self.body, RED)], [face_in(self.body, 0.3)], 0.5, 0.0)

        self.assertEqual(self.tracks.update([(self.body, RED)], [], 0.5, 1.0), [])
        self.assertFalse(self.tracks.following(1.0))

    def test_a_bystander_next_to_the_match_is_not_followed(self):
        other = (0.70, 0.30, 0.80, 0.80)
        self.tracks.update([(self.body, RED), (other, BLUE)], [face_in(self.body, 0.8)], 0.5, 0.0)

        followed = self.tracks.update([(self.body, RED), (other, BLUE)], [], 0.5, 1.0)

        self.assertEqual([f["bbox"] for f in followed], [list(self.body)])

    def test_overlapping_bodies_share_one_face_with_its_own_body_only(self):
        behind = (0.44, 0.28, 0.56, 0.80)  # overlaps, and its upper half contains the same face
        self.tracks.update([(self.body, RED), (behind, BLUE)], [face_in(self.body, 0.8)], 0.5, 0.0)

        followed = self.tracks.update([(self.body, RED), (behind, BLUE)], [], 0.5, 1.0)

        self.assertEqual([f["bbox"] for f in followed], [list(self.body)])

    def test_a_clear_non_match_on_the_same_body_stops_the_following(self):
        self.match()

        self.tracks.update([(self.body, RED)], [face_in(self.body, 0.05, now=1.0)], 0.5, 1.0)

        self.assertEqual(self.tracks.update([(self.body, RED)], [], 0.5, 2.0), [])

    def test_a_blurry_face_neither_confirms_nor_denies(self):
        self.match()

        followed = self.tracks.update([(self.body, RED)], [face_in(self.body, 0.0, None, sharp=False)], 0.5, 1.0)

        self.assertEqual(followed, [])  # the face box is on screen, no body box needed
        self.assertEqual(len(self.tracks.update([(self.body, RED)], [], 0.5, 2.0)), 1)

    def test_the_match_expires_without_a_new_face(self):
        self.match()
        for second in range(1, int(CARRY_SECONDS) + 3):
            followed = self.tracks.update([(self.body, RED)], [], 0.5, float(second))

        self.assertEqual(followed, [])
        self.assertFalse(self.tracks.following(CARRY_SECONDS + 2))

    def test_coming_back_after_being_hidden_is_recognised_by_clothing(self):
        self.match()
        elsewhere = (0.10, 0.30, 0.20, 0.80)

        followed = self.tracks.update([(elsewhere, RED)], [], 0.5, 6.0)

        self.assertEqual([f["buronan_id"] for f in followed], ["buronan-a"])

    def test_different_clothes_elsewhere_are_a_stranger(self):
        self.match()

        self.assertEqual(self.tracks.update([((0.10, 0.30, 0.20, 0.80), BLUE)], [], 0.5, 6.0), [])

    def test_clothing_that_fits_two_followed_people_picks_neither(self):
        second = (0.70, 0.30, 0.80, 0.80)
        self.tracks.update(
            [(self.body, PURPLE), (second, PURPLE)],
            [face_in(self.body, 0.8, "buronan-a"), face_in(second, 0.8, "buronan-b")],
            0.5,
            0.0,
        )

        self.assertEqual(self.tracks.update([((0.10, 0.30, 0.20, 0.80), PURPLE)], [], 0.5, 6.0), [])


class DecodePeopleTest(unittest.TestCase):
    def raw_with(self, index, objectness, person_score, other_score=0.0):
        raw = np.zeros((8400, 85), dtype=np.float32)
        raw[index, :4] = (0.5, 0.5, np.log(4.0), np.log(8.0))  # 4 x 8 cells of stride 8
        raw[index, 4] = objectness
        raw[index, 5] = person_score
        raw[index, 6] = other_score
        return raw

    def test_a_person_box_is_scaled_back_to_the_frame(self):
        index = 10 * 80 + 20  # stride-8 grid cell (x=20, y=10)

        boxes = person.decode_people(self.raw_with(index, 0.9, 0.9), ratio=0.5)

        self.assertEqual(len(boxes), 1)
        np.testing.assert_allclose(boxes[0], (296, 104, 360, 232), atol=0.01)

    def test_other_objects_and_weak_boxes_are_ignored(self):
        self.assertEqual(person.decode_people(self.raw_with(0, 0.9, 0.1, other_score=0.9), 1.0), [])
        self.assertEqual(person.decode_people(self.raw_with(0, 0.6, 0.6), 1.0), [])


class ClothingTest(unittest.TestCase):
    def frame(self, top_colour, bottom_colour):
        image = np.full((400, 400, 3), 90, dtype=np.uint8)
        image[115:200, 100:200] = top_colour
        image[200:300, 100:200] = bottom_colour
        return image

    def test_same_clothes_score_higher_than_different_clothes(self):
        box = (100.0, 100.0, 200.0, 300.0)
        red_blue = person.clothing_signature(self.frame((0, 0, 200), (200, 0, 0)), box)
        again = person.clothing_signature(self.frame((0, 0, 190), (190, 0, 0)), box)
        green_white = person.clothing_signature(self.frame((0, 200, 0), (240, 240, 240)), box)

        self.assertGreater(person.clothing_similarity(red_blue, again), 0.9)
        self.assertLess(person.clothing_similarity(red_blue, green_white), 0.4)

    def test_a_sliver_of_a_person_has_no_signature(self):
        self.assertIsNone(person.clothing_signature(self.frame((0, 0, 200), (200, 0, 0)), (100.0, 100.0, 105.0, 300.0)))


class OverlayTest(unittest.IsolatedAsyncioTestCase):
    """The capture loop shows a followed person, and never reports one."""

    def setUp(self):
        for state in (
            cctv_stream._vote_counts,
            cctv_stream._latest_detection,
            cctv_stream._latest_detection_frame_ts,
            cctv_stream._last_declined,
            cctv_stream._dwell_tracking,
            cctv_stream._person_tracks,
        ):
            state.clear()
        self.frame = np.zeros((1000, 1000, 3), dtype=np.uint8)
        self.faces = []
        self.people = []
        self.people_calls = 0
        self.score = 0.4

        def find_people(frame):
            self.people_calls += 1
            return self.people

        for target, replacement in (
            ("extract_embeddings", lambda frame: self.faces),
            ("search_face", lambda *_: [mock.Mock(score=self.score, payload={"buronan_id": "buronan-a"})]),
            ("get_report_threshold", lambda: 0.5),
            ("_find_people", find_people),
            ("_report_matches", mock.AsyncMock()),
        ):
            patcher = mock.patch.object(cctv_stream, target, replacement)
            patcher.start()
            self.addCleanup(patcher.stop)

    def one_face(self):
        from app.core.face import FaceMatch

        self.faces = [FaceMatch(np.zeros(4, dtype=np.float32), (430.0, 310.0, 470.0, 350.0))]

    async def test_bodies_are_not_looked_for_while_nobody_looks_like_a_buronan(self):
        self.one_face()

        await cctv_stream._process_frame("feed", self.frame, 1.0)

        self.assertEqual(self.people_calls, 0)

    async def test_a_matched_person_stays_on_screen_after_turning_away(self):
        self.one_face()
        self.score = 0.8
        self.people = [((0.40, 0.30, 0.50, 0.80), RED)]
        await cctv_stream._process_frame("feed", self.frame, 1.0)
        self.assertEqual([d.get("tracked", False) for d in cctv_stream._latest_detection["feed"]], [False])

        self.faces = []  # turned away: no face at all
        self.people = [((0.42, 0.30, 0.52, 0.80), RED)]
        await cctv_stream._process_frame("feed", self.frame, 2.0)

        shown = cctv_stream.get_latest_detections("feed")
        self.assertEqual(len(shown), 1)
        self.assertTrue(shown[0]["tracked"])
        self.assertEqual(shown[0]["buronan_id"], "buronan-a")
        self.assertEqual(shown[0]["bbox"], [0.42, 0.30, 0.52, 0.80])

    async def test_the_screen_clears_when_the_followed_person_leaves(self):
        self.one_face()
        self.score = 0.8
        self.people = [((0.40, 0.30, 0.50, 0.80), RED)]
        await cctv_stream._process_frame("feed", self.frame, 1.0)

        self.faces, self.people = [], []
        await cctv_stream._process_frame("feed", self.frame, 2.0)

        self.assertNotIn("feed", cctv_stream._latest_detection)


if __name__ == "__main__":
    unittest.main()
