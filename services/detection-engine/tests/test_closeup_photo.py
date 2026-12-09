"""A face that fills the whole photo (ID photo, close selfie) must still be found."""

import unittest
from unittest import mock

import cv2
import numpy as np

from app.core import face


class _OnlyFindsFacesWithRoomAround:
    """Stands in for the detector: sees nothing until the picture has been padded."""

    def __init__(self, original_size: int):
        self.original_size = original_size

    def get(self, image):
        if image.shape[0] == self.original_size:
            return []
        pad = (image.shape[0] - self.original_size) // 2
        found = mock.Mock()
        found.bbox = np.array([pad + 10, pad + 20, pad + 210, pad + 260], dtype=np.float32)
        found.normed_embedding = np.ones(512, dtype=np.float32)
        return [found]


class CloseUpPhotoTest(unittest.TestCase):
    def test_retries_with_padding_and_reports_source_coordinates(self):
        ok, encoded = cv2.imencode(".png", np.full((300, 300, 3), 128, dtype=np.uint8))
        self.assertTrue(ok)
        with mock.patch.object(face, "get_face_app", return_value=_OnlyFindsFacesWithRoomAround(300)):
            match = face.extract_embedding(encoded.tobytes())
        self.assertEqual(match.bbox, (10.0, 20.0, 210.0, 260.0))


if __name__ == "__main__":
    unittest.main()
