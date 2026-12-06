// Buat akun Supabase Auth untuk tiap baris `users` di DB TUJUAN, membawa hash bcrypt apa adanya
// (password lama tetap berlaku, tanpa reset). Idempoten: email yang sudah ada dilewati.
// Catatan: secret TOTP TIDAK bisa dipindah — tiap akun 2FA wajib enroll ulang (scan QR) setelah cutover.
//   pnpm --filter api exec tsx ../../scripts/migrate-to-cloud/04-users-to-supabase-auth.ts [--dry-run]
import { dryRun, hostOf, prismaFor, run, supabaseTarget, table, targetDatabaseUrl } from "./_common";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

run("04 users -> Supabase Auth", async () => {
  const supa = supabaseTarget();
  const db = prismaFor(targetDatabaseUrl());
  console.log(`DB: ${hostOf(targetDatabaseUrl())}\nSupabase Auth: ${hostOf(supa.url)}`);
  try {
    const admin = async (method: string, path: string, body?: unknown) => {
      const res = await fetch(`${supa.url}/auth/v1/admin${path}`, {
        method, headers: { ...supa.headers, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: res.ok, status: res.status, json };
    };

    // Akun yang sudah ada di Supabase Auth (email -> id), untuk idempotensi.
    const existing = new Map<string, string>();
    for (let page = 1; ; page++) {
      const res = await admin("GET", `/users?page=${page}&per_page=1000`);
      if (!res.ok) throw new Error(`Gagal list user Supabase Auth: HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
      const users = (res.json.users as { id: string; email?: string }[]) ?? [];
      for (const u of users) if (u.email) existing.set(u.email.toLowerCase(), u.id);
      if (users.length < 1000) break;
    }

    const hasLinkColumn = (await db.$queryRawUnsafe<unknown[]>(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'supabaseUserId'`
    )).length > 0;
    const users = await db.$queryRawUnsafe<{ id: string; email: string; passwordHash: string; nama: string; role: string }[]>(
      `SELECT id, email, "passwordHash", nama, role::text AS role FROM "users" ORDER BY "createdAt"`
    );

    let created = 0, skipped = 0, linked = 0, failed = 0;
    for (const user of users) {
      let authId = existing.get(user.email.toLowerCase());
      if (authId) {
        skipped++;
      } else if (!/^\$2[aby]\$/.test(user.passwordHash)) {
        failed++;
        console.error(`  ${user.email}: passwordHash bukan bcrypt — dilewati`);
        continue;
      } else if (!dryRun) {
        const res = await admin("POST", "/users", {
          // id disamakan dengan users.id supaya pemetaan 1:1 walau kolom supabaseUserId tidak ada.
          ...(UUID.test(user.id) ? { id: user.id } : {}),
          email: user.email,
          password_hash: user.passwordHash,
          email_confirm: true,
          user_metadata: { nama: user.nama },
          app_metadata: { app_user_id: user.id, role: user.role },
        });
        if (!res.ok) {
          failed++;
          console.error(`  ${user.email}: HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 200)}`);
          continue;
        }
        authId = res.json.id as string;
        created++;
      } else {
        created++; // dry-run: dihitung sebagai "akan dibuat"
      }
      if (authId && hasLinkColumn && !dryRun) {
        linked += await db.$executeRawUnsafe(
          `UPDATE "users" SET "supabaseUserId" = $1 WHERE id = $2 AND "supabaseUserId" IS DISTINCT FROM $1`, authId, user.id
        );
      }
    }
    table([{
      usersDiDb: users.length, sudahAdaDiAuth: skipped, [dryRun ? "akanDibuat" : "dibuat"]: created,
      gagal: failed, kolomSupabaseUserId: hasLinkColumn ? `ada (${dryRun ? "dry-run" : linked + " diisi"})` : "tidak ada",
    }]);
    if (failed) throw new Error(`${failed} user gagal dimigrasi.`);
  } finally {
    await db.$disconnect();
  }
});
