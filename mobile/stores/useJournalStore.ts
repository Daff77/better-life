import { create } from "zustand";
import {
  buildLocalDateWindow,
  formatLocalDateKey,
  isSupportedAnalyticsWindow,
  isValidDateKey,
} from "@better-life/shared";
import { DailyJournal, JournalCategory, JournalEntry, JournalEntrySchema } from "@/lib/schemas";
import {
  DEFAULT_ADAPTIVE_RECENT_DAYS,
  DEFAULT_JOURNAL_HYDRATION_DAYS,
  JournalStorageErrorInfo,
  RecentLoggedEntryRecord,
  journalRepository,
  normalizeJournalStorageError,
} from "@/lib/journalRepository";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { accountRevision } from "@/lib/accountScope";
import {
  syncJournal,
  pullServerMealsIntoJournal,
  bumpJournalMutationEpoch,
  getPendingJournalSyncDateKeys,
} from "@/lib/journalSync";
import { calculateNutrientsForServing } from "@/lib/nutritionDomain";

export function getTodayDateKey(date?: Date): string {
  return formatLocalDateKey(date ?? new Date());
}

export interface JournalAggregates {
  totalConsumed: number;
  remainingCalories: number;
  progressRatio: number;
  targetCalories: number;
  entryCount: number;
  totalProteinGrams: number;
  totalCarbsGrams: number;
  totalFatGrams: number;
  totalFiberGrams: number;
  targetProteinGrams: number;
  targetCarbsGrams: number;
  targetFatGrams: number;
}

export interface AddJournalEntryInput {
  id?: string;
  mealId?: string;
  title: string;
  category: JournalCategory;
  calories?: number;
  baseCalories?: number;
  quantity?: number;
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
  fiberGrams?: number;
  estimatedCostIdr?: number;
}

export interface UpdateJournalEntryInput {
  title?: string;
  category?: JournalCategory;
  calories?: number;
  baseCalories?: number;
  quantity?: number;
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
  fiberGrams?: number;
}

export interface JournalUndoSnapshot {
  id: string;
  kind: "remove_entry" | "clear_day";
  date: string;
  entries: JournalEntry[];
  label: string;
  createdAt: number;
}

interface JournalState {
  journals: Record<string, DailyJournal>;
  activeDate: string;
  isHydrated: boolean;
  lastUndoAction: JournalUndoSnapshot | null;
  recentConsumedHistory: RecentLoggedEntryRecord[];
  hasOlderHistory: boolean;
  loadedDates: Record<string, true>;
  storageError: JournalStorageErrorInfo | null;

  initialize: () => Promise<void>;
  retryHydration: () => Promise<boolean>;
  loadJournalDate: (date: string) => Promise<DailyJournal>;
  loadJournalRange: (startDate: string, endDate: string) => Promise<Record<string, DailyJournal>>;
  setActiveDate: (date: string) => void;

  initializeDay: (date?: string, customTarget?: number) => Promise<DailyJournal>;
  addEntry: (entry: AddJournalEntryInput, date?: string) => Promise<JournalEntry>;
  removeEntry: (entryId: string, date?: string) => Promise<boolean>;
  updateEntry: (entryId: string, updates: UpdateJournalEntryInput, date?: string) => Promise<boolean>;
  clearDay: (date?: string) => Promise<void>;
  undoLastAction: () => Promise<boolean>;
  dismissUndo: () => void;
  setTargetCalories: (target: number, date?: string) => Promise<void>;
  syncTargetFromProfile: (date?: string) => Promise<void>;

  getJournal: (date?: string) => DailyJournal;
  getTodayJournal: () => DailyJournal;
  getRecentLoggedMeals: (limit?: number) => JournalEntry[];
  getAggregates: (date?: string) => JournalAggregates;
}

export function computeJournalAggregates(
  journal?: DailyJournal,
  fallbackTarget?: number
): JournalAggregates {
  const target = journal?.targetCalories ?? fallbackTarget ?? 1950;
  const entries = journal?.entries ?? [];
  const totalConsumed = Math.round(
    entries.reduce((sum, entry) => sum + (entry.calories || 0), 0)
  );
  // Signed difference so negative values accurately indicate over-target intake
  const remainingCalories = target - totalConsumed;
  const progressRatio = target > 0 ? Math.min(1.0, totalConsumed / target) : 0;

  const totalProteinGrams =
    Math.round(entries.reduce((sum, entry) => sum + (entry.proteinGrams || 0), 0) * 10) / 10;
  const totalCarbsGrams =
    Math.round(entries.reduce((sum, entry) => sum + (entry.carbsGrams || 0), 0) * 10) / 10;
  const totalFatGrams =
    Math.round(entries.reduce((sum, entry) => sum + (entry.fatGrams || 0), 0) * 10) / 10;
  const totalFiberGrams =
    Math.round(entries.reduce((sum, entry) => sum + (entry.fiberGrams || 0), 0) * 10) / 10;

  let targetProteinGrams = Math.round((target * 0.25) / 4);
  let targetCarbsGrams = Math.round((target * 0.5) / 4);
  let targetFatGrams = Math.round((target * 0.25) / 9);

  try {
    const profile = useOnboardingStore.getState().personalization;
    if (profile?.targetProteinGrams) targetProteinGrams = profile.targetProteinGrams;
    if (profile?.targetCarbGrams) targetCarbsGrams = profile.targetCarbGrams;
    if (profile?.targetFatGrams) targetFatGrams = profile.targetFatGrams;
  } catch {
    // fallback defaults
  }

  return {
    totalConsumed,
    remainingCalories,
    progressRatio,
    targetCalories: target,
    entryCount: entries.length,
    totalProteinGrams,
    totalCarbsGrams,
    totalFatGrams,
    totalFiberGrams,
    targetProteinGrams,
    targetCarbsGrams,
    targetFatGrams,
  };
}

const FALLBACK_EMPTY_ENTRIES: JournalEntry[] = [];
const RECENT_HISTORY_LIMIT = 20;

const inFlightDateLoads = new Map<string, Promise<DailyJournal>>();
const inFlightRangeLoads = new Map<string, Promise<Record<string, DailyJournal>>>();

function compareEntriesDesc(a: JournalEntry, b: JournalEntry): number {
  const ta = Date.parse(a.loggedAt) || 0;
  const tb = Date.parse(b.loggedAt) || 0;
  if (tb !== ta) return tb - ta;
  const ua = Date.parse(a.updatedAt || a.loggedAt) || 0;
  const ub = Date.parse(b.updatedAt || b.loggedAt) || 0;
  return ub - ua;
}

function mergeRecentHistoryRecords(
  existing: RecentLoggedEntryRecord[],
  additions: RecentLoggedEntryRecord[],
  limit = RECENT_HISTORY_LIMIT
): RecentLoggedEntryRecord[] {
  const byId = new Map<string, RecentLoggedEntryRecord>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of additions) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort(compareEntriesDesc).slice(0, limit);
}

function resolveDefaultTarget(): number {
  try {
    const profileTarget = useOnboardingStore.getState().personalization?.targetCalories;
    if (profileTarget && profileTarget > 0) {
      return profileTarget;
    }
  } catch {
    // fallback if store not yet initialized
  }
  return 1950;
}

function buildSyncBody(entry: JournalEntry, dateKey: string): Record<string, unknown> {
  return {
    id: entry.id,
    name: entry.title,
    type: entry.category,
    calories: entry.calories,
    proteinGrams: entry.proteinGrams,
    carbsGrams: entry.carbsGrams,
    fatGrams: entry.fatGrams,
    fiberGrams: entry.fiberGrams,
    estimatedCostIdr: entry.estimatedCostIdr ?? 0,
    quantity: entry.quantity,
    dateKey,
    loggedAt: entry.loggedAt,
    updatedAt: entry.updatedAt || entry.loggedAt,
  };
}

export const useJournalStore = create<JournalState>((set, get) => {
  async function resolveDayForMutation(
    targetDate: string,
    revision: number,
    fallbackTarget?: number
  ): Promise<{
    day: DailyJournal;
    existedOnDisk: boolean;
    aborted: boolean;
  }> {
    const inMemory = get().journals[targetDate];
    if (inMemory) {
      return { day: inMemory, existedOnDisk: true, aborted: false };
    }

    try {
      const persistedDay = await journalRepository.getDailyJournal(targetDate);
      if (revision !== accountRevision()) {
        return {
          day: {
            date: targetDate,
            targetCalories: fallbackTarget ?? resolveDefaultTarget(),
            entries: [],
          },
          existedOnDisk: false,
          aborted: true,
        };
      }

      const latestInMemory = get().journals[targetDate];
      if (latestInMemory) {
        return { day: latestInMemory, existedOnDisk: true, aborted: false };
      }

      if (persistedDay) {
        return { day: persistedDay, existedOnDisk: true, aborted: false };
      }

      return {
        day: {
          date: targetDate,
          targetCalories: fallbackTarget ?? resolveDefaultTarget(),
          entries: [],
        },
        existedOnDisk: false,
        aborted: false,
      };
    } catch (err) {
      if (revision === accountRevision()) {
        set({ storageError: normalizeJournalStorageError(err) });
      }
      throw err;
    }
  }

  async function refreshRecentHistoryFromRepo(
    revision: number,
    opts?: { expectIds?: string[]; removedIds?: string[]; clearedDate?: string }
  ): Promise<void> {
    try {
      const repoRecent = await journalRepository.getRecentEntries(RECENT_HISTORY_LIMIT);
      if (revision !== accountRevision()) return;

      const removedSet = opts?.removedIds ? new Set(opts.removedIds) : null;
      const filteredRepo = repoRecent.filter((item) => {
        if (removedSet && removedSet.has(item.id)) return false;
        if (opts?.clearedDate && item.dateKey === opts.clearedDate) return false;
        return true;
      });

      const expectIds = opts?.expectIds ?? [];
      if (expectIds.length > 0) {
        const repoIds = new Set(filteredRepo.map((item) => item.id));
        const hasAllExpected = expectIds.every((id) => repoIds.has(id));
        if (!hasAllExpected) {
          set((state) => ({
            recentConsumedHistory: mergeRecentHistoryRecords(
              filteredRepo,
              state.recentConsumedHistory.filter((item) => expectIds.includes(item.id))
            ),
          }));
          return;
        }
      }

      set({ recentConsumedHistory: filteredRepo });
    } catch {
      // Keep optimistic recentConsumedHistory if repository read fails after successful write
    }
  }

  return {
    journals: {},
    activeDate: getTodayDateKey(),
    isHydrated: false,
    lastUndoAction: null,
    recentConsumedHistory: [],
    hasOlderHistory: false,
    loadedDates: {},
    storageError: null,

    initialize: async () => {
      const revision = accountRevision();
      try {
        const pendingDateKeys = await getPendingJournalSyncDateKeys().catch(() => [] as string[]);
        if (revision !== accountRevision()) return;

        const today = getTodayDateKey();
        const hydrated = await journalRepository.hydrateWindow({
          windowDays: DEFAULT_JOURNAL_HYDRATION_DAYS,
          referenceDate: today,
          activeDate: today,
          pendingDateKeys,
          recentLoggedDaysLimit: DEFAULT_ADAPTIVE_RECENT_DAYS,
        });
        if (revision !== accountRevision()) return;

        const hydratedJournals: Record<string, DailyJournal> = { ...hydrated.journals };
        const loadedDates: Record<string, true> = {};
        for (const dk of hydrated.hydratedDates) {
          loadedDates[dk] = true;
        }
        for (const dk of Object.keys(hydratedJournals)) {
          loadedDates[dk] = true;
        }

        if (!hydratedJournals[today]) {
          const emptyToday: DailyJournal = {
            date: today,
            targetCalories: resolveDefaultTarget(),
            entries: [],
          };
          hydratedJournals[today] = emptyToday;
          loadedDates[today] = true;
          await journalRepository.saveDailyJournal(emptyToday);
          if (revision !== accountRevision()) return;
        }

        const recent = await journalRepository.getRecentEntries(RECENT_HISTORY_LIMIT);
        if (revision !== accountRevision()) return;

        set({
          journals: hydratedJournals,
          activeDate: today,
          isHydrated: true,
          lastUndoAction: null,
          recentConsumedHistory: recent,
          hasOlderHistory: hydrated.hasOlderHistory,
          loadedDates,
          storageError: null,
        });

        void (async () => {
          await syncJournal();
          if (revision === accountRevision()) {
            await pullServerMealsIntoJournal(revision);
          }
        })();
      } catch (err) {
        if (revision !== accountRevision()) return;
        const today = getTodayDateKey();
        const currentJournals = get().journals;
        const hasTodayInMemory = Boolean(currentJournals[today]);
        set({
          journals: hasTodayInMemory
            ? currentJournals
            : {
                [today]: {
                  date: today,
                  targetCalories: resolveDefaultTarget(),
                  entries: [],
                },
              },
          activeDate: today,
          isHydrated: true,
          lastUndoAction: null,
          recentConsumedHistory: get().recentConsumedHistory,
          hasOlderHistory: get().hasOlderHistory,
          loadedDates: hasTodayInMemory ? get().loadedDates : {},
          storageError: normalizeJournalStorageError(err),
        });
      }
    },

    retryHydration: async () => {
      await get().initialize();
      return get().storageError === null;
    },

    loadJournalDate: async (date: string): Promise<DailyJournal> => {
      const revision = accountRevision();
      const existing = get().journals[date];
      if (existing) return existing;

      const dedupeKey = `${revision}:${date}`;
      const inFlight = inFlightDateLoads.get(dedupeKey);
      if (inFlight) return inFlight;

      const loadPromise = (async (): Promise<DailyJournal> => {
        try {
          const persisted = await journalRepository.getDailyJournal(date);
          if (revision !== accountRevision()) {
            return {
              date,
              targetCalories: resolveDefaultTarget(),
              entries: [],
            };
          }

          if (persisted) {
            set((state) => ({
              journals: state.journals[date]
                ? state.journals
                : { ...state.journals, [date]: persisted },
              loadedDates: { ...state.loadedDates, [date]: true },
              storageError: null,
            }));
            return get().journals[date] ?? persisted;
          }

          set((state) => ({
            loadedDates: state.loadedDates[date]
              ? state.loadedDates
              : { ...state.loadedDates, [date]: true },
            storageError: null,
          }));

          return (
            get().journals[date] ?? {
              date,
              targetCalories: resolveDefaultTarget(),
              entries: [],
            }
          );
        } catch (err) {
          if (revision === accountRevision()) {
            set({ storageError: normalizeJournalStorageError(err) });
          }
          return (
            get().journals[date] ?? {
              date,
              targetCalories: resolveDefaultTarget(),
              entries: [],
            }
          );
        }
      })().finally(() => {
        if (inFlightDateLoads.get(dedupeKey) === loadPromise) {
          inFlightDateLoads.delete(dedupeKey);
        }
      });

      inFlightDateLoads.set(dedupeKey, loadPromise);
      return loadPromise;
    },

    loadJournalRange: async (
      startDate: string,
      endDate: string
    ): Promise<Record<string, DailyJournal>> => {
      const revision = accountRevision();
      const dedupeKey = `${revision}:${startDate}:${endDate}`;
      const inFlight = inFlightRangeLoads.get(dedupeKey);
      if (inFlight) return inFlight;

      const loadPromise = (async (): Promise<Record<string, DailyJournal>> => {
        try {
          const rangeJournals = await journalRepository.getJournalsInRange(startDate, endDate);
          if (revision !== accountRevision()) return {};

          const nextLoaded: Record<string, true> = {};
          for (const dk of Object.keys(rangeJournals)) {
            nextLoaded[dk] = true;
          }
          if (
            isValidDateKey(startDate) &&
            isValidDateKey(endDate) &&
            startDate <= endDate &&
            isSupportedAnalyticsWindow(startDate, endDate)
          ) {
            for (const dk of buildLocalDateWindow("custom", startDate, endDate)) {
              nextLoaded[dk] = true;
            }
          }

          set((state) => ({
            journals: { ...rangeJournals, ...state.journals },
            loadedDates: { ...state.loadedDates, ...nextLoaded },
            storageError: null,
          }));

          return rangeJournals;
        } catch (err) {
          if (revision === accountRevision()) {
            set({ storageError: normalizeJournalStorageError(err) });
          }
          return {};
        }
      })().finally(() => {
        if (inFlightRangeLoads.get(dedupeKey) === loadPromise) {
          inFlightRangeLoads.delete(dedupeKey);
        }
      });

      inFlightRangeLoads.set(dedupeKey, loadPromise);
      return loadPromise;
    },

    setActiveDate: (date: string) => {
      set({ activeDate: date });
      const state = get();
      if (state.isHydrated && !state.journals[date] && !state.loadedDates[date]) {
        void state.loadJournalDate(date);
      }
    },

    initializeDay: async (date?: string, customTarget?: number) => {
      const revision = accountRevision();
      const targetDate = date || get().activeDate;
      const existing = get().journals[targetDate];

      if (existing) {
        return existing;
      }

      const { day: resolvedDay, existedOnDisk, aborted } = await resolveDayForMutation(
        targetDate,
        revision,
        customTarget
      );
      if (aborted) return resolvedDay;

      if (existedOnDisk) {
        set((state) => ({
          journals: {
            ...state.journals,
            [targetDate]: state.journals[targetDate] ?? resolvedDay,
          },
          loadedDates: { ...state.loadedDates, [targetDate]: true },
          storageError: null,
        }));
        return get().journals[targetDate] ?? resolvedDay;
      }

      const targetCalories = customTarget !== undefined ? customTarget : resolveDefaultTarget();
      const newJournal: DailyJournal = {
        date: targetDate,
        targetCalories,
        entries: [],
      };

      try {
        await journalRepository.saveDailyJournal(newJournal);
      } catch (err) {
        if (revision === accountRevision()) {
          set({ storageError: normalizeJournalStorageError(err) });
        }
        throw err;
      }

      if (revision !== accountRevision()) return newJournal;

      set((state) => ({
        journals: {
          ...state.journals,
          [targetDate]: state.journals[targetDate] ?? newJournal,
        },
        loadedDates: { ...state.loadedDates, [targetDate]: true },
        storageError: null,
      }));
      return get().journals[targetDate] ?? newJournal;
    },

    addEntry: async (entryInput: AddJournalEntryInput, date?: string) => {
      if (
        entryInput.quantity !== undefined &&
        (!Number.isFinite(entryInput.quantity) || entryInput.quantity <= 0)
      ) {
        throw new Error("Invalid quantity: quantity must be greater than 0.");
      }

      bumpJournalMutationEpoch();
      const revision = accountRevision();
      const targetDate = date || get().activeDate;
      const { day: dayJournal, aborted } = await resolveDayForMutation(targetDate, revision);

      const quantity = entryInput.quantity ?? 1;
      let baseCalories = entryInput.baseCalories;
      let totalCalories = entryInput.calories;

      if (totalCalories !== undefined && baseCalories === undefined) {
        baseCalories = Math.round((totalCalories / quantity) * 100) / 100;
      } else if (baseCalories !== undefined && totalCalories === undefined) {
        totalCalories = Math.round(baseCalories * quantity);
      } else if (baseCalories !== undefined && totalCalories !== undefined) {
        totalCalories = Math.max(0, Math.round(totalCalories));
      } else {
        totalCalories = 0;
        baseCalories = 0;
      }

      const proteinGrams = Math.round((entryInput.proteinGrams ?? 0) * 10) / 10;
      const carbsGrams = Math.round((entryInput.carbsGrams ?? 0) * 10) / 10;
      const fatGrams = Math.round((entryInput.fatGrams ?? 0) * 10) / 10;
      const fiberGrams = Math.round((entryInput.fiberGrams ?? 0) * 10) / 10;

      // Store per-1-serving base macro values to eliminate rounding drift across repeated portion edits
      const baseProteinGrams = Math.round((proteinGrams / quantity) * 100) / 100;
      const baseCarbsGrams = Math.round((carbsGrams / quantity) * 100) / 100;
      const baseFatGrams = Math.round((fatGrams / quantity) * 100) / 100;
      const baseFiberGrams = Math.round((fiberGrams / quantity) * 100) / 100;

      const nowIso = new Date().toISOString();
      const newEntry: JournalEntry = JournalEntrySchema.parse({
        id:
          entryInput.id ||
          `entry-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        mealId: entryInput.mealId,
        title: entryInput.title?.trim() || "Logged Meal",
        category: entryInput.category,
        calories: Math.max(0, totalCalories || 0),
        baseCalories: Math.max(0, baseCalories || 0),
        baseProteinGrams,
        baseCarbsGrams,
        baseFatGrams,
        baseFiberGrams,
        quantity,
        proteinGrams,
        carbsGrams,
        fatGrams,
        fiberGrams,
        estimatedCostIdr: entryInput.estimatedCostIdr ?? 0,
        loggedAt: nowIso,
        updatedAt: nowIso,
      });

      if (aborted) return newEntry;

      try {
        await journalRepository.upsertEntry(targetDate, newEntry, dayJournal.targetCalories);
      } catch (err) {
        if (revision === accountRevision()) {
          set({ storageError: normalizeJournalStorageError(err) });
        }
        throw err;
      }

      if (revision !== accountRevision()) return newEntry;

      set((state) => {
        const baseDay = state.journals[targetDate] ?? dayJournal;
        const filteredExisting = baseDay.entries.filter((e) => e.id !== newEntry.id);
        const updatedDay: DailyJournal = {
          ...baseDay,
          entries: [...filteredExisting, newEntry],
        };
        return {
          journals: {
            ...state.journals,
            [targetDate]: updatedDay,
          },
          loadedDates: {
            ...state.loadedDates,
            [targetDate]: true,
          },
          recentConsumedHistory: mergeRecentHistoryRecords(
            state.recentConsumedHistory,
            [{ ...newEntry, dateKey: targetDate }]
          ),
          storageError: null,
        };
      });

      await refreshRecentHistoryFromRepo(revision, { expectIds: [newEntry.id] });
      if (revision !== accountRevision()) return newEntry;

      await syncJournal({
        path: "/meals",
        method: "POST",
        body: buildSyncBody(newEntry, targetDate),
      });

      return newEntry;
    },

    removeEntry: async (entryId: string, date?: string) => {
      bumpJournalMutationEpoch();
      const revision = accountRevision();
      const targetDate = date || get().activeDate;
      const { day: dayJournal, existedOnDisk, aborted } = await resolveDayForMutation(
        targetDate,
        revision
      );

      if (aborted) return false;
      if (!existedOnDisk) {
        set((state) => ({
          loadedDates: state.loadedDates[targetDate]
            ? state.loadedDates
            : { ...state.loadedDates, [targetDate]: true },
        }));
        return false;
      }

      const targetEntry = dayJournal.entries.find((e) => e.id === entryId);
      if (!targetEntry) {
        set((state) => ({
          journals: state.journals[targetDate]
            ? state.journals
            : { ...state.journals, [targetDate]: dayJournal },
          loadedDates: { ...state.loadedDates, [targetDate]: true },
        }));
        return false;
      }

      try {
        await journalRepository.deleteEntry(targetDate, entryId);
      } catch (err) {
        if (revision === accountRevision()) {
          set({ storageError: normalizeJournalStorageError(err) });
        }
        throw err;
      }

      if (revision !== accountRevision()) return true;

      set((state) => {
        const baseDay = state.journals[targetDate] ?? dayJournal;
        const filteredEntries = baseDay.entries.filter((e) => e.id !== entryId);
        const updatedDay: DailyJournal = {
          ...baseDay,
          entries: filteredEntries,
        };
        return {
          journals: {
            ...state.journals,
            [targetDate]: updatedDay,
          },
          loadedDates: {
            ...state.loadedDates,
            [targetDate]: true,
          },
          recentConsumedHistory: state.recentConsumedHistory.filter((r) => r.id !== entryId),
          lastUndoAction: {
            id: `undo-${Date.now()}`,
            kind: "remove_entry",
            date: targetDate,
            entries: [targetEntry],
            label: targetEntry.title,
            createdAt: Date.now(),
          },
          storageError: null,
        };
      });

      await refreshRecentHistoryFromRepo(revision, { removedIds: [entryId] });
      if (revision !== accountRevision()) return true;

      await syncJournal({
        path: `/meals/${encodeURIComponent(entryId)}`,
        method: "DELETE",
        body: { dateKey: targetDate },
      });

      return true;
    },

    updateEntry: async (entryId: string, updates: UpdateJournalEntryInput, date?: string) => {
      bumpJournalMutationEpoch();
      const revision = accountRevision();
      const targetDate = date || get().activeDate;
      const { day: dayJournal, existedOnDisk, aborted } = await resolveDayForMutation(
        targetDate,
        revision
      );

      if (aborted) return false;
      if (!existedOnDisk) {
        set((state) => ({
          loadedDates: state.loadedDates[targetDate]
            ? state.loadedDates
            : { ...state.loadedDates, [targetDate]: true },
        }));
        return false;
      }

      const entryIndex = dayJournal.entries.findIndex((e) => e.id === entryId);
      if (entryIndex === -1) {
        set((state) => ({
          journals: state.journals[targetDate]
            ? state.journals
            : { ...state.journals, [targetDate]: dayJournal },
          loadedDates: { ...state.loadedDates, [targetDate]: true },
        }));
        return false;
      }

      const currentEntry = dayJournal.entries[entryIndex];
      const quantityChanged =
        updates.quantity !== undefined && updates.quantity !== currentEntry.quantity;
      const newQuantity = updates.quantity ?? currentEntry.quantity;

      if (!Number.isFinite(newQuantity) || newQuantity <= 0) {
        throw new Error("Quantity must be greater than 0.");
      }

      const resolvedBaseCalories =
        updates.baseCalories !== undefined
          ? updates.baseCalories
          : currentEntry.baseCalories !== undefined
          ? currentEntry.baseCalories
          : currentEntry.calories / currentEntry.quantity;

      const resolvedBaseProtein =
        currentEntry.baseProteinGrams !== undefined
          ? currentEntry.baseProteinGrams
          : currentEntry.proteinGrams / currentEntry.quantity;
      const resolvedBaseCarbs =
        currentEntry.baseCarbsGrams !== undefined
          ? currentEntry.baseCarbsGrams
          : currentEntry.carbsGrams / currentEntry.quantity;
      const resolvedBaseFat =
        currentEntry.baseFatGrams !== undefined
          ? currentEntry.baseFatGrams
          : currentEntry.fatGrams / currentEntry.quantity;
      const resolvedBaseFiber =
        currentEntry.baseFiberGrams !== undefined
          ? currentEntry.baseFiberGrams
          : currentEntry.fiberGrams / currentEntry.quantity;

      let newTotalCalories = currentEntry.calories;
      let nextProtein = currentEntry.proteinGrams;
      let nextCarbs = currentEntry.carbsGrams;
      let nextFat = currentEntry.fatGrams;
      let nextFiber = currentEntry.fiberGrams;

      if (updates.calories !== undefined) {
        newTotalCalories = Math.max(0, Math.round(updates.calories));
      } else if (quantityChanged || updates.baseCalories !== undefined) {
        const scaled = calculateNutrientsForServing(
          {
            calories: resolvedBaseCalories,
            proteinGrams: resolvedBaseProtein,
            carbsGrams: resolvedBaseCarbs,
            fatGrams: resolvedBaseFat,
            fiberGrams: resolvedBaseFiber,
          },
          newQuantity
        );
        newTotalCalories = scaled.calories;
        nextProtein = scaled.proteinGrams;
        nextCarbs = scaled.carbsGrams;
        nextFat = scaled.fatGrams;
        nextFiber = scaled.fiberGrams ?? 0;
      }

      if (updates.proteinGrams !== undefined) {
        nextProtein = Math.round(updates.proteinGrams * 10) / 10;
      }
      if (updates.carbsGrams !== undefined) {
        nextCarbs = Math.round(updates.carbsGrams * 10) / 10;
      }
      if (updates.fatGrams !== undefined) {
        nextFat = Math.round(updates.fatGrams * 10) / 10;
      }
      if (updates.fiberGrams !== undefined) {
        nextFiber = Math.round(updates.fiberGrams * 10) / 10;
      }

      const nowIso = new Date().toISOString();
      const scaledCostIdr =
        quantityChanged && currentEntry.estimatedCostIdr && currentEntry.quantity > 0
          ? Math.max(
              0,
              Math.round((currentEntry.estimatedCostIdr / currentEntry.quantity) * newQuantity)
            )
          : currentEntry.estimatedCostIdr;

      const updatedEntry: JournalEntry = {
        ...currentEntry,
        title:
          updates.title !== undefined && updates.title.trim()
            ? updates.title.trim()
            : currentEntry.title,
        category: updates.category !== undefined ? updates.category : currentEntry.category,
        quantity: newQuantity,
        baseCalories: resolvedBaseCalories,
        baseProteinGrams:
          updates.proteinGrams !== undefined
            ? Math.round((nextProtein / newQuantity) * 100) / 100
            : resolvedBaseProtein,
        baseCarbsGrams:
          updates.carbsGrams !== undefined
            ? Math.round((nextCarbs / newQuantity) * 100) / 100
            : resolvedBaseCarbs,
        baseFatGrams:
          updates.fatGrams !== undefined
            ? Math.round((nextFat / newQuantity) * 100) / 100
            : resolvedBaseFat,
        baseFiberGrams:
          updates.fiberGrams !== undefined
            ? Math.round((nextFiber / newQuantity) * 100) / 100
            : resolvedBaseFiber,
        calories: Math.max(0, newTotalCalories),
        proteinGrams: nextProtein,
        carbsGrams: nextCarbs,
        fatGrams: nextFat,
        fiberGrams: nextFiber,
        estimatedCostIdr: scaledCostIdr,
        updatedAt: nowIso,
      };

      try {
        await journalRepository.upsertEntry(targetDate, updatedEntry, dayJournal.targetCalories);
      } catch (err) {
        if (revision === accountRevision()) {
          set({ storageError: normalizeJournalStorageError(err) });
        }
        throw err;
      }

      if (revision !== accountRevision()) return true;

      set((state) => {
        const baseDay = state.journals[targetDate] ?? dayJournal;
        const idx = baseDay.entries.findIndex((e) => e.id === entryId);
        const newEntries = [...baseDay.entries];
        if (idx >= 0) {
          newEntries[idx] = updatedEntry;
        } else {
          newEntries.push(updatedEntry);
        }
        const updatedDay: DailyJournal = {
          ...baseDay,
          entries: newEntries,
        };
        return {
          journals: {
            ...state.journals,
            [targetDate]: updatedDay,
          },
          loadedDates: {
            ...state.loadedDates,
            [targetDate]: true,
          },
          recentConsumedHistory: mergeRecentHistoryRecords(
            state.recentConsumedHistory,
            [{ ...updatedEntry, dateKey: targetDate }]
          ),
          storageError: null,
        };
      });

      await refreshRecentHistoryFromRepo(revision, { expectIds: [updatedEntry.id] });
      if (revision === accountRevision()) {
        await syncJournal({
          path: "/meals",
          method: "POST",
          body: buildSyncBody(updatedEntry, targetDate),
        });
      }
      return true;
    },

    clearDay: async (date?: string) => {
      bumpJournalMutationEpoch();
      const revision = accountRevision();
      const targetDate = date || get().activeDate;
      const { day: dayJournal, existedOnDisk, aborted } = await resolveDayForMutation(
        targetDate,
        revision
      );

      if (aborted || !existedOnDisk) return;

      const previousEntries = [...dayJournal.entries];

      try {
        await journalRepository.clearDay(targetDate, dayJournal.targetCalories);
      } catch (err) {
        if (revision === accountRevision()) {
          set({ storageError: normalizeJournalStorageError(err) });
        }
        throw err;
      }

      if (revision !== accountRevision()) return;

      set((state) => {
        const baseDay = state.journals[targetDate] ?? dayJournal;
        const clearedDay: DailyJournal = {
          ...baseDay,
          entries: [],
        };
        return {
          journals: {
            ...state.journals,
            [targetDate]: clearedDay,
          },
          loadedDates: {
            ...state.loadedDates,
            [targetDate]: true,
          },
          recentConsumedHistory: state.recentConsumedHistory.filter(
            (r) => r.dateKey !== targetDate
          ),
          lastUndoAction:
            previousEntries.length > 0
              ? {
                  id: `undo-clear-${Date.now()}`,
                  kind: "clear_day",
                  date: targetDate,
                  entries: previousEntries,
                  label: `${previousEntries.length} menu pada ${targetDate}`,
                  createdAt: Date.now(),
                }
              : state.lastUndoAction,
          storageError: null,
        };
      });

      await refreshRecentHistoryFromRepo(revision, { clearedDate: targetDate });
      if (revision === accountRevision()) {
        await syncJournal({
          path: "/meals/reset",
          method: "POST",
          body: { dateKey: targetDate },
        });
      }
    },

    undoLastAction: async () => {
      bumpJournalMutationEpoch();
      const revision = accountRevision();
      const undo = get().lastUndoAction;
      if (!undo || undo.entries.length === 0) return false;

      const targetDate = undo.date;
      const { day: dayJournal, aborted } = await resolveDayForMutation(targetDate, revision);
      if (aborted) return false;

      const nowIso = new Date().toISOString();
      const restoredEntries = undo.entries.map((entry) => ({
        ...entry,
        updatedAt: nowIso,
      }));

      const restoredIds = new Set(restoredEntries.map((e) => e.id));
      const mergedEntries = [
        ...dayJournal.entries.filter((e) => !restoredIds.has(e.id)),
        ...restoredEntries,
      ];

      const updatedDay: DailyJournal = {
        ...dayJournal,
        entries: mergedEntries,
      };

      try {
        await journalRepository.saveDailyJournal(updatedDay);
      } catch (err) {
        if (revision === accountRevision()) {
          set({ storageError: normalizeJournalStorageError(err) });
        }
        throw err;
      }

      if (revision !== accountRevision()) return true;

      set((state) => ({
        journals: {
          ...state.journals,
          [targetDate]: updatedDay,
        },
        loadedDates: {
          ...state.loadedDates,
          [targetDate]: true,
        },
        recentConsumedHistory: mergeRecentHistoryRecords(
          state.recentConsumedHistory,
          restoredEntries.map((entry) => ({ ...entry, dateKey: targetDate }))
        ),
        lastUndoAction: null,
        storageError: null,
      }));

      await refreshRecentHistoryFromRepo(revision, {
        expectIds: restoredEntries.map((e) => e.id),
      });

      if (revision === accountRevision()) {
        for (const restored of restoredEntries) {
          if (revision !== accountRevision()) break;
          await syncJournal({
            path: "/meals",
            method: "POST",
            body: buildSyncBody(restored, targetDate),
          });
        }
      }

      return true;
    },

    dismissUndo: () => {
      set({ lastUndoAction: null });
    },

    setTargetCalories: async (target: number, date?: string) => {
      bumpJournalMutationEpoch();
      const revision = accountRevision();
      const targetDate = date || get().activeDate;
      const clampedTarget = Math.max(0, target);
      const { day: dayJournal, aborted } = await resolveDayForMutation(
        targetDate,
        revision,
        clampedTarget
      );
      if (aborted) return;

      const updatedDay: DailyJournal = {
        ...dayJournal,
        targetCalories: clampedTarget,
      };

      try {
        await journalRepository.setDailyTarget(targetDate, clampedTarget);
      } catch (err) {
        if (revision === accountRevision()) {
          set({ storageError: normalizeJournalStorageError(err) });
        }
        throw err;
      }

      if (revision !== accountRevision()) return;

      set((state) => {
        const baseDay = state.journals[targetDate] ?? updatedDay;
        return {
          journals: {
            ...state.journals,
            [targetDate]: {
              ...baseDay,
              targetCalories: clampedTarget,
            },
          },
          loadedDates: {
            ...state.loadedDates,
            [targetDate]: true,
          },
          storageError: null,
        };
      });
    },

    syncTargetFromProfile: async (date?: string) => {
      const profileTarget = resolveDefaultTarget();
      await get().setTargetCalories(profileTarget, date);
    },

    getJournal: (date?: string): DailyJournal => {
      const targetDate = date || get().activeDate;
      const journal = get().journals[targetDate];
      if (journal) return journal;

      return {
        date: targetDate,
        targetCalories: resolveDefaultTarget(),
        entries: FALLBACK_EMPTY_ENTRIES,
      };
    },

    getTodayJournal: (): DailyJournal => {
      return get().getJournal(getTodayDateKey());
    },

    getRecentLoggedMeals: (limit = 6): JournalEntry[] => {
      const state = get();
      const byId = new Map<string, JournalEntry>();

      const candidates: JournalEntry[] = [
        ...state.recentConsumedHistory,
        ...Object.values(state.journals).flatMap((d) => d.entries),
      ];

      for (const entry of candidates) {
        const existing = byId.get(entry.id);
        if (!existing) {
          byId.set(entry.id, entry);
        } else {
          const existingTs = Date.parse(existing.updatedAt || existing.loggedAt) || 0;
          const candidateTs = Date.parse(entry.updatedAt || entry.loggedAt) || 0;
          if (candidateTs >= existingTs) {
            byId.set(entry.id, entry);
          }
        }
      }

      const allEntries = Array.from(byId.values());
      allEntries.sort((a, b) => {
        const ta = Date.parse(a.loggedAt) || 0;
        const tb = Date.parse(b.loggedAt) || 0;
        return tb - ta;
      });

      const seenTitles = new Set<string>();
      const uniqueRecent: JournalEntry[] = [];
      for (const entry of allEntries) {
        const key = `${entry.title.trim().toLowerCase()}::${entry.category}`;
        if (!seenTitles.has(key)) {
          seenTitles.add(key);
          uniqueRecent.push(entry);
          if (uniqueRecent.length >= limit) break;
        }
      }
      return uniqueRecent;
    },

    getAggregates: (date?: string): JournalAggregates => {
      const journal = get().getJournal(date);
      return computeJournalAggregates(journal, resolveDefaultTarget());
    },
  };
});
