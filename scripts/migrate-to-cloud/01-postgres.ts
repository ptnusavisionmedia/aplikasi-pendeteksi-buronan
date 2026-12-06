// Salin seluruh data Postgres lokal -> Supabase Postgres. Idempoten (createMany skipDuplicates).
// Prasyarat: skema tujuan sudah dibuat (`prisma migrate deploy` ke Supabase).
//   pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/01-postgres.ts [--dry-run]
import { Prisma, assertDifferent, dryRun, hostOf, prismaFor, run, sourceDatabaseUrl, table, targetDatabaseUrl } from "./_common";

// Urutan mengikuti foreign key (induk dulu). Model yang tidak terdaftar di sini ditambahkan di akhir.
const ORDER = [
  "Instansi", "User", "Buronan", "FotoBuronan", "CCTVFeed", "Report", "BeritaAcara",
  "DetectionEvent", "Appeal", "Evidence", "Notification", "Escalation", "AuditLog", "SystemSetting",
];
const OLD_ROLE_TO_NEW: Record<string, string> = {
  ADMIN: "ADMIN", APARAT: "ADMIN", KEAMANAN_SWASTA: "ADMIN", INSTANSI_HUKUM: "ADMIN", MASYARAKAT: "USER", USER: "USER",
};
const BATCH = 500;

run("01 Postgres lokal -> Supabase", async () => {
  const sourceUrl = sourceDatabaseUrl();
  const targetUrl = targetDatabaseUrl();
  assertDifferent("Postgres", sourceUrl, targetUrl);
  console.log(`Sumber: ${hostOf(sourceUrl)}\nTujuan: ${hostOf(targetUrl)}`);

  const source = prismaFor(sourceUrl);
  const target = prismaFor(targetUrl);
  try {
    const dmmf = Prisma.dmmf.datamodel;
    const targetRoles = dmmf.enums.find((e) => e.name === "Role")?.values.map((v) => v.name) ?? [];
    const models = [...dmmf.models].sort((a, b) => {
      const ia = ORDER.indexOf(a.name), ib = ORDER.indexOf(b.name);
      return (ia < 0 ? ORDER.length : ia) - (ib < 0 ? ORDER.length : ib);
    });

    const summary: Record<string, unknown>[] = [];
    for (const model of models) {
      const tableName = model.dbName ?? model.name;
      const scalars = model.fields.filter((f) => f.kind !== "object");
      // Sumber dibaca mentah (SELECT *): tahan terhadap skema lokal yang masih versi lama
      // (enum Role 5 nilai, belum ada kolom baru seperti supabaseUserId).
      const rows = await source.$queryRawUnsafe<Record<string, unknown>[]>(`SELECT * FROM "${tableName}"`);

      const data = rows.map((row) => {
        const out: Record<string, unknown> = {};
        for (const field of scalars) {
          const column = field.dbName ?? field.name;
          if (!(column in row)) continue; // kolom baru di tujuan -> biarkan default
          let value = row[column];
          if (value === null && field.type === "Json") continue; // Json null: biarkan default NULL
          if (model.name === "User" && field.name === "role" && typeof value === "string") {
            // Petakan hanya bila enum tujuan sudah 2-role; kalau belum, nilai lama dipertahankan.
            if (!targetRoles.includes(value)) value = OLD_ROLE_TO_NEW[value] ?? value;
            if (!targetRoles.includes(value as string)) throw new Error(`Role "${row[column]}" tidak dikenal enum tujuan (${targetRoles.join(",")})`);
          }
          out[field.name] = value;
        }
        return out;
      });

      const delegate = (target as unknown as Record<string, { createMany(a: unknown): Promise<{ count: number }>; count(): Promise<number> }>)[
        model.name.charAt(0).toLowerCase() + model.name.slice(1)
      ];
      let inserted = 0;
      if (!dryRun) {
        for (let i = 0; i < data.length; i += BATCH) {
          const res = await delegate.createMany({ data: data.slice(i, i + BATCH), skipDuplicates: true });
          inserted += res.count;
        }
      }
      const targetCount = await delegate.count().catch((e: Error) => `ERR ${e.message.split("\n").pop()}`);
      summary.push({
        tabel: tableName, sumber: rows.length, tujuan: targetCount, disisipkan: dryRun ? "(dry-run)" : inserted,
        cocok: typeof targetCount === "number" ? (targetCount >= rows.length ? "OK" : "KURANG") : "?",
      });
    }
    table(summary);
    if (!dryRun && summary.some((s) => s.cocok !== "OK")) throw new Error("Ada tabel yang jumlah barisnya belum cocok — lihat tabel di atas.");
  } finally {
    await source.$disconnect();
    await target.$disconnect();
  }
});
