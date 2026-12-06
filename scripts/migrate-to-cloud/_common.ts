// Helper bersama script migrasi. Dependency (@prisma/client, minio, dotenv) di-resolve dari
// apps/api supaya folder ini tidak butuh package.json / node_modules sendiri.
import { createRequire } from "module";
import path from "path";
import type { PrismaClient as PrismaClientType, Prisma as PrismaNs } from "@prisma/client";
import type * as MinioNs from "minio";

export const repoRoot = path.resolve(__dirname, "../..");
const requireApi = createRequire(path.join(repoRoot, "apps/api/package.json"));

const dotenv = requireApi("dotenv") as typeof import("dotenv");
// apps/api/.env menang; services/detection-engine/.env hanya mengisi yang belum ada (QDRANT_*).
dotenv.config({ path: path.join(repoRoot, "apps/api/.env") });
dotenv.config({ path: path.join(repoRoot, "services/detection-engine/.env") });

const prismaPkg = requireApi("@prisma/client") as {
  PrismaClient: typeof PrismaClientType;
  Prisma: typeof PrismaNs;
};
export const Prisma = prismaPkg.Prisma;
export const Minio = requireApi("minio") as typeof MinioNs;

export const dryRun = process.argv.includes("--dry-run");
export const hasFlag = (flag: string) => process.argv.includes(flag);

/** Nilai env pertama yang terisi dari daftar nama (urutan = prioritas). */
export function pick(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

export function need(label: string, ...names: string[]): string {
  const value = pick(...names);
  if (!value) throw new Error(`${label}: set salah satu env ${names.join(" / ")}`);
  return value;
}

/** Host saja — aman dicetak ke log (tanpa user/password/token). */
export function hostOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return "[url tidak valid]";
  }
}

export function prismaFor(url: string): PrismaClientType {
  return new prismaPkg.PrismaClient({ datasources: { db: { url } } });
}

export function sourceDatabaseUrl(): string {
  return need("Postgres sumber (lokal)", "SOURCE_DATABASE_URL", "LOCAL_DATABASE_URL", "DATABASE_URL");
}

// DIRECT_URL (non-pgbouncer) didahulukan: createMany besar & DDL lebih aman lewat koneksi langsung.
export function targetDatabaseUrl(): string {
  return need("Postgres tujuan (Supabase)", "TARGET_DATABASE_URL", "DIRECT_URL", "SUPABASE_DATABASE_URL");
}

export function supabaseTarget() {
  const url = need("Supabase URL", "TARGET_SUPABASE_URL", "SUPABASE_URL").replace(/\/$/, "");
  const secretKey = need("Supabase secret key", "TARGET_SUPABASE_SECRET_KEY", "SUPABASE_SECRET_KEY");
  const bucket = need("Supabase bucket", "TARGET_SUPABASE_STORAGE_BUCKET", "SUPABASE_STORAGE_BUCKET");
  return { url, secretKey, bucket, headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` } };
}

/** Mencegah salah arah setelah .env di-cutover (DATABASE_URL/QDRANT_URL sudah menunjuk cloud). */
export function assertDifferent(label: string, source: string, target: string) {
  if (hostOf(source) === hostOf(target) && !hasFlag("--force")) {
    throw new Error(
      `${label}: sumber dan tujuan menunjuk host yang sama (${hostOf(source)}). ` +
        `Set SOURCE_* / TARGET_* eksplisit, atau pakai --force bila memang disengaja.`
    );
  }
}

export async function run(name: string, main: () => Promise<void>) {
  console.log(`\n=== ${name}${dryRun ? " (DRY RUN — tidak ada yang ditulis)" : ""} ===`);
  try {
    await main();
    console.log(`=== ${name}: selesai ===`);
  } catch (error) {
    console.error(`=== ${name}: GAGAL ===\n${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

export function table(rows: Record<string, unknown>[]) {
  if (rows.length) console.table(rows);
}
