import "./env";
import { app } from "./app";
import "./jobs/notification-worker";
import { ensureEvidenceBucket } from "./services/storage";
import { armActiveCctvFeeds } from "./routes/cctv";
import { env } from "./env";

// Jaring pengaman untuk pekerjaan di luar permintaan HTTP: catat, jangan matikan server.
process.on("unhandledRejection", (reason) => console.error("Promise tidak tertangani:", reason));

ensureEvidenceBucket().catch((err) => console.error("Gagal memastikan bucket evidence:", err));
armActiveCctvFeeds().catch((err) => console.error("Gagal mengaktifkan ulang feed CCTV:", err));

app.listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
});
