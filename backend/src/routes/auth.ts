import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { ensureDbReady } from "../db/index.js";
import { emailVerifications, users } from "../db/schema.js";
import { digestCode, requiresEmailVerification, sendVerificationCode } from "../services/emailVerification.js";
import {
  RegisterInputSchema,
  LoginInputSchema,
  CheckEmailInputSchema,
  GoogleAuthInputSchema,
} from "../schemas/validation.js";
import { userRepository, profileRepository } from "../repositories/index.js";
import { env } from "../config/env.js";
import { authMiddleware, issueSession, revokeSession } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { googleIdentity } from "../services/googleIdentity.js";

export const authRouter = Router();

const verificationLimit = rateLimit({ windowMs: 15 * 60_000, max: 5, skip: () => env.NODE_ENV === "test" });

authRouter.post("/email-verification", verificationLimit, asyncHandler(async (req, res) => {
  const { email } = CheckEmailInputSchema.parse(req.body);
  const normalized = email.toLowerCase();
  if (!(await userRepository.findByEmail(normalized))) await sendVerificationCode(normalized);
  return res.status(202).json({ message: "Jika email dapat didaftarkan, kode verifikasi akan dikirim." });
}));

// 0. Check Email Availability (Server-authoritative precheck for signup step 1)
authRouter.post(
  "/check-email",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = CheckEmailInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const existing = await userRepository.findByEmail(parseResult.data.email);
    return res.json({
      available: !existing,
    });
  })
);

// 1. User Registration
authRouter.post(
  "/register",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = RegisterInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const { name, email, phone, password } = parseResult.data;
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await userRepository.findByEmail(normalizedEmail);
    if (existing) {
      return res.status(409).json({
        error: "Conflict",
        message: "An account with this email is already registered. Please log in.",
      });
    }

    const mustVerify = requiresEmailVerification();
    if (mustVerify && !parseResult.data.verificationCode) {
      return res.status(400).json({ message: "Masukkan kode verifikasi email." });
    }
    const input = {
      id: `user-${randomUUID()}`,
      name: name.trim(),
      email: normalizedEmail,
      phone: phone?.trim() || "",
      passwordHash: await bcrypt.hash(password, 10),
    };
    const db = await ensureDbReady();
    const newUser = await db.transaction(async (tx) => {
      if (mustVerify) {
        const [verified] = await tx.delete(emailVerifications).where(and(
          eq(emailVerifications.email, normalizedEmail),
          eq(emailVerifications.codeDigest, digestCode(normalizedEmail, parseResult.data.verificationCode!)),
          gt(emailVerifications.expiresAt, new Date()),
        )).returning();
        if (!verified) return null;
      }
      return userRepository.create(input, tx);
    });
    if (!newUser) return res.status(400).json({ message: "Kode verifikasi tidak valid atau sudah kedaluwarsa." });

    const token = await issueSession(req, res, newUser.id, newUser.email);

    return res.status(201).json({
      message: "User registered successfully",
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        phone: newUser.phone,
      },
      onboardingCompleted: false,
      token,
    });
  })
);

// 2. User Login
authRouter.post(
  "/login",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = LoginInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const rawIdentifier = (parseResult.data.email || parseResult.data.identifier || "").trim();
    const { password } = parseResult.data;

    const matchedUser = await userRepository.findByIdentifier(rawIdentifier);
    if (!matchedUser) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Invalid email or password.",
      });
    }

    let isMatch = false;
    try {
      isMatch = await bcrypt.compare(password, matchedUser.passwordHash);
    } catch {
      isMatch = false;
    }

    const isLegacyDemoMatch =
      !isMatch &&
      env.NODE_ENV !== "production" &&
      matchedUser.passwordHash === "hashed_pass_placeholder" &&
      (matchedUser.email === "johndoe25@gmail.com" || matchedUser.email === "daffa@gmail.com") &&
      password === "password123";

    if (!isMatch && !isLegacyDemoMatch) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Invalid email or password.",
      });
    }

    if (isLegacyDemoMatch) {
      const upgradedHash = await bcrypt.hash(password, 10);
      await userRepository.update(matchedUser.id, { passwordHash: upgradedHash });
    }

    const profile = await profileRepository.findByUserId(matchedUser.id);
    const token = await issueSession(req, res, matchedUser.id, matchedUser.email);

    return res.json({
      message: "Login successful",
      user: {
        id: matchedUser.id,
        name: matchedUser.name,
        email: matchedUser.email,
        phone: matchedUser.phone,
      },
      onboardingCompleted: Boolean(profile?.onboardingCompleted),
      profile: profile || null,
      token,
    });
  })
);

// 3. Google OAuth Login / Sync
authRouter.post(
  "/google",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = GoogleAuthInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    let identity;
    try {
      identity = await googleIdentity.verify(parseResult.data.idToken);
    } catch (err) {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[auth/google] Token verification failed:", err instanceof Error ? err.message : err);
      }
      return res
        .status(401)
        .json({ error: "Unauthorized", message: "Google identity could not be verified." });
    }

    const normalizedEmail = identity.email!.toLowerCase().trim();
    const name = identity.name;
    const photoUrl = identity.picture;

    let matchedUser = await userRepository.findByGoogleSubject(identity.sub);
    let isNewUser = false;

    matchedUser ??= await userRepository.findByEmail(normalizedEmail);
    if (matchedUser?.googleSubject && matchedUser.googleSubject !== identity.sub) {
      return res
        .status(401)
        .json({ error: "Unauthorized", message: "Google account does not match." });
    }

    if (!matchedUser) {
      isNewUser = true;
      const dummyHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
      matchedUser = await userRepository.create({
        id: `google-${randomUUID()}`,
        name: name?.trim() || normalizedEmail.split("@")[0] || "Google User",
        email: normalizedEmail,
        phone: "",
        passwordHash: dummyHash,
        googleSubject: identity.sub,
      });
    } else if (!matchedUser.googleSubject) {
      const password = parseResult.data.password;
      if (!password || !(await bcrypt.compare(password, matchedUser.passwordHash))) {
        return res.status(409).json({
          code: "GOOGLE_LINK_REAUTH_REQUIRED",
          message: "Konfirmasi kata sandi Better Life untuk menghubungkan akun Google.",
        });
      }
      const db = await ensureDbReady();
      const [linked] = await db.update(users).set({ googleSubject: identity.sub, updatedAt: new Date() })
        .where(and(eq(users.id, matchedUser.id), eq(users.passwordHash, matchedUser.passwordHash), isNull(users.googleSubject)))
        .returning();
      if (!linked) return res.status(409).json({ message: "Akun berubah. Silakan coba masuk kembali." });
      matchedUser = linked;
    }

    const profile = await profileRepository.findByUserId(matchedUser.id);
    const token = await issueSession(req, res, matchedUser.id, matchedUser.email);

    return res.json({
      message: "Google login successful",
      user: {
        id: matchedUser.id,
        name: matchedUser.name,
        email: matchedUser.email,
        phone: matchedUser.phone,
        photoUrl: photoUrl || undefined,
      },
      isNewUser,
      onboardingCompleted: Boolean(profile?.onboardingCompleted),
      profile: profile || null,
      token,
    });
  })
);

authRouter.post("/logout", authMiddleware, asyncHandler(async (req, res) => {
  await revokeSession(req, res);
  return res.sendStatus(204);
}));

// 4. Authenticated User Profile Status (/me)
authRouter.get(
  "/me",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const user = await userRepository.findById(userId);

    if (!user) {
      return res.status(404).json({
        error: "Not Found",
        message: "User account could not be found.",
      });
    }

    const profile = await profileRepository.findByUserId(userId);

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
      },
      onboardingCompleted: Boolean(profile?.onboardingCompleted),
      profile: profile || null,
    });
  })
);
