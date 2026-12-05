import { createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { env } from "../config/env.js";
import { ensureDbReady } from "../db/index.js";
import { emailVerifications } from "../db/schema.js";

export const digestCode = (email: string, code: string) =>
  createHmac("sha256", env.JWT_SECRET).update(JSON.stringify([email, code])).digest("hex");

export function isEmailVerificationConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_VERIFICATION_FROM?.trim());
}

export function requiresEmailVerification() {
  return env.NODE_ENV !== "test" || Boolean(process.env.RESEND_API_KEY);
}

export async function sendVerificationCode(email: string) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_VERIFICATION_FROM?.trim();
  if (!apiKey || !from) {
    throw Object.assign(new Error("Email verification is unavailable."), { status: 503 });
  }

  const now = new Date();
  const code = randomBytes(6).toString("hex").toUpperCase();
  const codeDigest = digestCode(email, code);
  const record = {
    email,
    codeDigest,
    expiresAt: new Date(now.getTime() + 10 * 60_000),
    resendAfter: new Date(now.getTime() + 60_000),
  };
  const db = await ensureDbReady();
  await db.delete(emailVerifications).where(lte(emailVerifications.expiresAt, now));
  const [issued] = await db.insert(emailVerifications).values(record).onConflictDoUpdate({
    target: emailVerifications.email,
    set: record,
    setWhere: lte(emailVerifications.resendAfter, now),
  }).returning();
  if (!issued) return;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "Kode verifikasi Better Life",
        text: `Kode verifikasi Better Life Anda: ${code}. Kode berlaku 10 menit. Abaikan pesan ini jika Anda tidak meminta kode.`,
      }),
    });
    if (!response.ok) throw new Error("Email delivery failed.");
  } catch {
    await db.delete(emailVerifications).where(and(eq(emailVerifications.email, email), eq(emailVerifications.codeDigest, codeDigest)));
    throw Object.assign(new Error("Email verification is unavailable."), { status: 503 });
  }
}
