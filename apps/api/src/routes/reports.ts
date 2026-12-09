import rateLimit from "express-rate-limit";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { optionalAuth, requireAuth } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { writeAuditLog } from "../services/audit-log";
import { detectFace } from "../services/detection-engine-client";
import { findNamedMatches } from "../services/named-matches";
import { prisma } from "../services/prisma";
import { evidenceRetentionDate, uploadEvidenceFile } from "../services/storage";
import { parsePagination, paginatedResult } from "../lib/pagination";

export const reportsRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

const reportRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

const createReportSchema = z.object({
  lokasi: z.string().min(1),
  deskripsi: z.string().optional(),
  // Dikirim sebagai teks multipart; z.coerce.boolean() membaca "false" sebagai true.
  anonim: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
});

reportsRouter.post("/", reportRateLimit, optionalAuth, upload.single("foto"), async (req, res) => {
  const parsed = createReportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  if (!req.file) return res.status(400).json({ error: "Foto wajib diunggah" });

  const fotoUrl = await uploadEvidenceFile(req.file.buffer, req.file.originalname, req.file.mimetype);

  const detectResult = await detectFace({ imageUrl: fotoUrl }).catch(() => ({ candidates: [] }));
  const best = (await findNamedMatches(detectResult.candidates))[0];

  // req.user is only set when a logged-in user submits via requireAuth upstream; reports.anonim covers the rest.
  const pelaporId = !parsed.data.anonim ? req.user?.id : undefined;

  const report = await prisma.report.create({
    data: {
      pelaporId,
      fotoUrl,
      lokasi: parsed.data.lokasi,
      deskripsi: parsed.data.deskripsi,
      ...(best
        ? {
            detectionEvents: {
              create: {
                buronanId: best.buronanId,
                confidenceScore: best.confidence,
                status: "MANUAL_CHECK",
                evidence: { create: { fileUrl: fotoUrl, retentionUntil: evidenceRetentionDate() } },
              },
            },
          }
        : {}),
    },
  });

  res.status(201).json({ ticketId: report.ticketId, status: report.status });
});

reportsRouter.get("/:ticketId", async (req, res) => {
  const report = await prisma.report.findUnique({
    where: { ticketId: req.params.ticketId },
    select: { ticketId: true, status: true, createdAt: true, verifiedAt: true },
  });
  if (!report) return res.status(404).json({ error: "Laporan tidak ditemukan" });
  res.json(report);
});

const listReportsQuerySchema = z.object({
  // Defaults to the pending-verification queue (the dashboard's original behavior); pass
  // status=ALL to see every report regardless of status, or a specific ReportStatus to filter.
  status: z.enum(["ALL", "MENUNGGU_VERIFIKASI", "VALID", "TIDAK_VALID", "INVESTIGASI_LANJUTAN"]).optional(),
  q: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

reportsRouter.get("/", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const parsed = listReportsQuerySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const status = parsed.data.status ?? "MENUNGGU_VERIFIKASI";
  const pagination = parsePagination(req.query as Record<string, unknown>);

  const where = {
    ...(status === "ALL" ? {} : { status }),
    ...(parsed.data.q
      ? {
          OR: [
            { lokasi: { contains: parsed.data.q, mode: "insensitive" as const } },
            { deskripsi: { contains: parsed.data.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [reports, total] = await Promise.all([
    prisma.report.findMany({
      where,
      include: { detectionEvents: { include: { buronan: true } } },
      orderBy: { createdAt: "desc" },
      skip: pagination.skip,
      take: pagination.take,
    }),
    prisma.report.count({ where }),
  ]);
  res.json(paginatedResult(reports, total, pagination));
});

reportsRouter.get(
  "/detail/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const report = await prisma.report.findUnique({
      where: { id: req.params.id },
      include: {
        detectionEvents: { include: { buronan: true, evidence: true } },
        pelapor: { select: { id: true, nama: true, email: true } },
      },
    });
    if (!report) return res.status(404).json({ error: "Laporan tidak ditemukan" });
    res.json(report);
  }
);

reportsRouter.delete("/:id", requireAuth, requireRole("ADMIN"), async (req, res) => {
  const report = await prisma.report.findUnique({ where: { id: req.params.id } });
  if (!report) return res.status(404).json({ error: "Laporan tidak ditemukan" });

  // detection_events.reportId is nullable (ON DELETE SET NULL), so any detection history tied to
  // this report survives its deletion, just no longer attributed to a community report.
  await prisma.report.delete({ where: { id: report.id } });

  await writeAuditLog({
    userId: req.user!.id,
    action: "DELETE_REPORT",
    entityType: "Report",
    entityId: report.id,
    detail: { ticketId: report.ticketId, lokasi: report.lokasi },
  });

  res.status(204).end();
});

const verifyReportSchema = z.object({
  status: z.enum(["VALID", "TIDAK_VALID", "INVESTIGASI_LANJUTAN"]),
});

reportsRouter.patch(
  "/:id/verify",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const parsed = verifyReportSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const report = await prisma.report.update({
      where: { id: req.params.id },
      data: { status: parsed.data.status, verifiedById: req.user!.id, verifiedAt: new Date() },
    });

    await writeAuditLog({
      userId: req.user!.id,
      action: "VERIFY_REPORT",
      entityType: "Report",
      entityId: report.id,
      detail: parsed.data,
    });

    res.json(report);
  }
);
