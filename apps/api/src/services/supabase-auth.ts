import { env } from "../env";

// Klien tipis ke REST GoTrue Supabase (tanpa SDK). Dipakai hanya saat AUTH_PROVIDER=supabase:
// Supabase memverifikasi password + TOTP, apps/api tetap menerbitkan JWT-nya sendiri.

export class SupabaseAuthError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

export class SupabaseInvalidCredentialsError extends SupabaseAuthError {}

export interface SupabaseFactor {
  id: string;
  type: string;
  status: "verified" | "unverified";
  friendlyName: string | null;
}

function publicKey() {
  return process.env.SUPABASE_PUBLISHABLE_KEY || env.supabase.secretKey;
}

async function call<T>(
  path: string,
  init: { method?: string; body?: unknown; bearer?: string; admin?: boolean } = {}
): Promise<T> {
  if (!env.supabase.url || !env.supabase.secretKey) {
    throw new SupabaseAuthError("SUPABASE_URL / SUPABASE_SECRET_KEY belum diisi", 500);
  }
  const apikey = init.admin ? env.supabase.secretKey : publicKey();
  const res = await fetch(`${env.supabase.url}/auth/v1${path}`, {
    method: init.method ?? "GET",
    headers: {
      apikey,
      Authorization: `Bearer ${init.bearer ?? apikey}`,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // respons non-JSON, dibiarkan null
  }
  if (!res.ok) {
    const code: string | undefined = json?.error_code ?? json?.error;
    const message: string = json?.msg ?? json?.error_description ?? json?.message ?? text ?? res.statusText;
    throw new SupabaseAuthError(message, res.status, code);
  }
  return json as T;
}

export async function supabaseSignIn(email: string, password: string) {
  try {
    const data = await call<{ access_token: string; user: { id: string } }>("/token?grant_type=password", {
      method: "POST",
      body: { email, password },
    });
    return { supabaseUserId: data.user.id, accessToken: data.access_token };
  } catch (err) {
    if (err instanceof SupabaseAuthError && (err.code === "invalid_credentials" || err.code === "invalid_grant")) {
      throw new SupabaseInvalidCredentialsError(err.message, err.status, err.code);
    }
    throw err;
  }
}

export async function supabaseAdminFindUserByEmail(email: string): Promise<string | null> {
  const target = email.toLowerCase();
  for (let page = 1; page <= 50; page++) {
    const data = await call<{ users: { id: string; email?: string }[] }>(
      `/admin/users?page=${page}&per_page=200&filter=${encodeURIComponent(email)}`,
      { admin: true }
    );
    const found = data.users.find((u) => u.email?.toLowerCase() === target);
    if (found) return found.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

/** Idempoten: kalau email sudah terdaftar di Supabase Auth, mengembalikan id user yang sudah ada. */
export async function supabaseAdminCreateUser(params: {
  email: string;
  password?: string;
  passwordHash?: string;
  metadata?: Record<string, unknown>;
}): Promise<string> {
  try {
    const data = await call<{ id: string }>("/admin/users", {
      method: "POST",
      admin: true,
      body: {
        email: params.email,
        email_confirm: true,
        ...(params.passwordHash ? { password_hash: params.passwordHash } : { password: params.password }),
        ...(params.metadata ? { user_metadata: params.metadata } : {}),
      },
    });
    return data.id;
  } catch (err) {
    if (err instanceof SupabaseAuthError && (err.code === "email_exists" || err.code === "user_already_exists")) {
      const existing = await supabaseAdminFindUserByEmail(params.email);
      if (existing) return existing;
    }
    throw err;
  }
}

export async function supabaseAdminDeleteUser(id: string) {
  await call(`/admin/users/${id}`, { method: "DELETE", admin: true });
}

export async function supabaseAdminUpdatePassword(id: string, password: string) {
  await call(`/admin/users/${id}`, { method: "PUT", admin: true, body: { password } });
}

export async function supabaseListFactors(accessToken: string): Promise<SupabaseFactor[]> {
  const user = await call<{ factors?: { id: string; factor_type: string; status: string; friendly_name?: string }[] }>(
    "/user",
    { bearer: accessToken }
  );
  return (user.factors ?? []).map((f) => ({
    id: f.id,
    type: f.factor_type,
    status: f.status === "verified" ? "verified" : "unverified",
    friendlyName: f.friendly_name ?? null,
  }));
}

/** Menghapus factor. Factor `verified` hanya bisa dihapus user sendiri dengan sesi aal2 — untuk reset oleh operator pakai `supabaseAdminDeleteFactor`. */
export async function supabaseUnenrollFactor(accessToken: string, factorId: string) {
  await call(`/factors/${factorId}`, { method: "DELETE", bearer: accessToken });
}

export async function supabaseAdminDeleteFactor(userId: string, factorId: string) {
  await call(`/admin/users/${userId}/factors/${factorId}`, { method: "DELETE", admin: true });
}

/** Factor `unverified` lama dibersihkan dulu supaya enroll ulang tidak ditolak (nama bentrok / batas jumlah factor). */
export async function supabaseEnrollTotp(accessToken: string, friendlyName: string) {
  const stale = (await supabaseListFactors(accessToken)).filter((f) => f.status === "unverified");
  for (const factor of stale) await supabaseUnenrollFactor(accessToken, factor.id);

  const data = await call<{ id: string; totp: { secret: string; uri: string; qr_code: string } }>("/factors", {
    method: "POST",
    bearer: accessToken,
    body: { factor_type: "totp", friendly_name: friendlyName, issuer: "Sigap Buronan" },
  });
  return { factorId: data.id, secret: data.totp.secret, uri: data.totp.uri, qrCode: data.totp.qr_code };
}

/** Challenge + verify. Kode salah/kedaluwarsa mengembalikan false; error lain (jaringan, factor tidak ada) tetap dilempar. */
export async function supabaseVerifyTotp(accessToken: string, factorId: string, code: string): Promise<boolean> {
  const challenge = await call<{ id: string }>(`/factors/${factorId}/challenge`, {
    method: "POST",
    bearer: accessToken,
    body: {},
  });
  try {
    await call(`/factors/${factorId}/verify`, {
      method: "POST",
      bearer: accessToken,
      body: { challenge_id: challenge.id, code },
    });
    return true;
  } catch (err) {
    if (err instanceof SupabaseAuthError && err.code === "mfa_verification_failed") return false;
    throw err;
  }
}
