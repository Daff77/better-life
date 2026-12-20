import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { ensureDbReady } from "../db/index.js";
import { emailVerifications, users } from "../db/schema.js";
import {
  digestCode,
  isEmailVerificationConfigured,
  requiresEmailVerification,
  sendVerificationCode,
} from "../services/emailVerification.js";
import {
  RegisterInputSchema,
  LoginInputSchema,
  CheckEmailInputSchema,
  GoogleAuthInputSchema,
  DeleteAccountInputSchema,
} from "../schemas/validation.js";
import { isSafeImageUrl } from "@better-life/shared";
import {
  userRepository,
  profileRepository,
  subscriptionRepository,
  serializeAuthUser,
} from "../repositories/index.js";
import { subscriptionService } from "../services/subscriptionService.js";
import { env } from "../config/env.js";
import { authMiddleware, issueSession, revokeSession } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { googleIdentity } from "../services/googleIdentity.js";

export const authRouter = Router();

authRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function isUniqueViolationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; cause?: { code?: unknown }; message?: unknown };
  if (record.code === "23505" || record.cause?.code === "23505") {
    return true;
  }
  const msg = typeof record.message === "string" ? record.message : "";
  return /duplicate key value violates unique constraint/i.test(msg);
}

const verificationLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
});

const checkEmailLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too Many Requests",
    message: "Too many email availability checks. Please try again after 15 minutes.",
  },
  skip: () => env.NODE_ENV === "test",
});

const loginLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too Many Requests",
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
  skip: () => env.NODE_ENV === "test",
});

const deleteAccountLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user!.userId,
  message: {
    error: "Too Many Requests",
    message: "Terlalu banyak percobaan penghapusan akun. Coba lagi setelah 15 menit.",
  },
  skip: () => env.NODE_ENV === "test",
});

export const ACCOUNT_DELETION_POLICY = {
  confirmationPhrase: "HAPUS AKUN",
  timeframe: "Segera (real-time) di server Better Life dan perangkat aktif setelah konfirmasi disetujui.",
  deletedData: [
    "Data akun dan identitas (nama, email, nomor telepon, foto profil, kredensial sandi, dan tautan Google)",
    "Sesi login aktif dan token autentikasi di server",
    "Profil kesehatan, tanggal lahir, tinggi, berat, target berat, preferensi pola makan, dan alergi",
    "Jurnal makan harian, log aktivitas dan langkah, favorit, rencana makan, pengingat, serta riwayat obrolan asisten",
    "Postingan komunitas makanan, komentar, penilaian, laporan, dan preferensi komunitas milik akun",
  ],
  retainedData: [
    "Catatan audit transaksi pembayaran dan webhook yang telah dianonimkan (user_id dihapus dan email/nama/telepon dibersihkan) untuk keperluan akuntansi, pajak, dan pencegahan penipuan.",
    "Riwayat transaksi pada penyedia pembayaran eksternal (Google Play, Apple App Store, atau Stripe) disimpan oleh penyedia masing-masing sesuai kebijakan privasi mereka.",
  ],
  subscriptionNotice:
    "Menghapus akun Better Life tidak otomatis membatalkan langganan berbayar di Google Play Store atau Apple App Store. Batalkan langganan aktif langsung di toko aplikasi agar tidak tertagih otomatis.",
};

authRouter.post("/email-verification", verificationLimit, asyncHandler(async (req, res) => {
  const { email } = CheckEmailInputSchema.parse(req.body);
  if (!isEmailVerificationConfigured()) {
    return res.status(503).json({ message: "Email verification is unavailable." });
  }
  const normalized = email.toLowerCase();
  await sendVerificationCode(normalized);
  return res.status(202).json({ message: "Jika email dapat didaftarkan, kode verifikasi akan dikirim." });
}));

// 0. Check Email Availability (Server-authoritative precheck for signup step 1)
authRouter.post(
  "/check-email",
  checkEmailLimit,
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = CheckEmailInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    return res.json({ available: true });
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
    let newUser;
    try {
      newUser = await db.transaction(async (tx) => {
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
    } catch (err) {
      if (isUniqueViolationError(err)) {
        return res.status(409).json({
          error: "Conflict",
          message: "An account with this email is already registered. Please log in.",
        });
      }
      throw err;
    }
    if (!newUser) return res.status(400).json({ message: "Kode verifikasi tidak valid atau sudah kedaluwarsa." });

    const token = await issueSession(req, res, newUser.id, newUser.email);

    return res.status(201).json({
      message: "User registered successfully",
      user: serializeAuthUser(newUser),
      onboardingCompleted: false,
      token,
    });
  })
);

// 2. User Login
authRouter.post(
  "/login",
  loginLimit,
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

    if (!isMatch) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Invalid email or password.",
      });
    }

    const profile = await profileRepository.findByUserId(matchedUser.id);
    const token = await issueSession(req, res, matchedUser.id, matchedUser.email);

    return res.json({
      message: "Login successful",
      user: serializeAuthUser(matchedUser),
      onboardingCompleted: Boolean(profile?.onboardingCompleted),
      profile: profile || null,
      token,
    });
  })
);

// 3. Google OAuth Login / Sync
authRouter.post(
  "/google",
  loginLimit,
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
    } catch {
      if (process.env.NODE_ENV !== "test") {
        console.warn("[auth/google] Identity verification rejected", { eventId: randomUUID() });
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

    const safeGooglePhoto =
      photoUrl && isSafeImageUrl(photoUrl, { allowHttpLocalhost: env.NODE_ENV !== "production" })
        ? photoUrl
        : null;

    if (!matchedUser) {
      if (parseResult.data.existingOnly) {
        return res.status(404).json({
          error: "Not Found",
          code: "ACCOUNT_NOT_FOUND",
          message: "Akun Better Life yang terhubung dengan Google ini tidak ditemukan atau sudah dihapus.",
        });
      }
      isNewUser = true;
      const dummyHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
      try {
        matchedUser = await userRepository.create({
          id: `google-${randomUUID()}`,
          name: name?.trim() || normalizedEmail.split("@")[0] || "Google User",
          email: normalizedEmail,
          phone: "",
          passwordHash: dummyHash,
          hasPassword: false,
          photoUrl: safeGooglePhoto,
          googleSubject: identity.sub,
        });
      } catch (err) {
        if (isUniqueViolationError(err)) {
          return res.status(409).json({
            error: "Conflict",
            message: "Account state changed during sign-in. Please try again.",
          });
        }
        throw err;
      }
    } else if (!matchedUser.googleSubject) {
      if (parseResult.data.existingOnly) {
        return res.status(409).json({
          code: "GOOGLE_LINK_REAUTH_REQUIRED",
          message: "Email ini terdaftar dengan kata sandi. Silakan masuk menggunakan email dan kata sandi pada formulir di atas.",
        });
      }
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

    if (!isNewUser && !matchedUser.photoUrl && safeGooglePhoto) {
      const withPhoto = await userRepository.update(matchedUser.id, { photoUrl: safeGooglePhoto });
      if (withPhoto) matchedUser = withPhoto;
    }

    const profile = await profileRepository.findByUserId(matchedUser.id);
    const token = await issueSession(req, res, matchedUser.id, matchedUser.email);

    return res.json({
      message: "Google login successful",
      user: serializeAuthUser(matchedUser),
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
      user: serializeAuthUser(user),
      onboardingCompleted: Boolean(profile?.onboardingCompleted),
      profile: profile || null,
    });
  })
);

authRouter.get("/account/deletion-info", (_req, res) => {
  return res.json(ACCOUNT_DELETION_POLICY);
});

const handleDeleteAccount = asyncHandler(async (req: Request, res: Response) => {
  const parseResult = DeleteAccountInputSchema.safeParse(req.body ?? {});
  if (!parseResult.success) {
    return res.status(400).json({
      error: "Validation Error",
      message: "Ketik HAPUS AKUN untuk mengonfirmasi penghapusan akun.",
      details: parseResult.error.flatten(),
    });
  }

  const userId = req.user!.userId;
  const user = await userRepository.findById(userId);
  if (!user) {
    return res.status(404).json({
      error: "Not Found",
      message: "Akun tidak ditemukan.",
    });
  }

  const { password, confirmEmail, googleIdToken } = parseResult.data;
  const hasLocalPassword = user.hasPassword !== false;

  let verifiedIdentity = false;
  if (googleIdToken) {
    if (!user.googleSubject) {
      return res.status(401).json({
        error: "Unauthorized",
        code: "REAUTH_REQUIRED",
        message: "Token Google tidak terkait dengan akun ini.",
      });
    }
    try {
      const identity = await googleIdentity.verify(googleIdToken);
      if (identity.sub !== user.googleSubject) {
        return res.status(401).json({
          error: "Unauthorized",
          code: "REAUTH_REQUIRED",
          message: "Akun Google tidak cocok dengan akun yang sedang masuk.",
        });
      }
      verifiedIdentity = true;
    } catch {
      return res.status(401).json({
        error: "Unauthorized",
        code: "REAUTH_REQUIRED",
        message: "Verifikasi identitas Google gagal atau kedaluwarsa.",
      });
    }
  }

  if (hasLocalPassword) {
    if (!verifiedIdentity && password) {
      try {
        verifiedIdentity = await bcrypt.compare(password, user.passwordHash);
      } catch {
        verifiedIdentity = false;
      }
    }
    if (!verifiedIdentity) {
      return res.status(401).json({
        error: "Unauthorized",
        code: "REAUTH_REQUIRED",
        message: "Masukkan kata sandi akun yang benar untuk menghapus akun secara permanen.",
      });
    }
  } else {
    if (!verifiedIdentity && confirmEmail) {
      verifiedIdentity = confirmEmail.trim().toLowerCase() === user.email.trim().toLowerCase();
    }
    if (!verifiedIdentity) {
      return res.status(401).json({
        error: "Unauthorized",
        code: "REAUTH_REQUIRED",
        message: "Masukkan alamat email akun yang terdaftar untuk mengonfirmasi penghapusan akun.",
      });
    }
  }

  const existingSub = await subscriptionRepository.findByUserId(userId);
  if (
    existingSub &&
    existingSub.billingProvider === "stripe" &&
    existingSub.status === "premium_active" &&
    !existingSub.cancelAtPeriodEnd &&
    existingSub.planId !== "lifetime" &&
    /^sub_[A-Za-z0-9_]+$/.test(existingSub.externalSubscriptionId ?? "")
  ) {
    try {
      await subscriptionService.cancelSubscription(userId, "Account deleted by user");
    } catch (err) {
      if (env.NODE_ENV !== "test") {
        console.warn("[auth/delete-account] Best-effort Stripe cancellation failed", {
          userId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  const result = await userRepository.deleteAccount(userId);
  if (!result.deleted) {
    return res.status(404).json({
      error: "Not Found",
      message: "Akun sudah dihapus atau tidak ditemukan.",
    });
  }

  await revokeSession(req, res);

  return res.json({
    deleted: true,
    deletedAt: new Date().toISOString(),
    message: "Akun Better Life dan seluruh data pribadi Anda telah dihapus permanen.",
    retainedData: ACCOUNT_DELETION_POLICY.retainedData,
    subscriptionNotice: ACCOUNT_DELETION_POLICY.subscriptionNotice,
    timeframe: ACCOUNT_DELETION_POLICY.timeframe,
  });
});

authRouter.delete("/account", authMiddleware, deleteAccountLimit, handleDeleteAccount);
authRouter.post("/account/delete", authMiddleware, deleteAccountLimit, handleDeleteAccount);
