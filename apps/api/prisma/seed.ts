import "dotenv/config";
import bcrypt from "bcryptjs";
import { authenticator } from "otplib";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PASSWORD = "TestPassword123!";
// FR-33: 2FA wajib untuk semua ADMIN. Secret di-seed supaya akun uji langsung bisa login.
const ROLES_REQUIRING_2FA = ["ADMIN"];

type SeedUser = {
  email: string;
  nama: string;
  role: "ADMIN" | "USER";
  wilayahScope?: string;
  instansiId?: string;
};

async function main() {
  const instansi = await prisma.instansi.upsert({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    update: {},
    create: {
      id: "00000000-0000-0000-0000-000000000001",
      nama: "Polres Demo",
      jenis: "Kepolisian",
      wilayah: "Jakarta Selatan",
      statusVerifikasi: true,
    },
  });

  const users: SeedUser[] = [
    { email: "admin1@example.com", nama: "Admin Utama", role: "ADMIN" },
    { email: "admin2@example.com", nama: "Admin Dua", role: "ADMIN", instansiId: instansi.id },
    { email: "user1@example.com", nama: "Budi Santoso", role: "USER" },
  ];

  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const results: { email: string; role: string; twoFactorSecret?: string }[] = [];

  for (const u of users) {
    // Seed ulang tidak menimpa secret 2FA yang sudah ada (authenticator yang sudah ter-scan tetap valid).
    const existing = await prisma.user.findUnique({ where: { email: u.email }, select: { twoFactorSecret: true } });
    const twoFactorSecret = ROLES_REQUIRING_2FA.includes(u.role)
      ? existing?.twoFactorSecret ?? authenticator.generateSecret()
      : undefined;

    await prisma.user.upsert({
      where: { email: u.email },
      update: {
        passwordHash,
        nama: u.nama,
        role: u.role,
        wilayahScope: u.wilayahScope,
        instansiId: u.instansiId,
        isVerified: true,
        ...(twoFactorSecret ? { twoFactorSecret } : {}),
      },
      create: {
        email: u.email,
        passwordHash,
        nama: u.nama,
        role: u.role,
        wilayahScope: u.wilayahScope,
        instansiId: u.instansiId,
        isVerified: true,
        twoFactorSecret,
      },
    });

    results.push({ email: u.email, role: u.role, twoFactorSecret });
  }

  console.log(JSON.stringify(results, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
