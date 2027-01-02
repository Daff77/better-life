import { z } from "zod";
import { truncates } from "bcryptjs";
import { ageOn, isSafeImageUrl, isValidDateKey } from "@better-life/shared";
import { isAllowedCheckoutRedirectUrl } from "../config/env.js";

const COMMON_WEAK_PASSWORDS = new Set([
  "password",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "11111111",
  "00000000",
  "abcdefgh",
  "admin123",
  "letmein123",
]);

export const DateKeySchema = z.string().refine(isValidDateKey, {
  message: "Invalid calendar date (expected YYYY-MM-DD)",
});

export const SafeIdSchema = z
  .string()
  .trim()
  .min(1, "Identifier is required")
  .max(128, "Identifier is too long")
  .regex(/^[a-zA-Z0-9_.:-]+$/, "Identifier contains invalid characters");

const SafeImageUrlSchema = z
  .string()
  .max(2000, "Image URL is too long")
  .refine(
    (val) =>
      isSafeImageUrl(val, {
        allowHttpLocalhost: process.env.NODE_ENV !== "production",
        maxLength: 2000,
      }),
    { message: "Image URL must use https:// or a safe image data URI." }
  );

export const RegisterInputSchema = z.object({
  verificationCode: z.string().trim().toUpperCase().regex(/^[0-9A-F]{12}$/).optional(),
  name: z.string().trim().min(2, "Name must have at least 2 characters").max(120, "Name is too long"),
  email: z.string().trim().email("Invalid email address").max(254, "Email is too long"),
  phone: z
    .union([
      z.literal(""),
      z.string().trim().min(6, "Phone number is too short").max(30, "Phone number is too long"),
    ])
    .optional()
    .default(""),
  password: z
    .string()
    .min(8, "Password must have at least 8 characters")
    .refine((value) => !truncates(value), "Password must not exceed 72 UTF-8 bytes.")
    .refine(
      (val) => val.trim().length >= 8 && !COMMON_WEAK_PASSWORDS.has(val.trim().toLowerCase()),
      {
        message: "Password is too weak. Choose a stronger password with at least 8 characters.",
      }
    ),
});

export const LoginInputSchema = z
  .object({
    email: z.string().min(2).max(254).optional(),
    identifier: z.string().min(2).max(254).optional(),
    password: z.string().min(6, "Password must have at least 6 characters").max(128),
  })
  .refine((val) => Boolean(val.email?.trim() || val.identifier?.trim()), {
    message: "Email or username is required",
    path: ["email"],
  });

export const CheckEmailInputSchema = z.object({
  email: z.string().trim().email("Invalid email address").max(254),
});

export const GoogleAuthInputSchema = z.object({
  idToken: z.string().min(1).max(16000),
  password: z.string().min(6).max(128).optional(),
  existingOnly: z.boolean().optional(),
});

export const UpdateProfileInputSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.union([z.literal(""), z.string().trim().min(6).max(30)]).optional(),
  photoUrl: z
    .union([
      z.null(),
      z.literal(""),
      SafeImageUrlSchema,
      z
        .string()
        .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
        .max(950_000, "Profile photo data is too large."),
    ])
    .optional(),
});

export const DeleteAccountInputSchema = z.object({
  confirmation: z
    .string()
    .trim()
    .refine((val) => val.toUpperCase() === "HAPUS AKUN", {
      message: "Ketik HAPUS AKUN untuk mengonfirmasi penghapusan akun.",
    }),
  password: z.string().min(1).max(128).optional(),
  confirmEmail: z.string().trim().email("Email konfirmasi tidak valid.").max(254).optional(),
  googleIdToken: z.string().min(1).max(16000).optional(),
});

export const PersonalizationInputSchema = z.object({
  goal: z.enum(["Eat balanced", "Lose weight", "Gain muscle"]),
  weight: z.number().finite().min(30).max(300),
  targetWeight: z.number().finite().min(30).max(300).optional(),
  height: z.number().finite().min(100).max(250),
  gender: z.enum(["Female", "Male"]),
  birthDate: z
    .object({
      day: z.number().finite().int().min(1).max(31),
      month: z.string().max(24),
      year: z.number().finite().int().min(1920).max(new Date().getFullYear()),
    })
    .refine((date) => ageOn(date) !== null, "Birth date must be a valid calendar date.")
    .optional(),
  age: z.number().finite().int().min(14).max(100).optional(),
  cookingSkill: z.enum(["Low", "Middle", "High"]).default("Middle"),
  dietType: z.string().max(60).default("Omnivore"),
  allergies: z.array(z.string().max(60)).max(30).default([]),
  targetCalories: z.number().finite().positive().max(15000),
  onboardingCompleted: z.boolean().optional(),
});

export const LogMealInputSchema = z.object({
  id: z.string().min(1).max(200).optional(),
  type: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]),
  name: z.string().trim().min(1, "Meal name cannot be empty").max(200, "Meal name is too long"),
  calories: z.number().finite().nonnegative().max(50000),
  proteinGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  carbsGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  fatGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  fiberGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  estimatedCostIdr: z.number().finite().nonnegative().max(100000000).optional().default(0),
  quantity: z.number().finite().positive().max(100).optional().default(1),
  dateKey: DateKeySchema.optional(),
  time: z.string().max(40).optional(),
  loggedAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const UpdateMealInputSchema = z.object({
  type: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]).optional(),
  name: z.string().trim().min(1, "Meal name cannot be empty").max(200, "Meal name is too long").optional(),
  calories: z.number().finite().nonnegative().max(50000).optional(),
  proteinGrams: z.number().finite().nonnegative().max(5000).optional(),
  carbsGrams: z.number().finite().nonnegative().max(5000).optional(),
  fatGrams: z.number().finite().nonnegative().max(5000).optional(),
  fiberGrams: z.number().finite().nonnegative().max(5000).optional(),
  estimatedCostIdr: z.number().finite().nonnegative().max(100000000).optional(),
  quantity: z.number().finite().positive().max(100).optional(),
  dateKey: DateKeySchema.optional(),
  updatedAt: z.string().datetime().optional(),
});

export const AnalyticsQuerySchema = z.object({
  range: z.enum(["7d", "30d", "custom"]).default("7d"),
  startDate: DateKeySchema.optional(),
  endDate: DateKeySchema.optional(),
  today: DateKeySchema.optional(),
});

export const AddStepsInputSchema = z.object({
  steps: z.number().int().min(1).max(200000),
  date: DateKeySchema.optional(),
});

export const SyncActivityInputSchema = z.object({
  date: DateKeySchema.optional(),
  steps: z.number().int().min(0).max(200000).optional(),
  sensorSteps: z.number().int().min(0).max(200000).optional(),
  manualSteps: z.number().int().min(0).max(200000).optional(),
  stepGoal: z.number().int().min(100).max(200000).optional(),
  waterGlasses: z.number().int().min(0).max(32).optional(),
  waterGoal: z.number().int().min(1).max(32).optional(),
});

export const AddWaterInputSchema = z.object({
  glasses: z.number().int().min(-16).max(16).default(1),
  date: DateKeySchema.optional(),
});

export const ReminderSlotSchema = z.object({
  id: z.enum(["breakfast", "lunch", "snack", "dinner"]),
  label: z.string().min(1).max(80),
  subtitle: z.string().max(160),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  enabled: z.boolean(),
});

export const ReminderSettingsInputSchema = z.object({
  masterEnabled: z.boolean(),
  waterReminderEnabled: z.boolean(),
  morningWaterEnabled: z.boolean(),
  morningWaterTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  waterIntervalHours: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  waterStartHour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  waterEndHour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  mealSlots: z.array(ReminderSlotSchema).min(1).max(8),
  eveningJournalEnabled: z.boolean(),
  eveningJournalTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  weeklyWeightEnabled: z.boolean(),
  weeklyWeightTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  cookingTimerAlertEnabled: z.boolean().optional(),
  streakReminderEnabled: z.boolean().optional(),
  streakReminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  updatedAt: z.string().max(64).optional(),
});

export const FavoriteFoodInputSchema = z.object({
  itemId: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(160),
  category: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]),
  calories: z.number().finite().nonnegative().max(20000),
  proteinGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  carbsGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  fatGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  fiberGrams: z.number().finite().nonnegative().max(5000).optional().default(0),
  estimatedCostIdr: z.number().finite().nonnegative().max(10000000).optional().default(0),
  imageUrl: SafeImageUrlSchema.optional().nullable(),
});

export const AccountBackupPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string().max(64),
  account: z.object({
    email: z.string().email().max(254),
    name: z.string().max(120).optional(),
  }),
  personalization: PersonalizationInputSchema.optional().nullable(),
  reminders: ReminderSettingsInputSchema.optional().nullable(),
  favorites: z.array(FavoriteFoodInputSchema).max(500).optional().default([]),
  meals: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        type: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]),
        name: z.string().min(1).max(200),
        calories: z.number().finite().nonnegative().max(50000),
        proteinGrams: z.number().finite().nonnegative().max(5000).default(0),
        carbsGrams: z.number().finite().nonnegative().max(5000).default(0),
        fatGrams: z.number().finite().nonnegative().max(5000).default(0),
        fiberGrams: z.number().finite().nonnegative().max(5000).default(0),
        estimatedCostIdr: z.number().finite().nonnegative().max(100000000).default(0),
        quantity: z.number().finite().positive().max(100).default(1),
        dateKey: DateKeySchema,
        time: z.string().max(40).optional(),
        loggedAt: z.string().max(64).optional(),
        updatedAt: z.string().max(64).optional(),
      })
    )
    .max(2000)
    .optional()
    .default([]),
  activities: z
    .array(
      z.object({
        date: DateKeySchema,
        steps: z.number().int().min(0).max(200000).default(0),
        sensorSteps: z.number().int().min(0).max(200000).optional(),
        manualSteps: z.number().int().min(0).max(200000).optional(),
        stepGoal: z.number().int().min(100).max(200000).default(6000),
        waterGlasses: z.number().int().min(0).max(32).default(0),
        waterGoal: z.number().int().min(1).max(32).default(8),
      })
    )
    .max(400)
    .optional()
    .default([]),
});

export const CheckoutInputSchema = z.object({
  planId: z.enum(["monthly", "annual", "lifetime"]),
  provider: z
    .enum(["stripe", "apple_app_store", "google_play", "mock_sandbox"])
    .default("stripe"),
  cancelUrl: z
    .string()
    .max(2000)
    .refine((val) => isAllowedCheckoutRedirectUrl(val), {
      message: "cancelUrl is not an allowed redirect destination.",
    })
    .optional(),
  successUrl: z
    .string()
    .max(2000)
    .refine((val) => isAllowedCheckoutRedirectUrl(val), {
      message: "successUrl is not an allowed redirect destination.",
    })
    .optional(),
});

export const VerifyTransactionInputSchema = z.object({
  provider: z.enum(["stripe", "apple_app_store", "google_play", "mock_sandbox"]),
  transactionId: z.string().min(1, "Transaction ID is required").max(255),
  receiptData: z.string().max(64000).optional(),
  planId: z.enum(["monthly", "annual", "lifetime"]).optional(),
});

export const CancelSubscriptionInputSchema = z.object({
  reason: z.string().max(500).optional(),
});

export const RestoreSubscriptionInputSchema = z.object({
  provider: z
    .enum(["apple_app_store", "google_play", "stripe", "mock_sandbox"])
    .default("stripe"),
  receiptData: z.string().max(64000).optional(),
});

export const WebhookEventInputSchema = z.object({
  eventId: z.string().min(1, "Event ID is required").max(255),
  eventType: z.enum([
    "subscription.created",
    "subscription.renewed",
    "subscription.canceled",
    "subscription.payment_failed",
    "subscription.revoked",
  ]),
  provider: z.enum(["stripe", "apple_app_store", "google_play", "mock_sandbox"]),
  userId: z.string().max(200).optional(),
  subscriptionId: z.string().max(200).optional(),
  planId: z.enum(["monthly", "annual", "lifetime"]).optional(),
  currentPeriodEnd: z.string().datetime().optional(),
  payload: z.record(z.string(), z.unknown()),
});

export const MealPlanPreferencesInputSchema = z.object({
  dailyCalorieTarget: z.number().finite().min(800).max(6000),
  macroTargets: z
    .object({
      proteinGrams: z.number().finite().min(0).max(1000),
      carbsGrams: z.number().finite().min(0).max(1500),
      fatGrams: z.number().finite().min(0).max(500),
    })
    .optional(),
  dietaryRestrictions: z.array(z.string().max(60)).max(20).default([]),
  allergies: z.array(z.string().max(60)).max(30).default([]),
  foodPreferences: z.array(z.string().max(60)).max(20).default([]),
  dailyBudgetIdr: z.number().finite().min(0).max(10000000).default(50000),
  preferredMealSlots: z
    .array(z.enum(["Breakfast", "Lunch", "Dinner", "Snack"]))
    .min(1)
    .max(4)
    .refine((slots) => new Set(slots).size === slots.length, "Meal slots must be unique.")
    .default(["Breakfast", "Lunch", "Dinner", "Snack"]),
  availableIngredients: z.array(z.string().max(100)).max(100).default([]),
  mealsPerDay: z.number().finite().int().min(1).max(4).optional(),
}).refine((input) => input.mealsPerDay === undefined || input.mealsPerDay === input.preferredMealSlots.length, {
  path: ["mealsPerDay"],
  message: "Meal count must match the number of selected slots.",
}).transform((input) => ({ ...input, mealsPerDay: input.preferredMealSlots.length }));

const MealPlanRecipeSchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(200),
  category: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]),
  calories: z.number().finite().nonnegative().max(20000),
  prepTimeMinutes: z.number().finite().nonnegative().max(1440).default(15),
  difficulty: z.enum(["Easy", "Medium", "Hard"]).default("Easy"),
  description: z.string().max(2000).default(""),
  svgIcon: z.enum(["Breakfast", "Lunch", "Dinner", "Snacks", "Drinks"]).default("Lunch"),
  imageUrl: SafeImageUrlSchema.optional().nullable(),
  estimatedCostIdr: z.number().finite().nonnegative().max(10000000).optional(),
  isPremium: z.boolean().optional(),
  isLocked: z.boolean().optional(),
  nutrition: z.object({
    proteinGrams: z.number().finite().nonnegative().max(5000),
    carbsGrams: z.number().finite().nonnegative().max(5000),
    fatGrams: z.number().finite().nonnegative().max(5000),
    fiberGrams: z.number().finite().nonnegative().max(5000),
  }),
  ingredients: z
    .array(
      z.object({
        name: z.string().max(200),
        amount: z.string().max(120),
      })
    )
    .max(100),
  instructions: z
    .array(
      z.object({
        step: z.number().finite().int().nonnegative().max(200),
        text: z.string().max(2000),
        timerMinutes: z.number().finite().nonnegative().max(1440).optional(),
      })
    )
    .max(100)
    .default([]),
  dietaryTags: z.array(z.string().max(60)).max(30).optional(),
  allergens: z.array(z.string().max(60)).max(30).optional(),
});

const MealPlanSlotAssignmentSchema = z.object({
  slot: z.enum(["Breakfast", "Lunch", "Dinner", "Snack"]),
  recipe: MealPlanRecipeSchema,
  selectionReasons: z.array(z.string().max(500)).max(20).optional(),
  ingredientsToVerify: z
    .array(
      z.object({
        ingredient: z.string().max(200),
        amount: z.string().max(120),
        note: z.string().max(500),
      })
    )
    .max(50)
    .optional(),
});

const MealPlanDayTotalsSchema = z.object({
  calories: z.number().finite().nonnegative().max(100000),
  proteinGrams: z.number().finite().nonnegative().max(5000),
  carbsGrams: z.number().finite().nonnegative().max(5000),
  fatGrams: z.number().finite().nonnegative().max(5000),
  fiberGrams: z.number().finite().nonnegative().max(5000),
  estimatedCostIdr: z.number().finite().nonnegative().max(20000000),
});

const MealPlanDaySchema = z.object({
  day: z.string().min(1).max(32),
  date: DateKeySchema.optional(),
  meals: z.array(MealPlanSlotAssignmentSchema).max(12),
  totals: MealPlanDayTotalsSchema,
});

const MealPlanSummarySchema = z.object({
  totalDays: z.number().finite().int().min(1).max(31),
  weeklyCalories: z.number().finite().nonnegative().max(500000),
  averageDailyCalories: z.number().finite().nonnegative().max(50000),
  weeklyEstimatedCostIdr: z.number().finite().nonnegative().max(100000000),
  averageDailyEstimatedCostIdr: z.number().finite().nonnegative().max(20000000),
  macroBalance: z.object({
    proteinGrams: z.number().finite().nonnegative().max(5000),
    carbsGrams: z.number().finite().nonnegative().max(5000),
    fatGrams: z.number().finite().nonnegative().max(5000),
    proteinPct: z.number().finite().min(0).max(100),
    carbsPct: z.number().finite().min(0).max(100),
    fatPct: z.number().finite().min(0).max(100),
  }),
  tradeOffNotes: z.array(z.string().max(1000)).max(30).default([]),
  disclaimer: z.string().max(2000).default(""),
});

const ShoppingListCategorySchema = z.object({
  category: z.string().min(1).max(120),
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        name: z.string().min(1).max(200),
        amount: z.string().max(120),
        category: z.string().max(120),
        estimatedCostIdr: z.number().finite().nonnegative().max(10000000).optional(),
        checked: z.boolean().optional(),
      })
    )
    .max(300),
});

export const SaveMealPlanInputSchema = z.object({
  id: SafeIdSchema.optional(),
  createdAt: z.string().datetime().optional(),
  title: z.string().trim().min(1).max(100),
  preferences: MealPlanPreferencesInputSchema,
  days: z.array(MealPlanDaySchema).min(1).max(14),
  summary: MealPlanSummarySchema,
  shoppingList: z.array(ShoppingListCategorySchema).max(30),
});

export const SubstituteMealInputSchema = z.object({
  slot: z.enum(["Breakfast", "Lunch", "Dinner", "Snack"]),
  currentRecipeId: z.string().min(1).max(200),
  preferences: MealPlanPreferencesInputSchema.optional(),
});

const CurrentPlanObjectSchema = z.object({
  id: SafeIdSchema.optional(),
  userId: z.string().max(200).optional(),
  title: z.string().max(200).optional(),
  status: z.enum(["active", "archived"]).optional(),
  preferences: MealPlanPreferencesInputSchema.optional(),
  days: z.array(MealPlanDaySchema).min(1).max(14),
  summary: MealPlanSummarySchema.optional(),
  shoppingList: z.array(ShoppingListCategorySchema).max(30).optional(),
  createdAt: z.string().max(64).optional(),
  updatedAt: z.string().max(64).optional(),
});

export const ReplaceMealInputSchema = z.object({
  dayIndex: z.number().finite().int().min(0).max(6),
  slot: z.enum(["Breakfast", "Lunch", "Dinner", "Snack"]),
  newRecipeId: z.string().min(1).max(200),
  currentPlan: CurrentPlanObjectSchema,
});

export const RegenerateDayInputSchema = z.object({
  dayIndex: z.number().finite().int().min(0).max(6),
  preferences: MealPlanPreferencesInputSchema.optional(),
  currentPlan: CurrentPlanObjectSchema,
});
