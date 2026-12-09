import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { writeAuditLog } from "../services/audit-log";
import { deleteEmbeddings, enrollFace } from "../services/detection-engine-client";
import { broadcastNotification } from "../services/notifications";
import { isEnrollmentComplete, validatePhotoQuality } from "../services/photo-quality";
import { prisma } from "../services/prisma";
import { uploadEvidenceFile } from "../services/storage";
import { parsePagination, paginatedResult } from "../lib/pagination";

export const buronanRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const createBuronanSchema = z.object({
  nama: z.string().min(1),
  nik: z.string().optional(),
  nomorKasus: z.string().min(1),
  tingkatAncaman: z.enum(["Tinggi", "Sedang", "Rendah"]),
});

const updateStatusSchema = z.object({
  status: z.enum(["DPO_AKTIF", "TERTANGKAP", "DICABUT"]),
});

buronanRouter.post(
  "/",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const parsed = createBuronanSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    // instansiPenerbitId is a required FK. PRD v3 dropped instansi scoping, so an Admin not tied
    // to an Instansi can still publish: fall back to the oldest Instansi on record, creating a
    // generic one on a fresh install.
    let instansiPenerbitId = req.user!.instansiId;
    if (!instansiPenerbitId) {
      const fallback =
        (await prisma.instansi.findFirst({ orderBy: { createdAt: "asc" } })) ??
        (await prisma.instansi.create({
          data: { nama: "Admin Pusat", jenis: "Umum", wilayah: "Nasional", statusVerifikasi: true },
        }));
      instansiPenerbitId = fallback.id;
    }

    const buronan = await prisma.buronan.create({
      data: {
        ...parsed.data,
        instansiPenerbitId,
      },
    });

    await writeAuditLog({
      userId: req.user!.id,
      action: "CREATE_BURONAN",
      entityType: "Buronan",
      entityId: buronan.id,
    });

    await broadcastNotification({
      type: "BURONAN_BARU",
      title: "Buronan Baru Terdaftar",
      body: `${buronan.nama} (#${buronan.nomorKasus}) ditambahkan ke Daftar Pencarian Orang.`,
      buronanId: buronan.id,
    });

    res.status(201).json(buronan);
  }
);

buronanRouter.get("/", requireAuth, async (req, res) => {
  const { q } = req.query as { q?: string };
  const statusParsed = updateStatusSchema.shape.status.optional().safeParse(req.query.status || undefined);
  if (!statusParsed.success) return res.status(400).json({ error: "Status tidak dikenal" });
  const status = statusParsed.data;
  const pagination = parsePagination(req.query as Record<string, unknown>);

  const where = {
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { nama: { contains: q, mode: "insensitive" as const } },
            { nomorKasus: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [buronan, total] = await Promise.all([
    prisma.buronan.findMany({
      where,
      // Foto utama didahulukan, bukan disyaratkan: kalau foto pertama ditolak saat pendaftaran,
      // foto yang diterima lewat /foto/bulk tidak satu pun bertanda utama.
      include: { fotos: { orderBy: { isPrimary: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
      skip: pagination.skip,
      take: pagination.take,
    }),
    prisma.buronan.count({ where }),
  ]);

  res.json(paginatedResult(buronan, total, pagination));
});

buronanRouter.get("/:id", requireAuth, async (req, res) => {
  const buronan = await prisma.buronan.findUnique({
    where: { id: req.params.id },
    include: { fotos: true, detectionEvents: { orderBy: { detectedAt: "desc" }, take: 20 } },
  });
  if (!buronan) return res.status(404).json({ error: "Buronan tidak ditemukan" });
  res.json(buronan);
});

buronanRouter.delete(
  "/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const buronan = await prisma.buronan.findUnique({
      where: { id: req.params.id },
      include: { fotos: true },
    });
    if (!buronan) return res.status(404).json({ error: "Buronan tidak ditemukan" });

    // foto_buronan.buronanId is a required FK (ON DELETE RESTRICT), so the photos have to go
    // first — in a transaction with the buronan itself, so a failure midway leaves nothing
    // half-deleted. detection_events.buronanId is nullable (ON DELETE SET NULL), so past
    // detection history stays intact, just no longer attributed to this buronan.
    await prisma.$transaction([
      prisma.fotoBuronan.deleteMany({ where: { buronanId: buronan.id } }),
      prisma.buronan.delete({ where: { id: buronan.id } }),
    ]);

    const pointIds = buronan.fotos.map((f) => f.qdrantPointId).filter((id): id is string => !!id);
    await deleteEmbeddings(pointIds).catch((err) =>
      console.error(`Gagal menghapus embedding wajah untuk buronan ${buronan.id}:`, err)
    );

    await writeAuditLog({
      userId: req.user!.id,
      action: "DELETE_BURONAN",
      entityType: "Buronan",
      entityId: buronan.id,
      detail: { nama: buronan.nama, nomorKasus: buronan.nomorKasus },
    });

    res.status(204).end();
  }
);

buronanRouter.patch(
  "/:id/status",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const existing = await prisma.buronan.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: "Buronan tidak ditemukan" });

    const buronan = await prisma.buronan.update({
      where: { id: req.params.id },
      data: { status: parsed.data.status },
    });

    await writeAuditLog({
      userId: req.user!.id,
      action: "UPDATE_BURONAN_STATUS",
      entityType: "Buronan",
      entityId: buronan.id,
      detail: parsed.data,
    });

    // Hanya kirim notifikasi "tertangkap" pada transisi SEBENARNYA ke TERTANGKAP (bukan PATCH
    // berulang yang statusnya sudah TERTANGKAP), supaya warga tidak dibanjiri notifikasi duplikat.
    if (parsed.data.status === "TERTANGKAP" && existing.status !== "TERTANGKAP") {
      await broadcastNotification({
        type: "BURONAN_TERTANGKAP",
        title: "Buronan Tertangkap",
        body: `${buronan.nama} (#${buronan.nomorKasus}) telah berhasil ditangkap. Terima kasih atas kewaspadaan bersama.`,
        buronanId: buronan.id,
      });
    }

    res.json(buronan);
  }
);

// Bulk-add training photos: no multi-angle metadata required (angle defaults to FRONTAL), meant
// purely to grow the embedding set for a buronan that's already enrolled — distinct from
// POST /:id/foto below, which enforces the FR-21 multi-angle enrollment flow.
buronanRouter.post(
  "/:id/foto/bulk",
  requireAuth,
  requireRole("ADMIN"),
  upload.array("fotos", 10),
  async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) return res.status(400).json({ error: "Minimal satu file foto wajib diunggah" });

    const buronan = await prisma.buronan.findUnique({ where: { id: req.params.id } });
    if (!buronan) return res.status(404).json({ error: "Buronan tidak ditemukan" });

    const results: Array<{ id: string; urlFoto: string } | { error: string; filename: string }> = [];
    for (const file of files) {
      const fotoUrl = await uploadEvidenceFile(file.buffer, file.originalname, file.mimetype);
      try {
        const enrollResult = await enrollFace({ buronanId: buronan.id, fotoUrl });
        const foto = await prisma.fotoBuronan.create({
          data: { buronanId: buronan.id, urlFoto: fotoUrl, qdrantPointId: enrollResult.qdrantPointId, angle: "FRONTAL" },
        });
        results.push({ id: foto.id, urlFoto: foto.urlFoto });
      } catch (err) {
        results.push({ error: `Gagal memproses foto: ${(err as Error).message}`, filename: file.originalname });
      }
    }

    const allFotos = await prisma.fotoBuronan.findMany({ where: { buronanId: buronan.id }, select: { angle: true } });
    const enrollmentComplete = isEnrollmentComplete(allFotos);
    if (enrollmentComplete !== buronan.enrollmentComplete) {
      await prisma.buronan.update({ where: { id: buronan.id }, data: { enrollmentComplete } });
    }

    await writeAuditLog({
      userId: req.user!.id,
      action: "ADD_BURONAN_FOTO_BULK",
      entityType: "Buronan",
      entityId: buronan.id,
      detail: { count: files.length, succeeded: results.filter((r) => "id" in r).length },
    });

    res.status(201).json({ results, enrollmentComplete });
  }
);

const fotoMetadataSchema = z.object({
  isPrimary: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
  angle: z.enum(["FRONTAL", "SAMPING_KIRI", "SAMPING_KANAN"]).default("FRONTAL"),
  width: z.coerce.number().int().positive(),
  height: z.coerce.number().int().positive(),
});

buronanRouter.post(
  "/:id/foto",
  requireAuth,
  requireRole("ADMIN"),
  upload.single("foto"),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "File foto wajib diunggah" });

    const parsedMeta = fotoMetadataSchema.safeParse(req.body);
    if (!parsedMeta.success) return res.status(400).json({ error: parsedMeta.error.flatten() });

    // FR-21: quality gate — resolusi minimum sebelum foto dipakai untuk vector embedding.
    const quality = validatePhotoQuality(parsedMeta.data);
    if (!quality.valid) return res.status(422).json({ error: quality.reason });

    const buronan = await prisma.buronan.findUnique({ where: { id: req.params.id } });
    if (!buronan) return res.status(404).json({ error: "Buronan tidak ditemukan" });

    const fotoUrl = await uploadEvidenceFile(req.file.buffer, req.file.originalname, req.file.mimetype);

    let qdrantPointId: string | undefined;
    try {
      const enrollResult = await enrollFace({ buronanId: buronan.id, fotoUrl });
      qdrantPointId = enrollResult.qdrantPointId;
    } catch (err) {
      return res.status(422).json({ error: `Gagal memproses foto: ${(err as Error).message}` });
    }

    const foto = await prisma.fotoBuronan.create({
      data: {
        buronanId: buronan.id,
        urlFoto: fotoUrl,
        qdrantPointId,
        isPrimary: parsedMeta.data.isPrimary ?? false,
        angle: parsedMeta.data.angle,
        width: parsedMeta.data.width,
        height: parsedMeta.data.height,
      },
    });

    // FR-21: mandatory multi-angle — mark enrollment complete once >= 2 distinct angles are on file.
    const allFotos = await prisma.fotoBuronan.findMany({
      where: { buronanId: buronan.id },
      select: { angle: true },
    });
    const enrollmentComplete = isEnrollmentComplete(allFotos);
    if (enrollmentComplete !== buronan.enrollmentComplete) {
      await prisma.buronan.update({ where: { id: buronan.id }, data: { enrollmentComplete } });
    }

    await writeAuditLog({
      userId: req.user!.id,
      action: "ADD_BURONAN_FOTO",
      entityType: "Buronan",
      entityId: buronan.id,
      detail: { angle: parsedMeta.data.angle, enrollmentComplete },
    });

    res.status(201).json({ ...foto, enrollmentComplete });
  }
);
