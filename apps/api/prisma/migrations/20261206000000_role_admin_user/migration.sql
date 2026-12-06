-- PRD v3 (FR-31/FR-32): sederhanakan role 5 -> 2.
--   ADMIN / APARAT / KEAMANAN_SWASTA / INSTANSI_HUKUM -> ADMIN
--   MASYARAKAT                                        -> USER
-- Kolom "wilayahScope"/"instansiId" sengaja dibiarkan (histori/audit), tidak lagi dipakai otorisasi.

-- 1) Audit trail per user yang rolenya berubah — ditulis selagi nilai lama masih terbaca.
INSERT INTO "audit_logs" ("id", "userId", "action", "entityType", "entityId", "detail", "createdAt")
SELECT
  md5(random()::text || clock_timestamp()::text || u."id")::uuid::text,
  NULL,
  'ROLE_MIGRATION_V3',
  'User',
  u."id",
  jsonb_build_object(
    'from', u."role"::text,
    'to', CASE WHEN u."role"::text = 'MASYARAKAT' THEN 'USER' ELSE 'ADMIN' END
  ),
  CURRENT_TIMESTAMP
FROM "users" u
WHERE u."role"::text <> 'ADMIN';

-- 2) Ganti enum.
CREATE TYPE "Role_new" AS ENUM ('ADMIN', 'USER');

ALTER TABLE "users"
  ALTER COLUMN "role" TYPE "Role_new"
  USING (CASE WHEN "role"::text = 'MASYARAKAT' THEN 'USER' ELSE 'ADMIN' END)::"Role_new";

ALTER TYPE "Role" RENAME TO "Role_old";
ALTER TYPE "Role_new" RENAME TO "Role";
DROP TYPE "Role_old";

-- 3) Tautan opsional ke akun Supabase Auth (dipakai hanya saat AUTH_PROVIDER=supabase).
ALTER TABLE "users" ADD COLUMN "supabaseUserId" TEXT;
CREATE UNIQUE INDEX "users_supabaseUserId_key" ON "users"("supabaseUserId");
