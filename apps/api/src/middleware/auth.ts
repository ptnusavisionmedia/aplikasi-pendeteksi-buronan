import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../env";

export interface AuthUser {
  id: string;
  role: string;
  wilayahScope: string | null;
  instansiId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/**
 * Memverifikasi token sesi. Token sementara `otp_pending` (diterbitkan sebelum kode OTP dimasukkan)
 * memakai kunci yang sama, jadi harus ditolak di sini: ia bukan bukti sudah login.
 */
export function verifySessionToken(token: string): AuthUser {
  const payload = jwt.verify(token, env.jwtSecret) as AuthUser & { purpose?: string };
  if (payload.purpose) throw new Error("Bukan token sesi");
  return payload;
}

/** Decodes the bearer token if present, but never rejects the request — for endpoints public clients can also call. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next();

  try {
    req.user = verifySessionToken(header.slice("Bearer ".length));
  } catch {
    // Ignore invalid/expired token on optional-auth routes — treat the caller as anonymous.
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing bearer token" });
  }

  const token = header.slice("Bearer ".length);
  try {
    req.user = verifySessionToken(token);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}
