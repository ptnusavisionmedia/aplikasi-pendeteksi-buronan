/** Mesin deteksi menolak atau tidak bisa melayani permintaan. `status` 503 = tidak terhubung. */
export class DetectionEngineError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "DetectionEngineError";
  }

  /** Dari badan jawaban FastAPI: `{"detail": "..."}` dipakai apa adanya sebagai pesan. */
  static fromResponse(status: number, body: string): DetectionEngineError {
    try {
      const detail = (JSON.parse(body) as { detail?: unknown }).detail;
      if (typeof detail === "string") return new DetectionEngineError(status, detail);
    } catch {
      // bukan JSON
    }
    return new DetectionEngineError(status, `Detection engine error (${status}): ${body}`);
  }
}
