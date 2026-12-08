// Membuat akun ADMIN. Password diketik sendiri di terminal: tidak tampil di layar dan tidak
// disimpan selain sebagai hash. Akun yang emailnya sudah ada tidak diubah.
//
//   pnpm --filter api exec tsx scripts/buat-admin.ts nama@contoh.com [email-lain ...]
//
// Dengan --satu-password, password diketik sekali dan dipakai semua akun pada perintah itu.
import { createInterface } from "readline";
import { Writable } from "stream";
import { z } from "zod";
import { writeAuditLog } from "../src/services/audit-log";
import { registerUser } from "../src/services/auth";
import { prisma } from "../src/services/prisma";
import { redis } from "../src/services/redis";

const MIN_PASSWORD = 8; // sama dengan /auth/register

function askHidden(question: string): Promise<string> {
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({ input: process.stdin, output: muted, terminal: true });
  rl.on("SIGINT", () => process.exit(1));
  process.stdout.write(question);
  return new Promise((resolve) =>
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    })
  );
}

async function askPassword(email: string) {
  for (;;) {
    const password = await askHidden(`Password untuk ${email} (min. ${MIN_PASSWORD} karakter): `);
    if (password.length < MIN_PASSWORD) console.log("  Terlalu pendek.");
    else if (password !== (await askHidden("  Ketik sekali lagi: "))) console.log("  Tidak sama.");
    else return password;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const shared = args.includes("--satu-password");
  const emails = z.array(z.string().email()).min(1).parse(args.filter((a) => a !== "--satu-password"));
  let sharedPassword: string | undefined;

  for (const email of emails) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`${email}: sudah ada (role ${existing.role}), tidak diubah.`);
      continue;
    }

    const name = email.split("@")[0];
    const user = await registerUser({
      email,
      password: shared ? (sharedPassword ??= await askPassword("semua akun")) : await askPassword(email),
      nama: name[0].toUpperCase() + name.slice(1),
    });
    await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
    await writeAuditLog({ action: "ADMIN_CREATED", entityType: "User", entityId: user.id });
    console.log(`${email}: akun ADMIN dibuat.`);
  }
}

main()
  .catch((err) => {
    console.error("Gagal:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });
