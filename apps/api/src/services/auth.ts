import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { authenticator } from "otplib";
import type { User } from "@prisma/client";
import { env } from "../env";
import { prisma } from "./prisma";
import { redis } from "./redis";
import {
  SupabaseInvalidCredentialsError,
  supabaseAdminCreateUser,
  supabaseAdminDeleteUser,
  supabaseAdminFindUserByEmail,
  supabaseAdminUpdatePassword,
  supabaseEnrollTotp,
  supabaseListFactors,
  supabaseSignIn,
  supabaseVerifyTotp,
} from "./supabase-auth";

// FR-33: 2FA wajib untuk seluruh akun ADMIN (web dashboard). USER (mobile) tidak.
const ROLES_REQUIRING_2FA = ["ADMIN"];
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60;
const OTP_SETUP_TTL_SECONDS = 10 * 60;
const OTP_ISSUER = "Sigap Buronan";
const SUPABASE_SESSION_TTL_SECONDS = 10 * 60;

const useSupabaseAuth = () => env.authProvider === "supabase";

export class AuthError extends Error {
  constructor(message: string, public status = 401) {
    super(message);
  }
}

/**
 * Public self-registration. Always creates a USER account — role is not a client input.
 * ADMIN accounts are provisioned by the operator (apps/api/prisma/seed.ts or
 * PATCH /admin/users/:id/role), never through this endpoint.
 */
export async function registerUser(params: { email: string; password: string; nama: string }) {
  const existing = await prisma.user.findUnique({ where: { email: params.email } });
  if (existing) throw new AuthError("Email sudah terdaftar", 409);

  // passwordHash bcrypt tetap disimpan di kedua mode, supaya instalasi bisa kembali ke
  // AUTH_PROVIDER=local tanpa reset password.
  const passwordHash = await bcrypt.hash(params.password, 12);

  let supabaseUserId: string | undefined;
  if (useSupabaseAuth()) {
    supabaseUserId = await viaSupabase(async () => {
      const id = await supabaseAdminCreateUser({ email: params.email, password: params.password });
      // Create idempoten: kalau akun yatim (ada di Supabase, tidak ada di tabel users) sudah
      // ada, password-nya disamakan dengan yang baru didaftarkan.
      await supabaseAdminUpdatePassword(id, params.password);
      return id;
    });
  }

  try {
    return await prisma.user.create({
      data: {
        email: params.email,
        passwordHash,
        nama: params.nama,
        role: "USER",
        isVerified: true,
        ...(supabaseUserId ? { supabaseUserId } : {}),
      },
    });
  } catch (err) {
    if (supabaseUserId) await supabaseAdminDeleteUser(supabaseUserId).catch(() => {});
    throw err;
  }
}

/** Dipakai alur reset password: hash lokal selalu diperbarui, Supabase Auth ikut bila aktif. */
export async function changePassword(userId: string, newPassword: string) {
  const passwordHash = await bcrypt.hash(newPassword, 12);
  const user = await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  // Akun yang belum punya supabaseUserId akan dibuat di Supabase (dengan hash baru ini) saat
  // login berikutnya — lihat authenticateViaSupabase.
  if (useSupabaseAuth() && user.supabaseUserId) {
    const supabaseUserId = user.supabaseUserId;
    await viaSupabase(() => supabaseAdminUpdatePassword(supabaseUserId, newPassword));
  }
}

/** Gangguan Supabase (jaringan/konfigurasi) dijadikan 503 yang rapi, bukan 500 tak tertangani. */
async function viaSupabase<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof SupabaseInvalidCredentialsError) throw err;
    if (err instanceof AuthError) throw err;
    console.error("[auth] Supabase Auth error:", err instanceof Error ? err.message : err);
    throw new AuthError("Layanan autentikasi sedang tidak tersedia, coba lagi", 503);
  }
}

function supabaseSessionKey(userId: string) {
  return `supabase-auth:session:${userId}`;
}

interface SupabaseLoginSession {
  accessToken: string;
  factorId?: string;
  setup?: boolean;
}

async function saveSupabaseSession(userId: string, session: SupabaseLoginSession) {
  await redis.set(supabaseSessionKey(userId), JSON.stringify(session), "EX", SUPABASE_SESSION_TTL_SECONDS);
}

async function loadSupabaseSession(userId: string): Promise<SupabaseLoginSession> {
  const raw = await redis.get(supabaseSessionKey(userId));
  if (!raw) throw new AuthError("Sesi login kedaluwarsa, silakan login ulang", 401);
  return JSON.parse(raw) as SupabaseLoginSession;
}

/**
 * Verifikasi password lewat Supabase Auth. Mengembalikan null bila password salah.
 * Akun yang belum ada di Supabase Auth (belum dimigrasi) tetapi cocok dengan hash bcrypt lokal
 * dibuat saat itu juga dengan password_hash yang sama (lazy migration).
 */
async function authenticateViaSupabase(user: User, password: string) {
  const signIn = async () => {
    try {
      return await supabaseSignIn(user.email, password);
    } catch (err) {
      if (err instanceof SupabaseInvalidCredentialsError) return null;
      throw err;
    }
  };

  return viaSupabase(async () => {
    let session = await signIn();
    if (!session && !user.supabaseUserId && (await bcrypt.compare(password, user.passwordHash))) {
      const existingId = await supabaseAdminFindUserByEmail(user.email);
      if (!existingId) {
        await supabaseAdminCreateUser({ email: user.email, passwordHash: user.passwordHash });
        session = await signIn();
      }
    }
    if (!session) return null;

    if (user.supabaseUserId !== session.supabaseUserId) {
      await prisma.user.update({ where: { id: user.id }, data: { supabaseUserId: session.supabaseUserId } });
    }
    await saveSupabaseSession(user.id, { accessToken: session.accessToken });
    return session;
  });
}

function lockoutKey(email: string) {
  return `login:lockout:${email}`;
}

/**
 * Langkah 1 login: verifikasi email+password (termasuk lockout). Provider lokal = bcrypt,
 * provider supabase = Supabase Auth; lockout Redis dan pesan error identik di kedua mode.
 */
export async function authenticatePassword(email: string, password: string) {
  const isLocked = await redis.get(lockoutKey(email));
  if (isLocked) throw new AuthError("Akun terkunci, coba lagi dalam 15 menit", 423);

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new AuthError("Email atau password salah");

  const valid = useSupabaseAuth()
    ? (await authenticateViaSupabase(user, password)) !== null
    : await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    const attemptsKey = `login:attempts:${email}`;
    const attempts = await redis.incr(attemptsKey);
    await redis.expire(attemptsKey, LOCKOUT_SECONDS);
    if (attempts >= MAX_LOGIN_ATTEMPTS) {
      await redis.set(lockoutKey(email), "1", "EX", LOCKOUT_SECONDS);
    }
    throw new AuthError("Email atau password salah");
  }

  if (!user.isVerified) throw new AuthError("Akun belum diverifikasi admin", 403);

  await redis.del(`login:attempts:${email}`);
  return user;
}

export function requiresTwoFactor(role: string) {
  return ROLES_REQUIRING_2FA.includes(role);
}

export function generateOtpSecret() {
  return authenticator.generateSecret();
}

export function verifyOtp(token: string, secret: string) {
  return authenticator.verify({ token, secret });
}

function otpSetupKey(userId: string) {
  return `otp-setup:${userId}`;
}

export interface OtpSetupInfo {
  secret: string;
  otpauthUrl: string;
}

/**
 * Langkah 2 login (awal): dipanggil setelah password benar untuk role yang wajib 2FA.
 * Kalau user belum pernah mengaktifkan 2FA, kembalikan secret baru (disimpan sementara di Redis,
 * baru dipersist setelah kode pertama terverifikasi di completeTwoFactor) supaya klien bisa
 * menampilkan QR/secret. Kalau sudah aktif, kembalikan null — klien cukup minta kode OTP.
 */
export async function beginTwoFactor(user: Pick<User, "id" | "email" | "twoFactorSecret">): Promise<OtpSetupInfo | null> {
  if (useSupabaseAuth()) {
    // Factor TOTP dikelola Supabase Auth; users.twoFactorSecret tidak dipakai di mode ini.
    return viaSupabase(async () => {
      const session = await loadSupabaseSession(user.id);
      const verified = (await supabaseListFactors(session.accessToken)).find(
        (f) => f.type === "totp" && f.status === "verified"
      );
      if (verified) {
        await saveSupabaseSession(user.id, { ...session, factorId: verified.id, setup: false });
        return null;
      }
      const enrolled = await supabaseEnrollTotp(session.accessToken, `totp-${Date.now()}`);
      await saveSupabaseSession(user.id, { ...session, factorId: enrolled.factorId, setup: true });
      return { secret: enrolled.secret, otpauthUrl: enrolled.uri };
    });
  }

  if (user.twoFactorSecret) return null;

  const key = otpSetupKey(user.id);
  let secret = await redis.get(key);
  if (!secret) {
    secret = generateOtpSecret();
    await redis.set(key, secret, "EX", OTP_SETUP_TTL_SECONDS);
  }
  return { secret, otpauthUrl: authenticator.keyuri(user.email, OTP_ISSUER, secret) };
}

/**
 * Langkah 2 login (akhir): verifikasi kode OTP. Untuk user yang sedang setup, kode dicek terhadap
 * secret sementara lalu secret itu dipersist ke users.twoFactorSecret.
 */
export async function completeTwoFactor(
  user: Pick<User, "id" | "twoFactorSecret">,
  otp: string
): Promise<{ enrolled: boolean }> {
  if (useSupabaseAuth()) {
    return viaSupabase(async () => {
      const session = await loadSupabaseSession(user.id);
      if (!session.factorId) throw new AuthError("Sesi login kedaluwarsa, silakan login ulang", 401);
      if (!(await supabaseVerifyTotp(session.accessToken, session.factorId, otp))) {
        throw new AuthError("Kode OTP salah");
      }
      await redis.del(supabaseSessionKey(user.id));
      return { enrolled: session.setup === true };
    });
  }

  if (user.twoFactorSecret) {
    if (!verifyOtp(otp, user.twoFactorSecret)) throw new AuthError("Kode OTP salah");
    return { enrolled: false };
  }

  const key = otpSetupKey(user.id);
  const pendingSecret = await redis.get(key);
  if (!pendingSecret) {
    throw new AuthError("Sesi setup 2FA kedaluwarsa, silakan login ulang", 400);
  }
  if (!verifyOtp(otp, pendingSecret)) throw new AuthError("Kode OTP salah");

  await prisma.user.update({ where: { id: user.id }, data: { twoFactorSecret: pendingSecret } });
  await redis.del(key);
  return { enrolled: true };
}

export function issueJwt(user: { id: string; role: string; wilayahScope: string | null; instansiId: string | null }) {
  return jwt.sign(
    { id: user.id, role: user.role, wilayahScope: user.wilayahScope, instansiId: user.instansiId },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"] }
  );
}
