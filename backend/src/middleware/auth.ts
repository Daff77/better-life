import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { env } from "../config/env.js";
import { ensureDbReady } from "../db/index.js";
import { authSessions } from "../db/schema.js";

const SESSION_AGE = 7 * 24 * 60 * 60;
const COOKIE = env.NODE_ENV === "production" ? "__Host-betterlife_session" : "betterlife_session";
const cookieOptions = { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax", path: "/" } as const;
export const COOKIE_SESSION_MARKER = "cookie-session";

export interface AuthenticatedUser {
  userId: string;
  email: string;
  sessionId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function issueSession(req: Request, res: Response, userId: string, email: string) {
  const id = randomUUID();
  const db = await ensureDbReady();
  const now = new Date();
  await db.delete(authSessions).where(lte(authSessions.expiresAt, now));
  await db.insert(authSessions).values({ id, userId, expiresAt: new Date(now.getTime() + SESSION_AGE * 1000) });
  const token = jwt.sign({ userId, email, sessionId: id }, env.JWT_SECRET, {
    algorithm: "HS256", issuer: "better-life", audience: "better-life-client", expiresIn: SESSION_AGE,
  });
  if (req.header("X-Better-Life-Session") === "cookie") {
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_AGE * 1000 });
    return COOKIE_SESSION_MARKER;
  }
  return token;
}

export async function revokeSession(req: Request, res: Response) {
  if (req.user?.sessionId) {
    const db = await ensureDbReady();
    await db.delete(authSessions).where(and(
      eq(authSessions.id, req.user.sessionId), eq(authSessions.userId, req.user.userId),
    ));
  }
  res.clearCookie(COOKIE, cookieOptions);
}

export async function resolveAuthenticatedUser(req: Request): Promise<AuthenticatedUser | null> {
  let token = req.header("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (req.header("X-Better-Life-Session") === "cookie" && (!token || token === COOKIE_SESSION_MARKER)) {
    token = req.header("Cookie")?.split(";").map(value => value.trim())
      .find(value => value.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  }
  if (!token) return null;
  let claims;
  try {
    const options = { algorithms: ["HS256" as const] };
    claims = jwt.verify(token, env.JWT_SECRET, options);
    if (typeof claims === "string" || typeof claims.userId !== "string" || typeof claims.email !== "string") return null;
    if (env.NODE_ENV === "test" && process.env.NODE_ENV === "test" && !claims.sessionId) {
      return { userId: claims.userId, email: claims.email };
    }
    if (typeof claims.sessionId !== "string" || !claims.sessionId || typeof claims.exp !== "number" ||
        claims.iss !== "better-life" || claims.aud !== "better-life-client") return null;
  } catch {
    return null;
  }

  const db = await ensureDbReady();
  const [session] = await db.select({ id: authSessions.id }).from(authSessions)
    .where(and(eq(authSessions.id, claims.sessionId), eq(authSessions.userId, claims.userId),
      gt(authSessions.expiresAt, new Date()))).limit(1);
  return session ? { userId: claims.userId, email: claims.email, sessionId: session.id } : null;
}

function discardRequestBody(req: Request, timeoutMs = 500): Promise<void> {
  if (req.complete || req.readableEnded) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req.removeListener("end", finish);
      req.removeListener("close", finish);
      req.removeListener("aborted", finish);
      req.removeListener("error", finish);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    req.once("end", finish);
    req.once("close", finish);
    req.once("aborted", finish);
    req.once("error", finish);
    req.resume();
  });
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      await discardRequestBody(req);
      if (res.headersSent || res.destroyed) return;
      return res.status(401).json({ error: "Unauthorized", message: "Please log in again." });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
