import type { NextFunction, Request, Response } from "express";

/** PRD v3: hanya ada 2 role — "ADMIN" (web dashboard) dan "USER" (mobile). */
export type AppRole = "ADMIN" | "USER";

export function requireRole(...roles: AppRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: "Not authenticated" });
    if (!(roles as string[]).includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden: insufficient role" });
    }
    next();
  };
}

export const requireAdmin = requireRole("ADMIN");
