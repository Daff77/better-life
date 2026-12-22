import { accountRevision, accountStorageKey } from "@/lib/accountScope";
import { fetchApi, fetchApiWithTimeout } from "@/lib/api/transport";
import { z } from "zod";
import {
  formatLocalDateKey,
  isValidDateKey,
  isSafeImageUrl,
  isLocalUploadedUri,
  shiftCalendarDateKey,
} from "@better-life/shared";
import { PersonalizationSchema, DailyJournal, JournalEntry } from "@/lib/schemas";
import { sessionStorage } from "@/lib/sessionStorage";
import { getStorageItem, setStorageItem, utf8ByteLength } from "@/lib/journalStorage";
import { DEFAULT_JOURNAL_HYDRATION_DAYS, journalRepository } from "@/lib/journalRepository";
import { API_BASE_URL } from "@/lib/api/config";
import { notifyUnauthorizedSession } from "@/lib/authToken";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { useJournalStore } from "@/stores/useJournalStore";
import { useFavoritesStore } from "@/stores/useFavoritesStore";
import { useReminderStore } from "@/stores/useReminderStore";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import { bumpJournalMutationEpoch } from "@/lib/journalSync";

const msg = (id: string, en: string) => {
  try {
    const { getCurrentLanguage } = require("@/stores/usePreferencesStore");
    return getCurrentLanguage() === "en" ? en : id;
  } catch {
    return id;
  }
};

const BackupReminderSlotSchema = z.object({
  id: z.enum(["breakfast", "lunch", "snack", "dinner"]),
  label: z.string().min(1).max(80),
  subtitle: z.string().max(160),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  enabled: z.boolean(),
});

const BackupReminderSchema = z.object({
  masterEnabled: z.boolean(),
  waterReminderEnabled: z.boolean(),
  morningWaterEnabled: z.boolean(),
  morningWaterTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  waterIntervalHours: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  waterStartHour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  waterEndHour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  mealSlots: z.array(BackupReminderSlotSchema).min(1).max(8),
  eveningJournalEnabled: z.boolean(),
  eveningJournalTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  weeklyWeightEnabled: z.boolean(),
  weeklyWeightTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  cookingTimerAlertEnabled: z.boolean().optional(),
  updatedAt: z.string().optional(),
});

const BackupFavoriteSchema = z.object({
  itemId: z.string().min(1).max(200),
  title: z.string().min(1).max(160),
  category: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]),
  calories: z.number().finite().min(0).max(20000),
  proteinGrams: z.number().finite().min(0).max(5000).default(0),
  carbsGrams: z.number().finite().min(0).max(5000).default(0),
  fatGrams: z.number().finite().min(0).max(5000).default(0),
  fiberGrams: z.number().finite().min(0).max(5000).default(0),
  estimatedCostIdr: z.number().finite().min(0).max(10_000_000).optional().default(0),
  imageUrl: z
    .string()
    .max(2000)
    .refine((val) => isSafeImageUrl(val), {
      message: "URL gambar favorit tidak valid atau tidak aman.",
    })
    .optional()
    .nullable(),
  savedAt: z.string().optional(),
});

const BackupMealRecordSchema = z.object({
  id: z.string().min(1).max(200),
  mealId: z.string().max(200).optional(),
  type: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]),
  name: z.string().min(1).max(200),
  calories: z.number().finite().min(0).max(50000),
  baseCalories: z.number().finite().min(0).max(20000).optional(),
  proteinGrams: z.number().finite().min(0).max(5000).default(0),
  carbsGrams: z.number().finite().min(0).max(5000).default(0),
  fatGrams: z.number().finite().min(0).max(5000).default(0),
  fiberGrams: z.number().finite().min(0).max(5000).default(0),
  estimatedCostIdr: z.number().finite().min(0).max(100_000_000).default(0),
  quantity: z.number().finite().positive().max(100).default(1),
  dateKey: z.string().refine((v) => isValidDateKey(v), {
    message: "Tanggal makanan tidak valid (YYYY-MM-DD).",
  }),
  time: z.string().max(40).optional(),
  loggedAt: z.string().max(64).optional(),
  updatedAt: z.string().max(64).optional(),
});

export const CustomRecipeBackupSchema = z.object({
  id: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(160),
  category: z.enum(["Breakfast", "Lunch", "Dinner", "Snack", "Drink"]).default("Lunch"),
  calories: z.number().finite().min(0).max(20000),
  prepTimeMinutes: z.number().finite().min(0).max(1440).default(15),
  difficulty: z.enum(["Easy", "Medium", "Hard"]).default("Easy"),
  description: z.string().max(1000).default(""),
  svgIcon: z.enum(["Breakfast", "Lunch", "Dinner", "Snacks", "Drinks"]).optional().default("Lunch"),
  imageUrl: z
    .string()
    .max(250_000)
    .refine((val) => isSafeImageUrl(val) || isLocalUploadedUri(val), {
      message: "URL atau URI gambar resep tidak valid atau tidak aman.",
    })
    .optional()
    .nullable(),
  estimatedCostIdr: z.number().finite().min(0).max(10_000_000).optional(),
  isPremium: z.boolean().optional(),
  nutrition: z
    .object({
      proteinGrams: z.number().finite().min(0).max(5000).default(0),
      carbsGrams: z.number().finite().min(0).max(5000).default(0),
      fatGrams: z.number().finite().min(0).max(5000).default(0),
      fiberGrams: z.number().finite().min(0).max(5000).default(0),
    })
    .default({ proteinGrams: 10, carbsGrams: 25, fatGrams: 8, fiberGrams: 3 }),
  ingredients: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        amount: z.string().max(100).default(""),
      })
    )
    .max(100)
    .default([]),
  instructions: z
    .array(
      z.object({
        step: z.number().int().positive().max(200),
        text: z.string().trim().min(1).max(1000),
        timerMinutes: z.number().finite().min(0).max(1440).optional(),
      })
    )
    .max(100)
    .default([]),
  dietaryTags: z.array(z.string().max(80)).max(30).optional(),
  allergens: z.array(z.string().max(80)).max(30).optional(),
});

export const AccountBackupSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  account: z.object({
    email: z.string().email(),
    name: z.string().optional(),
  }),
  personalization: PersonalizationSchema.partial().optional().nullable(),
  reminders: BackupReminderSchema.optional().nullable(),
  favorites: z.array(BackupFavoriteSchema).optional().default([]),
  meals: z.array(BackupMealRecordSchema).optional().default([]),
  customRecipes: z.array(CustomRecipeBackupSchema).max(200).optional().default([]),
  activities: z
    .array(
      z.object({
        date: z.string().refine((v) => isValidDateKey(v), {
          message: "Tanggal aktivitas tidak valid (YYYY-MM-DD).",
        }),
        steps: z.number().int().min(0).max(200000).default(0),
        sensorSteps: z.number().int().min(0).max(200000).optional(),
        manualSteps: z.number().int().min(0).max(200000).optional(),
        stepGoal: z.number().int().min(100).max(200000).default(6000),
        waterGlasses: z.number().int().min(0).max(32).default(0),
        waterGoal: z.number().int().min(1).max(32).default(8),
      })
    )
    .optional()
    .default([]),
});

export type AccountBackupPayload = z.infer<typeof AccountBackupSchema>;

export interface RestoreResultSummary {
  addedMeals: number;
  updatedMeals: number;
  skippedDuplicateMeals: number;
  addedFavorites: number;
  addedCustomRecipes: number;
  updatedPersonalization: boolean;
  updatedReminders: boolean;
  serverStatus: RestoreServerStatus;
}

type RestoreServerStatus = "synced" | "pending" | "rejected" | "local_only";
type RestorePayload = Omit<AccountBackupPayload, "customRecipes">;

function buildRestoreBatches({ meals, activities, favorites, ...metadata }: RestorePayload): string[] {
  const base = {
    schemaVersion: metadata.schemaVersion,
    exportedAt: metadata.exportedAt,
    account: metadata.account,
  };
  const batches = [JSON.stringify({ ...base, personalization: metadata.personalization, reminders: metadata.reminders })];
  const addBatches = (field: "meals" | "activities" | "favorites", items: unknown[], limit: number) => {
    const prefix = JSON.stringify(base).slice(0, -1) + `,"${field}":[`;
    let entries: string[] = [];
    let bytes = utf8ByteLength(prefix) + 2;
    for (const item of items) {
      const entry = JSON.stringify(item);
      const size = utf8ByteLength(entry) + 1;
      if (entries.length >= limit || (entries.length > 0 && bytes + size > 900_000)) {
        batches.push(prefix + entries.join(",") + "]}");
        entries = [];
        bytes = utf8ByteLength(prefix) + 2;
      }
      entries.push(entry);
      bytes += size;
    }
    if (entries.length) batches.push(prefix + entries.join(",") + "]}");
  };
  addBatches("meals", meals, 2000);
  addBatches("activities", activities, 400);
  addBatches("favorites", favorites, 500);
  return batches;
}

const activeRestore = new Map<string, Promise<RestoreServerStatus>>();

export async function flushPendingAccountRestore(): Promise<RestoreServerStatus> {
  const revision = accountRevision();
  const key = accountStorageKey("account_backup_restore_v1");
  const active = activeRestore.get(key);
  if (active) return active;
  const flush = (async (): Promise<RestoreServerStatus> => {
    const session = await sessionStorage.getSession();
    if (!session?.token || revision !== accountRevision()) return "pending";
    const raw = await getStorageItem(key);
    if (!raw) return "local_only";
    const job = JSON.parse(raw) as { email: string; batches: string[]; next: number };
    if (job.email !== normalizeEmail(session.user.email) || revision !== accountRevision()) return "pending";
    while (job.next < job.batches.length && revision === accountRevision()) {
      let response: Response;
      try {
        response = await fetchApiWithTimeout(`${API_BASE_URL}/profile/restore`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" },
          body: job.batches[job.next],
        }, 15_000);
      } catch {
        return "pending";
      }
      if (revision !== accountRevision()) return "pending";
      if (response.status === 401) {
        await notifyUnauthorizedSession(revision);
        return "pending";
      }
      if (response.status === 429 || response.status >= 500) return "pending";
      if (!response.ok) return "rejected";
      const batch = JSON.parse(job.batches[job.next]) as Partial<RestorePayload>;
      job.next++;
      await setStorageItem(key, job.next === job.batches.length ? "" : JSON.stringify(job));
      if (revision !== accountRevision()) return "pending";

      // Hydrate the server's accepted state, including values it kept on conflict.
      await Promise.allSettled([
        batch.personalization && useOnboardingStore.getState().initializePersonalization(false),
        batch.reminders && useReminderStore.getState().hydrateForAccount(false),
        batch.favorites?.length && useFavoritesStore.getState().hydrateForAccount(false),
      ]);
    }
    return job.next === job.batches.length ? "synced" : "pending";
  })().finally(() => activeRestore.delete(key));
  activeRestore.set(key, flush);
  return flush;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function semanticMealFingerprint(entry: {
  title: string;
  category: string;
  calories: number;
  loggedAt?: string;
}): string {
  const minuteBucket = entry.loggedAt ? entry.loggedAt.slice(0, 16) : "";
  return `${entry.category.toLowerCase()}::${entry.title.trim().toLowerCase()}::${Math.round(
    entry.calories
  )}::${minuteBucket}`;
}

export async function buildAccountBackupPayload(): Promise<AccountBackupPayload> {
  const revision = accountRevision();
  const authUser = useAuthStore.getState().user;
  const session = await sessionStorage.getSession();
  if (revision !== accountRevision()) throw new Error(msg("Akun aktif berubah.", "Active account changed."));
  const activeEmail = authUser?.email || session?.user?.email;

  if (!activeEmail) {
    throw new Error(
      msg(
        "Silakan masuk ke akun terlebih dahulu sebelum mengekspor data.",
        "Please sign in before exporting your data."
      )
    );
  }

  const personalization = useOnboardingStore.getState().personalization;
  const reminders = useReminderStore.getState().getSnapshot();
  const favorites = useFavoritesStore.getState().favorites;
  const customRecipes = useCustomRecipesStore.getState().customRecipes;
  const journals = await journalRepository.getAllJournals();
  if (revision !== accountRevision()) throw new Error(msg("Akun aktif berubah.", "Active account changed."));

  const meals: AccountBackupPayload["meals"] = [];
  for (const [dateKey, day] of Object.entries(journals)) {
    for (const entry of day.entries || []) {
      meals.push({
        id: entry.id,
        mealId: entry.mealId,
        type: entry.category,
        name: entry.title,
        calories: entry.calories,
        baseCalories: entry.baseCalories,
        proteinGrams: entry.proteinGrams ?? 0,
        carbsGrams: entry.carbsGrams ?? 0,
        fatGrams: entry.fatGrams ?? 0,
        fiberGrams: entry.fiberGrams ?? 0,
        estimatedCostIdr: entry.estimatedCostIdr ?? 0,
        quantity: entry.quantity ?? 1,
        dateKey,
        loggedAt: entry.loggedAt,
        updatedAt: entry.updatedAt ?? entry.loggedAt,
      });
    }
  }

  let activities: AccountBackupPayload["activities"] = [];
  if (session?.token) {
    try {
      const res = await fetchApi(`${API_BASE_URL}/profile/backup`, {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (res.status === 401) {
        await notifyUnauthorizedSession(
          msg("Sesi berakhir. Silakan masuk kembali.", "Session expired. Please sign in again.")
        );
      } else if (res.ok) {
        const remote = await res.json();
        if (Array.isArray(remote?.activities)) {
          activities = remote.activities;
        }
      }
    } catch {
      // Offline export still works from local account stores
    }
  }

  if (revision !== accountRevision()) throw new Error(msg("Akun aktif berubah.", "Active account changed."));
  const payload: AccountBackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    account: {
      email: normalizeEmail(activeEmail),
      name: authUser?.name || session?.user?.name,
    },
    personalization,
    reminders,
    favorites: favorites.map((f) => ({
      itemId: f.itemId,
      title: f.title,
      category: f.category,
      calories: f.calories,
      proteinGrams: f.proteinGrams,
      carbsGrams: f.carbsGrams,
      fatGrams: f.fatGrams,
      fiberGrams: f.fiberGrams,
      estimatedCostIdr: f.estimatedCostIdr ?? 0,
      imageUrl: f.imageUrl ?? null,
      savedAt: f.savedAt,
    })),
    meals,
    customRecipes,
    activities,
  };

  return AccountBackupSchema.parse(payload);
}

export async function exportAccountBackupJson(): Promise<{
  json: string;
  filename: string;
  downloadedOnWeb: boolean;
}> {
  const payload = await buildAccountBackupPayload();
  const json = JSON.stringify(payload, null, 2);
  const dateTag = formatLocalDateKey();
  const filename = `better-life-backup-${dateTag}.json`;

  let downloadedOnWeb = false;
  let isWeb = false;
  try {
    isWeb = require("react-native")?.Platform?.OS === "web";
  } catch {
    isWeb = typeof document !== "undefined";
  }
  if (isWeb && typeof document !== "undefined" && typeof Blob !== "undefined") {
    try {
      const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.setAttribute("download", filename);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      downloadedOnWeb = true;
    } catch {
      downloadedOnWeb = false;
    }
  }

  return { json, filename, downloadedOnWeb };
}

export async function restoreAccountBackupJson(rawJson: string): Promise<RestoreResultSummary> {
  const revision = accountRevision();
  const restoreKey = accountStorageKey("account_backup_restore_v1");
  const requireActiveAccount = () => {
    if (revision !== accountRevision()) throw new Error(msg("Akun aktif berubah.", "Active account changed."));
  };
  const authUser = useAuthStore.getState().user;
  const session = await sessionStorage.getSession();
  const activeEmail = authUser?.email || session?.user?.email;

  if (!activeEmail) {
    throw new Error(
      msg(
        "Silakan masuk ke akun terlebih dahulu sebelum memulihkan cadangan.",
        "Please sign in before restoring a backup."
      )
    );
  }

  if (!rawJson || !rawJson.trim()) {
    throw new Error(
      msg(
        "Data cadangan kosong. Tempel atau pilih file JSON cadangan Better Life.",
        "Backup data is empty. Paste or pick a Better Life JSON backup file."
      )
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    throw new Error(
      msg(
        "Format file tidak valid: bukan dokumen JSON yang utuh.",
        "Invalid file format: not a valid JSON document."
      )
    );
  }

  const validation = AccountBackupSchema.safeParse(parsedRaw);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    const field = firstIssue?.path?.join(".") || msg("dokumen", "document");
    throw new Error(
      msg(
        `Format cadangan tidak sesuai skema Better Life v1 (bagian: ${field}).`,
        `Backup format does not match Better Life v1 schema (field: ${field}).`
      )
    );
  }

  const payload = validation.data;
  if (normalizeEmail(payload.account.email) !== normalizeEmail(activeEmail)) {
    throw new Error(
      msg(
        `Cadangan ini milik akun lain (${payload.account.email}) dan ditolak demi isolasi data akun Anda.`,
        `This backup belongs to another account (${payload.account.email}) and was rejected to protect your data isolation.`
      )
    );
  }

  requireActiveAccount();
  let updatedPersonalization = false;
  let updatedReminders = false;
  let addedFavorites = 0;
  const existingFavorites = new Set(useFavoritesStore.getState().favorites.map(({ itemId }) => itemId));
  if (!session?.token) {
    if (payload.personalization?.weight && payload.personalization.height) {
      const existing = await sessionStorage.getPersonalization();
      requireActiveAccount();
      if (!existing) {
        const saveRes = await useOnboardingStore.getState().savePersonalization(payload.personalization);
        updatedPersonalization = saveRes.success;
      }
    }

    requireActiveAccount();
    if (payload.reminders) {
      updatedReminders = await useReminderStore.getState().restoreMissingSnapshot(payload.reminders);
    }

    requireActiveAccount();
    addedFavorites = await useFavoritesStore.getState().mergeFromBackup(payload.favorites || [], false);
  }

  // Merge custom recipes without duplicates
  let addedCustomRecipes = 0;
  if (Array.isArray(payload.customRecipes) && payload.customRecipes.length > 0) {
    const currentRecipes = useCustomRecipesStore.getState().customRecipes;
    const existingRecipeIds = new Set(currentRecipes.map((r) => r.id));
    for (const r of payload.customRecipes) {
      requireActiveAccount();
      if (r && typeof r.id === "string" && typeof r.title === "string" && !existingRecipeIds.has(r.id)) {
        existingRecipeIds.add(r.id);
        await useCustomRecipesStore.getState().addCustomRecipe({
          id: r.id,
          title: r.title,
          category: r.category || "Lunch",
          calories: Number(r.calories) || 250,
          prepTimeMinutes: Number(r.prepTimeMinutes) || 15,
          difficulty: r.difficulty || "Easy",
          description: r.description || "",
          svgIcon: r.svgIcon || "Lunch",
          estimatedCostIdr: r.estimatedCostIdr,
          imageUrl: r.imageUrl ?? undefined,
          nutrition: r.nutrition || {
            proteinGrams: 10,
            carbsGrams: 25,
            fatGrams: 8,
            fiberGrams: 3,
          },
          ingredients: Array.isArray(r.ingredients) ? r.ingredients : [],
          instructions: Array.isArray(r.instructions) ? r.instructions : [],
          ...(r.dietaryTags ? { dietaryTags: r.dietaryTags } : {}),
          ...(r.allergens ? { allergens: r.allergens } : {}),
        });
        addedCustomRecipes++;
      }
    }
  }

  // Merge journals idempotently without creating duplicates
  requireActiveAccount();
  const incomingDateKeys = Array.from(
    new Set((payload.meals || []).map((m) => m.dateKey).filter(Boolean))
  );
  const existingFromRepo =
    incomingDateKeys.length > 0
      ? await journalRepository.getJournalsByDates(incomingDateKeys)
      : {};
  requireActiveAccount();
  const currentJournals: Record<string, DailyJournal> = { ...existingFromRepo };
  const targetKcal = useOnboardingStore.getState().personalization.targetCalories || 2000;
  let addedMeals = 0;
  let updatedMeals = 0;
  let skippedDuplicateMeals = 0;

  const touchedDates = new Set<string>();

  for (const m of payload.meals || []) {
    const normalizedCategory =
      m.type === "Drink" ? "Snack" : m.type;
    const day: DailyJournal = currentJournals[m.dateKey]
      ? {
          ...currentJournals[m.dateKey],
          entries: [...currentJournals[m.dateKey].entries],
        }
      : {
          date: m.dateKey,
          targetCalories: targetKcal,
          entries: [],
        };

    const incomingEntry: JournalEntry = {
      id: m.id,
      mealId: m.mealId || m.id,
      title: m.name,
      category: normalizedCategory,
      calories: Math.round(m.calories),
      baseCalories:
        m.baseCalories !== undefined
          ? m.baseCalories
          : m.quantity > 0
          ? Math.round((m.calories / m.quantity) * 100) / 100
          : Math.round(m.calories),
      quantity: m.quantity,
      proteinGrams: m.proteinGrams,
      carbsGrams: m.carbsGrams,
      fatGrams: m.fatGrams,
      fiberGrams: m.fiberGrams,
      estimatedCostIdr: m.estimatedCostIdr,
      loggedAt: m.loggedAt || new Date().toISOString(),
      updatedAt: m.updatedAt || m.loggedAt || new Date().toISOString(),
    };

    const existingIdIdx = day.entries.findIndex((e) => e.id === incomingEntry.id);
    if (existingIdIdx >= 0) {
      const existing = day.entries[existingIdIdx];
      const existingTs = Date.parse(existing.updatedAt || existing.loggedAt || "") || 0;
      const incomingTs = Date.parse(incomingEntry.updatedAt || incomingEntry.loggedAt || "") || 0;
      if (incomingTs > existingTs) {
        day.entries[existingIdIdx] = incomingEntry;
        updatedMeals++;
        touchedDates.add(m.dateKey);
      } else {
        skippedDuplicateMeals++;
      }
      currentJournals[m.dateKey] = day;
      continue;
    }

    const incomingFp = semanticMealFingerprint(incomingEntry);
    const hasSemanticDuplicate = day.entries.some(
      (e) => semanticMealFingerprint(e) === incomingFp
    );
    if (hasSemanticDuplicate) {
      skippedDuplicateMeals++;
      continue;
    }

    day.entries.push(incomingEntry);
    currentJournals[m.dateKey] = day;
    addedMeals++;
    touchedDates.add(m.dateKey);
  }

  const touchedDays = Array.from(touchedDates).map((d) => currentJournals[d]);
  if (touchedDays.length > 0) {
    requireActiveAccount();
    await journalRepository.saveDailyJournalsBatch(touchedDays);
  }
  requireActiveAccount();
  bumpJournalMutationEpoch();
  const recentConsumedHistory = await journalRepository.getRecentEntries(20).catch(() => null);
  requireActiveAccount();

  const todayKey = formatLocalDateKey();
  const hydrationDays = DEFAULT_JOURNAL_HYDRATION_DAYS || 30;
  const windowStart = shiftCalendarDateKey(todayKey, -(hydrationDays - 1));
  const isSmallRestore = touchedDays.length <= 14;

  useJournalStore.setState((state) => {
    const activeDate = state.activeDate || todayKey;
    const nextJournals = { ...state.journals };
    const nextLoadedDates = { ...state.loadedDates };
    let hasOlder = state.hasOlderHistory;

    for (const day of touchedDays) {
      if (day.date < windowStart) {
        hasOlder = true;
      }
      const shouldHoldInMemory =
        Boolean(state.journals[day.date]) ||
        Boolean(state.loadedDates?.[day.date]) ||
        day.date === activeDate ||
        day.date === todayKey ||
        (day.date >= windowStart && day.date <= todayKey) ||
        isSmallRestore;

      if (shouldHoldInMemory) {
        nextJournals[day.date] = day;
        nextLoadedDates[day.date] = true;
      }
    }

    return {
      journals: nextJournals,
      loadedDates: nextLoadedDates,
      hasOlderHistory: hasOlder,
      ...(recentConsumedHistory ? { recentConsumedHistory } : {}),
    };
  });

  // Also restore to server if authenticated
  let serverStatus: RestoreServerStatus = "local_only";
  if (session?.token && revision === accountRevision()) {
    try {
      const currentYear = new Date().getFullYear();
      const serverPayload = {
        schemaVersion: 1 as const,
        exportedAt: payload.exportedAt,
        account: payload.account,
        personalization: payload.personalization?.weight
          ? {
              goal: payload.personalization.goal ?? "Eat balanced",
              weight: payload.personalization.weight,
              targetWeight: payload.personalization.targetWeight,
              height: payload.personalization.height ?? 170,
              gender: payload.personalization.gender ?? "Male",
              birthDate: payload.personalization.birthDate,
              age: payload.personalization.birthDate?.year
                ? currentYear - payload.personalization.birthDate.year
                : 25,
              targetCalories: payload.personalization.targetCalories ?? targetKcal,
              dietType: payload.personalization.dietType ?? "Omnivore",
              cookingSkill: payload.personalization.cookingSkill ?? "Middle",
              allergies: payload.personalization.allergies ?? [],
              onboardingCompleted: true,
            }
          : null,
        reminders: payload.reminders ?? null,
        favorites: payload.favorites ?? [],
        meals: payload.meals ?? [],
        activities: payload.activities ?? [],
      };

      await activeRestore.get(restoreKey);
      if (revision !== accountRevision()) throw new Error(msg("Akun aktif berubah.", "Active account changed."));
      const job = {
        email: normalizeEmail(activeEmail),
        batches: buildRestoreBatches(serverPayload),
        next: 0,
      };
      await setStorageItem(restoreKey, JSON.stringify(job));
      serverStatus = await flushPendingAccountRestore();
      requireActiveAccount();
      const incomingIds = new Set(payload.favorites?.map(({ itemId }) => itemId.trim()));
      addedFavorites = useFavoritesStore.getState().favorites.filter(({ itemId }) =>
        incomingIds.has(itemId) && !existingFavorites.has(itemId)
      ).length;
    } catch {
      serverStatus = "rejected";
    }
  }

  return {
    addedMeals,
    updatedMeals,
    skippedDuplicateMeals,
    addedFavorites,
    addedCustomRecipes,
    updatedPersonalization,
    updatedReminders,
    serverStatus,
  };
}
