"""Pemilihan GPU/CPU, dengan model dipalsukan — tidak perlu GPU maupun unduhan model.

Run from services/detection-engine:  .venv/Scripts/python.exe -m unittest discover tests
"""

import threading
import time
import unittest
from types import SimpleNamespace

from app.core.device import CPU_PROVIDER, DIRECTML_PROVIDER, choose_device


class FakeSession:
    def __init__(self, provider):
        self.provider = provider
        self.running = 0
        self.most_at_once = 0

    def get_providers(self):
        return [self.provider]

    def run(self, *_args):
        self.running += 1
        self.most_at_once = max(self.most_at_once, self.running)
        time.sleep(0.01)
        self.running -= 1


class ChooseDeviceTest(unittest.TestCase):
    def setUp(self):
        self.built = []

    def build(self, gpu_provider=DIRECTML_PROVIDER):
        def build(providers):
            wants_gpu = providers != [CPU_PROVIDER]
            session = FakeSession(gpu_provider if wants_gpu else CPU_PROVIDER)
            app = SimpleNamespace(wants_gpu=wants_gpu, models={"detection": SimpleNamespace(session=session)})
            self.built.append(app)
            return app

        return build

    def choose(self, build=None, gpu_ms=20, cpu_ms=100, mode="auto", available=(DIRECTML_PROVIDER, CPU_PROVIDER)):
        return choose_device(
            build or self.build(),
            mode=mode,
            available=list(available),
            measure=lambda app: gpu_ms if app.wants_gpu else cpu_ms,
        )

    def test_faster_gpu_wins(self):
        choice = self.choose()
        self.assertEqual((choice.device, choice.provider), ("gpu", DIRECTML_PROVIDER))
        self.assertTrue(choice.app.wants_gpu)

    def test_gpu_slower_than_cpu_is_not_used(self):
        choice = self.choose(gpu_ms=300, cpu_ms=100)
        self.assertEqual(choice.device, "cpu")
        self.assertFalse(choice.app.wants_gpu)
        self.assertEqual(len(self.built), 2)

    def test_no_gpu_runtime_means_cpu(self):
        choice = self.choose(available=[CPU_PROVIDER])
        self.assertEqual(choice.device, "cpu")
        self.assertEqual(len(self.built), 1)

    def test_runtime_silently_falling_back_counts_as_no_gpu(self):
        choice = self.choose(build=self.build(gpu_provider=CPU_PROVIDER))
        self.assertEqual(choice.device, "cpu")
        self.assertFalse(choice.app.wants_gpu)

    def test_broken_gpu_means_cpu(self):
        working = self.build()

        def build(providers):
            if providers != [CPU_PROVIDER]:
                raise RuntimeError("driver GPU bermasalah")
            return working(providers)

        with self.assertLogs("uvicorn.error", "WARNING"):
            choice = self.choose(build=build)
        self.assertEqual(choice.device, "cpu")

    def test_cpu_mode_never_touches_the_gpu(self):
        self.assertEqual(self.choose(mode="cpu").device, "cpu")
        self.assertEqual([app.wants_gpu for app in self.built], [False])

    def test_gpu_mode_skips_the_comparison(self):
        self.assertEqual(self.choose(mode="gpu", gpu_ms=300).device, "gpu")
        self.assertEqual(len(self.built), 1)

    def test_directml_never_runs_one_model_from_two_threads_at_once(self):
        session = self.choose().app.models["detection"].session
        threads = [threading.Thread(target=session.run) for _ in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(session.most_at_once, 1)


if __name__ == "__main__":
    unittest.main()
