// Opsional, dijalankan SETELAH 01-postgres.ts dan SEBELUM 03-storage.ts --only-referenced.
// Memangkas riwayat deteksi di DB TUJUAN (cloud) supaya foto evidence muat di kuota gratis
// Supabase Storage (1 GB). DB sumber (lokal) tidak disentuh.
//
//   pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/01b-prune-target.ts --keep-latest 2000 [--dry-run]
//
// Yang dipertahankan: N deteksi terbaru + semua deteksi yang sudah ditindaklanjuti
// (dikonfirmasi/ditolak petugas, punya eskalasi, punya sanggahan, atau berasal dari laporan).
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const dryRun = process.argv.includes("--dry-run");
const keepLatest = Number(arg("--keep-latest") ?? 2000);
const url = process.env.TARGET_DATABASE_URL ?? process.env.DIRECT_URL ?? process.env.SUPABASE_DATABASE_URL;
if (!url) throw new Error("TARGET_DATABASE_URL / DIRECT_URL / SUPABASE_DATABASE_URL belum diisi");
if (/localhost|127\.0\.0\.1/.test(url) && !process.argv.includes("--force")) {
  throw new Error("Tujuan menunjuk localhost — script ini hanya untuk DB cloud (pakai --force bila memang sengaja)");
}

const db = new PrismaClient({ datasources: { db: { url } } });

async function main(db: Pick<PrismaClient, "$executeRawUnsafe" | "$queryRawUnsafe">) {
  await db.$executeRawUnsafe(`CREATE TEMP TABLE _drop AS
    SELECT d.id FROM detection_events d
    WHERE d.id NOT IN (SELECT id FROM detection_events ORDER BY "detectedAt" DESC LIMIT ${keepLatest})
      AND d.status NOT IN ('CONFIRMED_BY_OFFICER', 'REJECTED_FALSE_POSITIVE')
      AND d."reportId" IS NULL
      AND NOT EXISTS (SELECT 1 FROM escalations e WHERE e."detectionEventId" = d.id)
      AND NOT EXISTS (SELECT 1 FROM appeals a WHERE a."detectionEventId" = d.id)`);
  const [{ n }] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM _drop`);
  const [{ total }] = await db.$queryRawUnsafe<{ total: bigint }[]>(`SELECT count(*) AS total FROM detection_events`);
  console.log(`detection_events tujuan: ${total}, akan dihapus: ${n}, tersisa: ${total - n}`);
  if (dryRun) return console.log("--dry-run: tidak ada yang dihapus.");

  const notif = await db.$executeRawUnsafe(`DELETE FROM notifications WHERE "detectionEventId" IN (SELECT id FROM _drop)`);
  const evid = await db.$executeRawUnsafe(`DELETE FROM evidence WHERE "detectionEventId" IN (SELECT id FROM _drop)`);
  const det = await db.$executeRawUnsafe(`DELETE FROM detection_events WHERE id IN (SELECT id FROM _drop)`);
  console.log(`terhapus — notifications: ${notif}, evidence: ${evid}, detection_events: ${det}`);
}

// Satu transaksi supaya TEMP TABLE hidup di koneksi yang sama dan hapusnya atomik.
db.$transaction((tx) => main(tx), { timeout: 300_000 })
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
