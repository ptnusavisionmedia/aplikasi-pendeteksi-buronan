// Harus diimpor sebelum rute: Express 4 tidak meneruskan promise yang gagal ke penangkap error.
import "express-async-errors";
import cors from "cors";
import express from "express";
import { adminRouter } from "./routes/admin";
import { appealsRouter } from "./routes/appeals";
import { authRouter } from "./routes/auth";
import { beritaAcaraRouter } from "./routes/berita-acara";
import { buronanRouter } from "./routes/buronan";
import { cctvRouter } from "./routes/cctv";
import { detectionsRouter } from "./routes/detections";
import { escalationsRouter } from "./routes/escalations";
import { evidenceRouter } from "./routes/evidence";
import { instansiRouter } from "./routes/instansi";
import { notificationsRouter } from "./routes/notifications";
import { reportsRouter } from "./routes/reports";
import { searchRouter } from "./routes/search";
import { settingsRouter } from "./routes/settings";
import { errorHandler } from "./services/error-handler";

export const app = express();

// Funnel/Serve meneruskan permintaan dari komputer ini sendiri. Tanpa ini semua pengunjung terbaca
// sebagai 127.0.0.1 dan berbagi satu jatah pembatas laju.
app.set("trust proxy", "loopback");

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/auth", authRouter);
app.use("/admin", adminRouter);
app.use("/buronan", buronanRouter);
app.use("/cctv-feeds", cctvRouter);
app.use("/instansi", instansiRouter);
app.use("/detections", detectionsRouter);
app.use("/notifications", notificationsRouter);
app.use("/escalations", escalationsRouter);
app.use("/reports", reportsRouter);
app.use("/appeals", appealsRouter);
app.use("/settings", settingsRouter);
app.use("/search", searchRouter);
app.use("/berita-acara", beritaAcaraRouter);
app.use("/evidence", evidenceRouter);

app.use(errorHandler);
