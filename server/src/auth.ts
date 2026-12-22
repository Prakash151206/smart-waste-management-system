import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "./config";
import { prisma } from "./db";
import type { AuthenticatedUser, UserRole } from "./types";

export const sessionCookieName = "recycleconnect_session";
const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;

export function setSessionCookie(response: Response, user: Pick<AuthenticatedUser, "id">) {
  const token = jwt.sign({ sub: user.id }, config.JWT_SECRET, { expiresIn: "7d" });
  response.cookie(sessionCookieName, token, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: sessionDurationMs
  });
}

export async function authenticate(request: Request, response: Response, next: NextFunction) {
  const token = request.cookies?.[sessionCookieName];
  if (typeof token !== "string") {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.JWT_SECRET);
    if (typeof decoded === "string" || typeof decoded.sub !== "string") {
      response.status(401).json({ error: "Invalid session." });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true }
    });
    if (!user || !user.isActive) {
      response.status(401).json({ error: "Invalid session." });
      return;
    }
    const normalizedRole = normalizeLegacyRole(user.role);
    if (!normalizedRole) {
      response.status(401).json({ error: "Invalid session." });
      return;
    }
    if (normalizedRole !== user.role) {
      await prisma.user.update({ where: { id: user.id }, data: { role: normalizedRole } });
    }

    request.user = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: normalizedRole,
      createdAt: user.createdAt
    };
    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      response.status(401).json({ error: "Invalid or expired session." });
      return;
    }
    next(error);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.user) {
      response.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!roles.includes(request.user.role)) {
      response.status(403).json({ error: "You do not have permission to perform this action." });
      return;
    }
    next();
  };
}

export function normalizeLegacyRole(role: string): UserRole | null {
  if (role === "HOUSEHOLD") return "USER";
  if (role === "COLLECTOR" || role === "CENTER") return "MUNICIPAL";
  if (role === "ADMIN" || role === "USER" || role === "MUNICIPAL") return role;
  return null;
}

function isUserRole(role: string): role is UserRole {
  return normalizeLegacyRole(role) !== null;
}
