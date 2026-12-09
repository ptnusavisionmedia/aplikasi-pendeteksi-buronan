"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";

export interface DetectedFace {
  bbox: [number, number, number, number];
  confidence: number;
  ageSeconds: number;
  // Rule-based dwell-time flag (not ML, no auto-escalation) — seconds this face has lingered
  // roughly in the same spot, once that crosses the engine's loitering threshold.
  loiterSeconds?: number | null;
  // True when the box is a body, not a face: someone whose face matched earlier and who is still
  // being followed with the face out of view. `confidence` is then that earlier face score.
  tracked?: boolean;
}

interface LiveDetectionResponse {
  active: boolean;
  faces: DetectedFace[];
}

// The engine refreshes a feed's boxes several times a second while a face is in view, so one this
// old no longer says where anyone is: hide it rather than leave it on a spot the person has left.
const STALE_DETECTION_SECONDS = 3;

/** Polls GET /cctv-feeds/:id/live-detection at `pollIntervalMs` and returns the current faces,
 * clearing them once the result goes stale (feed stopped responding) instead of leaving a boxed
 * face frozen on screen forever. Shared between Mode Fokus and the CCTV list's live card overlay
 * so both read the exact same detection state the same way. */
export function useLiveDetection(feedId: string, active: boolean, pollIntervalMs = 1200): DetectedFace[] {
  const [faces, setFaces] = useState<DetectedFace[]>([]);

  useEffect(() => {
    if (!active) {
      setFaces([]);
      return;
    }
    let cancelled = false;
    // Polls overlap when a response takes longer than the interval, and can then arrive out of
    // order. Only an answer to a request newer than the one already shown may update the boxes,
    // or a late answer would move them back to where the face used to be.
    let lastSent = 0;
    let lastShown = 0;

    async function poll() {
      const request = ++lastSent;
      try {
        const { data } = await apiClient.get<LiveDetectionResponse>(`/cctv-feeds/${feedId}/live-detection`);
        if (cancelled || request < lastShown) return;
        lastShown = request;
        const freshFaces = data.active ? data.faces.filter((f) => f.ageSeconds <= STALE_DETECTION_SECONDS) : [];
        setFaces(freshFaces);
      } catch {
        if (cancelled || request < lastShown) return;
        lastShown = request;
        setFaces([]);
      }
    }

    poll();
    const interval = setInterval(poll, pollIntervalMs);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [feedId, active, pollIntervalMs]);

  return faces;
}
