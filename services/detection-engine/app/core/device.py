"""Memilih GPU atau CPU untuk model wajah, diputuskan sekali saat model dimuat.

"GPU yang mumpuni" diukur, bukan ditebak dari nama kartu: GPU dipakai hanya bila ia benar-benar
menjalankan model dan lebih cepat daripada CPU di komputer itu.
"""

import logging
import statistics
import threading
import time
from collections.abc import Callable
from typing import Any, NamedTuple

import numpy as np
import onnxruntime

# Logger uvicorn, supaya pilihan perangkat terlihat di terminal tanpa konfigurasi logging sendiri.
logger = logging.getLogger("uvicorn.error")

CPU_PROVIDER = "CPUExecutionProvider"
DIRECTML_PROVIDER = "DmlExecutionProvider"  # GPU DirectX 12 apa pun di Windows (AMD, Intel, NVIDIA)
GPU_PROVIDERS = ("CUDAExecutionProvider", DIRECTML_PROVIDER)  # CUDA: NVIDIA + onnxruntime-gpu


class DeviceChoice(NamedTuple):
    app: Any  # insightface FaceAnalysis
    device: str  # "gpu" atau "cpu"
    provider: str
    reason: str


def measure_ms(app: Any) -> float:
    """Waktu (milidetik) satu deteksi plus satu pengenalan. Isi gambar tidak berpengaruh pada
    beban model, jadi gambar kosong sudah cukup."""
    frame = np.zeros((640, 640, 3), dtype=np.uint8)
    crop = np.zeros((112, 112, 3), dtype=np.uint8)

    def once() -> None:
        app.det_model.detect(frame, max_num=0, metric="default")
        app.models["recognition"].get_feat(crop)

    once()  # pemanasan: GPU baru menyiapkan model pada pemakaian pertama
    times = []
    for _ in range(5):
        start = time.perf_counter()
        once()
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times)


def _serialize_inference(app: Any) -> None:
    """DirectML tidak mengizinkan satu sesi model dijalankan beberapa thread sekaligus, sedangkan
    mesin ini punya beberapa pekerja per kamera ditambah permintaan daftar foto."""
    lock = threading.Lock()
    for model in app.models.values():
        run = model.session.run

        def locked_run(*args, _run=run, **kwargs):
            with lock:
                return _run(*args, **kwargs)

        model.session.run = locked_run


def choose_device(
    build: Callable[[list], Any],
    mode: str = "auto",
    gpu_device_id: int = 0,
    available: list[str] | None = None,
    measure: Callable[[Any], float] = measure_ms,
) -> DeviceChoice:
    """`build(providers)` memuat model untuk daftar provider ONNX Runtime tertentu.

    mode "auto": GPU bila ada dan lebih cepat, selain itu CPU. "cpu": selalu CPU.
    "gpu": GPU tanpa membandingkan, tetapi tetap jatuh ke CPU bila GPU tidak bisa dipakai."""

    def use_cpu(reason: str, app: Any = None) -> DeviceChoice:
        return DeviceChoice(app or build([CPU_PROVIDER]), "cpu", CPU_PROVIDER, reason)

    if mode == "cpu":
        return use_cpu("diminta lewat FACE_DEVICE=cpu")

    available = onnxruntime.get_available_providers() if available is None else available
    provider = next((p for p in GPU_PROVIDERS if p in available), None)
    if provider is None:
        return use_cpu("tidak ada runtime GPU terpasang")

    try:
        gpu_app = build([(provider, {"device_id": gpu_device_id}), CPU_PROVIDER])
        # ONNX Runtime bisa diam-diam mundur ke CPU saat GPU gagal disiapkan.
        if any(m.session.get_providers()[0] != provider for m in gpu_app.models.values()):
            return use_cpu("GPU tidak bisa disiapkan")
        gpu_ms = measure(gpu_app)
    except Exception as exc:  # driver lama, memori GPU kurang, GPU tanpa DirectX 12, dll.
        logger.warning("GPU gagal dipakai: %s", exc)
        return use_cpu("GPU gagal dipakai")

    cpu_app = None
    reason = "diminta lewat FACE_DEVICE=gpu"
    if mode != "gpu":
        cpu_app = build([CPU_PROVIDER])
        cpu_ms = measure(cpu_app)
        reason = f"GPU {gpu_ms:.0f} ms, CPU {cpu_ms:.0f} ms per wajah"
        if gpu_ms >= cpu_ms:
            return use_cpu(reason, cpu_app)

    if provider == DIRECTML_PROVIDER:
        _serialize_inference(gpu_app)
    return DeviceChoice(gpu_app, "gpu", provider, reason)
