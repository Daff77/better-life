import { Router, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import sharp from "sharp";
import { ensureDbReady } from "../db/index.js";
import { activityStats, profiles, reminderSettings, userFavorites } from "../db/schema.js";
import { env } from "../config/env.js";
import {
  UpdateProfileInputSchema,
  PersonalizationInputSchema,
  ReminderSettingsInputSchema,
  FavoriteFoodInputSchema,
  AccountBackupPayloadSchema,
  SafeIdSchema,
} from "../schemas/validation.js";
import {
  userRepository,
  profileRepository,
  reminderRepository,
  favoriteRepository,
  mealRepository,
  activityRepository,
  serializeAuthUser,
} from "../repositories/index.js";
import { authMiddleware } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";

async function prepareAvatarPhoto(raw: string): Promise<string | null | undefined> {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const parts = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(trimmed);
  if (!parts) return undefined;
  try {
    const bytes = Buffer.from(parts[2], "base64");
    if (
      !(bytes[0] === 0xff && bytes[1] === 0xd8) &&
      !(bytes[0] === 0x89 && bytes.toString("ascii", 1, 4) === "PNG") &&
      !(bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP")
    ) {
      return undefined;
    }
    const image = sharp(bytes, { limitInputPixels: 50_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    if (metadata.format !== parts[1] || (metadata.pages ?? 1) > 1) return undefined;
    const processed = await image
      .rotate()
      .resize(320, 320, { fit: "cover" })
      .jpeg({ quality: 82 })
      .toBuffer();
    return "data:image/jpeg;base64," + processed.toString("base64");
  } catch {
    return undefined;
  }
}

export const profileRouter = Router();

const restoreLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user!.userId,
  message: {
    error: "Too Many Requests",
    message: "Too many backup restore attempts. Please try again after 15 minutes.",
  },
  skip: () => env.NODE_ENV === "test",
});

profileRouter.use(authMiddleware);

// 1. GET /api/profile/me (or GET /api/profile)
const getProfileHandler = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const user = await userRepository.findById(userId);
  const profile = await profileRepository.findByUserId(userId);

  if (!user) {
    return res.status(404).json({
      error: "Not Found",
      message: "User profile could not be found.",
    });
  }

  return res.json({
    user: serializeAuthUser(user),
    profile,
  });
});

profileRouter.get("/", getProfileHandler);
profileRouter.get("/me", getProfileHandler);

// 2. PUT /api/profile/personalization — Update target calories & preferences
profileRouter.put(
  "/personalization",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = PersonalizationInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const data = parseResult.data;
    const currentYear = new Date().getFullYear();
    const resolvedBirthDate = data.birthDate ?? {
      day: 15,
      month: "June",
      year: currentYear - (data.age ?? 25),
    };

    const updatedProfile = await profileRepository.upsert(userId, {
      goal: data.goal,
      weight: data.weight,
      targetWeight: data.targetWeight ?? null,
      height: data.height,
      gender: data.gender,
      birthDate: resolvedBirthDate,
      cookingSkill: data.cookingSkill,
      dietType: data.dietType,
      allergies: data.allergies,
      targetCalories: data.targetCalories,
      onboardingCompleted: data.onboardingCompleted ?? true,
    });

    return res.json({
      message: "Personalization saved",
      profile: updatedProfile,
    });
  })
);

// 3. PATCH /api/profile/me — Update basic account profile fields
profileRouter.patch(
  "/me",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = UpdateProfileInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const patch: { name?: string; phone?: string; photoUrl?: string | null } = {};
    if (parseResult.data.name !== undefined) patch.name = parseResult.data.name;
    if (parseResult.data.phone !== undefined) patch.phone = parseResult.data.phone;
    if (parseResult.data.photoUrl !== undefined) {
      if (parseResult.data.photoUrl === null || parseResult.data.photoUrl === "") {
        patch.photoUrl = null;
      } else {
        const sanitized = await prepareAvatarPhoto(parseResult.data.photoUrl);
        if (sanitized === undefined) {
          return res.status(400).json({
            error: "Validation Error",
            message: "Format foto profil tidak valid. Gunakan JPG, PNG, atau WEBP.",
          });
        }
        patch.photoUrl = sanitized;
      }
    }

    const updated = await userRepository.update(userId, patch);

    if (!updated) {
      return res.status(404).json({
        error: "Not Found",
        message: "User account could not be found.",
      });
    }

    return res.json({
      message: "Profile updated",
      user: serializeAuthUser(updated),
    });
  })
);

// 4. GET & PUT /api/profile/reminders — Per-account reminder settings persistence
profileRouter.get(
  "/reminders",
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const settings = await reminderRepository.getByUserId(userId);
    return res.json({ settings });
  })
);

profileRouter.put(
  "/reminders",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = ReminderSettingsInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const saved = await reminderRepository.saveForUser(userId, parseResult.data);
    return res.json({
      message: "Reminder settings saved",
      settings: saved,
    });
  })
);

// 5. GET, POST & DELETE /api/profile/favorites — Per-account favorite foods
profileRouter.get(
  "/favorites",
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const favorites = await favoriteRepository.listByUser(userId);
    return res.json({ favorites });
  })
);

profileRouter.post(
  "/favorites",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = FavoriteFoodInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const saved = await favoriteRepository.upsert(userId, parseResult.data);
    return res.status(201).json({ favorite: saved });
  })
);

profileRouter.delete(
  "/favorites/:itemId",
  asyncHandler(async (req: Request, res: Response) => {
    const idCheck = SafeIdSchema.safeParse(req.params.itemId);
    if (!idCheck.success) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Invalid favorite item identifier.",
      });
    }
    const userId = req.user!.userId;
    await favoriteRepository.remove(userId, idCheck.data);
    return res.json({ message: "Favorite removed" });
  })
);

// 6. GET /api/profile/backup & POST /api/profile/restore — Validated Export & Restore
profileRouter.get(
  "/backup",
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const user = await userRepository.findById(userId);
    if (!user) {
      return res.status(404).json({ error: "Not Found", message: "Account not found." });
    }

    const [profile, reminders, favorites, meals, activities] = await Promise.all([
      profileRepository.findByUserId(userId),
      reminderRepository.getByUserId(userId),
      favoriteRepository.listByUser(userId),
      mealRepository.listByUser(userId),
      activityRepository.listByUser(userId),
    ]);

    return res.json({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      account: {
        email: user.email,
        name: user.name,
      },
      personalization: profile
        ? {
            goal: profile.goal,
            weight: profile.weight,
            targetWeight: profile.targetWeight ?? undefined,
            height: profile.height,
            gender: profile.gender,
            birthDate: profile.birthDate,
            cookingSkill: profile.cookingSkill,
            dietType: profile.dietType,
            allergies: profile.allergies,
            targetCalories: profile.targetCalories,
            onboardingCompleted: profile.onboardingCompleted,
          }
        : null,
      reminders: reminders || null,
      favorites: favorites.map((f) => ({
        itemId: f.itemId,
        title: f.title,
        category: f.category,
        calories: f.calories,
        proteinGrams: f.proteinGrams,
        carbsGrams: f.carbsGrams,
        fatGrams: f.fatGrams,
        fiberGrams: f.fiberGrams,
        estimatedCostIdr: f.estimatedCostIdr,
        imageUrl: f.imageUrl,
      })),
      meals: meals.map((m) => ({
        id: m.id,
        type: m.type,
        name: m.name,
        calories: m.calories,
        proteinGrams: m.proteinGrams,
        carbsGrams: m.carbsGrams,
        fatGrams: m.fatGrams,
        fiberGrams: m.fiberGrams,
        estimatedCostIdr: m.estimatedCostIdr,
        quantity: m.quantity,
        dateKey: m.dateKey,
        time: m.time,
        loggedAt: m.loggedAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      })),
      activities: activities.map((a) => ({
        date: a.date,
        steps: a.steps,
        sensorSteps: a.sensorSteps,
        manualSteps: a.manualSteps,
        stepGoal: a.stepGoal,
        waterGlasses: a.waterGlasses,
        waterGoal: a.waterGoal,
      })),
    });
  })
);

profileRouter.post(
  "/restore",
  restoreLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = AccountBackupPayloadSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Invalid backup format.",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const user = await userRepository.findById(userId);
    if (!user) {
      return res.status(404).json({ error: "Not Found", message: "Account not found." });
    }

    const payload = parseResult.data;
    if (payload.account.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
      return res.status(403).json({
        error: "Forbidden",
        code: "ACCOUNT_MISMATCH",
        message: "Backup file belongs to a different account and cannot be imported here.",
      });
    }

    const db = await ensureDbReady();
    const summary = await db.transaction(async (tx) => {
      // These v1 snapshots have no comparable server revision. Only fill missing rows.
      let restoredPersonalization = false;
      if (payload.personalization) {
        const p = payload.personalization;
        const currentYear = new Date().getFullYear();
        const inserted = await tx.insert(profiles).values({
          id: `profile-${userId}`,
          userId,
          goal: p.goal,
          weight: p.weight,
          targetWeight: p.targetWeight ?? null,
          height: p.height,
          gender: p.gender,
          birthDate: p.birthDate ?? { day: 15, month: "June", year: currentYear - (p.age ?? 25) },
          cookingSkill: p.cookingSkill,
          dietType: p.dietType,
          allergies: p.allergies,
          targetCalories: Math.round(p.targetCalories),
          onboardingCompleted: p.onboardingCompleted ?? true,
        }).onConflictDoNothing().returning();
        restoredPersonalization = inserted.length > 0;
      }

      let restoredReminders = false;
      if (payload.reminders) {
        const inserted = await tx.insert(reminderSettings).values({ userId, settings: payload.reminders })
          .onConflictDoNothing().returning();
        restoredReminders = inserted.length > 0;
      }

      let restoredFavorites = 0;
      if (payload.favorites.length > 0) {
        const favorites = payload.favorites.map((favorite) => ({
          ...favorite,
          id: `${userId}::${favorite.itemId}`,
          userId,
          calories: Math.round(favorite.calories),
          estimatedCostIdr: Math.round(favorite.estimatedCostIdr),
        }));
        const inserted = await tx.insert(userFavorites).values(favorites)
          .onConflictDoNothing().returning();
        restoredFavorites = inserted.length;
      }

      let restoredMeals = 0;
      for (const meal of [...payload.meals].sort((a, b) => a.id.localeCompare(b.id))) {
        const loggedAtMs = Date.parse(meal.loggedAt ?? payload.exportedAt);
        const updatedAtMs = Date.parse(meal.updatedAt ?? meal.loggedAt ?? payload.exportedAt);
        const loggedAt = new Date(Number.isFinite(loggedAtMs) ? loggedAtMs : 0);
        const updatedAt = new Date(Number.isFinite(updatedAtMs) ? updatedAtMs : loggedAt.getTime());
        await mealRepository.upsert(
          userId,
          {
            id: meal.id,
            type: meal.type,
            name: meal.name,
            calories: meal.calories,
            proteinGrams: meal.proteinGrams,
            carbsGrams: meal.carbsGrams,
            fatGrams: meal.fatGrams,
            fiberGrams: meal.fiberGrams,
            estimatedCostIdr: meal.estimatedCostIdr,
            quantity: meal.quantity,
            dateKey: meal.dateKey,
            time: meal.time,
            loggedAt,
            updatedAt,
          },
          tx
        );
        restoredMeals++;
      }

      let restoredActivities = 0;
      if (payload.activities.length > 0) {
        const activities = payload.activities.map((activity) => ({
          ...activity,
          id: `${userId}::${activity.date}`,
          userId,
          exerciseCalories: Math.round(activity.steps * 0.04),
          exerciseDurationMinutes: Math.round(activity.steps / 100),
        }));
        const inserted = await tx.insert(activityStats).values(activities)
          .onConflictDoNothing().returning();
        restoredActivities = inserted.length;
      }

      return {
        restoredPersonalization,
        restoredReminders,
        restoredMeals,
        restoredFavorites,
        restoredActivities,
      };
    });

    return res.json({
      message: "Backup restored safely without duplicates.",
      summary,
    });
  })
);
