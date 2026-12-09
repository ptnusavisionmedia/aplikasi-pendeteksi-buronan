/**
 * Keeps detection-engine's camera loops in step with the cameras marked ACTIVE in the database.
 *
 * A capture loop only lives in detection-engine's memory. When the engine is started after the API
 * (or crashes and is started again), nothing watches the cameras, yet the dashboard still shows them
 * as ACTIVE / "Terhubung" — the status badge tests the camera and the database, not whether anything
 * consumes the stream. So every tick asks the engine which loops it has and re-arms the missing ones.
 *
 * The decision lives here, away from Express, Prisma and fetch, so it can be tested.
 */

export interface WatchedFeed {
  id: string;
  urlStream: string;
}

export interface FeedWatchDeps {
  /** Cameras the database says should be watched. */
  listActiveFeeds(): Promise<WatchedFeed[]>;
  /** Cameras the engine is watching right now. Rejects when the engine can't be reached. */
  runningFeedIds(): Promise<string[]>;
  /** Registers the camera with MediaMTX and starts its loop in the engine. */
  arm(feed: WatchedFeed): Promise<void>;
  log: { info(message: string): void; error(message: string, err?: unknown): void };
}

export function createCctvFeedWatcher(deps: FeedWatchDeps) {
  let busy = false;
  // What was last reported as wrong, so a problem that lasts hours is logged once, not every tick.
  const reported = new Set<string>();

  function report(key: string, message: string, err?: unknown) {
    if (reported.has(key)) return;
    reported.add(key);
    deps.log.error(message, err);
  }

  function resolved(key: string, message: string) {
    if (reported.delete(key)) deps.log.info(message);
  }

  /** One check. Never throws, and a second call while one is still running does nothing. */
  async function tick(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      let feeds: WatchedFeed[];
      try {
        feeds = await deps.listActiveFeeds();
        resolved("database", "Database kembali terjangkau.");
      } catch (err) {
        report("database", "Gagal membaca daftar kamera aktif dari database:", err);
        return;
      }

      let running: Set<string>;
      try {
        running = new Set(await deps.runningFeedIds());
        resolved("engine", "Mesin deteksi kembali terjangkau.");
      } catch (err) {
        report("engine", "Mesin deteksi tidak terjangkau; kamera dipasang ulang begitu ia menyala:", err);
        return;
      }

      for (const feed of feeds) {
        const key = `feed:${feed.id}`;
        if (running.has(feed.id)) {
          resolved(key, `Deteksi kamera ${feed.id} berjalan lagi.`);
          continue;
        }
        try {
          await deps.arm(feed);
          deps.log.info(`Kamera ${feed.id} dipasang ke mesin deteksi.`);
          reported.delete(key);
        } catch (err) {
          report(key, `Gagal memasang kamera ${feed.id} ke mesin deteksi:`, err);
        }
      }
    } finally {
      busy = false;
    }
  }

  return { tick };
}
