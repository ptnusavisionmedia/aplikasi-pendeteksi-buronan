"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Hls from "hls.js";
import { ArrowLeft, ArrowUp, ArrowDown, ArrowRight, Camera as CameraIcon, GripHorizontal, X } from "lucide-react";
import { apiClient, apiErrorMessage } from "@/lib/api-client";
import { Badge } from "@/components/form";
import { RetryImage } from "@/components/retry-image";
import type { CctvFeed } from "@/lib/types";

type Status = "connecting" | "live" | "error";

interface DetectedFace {
  bbox: [number, number, number, number];
  confidence: number;
  ageSeconds: number;
  // Rule-based dwell-time flag (not ML, no auto-escalation) — seconds this face has lingered
  // roughly in the same spot, once that crosses the engine's loitering threshold.
  loiterSeconds?: number | null;
}

interface LiveDetection {
  active: boolean;
  faces: DetectedFace[];
}

// Same cutoff and reason as apps/web/src/lib/use-live-detection.ts: a box this old no longer says
// where anyone is.
const STALE_DETECTION_SECONDS = 3;

/** Green < reportThreshold, yellow reportThreshold-matchThreshold, red >= matchThreshold — the
 * same cutoffs (admin-editable in Pengaturan, SystemSetting.detectionMatchThreshold /
 * detectionReportThreshold) that decide whether apps/api auto-captures the frame into the
 * database (getConfidenceThreshold() in detections.ts). */
function tierFor(
  confidence: number,
  reportThreshold: number,
  matchThreshold: number
): { color: string; soft: string; label: string } {
  if (confidence >= matchThreshold) return { color: "var(--color-coral)", soft: "var(--color-coral-soft)", label: "COCOK TINGGI" };
  if (confidence >= reportThreshold) return { color: "var(--color-amber)", soft: "var(--color-amber-soft)", label: "MIRIP" };
  return { color: "var(--color-safe)", soft: "var(--color-safe-soft)", label: "RENDAH" };
}

/**
 * Mode Fokus: fullscreen live view of one camera. The browser can't play RTSP
 * directly, so apps/api registers a MediaMTX path on open (POST /cctv-feeds/:id/live)
 * that pulls the camera's RTSP source on-demand and republishes it as HLS, which
 * hls.js plays here. See vault/03-Decisions for why (no in-browser RTSP support).
 */
export default function CctvFocusPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [detection, setDetection] = useState<LiveDetection | null>(null);
  const [ptzError, setPtzError] = useState<string | null>(null);
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  // Rasio gambar kamera; dipakai agar bingkai video (dan kotak deteksi) pas di layar.
  const [aspect, setAspect] = useState(16 / 9);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => {
      if (video.videoWidth && video.videoHeight) setAspect(video.videoWidth / video.videoHeight);
    };
    video.addEventListener("resize", sync);
    return () => video.removeEventListener("resize", sync);
  }, []);
  // Default position is bottom-right (set by CSS, panelPos === null). Once dragged, position is
  // pinned in px from the stage's top-left — so the operator can pull it off whatever part of the
  // frame it happens to be covering, and the choice survives reopening Mode Fokus for this camera.
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(null);
  const dragState = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    if (!id) return;
    try {
      const saved = localStorage.getItem(`ptz-panel-pos:${id}`);
      if (saved) setPanelPos(JSON.parse(saved));
    } catch {
      // ignore — falls back to the default corner position
    }
  }, [id]);

  function clampToStage(x: number, y: number) {
    const stage = stageRef.current;
    const panel = panelRef.current;
    if (!stage || !panel) return { x, y };
    const margin = 12; // keeps the panel inside the "safe frame" — never flush against the edge
    const maxX = stage.clientWidth - panel.offsetWidth - margin;
    const maxY = stage.clientHeight - panel.offsetHeight - margin;
    return { x: Math.min(Math.max(x, margin), Math.max(margin, maxX)), y: Math.min(Math.max(y, margin), Math.max(margin, maxY)) };
  }

  function onPanelDragStart(e: React.PointerEvent) {
    const stage = stageRef.current;
    const panel = panelRef.current;
    if (!stage || !panel) return;
    const stageBox = stage.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    dragState.current = { dx: e.clientX - panelBox.left, dy: e.clientY - panelBox.top };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);

    function onMove(ev: PointerEvent) {
      if (!dragState.current) return;
      const next = clampToStage(ev.clientX - stageBox.left - dragState.current.dx, ev.clientY - stageBox.top - dragState.current.dy);
      setPanelPos(next);
    }
    function onUp() {
      dragState.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setPanelPos((pos) => {
        if (pos && id) {
          try {
            localStorage.setItem(`ptz-panel-pos:${id}`, JSON.stringify(pos));
          } catch {
            // best-effort only — losing the saved position just means it resets to default
          }
        }
        return pos;
      });
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // Re-clamp on window resize so a position saved at a larger viewport can't push the panel
  // off-screen (or over the controls bar) after the window shrinks.
  useEffect(() => {
    function onResize() {
      setPanelPos((pos) => (pos ? clampToStage(pos.x, pos.y) : pos));
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const { data: feed } = useQuery({
    queryKey: ["cctv-feeds"],
    queryFn: async () => (await apiClient.get<CctvFeed[]>("/cctv-feeds")).data,
    select: (feeds) => feeds.find((f) => f.id === id),
  });

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: async () =>
      (
        await apiClient.get<{
          liveDetectionPollIntervalMs: number;
          detectionReportThreshold: number;
          detectionMatchThreshold: number;
        }>("/settings")
      ).data,
  });
  const reportThreshold = settings?.detectionReportThreshold ?? 0.5;
  const matchThreshold = settings?.detectionMatchThreshold ?? 0.7;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") router.push("/cctv");
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router]);

  useEffect(() => {
    let hls: Hls | null = null;
    let pc: RTCPeerConnection | null = null;
    let whepSessionUrl: string | null = null;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    const video = videoRef.current;

    // Sebelumnya tidak ada pemulihan otomatis sama sekali: sekali WHEP/HLS putus atau macet di
    // tengah sesi (ICE disconnect, hiccup jaringan, error HLS fatal), Mode Fokus diam-diam
    // berhenti update atau pindah ke layar error permanen — pengguna harus keluar-masuk halaman
    // manual. Ini akar dari keluhan "stream sering ketinggalan dan tidak realtime". Sekarang
    // dicoba sambung ulang otomatis dengan backoff, dan hanya menyerah ke status error permanen
    // (dengan tombol Coba Lagi manual) setelah melewati batas percobaan.
    const MAX_AUTO_RETRIES = 5;

    function cleanupSession() {
      hls?.destroy();
      hls = null;
      pc?.close();
      pc = null;
      if (whepSessionUrl) {
        fetch(whepSessionUrl, { method: "DELETE" }).catch(() => {});
        whepSessionUrl = null;
      }
    }

    function scheduleReconnect(message: string) {
      if (cancelled) return;
      cleanupSession();
      attempt += 1;
      if (attempt > MAX_AUTO_RETRIES) {
        setStatus("error");
        setError(message);
        return;
      }
      setStatus("connecting");
      const delay = Math.min(1000 * 2 ** (attempt - 1), 8000);
      reconnectTimer = setTimeout(() => {
        if (!cancelled) connect();
      }, delay);
    }

    function playHls(hlsUrl: string) {
      if (!video) return;
      if (Hls.isSupported()) {
        // Jangan isi liveSyncDurationCount/liveSyncDuration: begitu diisi, hls.js mengabaikan
        // PART-HOLD-BACK dari MediaMTX (target Low-Latency HLS) dan tertinggal N segmen penuh.
        // WHEP tetap jalur utama; ini hanya cadangan.
        hls = new Hls({ maxLiveSyncPlaybackRate: 1.2 });
        hls.loadSource(hlsUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          attempt = 0;
          setStatus("live");
          video.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_evt, errData) => {
          if (errData.fatal && !cancelled) {
            scheduleReconnect("Koneksi live terputus berulang kali — cek jaringan kamera lalu coba lagi.");
          }
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = hlsUrl;
        video.addEventListener("loadedmetadata", () => {
          if (cancelled) return;
          setStatus("live");
          video.play().catch(() => {});
        });
      } else {
        setStatus("error");
        setError("Browser ini tidak mendukung pemutaran live stream.");
      }
    }

    /** WHEP (WebRTC-HTTP Egress Protocol): sub-second glass-to-glass latency, vs. HLS's
     * multi-second segment-buffering delay — this is the actual fix for Mode Fokus feeling
     * laggy. Tried first; any failure (browser support, network, MediaMTX WHEP down) falls
     * back to the HLS path above, so Mode Fokus still works either way. */
    async function playWhep(whepUrl: string): Promise<boolean> {
      if (!video || typeof RTCPeerConnection === "undefined") return false;
      try {
        // A STUN server costs nothing when the browser and MediaMTX are on the same LAN (the
        // common case here), but it's what lets Chrome also gather a real-IP "srflx" candidate
        // alongside its privacy-obfuscated mDNS "host" one — without it, some network setups
        // only ever offer the unresolvable .local hostname and media never flows even though
        // signaling reports success.
        pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });
        const stream = new MediaStream();
        video.srcObject = stream;
        pc.ontrack = (evt) => stream.addTrack(evt.track);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        // WHEP here is non-trickle: the offer is sent as a single HTTP POST, so it must already
        // carry every ICE candidate — sending it right after setLocalDescription (before
        // gathering finishes) produces an SDP with no/partial candidates, and media never
        // flows even though signaling "succeeds" (track exists but stays perpetually muted).
        if (pc.iceGatheringState !== "complete") {
          await new Promise<void>((resolve) => {
            const timeout = setTimeout(resolve, 3000); // cap the wait; partial candidates beat none
            pc!.addEventListener("icegatheringstatechange", () => {
              if (pc!.iceGatheringState === "complete") {
                clearTimeout(timeout);
                resolve();
              }
            });
          });
        }

        const resp = await fetch(whepUrl, {
          method: "POST",
          headers: { "Content-Type": "application/sdp" },
          // pc.localDescription, not the original `offer` — it now carries every ICE candidate
          // gathered during the wait above, not just whatever existed the instant createOffer()
          // returned.
          body: pc.localDescription?.sdp ?? offer.sdp,
        });
        if (!resp.ok) return false;
        whepSessionUrl = resp.headers.get("Location")
          ? new URL(resp.headers.get("Location")!, whepUrl).toString()
          : null;

        const answerSdp = await resp.text();
        await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
        if (cancelled) return true;
        video.play().catch(() => {});

        // Signaling succeeding doesn't guarantee media actually arrives (e.g. no reachable ICE
        // candidate pair on this network) — wait for a real frame before declaring WHEP the
        // winner, otherwise a "successful" session that never delivers a frame would leave Mode
        // Fokus stuck on a silent black screen instead of falling back to HLS below.
        const gotFrame = await new Promise<boolean>((resolveFrame) => {
          const onPlaying = () => resolveFrame(true);
          video!.addEventListener("playing", onPlaying, { once: true });
          setTimeout(() => {
            video!.removeEventListener("playing", onPlaying);
            resolveFrame(false);
          }, 5000);
        });

        if (!gotFrame || cancelled) return false;
        attempt = 0;
        setStatus("live");
        // A session that connected fine can still drop mid-stream (network blip, MediaMTX
        // restart) — without this, the video just freezes on the last frame forever since
        // nothing else observes the peer connection after this point.
        pc.addEventListener("connectionstatechange", () => {
          if (!cancelled && (pc?.connectionState === "failed" || pc?.connectionState === "disconnected")) {
            scheduleReconnect("Koneksi live terputus berulang kali — cek jaringan kamera lalu coba lagi.");
          }
        });
        return true;
      } catch {
        return false;
      }
    }

    async function connect() {
      setStatus("connecting");
      setError(null);
      try {
        const { data } = await apiClient.post<{ hlsUrl: string; whepUrl?: string }>(`/cctv-feeds/${id}/live`);
        if (cancelled || !video) return;

        const whepOk = data.whepUrl ? await playWhep(data.whepUrl) : false;
        if (cancelled) return;
        if (!whepOk) {
          pc?.close();
          pc = null;
          video.srcObject = null;
          if (whepSessionUrl) {
            fetch(whepSessionUrl, { method: "DELETE" }).catch(() => {});
            whepSessionUrl = null;
          }
          playHls(data.hlsUrl);
        }
      } catch (err) {
        if (!cancelled) scheduleReconnect(apiErrorMessage(err, "Gagal menyiapkan live stream — coba lagi."));
      }
    }

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      cleanupSession();
    };
  }, [id, retryToken]);

  useEffect(() => {
    if (status !== "live" || !id) return;
    let cancelled = false;
    // Overlapping polls can answer out of order; a late answer must not move the boxes back.
    let lastSent = 0;
    let lastShown = 0;

    async function poll() {
      const request = ++lastSent;
      try {
        const { data } = await apiClient.get<LiveDetection>(`/cctv-feeds/${id}/live-detection`);
        if (cancelled || request < lastShown) return;
        lastShown = request;
        const freshFaces = data.active ? data.faces.filter((f) => f.ageSeconds <= STALE_DETECTION_SECONDS) : [];
        setDetection({ active: freshFaces.length > 0, faces: freshFaces });
      } catch {
        if (cancelled || request < lastShown) return;
        lastShown = request;
        setDetection(null);
      }
    }

    poll();
    const interval = setInterval(poll, settings?.liveDetectionPollIntervalMs ?? 1200);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [id, status, settings?.liveDetectionPollIntervalMs]);

  const faces = detection?.active ? detection.faces : [];

  async function startMove(direction: "up" | "down" | "left" | "right") {
    setPtzError(null);
    try {
      await apiClient.post(`/cctv-feeds/${id}/ptz/move`, { direction });
    } catch (err) {
      setPtzError(apiErrorMessage(err, "Gagal menggerakkan kamera"));
    }
  }

  async function stopMove() {
    try {
      await apiClient.post(`/cctv-feeds/${id}/ptz/stop`);
    } catch {
      // best-effort — the operator will see the camera keep moving if this genuinely failed,
      // and can release/press again; surfacing this specific failure isn't worth the noise.
    }
  }

  async function capturePhoto() {
    setPtzError(null);
    setCapturing(true);
    try {
      const { data } = await apiClient.post<{ url: string }>(`/cctv-feeds/${id}/ptz/snapshot`);
      setSnapshotUrl(data.url);
    } catch (err) {
      setPtzError(apiErrorMessage(err, "Gagal mengambil foto dari kamera"));
    } finally {
      setCapturing(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-ink z-50 flex flex-col">
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 sm:py-4">
        <button
          onClick={() => router.push("/cctv")}
          className="flex items-center gap-2 text-[13.5px] font-semibold text-white bg-white/10 hover:bg-white/20 transition-colors rounded-xl px-3 sm:px-3.5 py-2 shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Kembali ke CCTV</span>
        </button>
        <div className="flex items-center gap-2 min-w-0 flex-1 justify-end sm:justify-center">
          <span className="font-bold text-[14px] text-white truncate">{feed?.nama ?? "Memuat..."}</span>
          {feed && <Badge tone={feed.status === "ACTIVE" ? "primary" : "muted"}>{feed.status}</Badge>}
        </div>
        <div className="hidden sm:block w-[120px] shrink-0" />
      </div>

      {/* min-h-0 + containerType: tinggi area video mengikuti sisa layar, bukan ukuran asli video,
          sehingga seluruh gambar kamera terlihat dan tidak terpotong di bawah. */}
      <div ref={stageRef} className="flex-1 min-h-0 flex items-center justify-center relative px-4 pb-4" style={{ containerType: "size" }}>
        {/* Mirrors video + bbox overlays together so detection boxes stay aligned with the
            corrected picture — the label span counter-mirrors itself so its text stays readable. */}
        <div
          className="relative shrink-0"
          style={{
            width: `min(100cqw, calc(100cqh * ${aspect}))`,
            aspectRatio: aspect,
            transform: feed?.mirror ? "scaleX(-1)" : undefined,
          }}
        >
          <video ref={videoRef} controls autoPlay playsInline muted className="block w-full h-full rounded-xl" />

          {faces.map((face, i) => {
            const tier = tierFor(face.confidence, reportThreshold, matchThreshold);
            return (
              <div
                key={i}
                className="absolute border-[3px] rounded-md pointer-events-none transition-[left,top,width,height] duration-300"
                style={{
                  left: `${face.bbox[0] * 100}%`,
                  top: `${face.bbox[1] * 100}%`,
                  width: `${(face.bbox[2] - face.bbox[0]) * 100}%`,
                  height: `${(face.bbox[3] - face.bbox[1]) * 100}%`,
                  borderColor: tier.color,
                  boxShadow: `0 0 0 9999px transparent, 0 0 16px 0 ${tier.color}66`,
                }}
              >
                <span
                  className="absolute -top-6 left-0 text-[10.5px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap"
                  style={{ background: tier.color, color: "#fff", transform: feed?.mirror ? "scaleX(-1)" : undefined }}
                >
                  {Math.round(face.confidence * 100)}% &middot; {tier.label}
                </span>
                {face.loiterSeconds != null && (
                  // Rule-based dwell-time flag only — purely informational, no auto-escalation.
                  <span
                    className="absolute -bottom-6 left-0 text-[10.5px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap bg-ink text-white"
                    style={{ transform: feed?.mirror ? "scaleX(-1)" : undefined }}
                  >
                    Berdiam {Math.round(face.loiterSeconds)}s
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {status === "connecting" && (
          <div className="absolute inset-0 flex items-center justify-center text-white text-[13.5px]">
            Menghubungkan ke kamera...
          </div>
        )}
        {status === "error" && (
          <div className="absolute inset-4 flex flex-col items-center justify-center gap-3 text-center text-white text-[13.5px] bg-ink/90 rounded-xl px-6">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setRetryToken((t) => t + 1)}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-semibold transition-colors"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {status === "live" && feed?.ptzSupported && (
          <div
            ref={panelRef}
            className="absolute flex flex-col items-center gap-2 bg-ink/70 backdrop-blur rounded-2xl p-4"
            style={panelPos ? { left: panelPos.x, top: panelPos.y, right: "auto", bottom: "auto" } : { right: "1.5rem", bottom: "1.5rem" }}
          >
            <div
              onPointerDown={onPanelDragStart}
              className="flex items-center justify-center w-full h-4 -mt-1 -mb-0.5 text-white/40 hover:text-white/70 cursor-grab active:cursor-grabbing touch-none"
              title="Geser panel kontrol"
            >
              <GripHorizontal className="w-4 h-4" />
            </div>
            <div className="grid grid-cols-3 gap-1.5 w-[140px]">
              <span />
              <PtzButton icon={ArrowUp} label="Atas" onPress={() => startMove("up")} onRelease={stopMove} />
              <span />
              <PtzButton icon={ArrowLeft} label="Kiri" onPress={() => startMove("left")} onRelease={stopMove} />
              <PtzButton icon={CameraIcon} label="Foto" onClick={capturePhoto} disabled={capturing} />
              <PtzButton icon={ArrowRight} label="Kanan" onPress={() => startMove("right")} onRelease={stopMove} />
              <span />
              <PtzButton icon={ArrowDown} label="Bawah" onPress={() => startMove("down")} onRelease={stopMove} />
              <span />
            </div>
            <p className="text-[10.5px] text-white/60 text-center leading-snug">
              Tahan panah untuk menggerakkan kamera, lepas untuk berhenti
            </p>
            {ptzError && <p className="text-[11px] text-coral text-center max-w-[160px]">{ptzError}</p>}
          </div>
        )}

        {snapshotUrl && (
          <div className="absolute inset-0 bg-ink/95 flex items-center justify-center p-8 z-10">
            <div className="relative max-w-2xl w-full">
              <button
                onClick={() => setSnapshotUrl(null)}
                className="absolute -top-10 right-0 text-white/80 hover:text-white flex items-center gap-1.5 text-[13px] font-semibold"
              >
                <X className="w-4 h-4" /> Tutup
              </button>
              <RetryImage src={snapshotUrl} alt="Foto hasil PTZ" className="rounded-xl w-full" />
              <a
                href={snapshotUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-white bg-white/10 hover:bg-white/20 rounded-lg px-3 py-1.5"
              >
                Buka di tab baru
              </a>
            </div>
          </div>
        )}
      </div>

      {status === "live" && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 px-3 sm:px-5 pb-4 text-center text-[11.5px] font-semibold text-white/70">
          <LegendDot color="var(--color-safe)" label={`< ${Math.round(reportThreshold * 100)}% — rendah`} />
          {reportThreshold < matchThreshold && (
            <LegendDot color="var(--color-amber)" label={`${Math.round(reportThreshold * 100)}–${Math.round(matchThreshold * 100)}% — mirip`} />
          )}
          <LegendDot color="var(--color-coral)" label={`≥ ${Math.round(matchThreshold * 100)}% — otomatis tersimpan ke database`} />
        </div>
      )}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

/** A PTZ direction button starts moving on press and stops on release — like a joystick button,
 * not a toggle — so the camera never keeps panning after the operator lets go. The photo button
 * instead fires once per click via `onClick`. */
function PtzButton({
  icon: Icon,
  label,
  onPress,
  onRelease,
  onClick,
  disabled,
}: {
  icon: typeof ArrowUp;
  label: string;
  onPress?: () => void;
  onRelease?: () => void;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const isHold = Boolean(onPress && onRelease);
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={isHold ? onPress : undefined}
      onPointerUp={isHold ? onRelease : undefined}
      onPointerLeave={isHold ? onRelease : undefined}
      onPointerCancel={isHold ? onRelease : undefined}
      className="w-[42px] h-[42px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/25 active:bg-white/35 text-white transition-colors disabled:opacity-40 select-none touch-none"
    >
      <Icon className="w-5 h-5" />
    </button>
  );
}
