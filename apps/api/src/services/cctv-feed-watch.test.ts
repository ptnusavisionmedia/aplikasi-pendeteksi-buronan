import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createCctvFeedWatcher, type WatchedFeed } from "./cctv-feed-watch";

const feedA: WatchedFeed = { id: "a", urlStream: "rtsp://a" };
const feedB: WatchedFeed = { id: "b", urlStream: "rtsp://b" };

describe("cctv feed watcher", () => {
  let active: WatchedFeed[];
  let running: string[];
  let engineDown: boolean;
  let databaseDown: boolean;
  let armFails: Set<string>;
  let armed: string[];
  let errors: string[];
  let infos: string[];
  let watcher: ReturnType<typeof createCctvFeedWatcher>;
  let armGate: Promise<void> | null;

  beforeEach(() => {
    active = [feedA, feedB];
    running = [];
    engineDown = false;
    databaseDown = false;
    armFails = new Set();
    armed = [];
    errors = [];
    infos = [];
    armGate = null;
    watcher = createCctvFeedWatcher({
      listActiveFeeds: async () => {
        if (databaseDown) throw new Error("database mati");
        return active;
      },
      runningFeedIds: async () => {
        if (engineDown) throw new Error("engine mati");
        return running;
      },
      arm: async (feed) => {
        if (armGate) await armGate;
        if (armFails.has(feed.id)) throw new Error("MediaMTX menolak");
        armed.push(feed.id);
        running.push(feed.id);
      },
      log: { info: (m) => infos.push(m), error: (m) => errors.push(m) },
    });
  });

  it("arms every active feed the engine is not running", async () => {
    running = ["a"];

    await watcher.tick();

    assert.deepEqual(armed, ["b"]);
  });

  it("leaves feeds alone once the engine runs them", async () => {
    await watcher.tick();
    await watcher.tick();

    assert.deepEqual(armed, ["a", "b"]);
  });

  it("arms the feeds again after the engine is restarted", async () => {
    await watcher.tick();
    running = []; // the engine came back empty

    await watcher.tick();

    assert.deepEqual(armed, ["a", "b", "a", "b"]);
  });

  it("does nothing, and says so once, while the engine is down", async () => {
    engineDown = true;

    await watcher.tick();
    await watcher.tick();
    await watcher.tick();

    assert.deepEqual(armed, []);
    assert.equal(errors.length, 1);

    engineDown = false;
    await watcher.tick();

    assert.deepEqual(armed, ["a", "b"]);
    assert.ok(infos.some((m) => m.includes("Mesin deteksi kembali terjangkau")));
  });

  it("keeps going with the other feeds when one cannot be armed", async () => {
    armFails.add("a");

    await watcher.tick();
    await watcher.tick();

    assert.deepEqual(armed, ["b"]);
    assert.equal(errors.length, 1); // reported once, not on every tick

    armFails.clear();
    await watcher.tick();

    assert.deepEqual(armed, ["b", "a"]);
  });

  it("arms nothing while the database cannot be read", async () => {
    databaseDown = true;

    await watcher.tick();

    assert.deepEqual(armed, []);
    assert.equal(errors.length, 1);
  });

  it("does not start a second check while one is still arming", async () => {
    let release!: () => void;
    armGate = new Promise<void>((resolve) => (release = resolve));

    const first = watcher.tick();
    await watcher.tick(); // returns at once: the first is still busy
    release();
    await first;

    assert.deepEqual(armed, ["a", "b"]);
  });
});
