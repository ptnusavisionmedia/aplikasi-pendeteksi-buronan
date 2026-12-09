import { getOrCreateSettings } from "../routes/settings";
import type { DetectCandidate } from "./detection-engine-client";
import { rankMatches } from "./face-matches";
import { prisma } from "./prisma";

/** Kandidat dari foto unggahan (cek manual, laporan warga) yang layak ditampilkan beserta namanya. */
export async function findNamedMatches(candidates: DetectCandidate[]) {
  if (candidates.length === 0) return [];
  const [settings, buronan] = await Promise.all([
    getOrCreateSettings(),
    prisma.buronan.findMany({
      where: { id: { in: candidates.map((c) => c.buronanId) } },
      select: { id: true, nama: true },
    }),
  ]);
  return rankMatches(candidates, new Map(buronan.map((b) => [b.id, b.nama])), settings.detectionReportThreshold);
}
