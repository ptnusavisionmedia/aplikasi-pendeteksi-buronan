// (a) Salin semua objek bucket MinIO -> bucket Supabase Storage (nama objek sama, upsert),
// (b) remap URL foto di DB TUJUAN dari bentuk lama `<apapun>/<bucket-lama>/<objek>` ke URL publik Supabase.
//   pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/03-storage.ts [--dry-run] [--skip-copy] [--skip-remap] [--only-referenced]
// --skip-copy : hanya remap URL (MinIO tidak perlu hidup; semua URL berbentuk lama ikut di-remap).
import { Minio, dryRun, hasFlag, hostOf, pick, prismaFor, run, supabaseTarget, table, targetDatabaseUrl } from "./_common";

// Kolom yang menyimpan URL foto (lihat schema.prisma). `isi` = markdown, bisa berisi banyak URL.
const URL_COLUMNS: [table: string, column: string][] = [
  ["foto_buronan", "urlFoto"], ["evidence", "fileUrl"], ["reports", "fotoUrl"],
  ["appeals", "buktiUrl"], ["berita_acara", "fotoUrl"], ["berita_acara", "isi"],
];

run("03 MinIO -> Supabase Storage + remap URL", async () => {
  const supa = supabaseTarget();
  const sourceBucket = pick("SOURCE_MINIO_BUCKET", "MINIO_BUCKET") ?? "evidence";
  const publicBase = `${supa.url}/storage/v1/object/public/${supa.bucket}`;
  const copiedNames = new Set<string>();

  if (!hasFlag("--skip-copy")) {
    const [host, portFromEndpoint] = (pick("SOURCE_MINIO_ENDPOINT", "MINIO_ENDPOINT") ?? "localhost").split(":");
    const minio = new Minio.Client({
      endPoint: host,
      port: Number(pick("SOURCE_MINIO_PORT", "MINIO_PORT") ?? portFromEndpoint ?? 9000),
      useSSL: (pick("SOURCE_MINIO_USE_SSL", "MINIO_USE_SSL") ?? "false") === "true",
      accessKey: pick("SOURCE_MINIO_ACCESS_KEY", "MINIO_ACCESS_KEY") ?? "buronan",
      secretKey: pick("SOURCE_MINIO_SECRET_KEY", "MINIO_SECRET_KEY") ?? "buronan_dev_password",
    });
    console.log(`Sumber: MinIO ${host} [${sourceBucket}]\nTujuan: ${hostOf(supa.url)} [${supa.bucket}]`);

    const names: string[] = [];
    let sourceBytes = 0;
    await new Promise<void>((resolve, reject) => {
      const stream = minio.listObjectsV2(sourceBucket, "", true);
      stream.on("data", (obj) => { if (obj.name) { names.push(obj.name); sourceBytes += obj.size ?? 0; } });
      stream.on("end", resolve);
      stream.on("error", reject);
    });
    names.forEach((n) => copiedNames.add(n));

    // --only-referenced: hanya salin objek yang URL-nya dipakai di DB tujuan (hemat kuota free tier).
    if (hasFlag("--only-referenced")) {
      const db = prismaFor(targetDatabaseUrl());
      try {
        const referenced = new Set<string>();
        const tail = new RegExp(`/${sourceBucket}/([A-Za-z0-9._-]+)`, "g");
        for (const [tbl, col] of URL_COLUMNS) {
          const rows = await db.$queryRawUnsafe<{ v: string }[]>(`SELECT "${col}" AS v FROM "${tbl}" WHERE "${col}" LIKE $1`, `%/${sourceBucket}/%`);
          for (const row of rows) for (const m of row.v.matchAll(tail)) referenced.add(m[1]);
        }
        const before = names.length;
        const kept = names.filter((n) => referenced.has(n));
        names.length = 0; names.push(...kept);
        console.log(`--only-referenced: ${kept.length} dari ${before} objek dirujuk DB tujuan.`);
      } finally {
        await db.$disconnect();
      }
    }

    let uploaded = 0, failed = 0, bytes = 0, next = 0;
    const copyOne = async (name: string) => {
      try {
        const stat = await minio.statObject(sourceBucket, name);
        const chunks: Buffer[] = [];
        for await (const chunk of await minio.getObject(sourceBucket, name)) chunks.push(chunk as Buffer);
        const body = Buffer.concat(chunks);
        const res = await fetch(`${supa.url}/storage/v1/object/${supa.bucket}/${name.split("/").map(encodeURIComponent).join("/")}`, {
          method: "POST",
          headers: { ...supa.headers, "Content-Type": stat.metaData?.["content-type"] ?? "application/octet-stream", "x-upsert": "true" },
          body,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
        uploaded++; bytes += body.length;
        if (uploaded % 500 === 0) console.log(`  ${uploaded}/${names.length} terunggah...`);
      } catch (error) {
        failed++;
        console.error(`  gagal ${name}: ${error instanceof Error ? error.message : error}`);
      }
    };
    if (!dryRun) {
      const concurrency = Number(pick("STORAGE_CONCURRENCY") ?? 8);
      await Promise.all(Array.from({ length: concurrency }, async () => {
        while (next < names.length) await copyOne(names[next++]);
      }));
    }
    table([{
      objekSumber: names.length, MBSumber: (sourceBytes / 1048576).toFixed(1),
      terunggah: dryRun ? "(dry-run)" : uploaded, gagal: failed, MBTerunggah: (bytes / 1048576).toFixed(1),
    }]);
    if (failed) throw new Error(`${failed} objek gagal diunggah — remap URL dibatalkan. Jalankan ulang (aman, upsert).`);
  }

  if (hasFlag("--skip-remap")) return;

  // Bentuk lama yang ada di kode:
  //   apps/api storage.ts        -> {PUBLIC_API_URL}/evidence/{uuid}.{ext}   (proxy route /evidence)
  //   detection-engine storage.py -> http(s)://{MINIO_ENDPOINT}/{bucket}/{uuid}.jpg
  // Keduanya berakhir `/<bucket-lama>/<objek>`. URL yang sudah di Supabase dilewati.
  const escaped = sourceBucket.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const oldUrl = new RegExp(`https?://[^\\s"'()<>]+?/${escaped}/([A-Za-z0-9._-]+)`, "g");
  const db = prismaFor(targetDatabaseUrl());
  console.log(`Remap URL di DB tujuan: ${hostOf(targetDatabaseUrl())}`);
  try {
    const summary: Record<string, unknown>[] = [];
    for (const [tbl, col] of URL_COLUMNS) {
      const rows = await db.$queryRawUnsafe<{ id: string; v: string }[]>(
        `SELECT id, "${col}" AS v FROM "${tbl}" WHERE "${col}" LIKE $1`, `%/${sourceBucket}/%`
      );
      let changed = 0, orphan = 0;
      for (const row of rows) {
        const next = row.v.replace(oldUrl, (match, objectName: string) => {
          if (match.startsWith(supa.url)) return match;
          if (copiedNames.size && !copiedNames.has(objectName)) { orphan++; return match; } // objek tidak ada di MinIO
          return `${publicBase}/${objectName}`;
        });
        if (next === row.v) continue;
        changed++;
        if (!dryRun) await db.$executeRawUnsafe(`UPDATE "${tbl}" SET "${col}" = $1 WHERE id = $2`, next, row.id);
      }
      summary.push({ kolom: `${tbl}.${col}`, kandidat: rows.length, [dryRun ? "akanDiubah" : "diubah"]: changed, urlTanpaObjek: orphan });
    }
    table(summary);
  } finally {
    await db.$disconnect();
  }
});
