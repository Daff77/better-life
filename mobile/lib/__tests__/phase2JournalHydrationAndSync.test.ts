import { test, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import {
  formatLocalDateKey,
  shiftCalendarDateKey,
} from "@better-life/shared";
import type { DailyJournal, JournalEntry } from "../schemas";

function clearModuleCacheMatching(substrings: string[]): void {
  for (const key of Object.keys(require.cache)) {
    if (substrings.some((sub) => key.includes(sub))) {
      delete require.cache[key];
    }
  }
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeEntry(
  id: string,
  title: string,
  dateKey: string,
  options?: Partial<JournalEntry>
): JournalEntry {
  const hour = options?.category === "Breakfast" ? 7 : options?.category === "Dinner" ? 19 : 12;
  const iso =
    options?.loggedAt ??
    new Date(`${dateKey}T${String(hour).padStart(2, "0")}:00:00.000Z`).toISOString();
  const calories = options?.calories ?? 400;
  return {
    id,
    mealId: options?.mealId ?? `meal-${id}`,
    title,
    category: options?.category ?? "Lunch",
    calories,
    baseCalories: options?.baseCalories ?? calories,
    baseProteinGrams: options?.baseProteinGrams ?? 25,
    baseCarbsGrams: options?.baseCarbsGrams ?? 45,
    baseFatGrams: options?.baseFatGrams ?? 12,
    baseFiberGrams: options?.baseFiberGrams ?? 5,
    quantity: options?.quantity ?? 1,
    proteinGrams: options?.proteinGrams ?? 25,
    carbsGrams: options?.carbsGrams ?? 45,
    fatGrams: options?.fatGrams ?? 12,
    fiberGrams: options?.fiberGrams ?? 5,
    estimatedCostIdr: options?.estimatedCostIdr ?? 18000,
    loggedAt: iso,
    updatedAt: options?.updatedAt ?? iso,
  };
}

interface RepoCallLog {
  hydrateWindow: number;
  getDailyJournal: string[];
  getJournalsInRange: Array<[string, string]>;
  getJournalsByDates: string[][];
  getAllJournals: number;
  getRecentEntries: number;
  saveDailyJournal: string[];
  setDailyTarget: string[];
  upsertEntry: Array<{ dateKey: string; entryId: string }>;
  deleteEntry: Array<{ dateKey: string; entryId: string }>;
  clearDay: string[];
  saveDailyJournalsBatch: string[][];
  clearAllJournals: number;
}

function createFakeJournalRepositoryModule(
  getScopeKey: () => string
) {
  const dataByAccount = new Map<string, Map<string, DailyJournal>>();
  const callLog: RepoCallLog = {
    hydrateWindow: 0,
    getDailyJournal: [],
    getJournalsInRange: [],
    getJournalsByDates: [],
    getAllJournals: 0,
    getRecentEntries: 0,
    saveDailyJournal: [],
    setDailyTarget: [],
    upsertEntry: [],
    deleteEntry: [],
    clearDay: [],
    saveDailyJournalsBatch: [],
    clearAllJournals: 0,
  };

  let injectedReadError: Error | null = null;
  let injectedWriteError: Error | null = null;
  let hydrateHook:
    | ((defaultFn: () => Promise<any>) => Promise<any>)
    | null = null;
  let rangeHook:
    | ((start: string, end: string, defaultFn: () => Promise<Record<string, DailyJournal>>) => Promise<Record<string, DailyJournal>>)
    | null = null;

  function accountBucket(): Map<string, DailyJournal> {
    const scope = getScopeKey();
    let bucket = dataByAccount.get(scope);
    if (!bucket) {
      bucket = new Map();
      dataByAccount.set(scope, bucket);
    }
    return bucket;
  }

  function cloneJournal(day: DailyJournal): DailyJournal {
    return {
      ...day,
      entries: day.entries.map((e) => ({ ...e })),
    };
  }

  function normalizeJournalStorageError(err: unknown) {
    const e = err as any;
    const code = typeof e?.code === "string" ? e.code : "STORAGE_ERROR";
    const retryable = typeof e?.retryable === "boolean" ? e.retryable : true;
    const message =
      err instanceof Error ? err.message : typeof e?.message === "string" ? e.message : String(err);
    return {
      hasError: true,
      retryable,
      code,
      message,
    };
  }

  const journalRepository = {
    async ensureReady(): Promise<void> {
      if (injectedReadError) throw injectedReadError;
    },

    async hydrateWindow(options?: {
      windowDays?: number;
      referenceDate?: string;
      activeDate?: string;
      pendingDateKeys?: string[];
      recentLoggedDaysLimit?: number;
    }) {
      callLog.hydrateWindow++;
      const runDefault = async () => {
        if (injectedReadError) throw injectedReadError;
        const windowDays = options?.windowDays ?? 30;
        const refDate = options?.referenceDate ?? formatLocalDateKey();
        const windowStartDate = shiftCalendarDateKey(refDate, -(windowDays - 1));
        const bucket = accountBucket();

        const selectedDates = new Set<string>();
        const allDates = Array.from(bucket.keys()).sort();

        for (const dk of allDates) {
          if (dk >= windowStartDate && dk <= refDate) {
            selectedDates.add(dk);
          }
        }
        if (options?.activeDate && bucket.has(options.activeDate)) {
          selectedDates.add(options.activeDate);
        }
        for (const pendingDk of options?.pendingDateKeys ?? []) {
          if (bucket.has(pendingDk)) {
            selectedDates.add(pendingDk);
          }
        }
        const recentLimit = options?.recentLoggedDaysLimit ?? 14;
        const loggedDatesDesc = allDates
          .filter((dk) => (bucket.get(dk)?.entries.length ?? 0) > 0)
          .sort((a, b) => b.localeCompare(a))
          .slice(0, recentLimit);
        for (const dk of loggedDatesDesc) {
          selectedDates.add(dk);
        }

        const journals: Record<string, DailyJournal> = {};
        const hydratedDates: string[] = [];
        for (const dk of Array.from(selectedDates).sort()) {
          const day = bucket.get(dk);
          if (day) {
            journals[dk] = cloneJournal(day);
            hydratedDates.push(dk);
          }
        }

        const hasOlderHistory = allDates.some((dk) => dk < windowStartDate);
        return {
          journals,
          hydratedDates,
          windowStartDate,
          windowEndDate: refDate,
          totalDaysInStore: allDates.length,
          hasOlderHistory,
        };
      };

      if (hydrateHook) {
        return hydrateHook(runDefault);
      }
      return runDefault();
    },

    async getDailyJournal(dateKey: string): Promise<DailyJournal | null> {
      callLog.getDailyJournal.push(dateKey);
      if (injectedReadError) throw injectedReadError;
      const found = accountBucket().get(dateKey);
      return found ? cloneJournal(found) : null;
    },

    async getJournalsInRange(
      startDateKey: string,
      endDateKey: string
    ): Promise<Record<string, DailyJournal>> {
      callLog.getJournalsInRange.push([startDateKey, endDateKey]);
      const runDefault = async () => {
        if (injectedReadError) throw injectedReadError;
        const result: Record<string, DailyJournal> = {};
        for (const [dk, day] of accountBucket().entries()) {
          if (dk >= startDateKey && dk <= endDateKey) {
            result[dk] = cloneJournal(day);
          }
        }
        return result;
      };
      if (rangeHook) {
        return rangeHook(startDateKey, endDateKey, runDefault);
      }
      return runDefault();
    },

    async getJournalsByDates(dateKeys: string[]): Promise<Record<string, DailyJournal>> {
      callLog.getJournalsByDates.push([...dateKeys]);
      if (injectedReadError) throw injectedReadError;
      const result: Record<string, DailyJournal> = {};
      const bucket = accountBucket();
      for (const dk of dateKeys) {
        const day = bucket.get(dk);
        if (day) result[dk] = cloneJournal(day);
      }
      return result;
    },

    async getAllJournals(): Promise<Record<string, DailyJournal>> {
      callLog.getAllJournals++;
      if (injectedReadError) throw injectedReadError;
      const result: Record<string, DailyJournal> = {};
      for (const [dk, day] of accountBucket().entries()) {
        result[dk] = cloneJournal(day);
      }
      return result;
    },

    async getRecentEntries(limit = 20) {
      callLog.getRecentEntries++;
      if (injectedReadError) throw injectedReadError;
      const records: Array<JournalEntry & { dateKey: string }> = [];
      for (const [dateKey, day] of accountBucket().entries()) {
        for (const entry of day.entries) {
          records.push({ ...entry, dateKey });
        }
      }
      records.sort((a, b) => (Date.parse(b.loggedAt) || 0) - (Date.parse(a.loggedAt) || 0));
      return records.slice(0, limit);
    },

    async saveDailyJournal(journal: DailyJournal): Promise<void> {
      callLog.saveDailyJournal.push(journal.date);
      if (injectedWriteError) throw injectedWriteError;
      accountBucket().set(journal.date, cloneJournal(journal));
    },

    async setDailyTarget(dateKey: string, targetCalories: number): Promise<void> {
      callLog.setDailyTarget.push(dateKey);
      if (injectedWriteError) throw injectedWriteError;
      const bucket = accountBucket();
      bucket.set(dateKey, {
        date: dateKey,
        entries: bucket.get(dateKey)?.entries ?? [],
        targetCalories,
      });
    },

    async upsertEntry(
      dateKey: string,
      entry: JournalEntry,
      targetCalories: number
    ): Promise<void> {
      callLog.upsertEntry.push({ dateKey, entryId: entry.id });
      if (injectedWriteError) throw injectedWriteError;
      const bucket = accountBucket();
      const existing = bucket.get(dateKey) ?? {
        date: dateKey,
        targetCalories,
        entries: [],
      };
      const filtered = existing.entries.filter((e) => e.id !== entry.id);
      bucket.set(dateKey, {
        ...existing,
        targetCalories: existing.targetCalories ?? targetCalories,
        entries: [...filtered, { ...entry }],
      });
    },

    async deleteEntry(dateKey: string, entryId: string): Promise<boolean> {
      callLog.deleteEntry.push({ dateKey, entryId });
      if (injectedWriteError) throw injectedWriteError;
      const bucket = accountBucket();
      const existing = bucket.get(dateKey);
      if (!existing) return false;
      const nextEntries = existing.entries.filter((e) => e.id !== entryId);
      if (nextEntries.length === existing.entries.length) return false;
      bucket.set(dateKey, {
        ...existing,
        entries: nextEntries,
      });
      return true;
    },

    async clearDay(dateKey: string, targetCalories = 1950): Promise<void> {
      callLog.clearDay.push(dateKey);
      if (injectedWriteError) throw injectedWriteError;
      const bucket = accountBucket();
      const existing = bucket.get(dateKey);
      bucket.set(dateKey, {
        date: dateKey,
        targetCalories: existing?.targetCalories ?? targetCalories,
        entries: [],
      });
    },

    async saveDailyJournalsBatch(journals: DailyJournal[]): Promise<void> {
      callLog.saveDailyJournalsBatch.push(journals.map((j) => j.date));
      if (injectedWriteError) throw injectedWriteError;
      const bucket = accountBucket();
      for (const j of journals) {
        bucket.set(j.date, cloneJournal(j));
      }
    },

    async clearAllJournals(): Promise<void> {
      callLog.clearAllJournals++;
      if (injectedWriteError) throw injectedWriteError;
      accountBucket().clear();
    },

    async getMigrationStatus() {
      return { completed: true };
    },
  };

  return {
    exports: {
      DEFAULT_JOURNAL_HYDRATION_DAYS: 30,
      DEFAULT_ADAPTIVE_RECENT_DAYS: 14,
      normalizeJournalStorageError,
      journalRepository,
    },
    seedDay(scope: string, day: DailyJournal) {
      let bucket = dataByAccount.get(scope);
      if (!bucket) {
        bucket = new Map();
        dataByAccount.set(scope, bucket);
      }
      bucket.set(day.date, cloneJournal(day));
    },
    getBucket(scope: string) {
      return dataByAccount.get(scope);
    },
    resetCallLog() {
      callLog.hydrateWindow = 0;
      callLog.getDailyJournal.length = 0;
      callLog.getJournalsInRange.length = 0;
      callLog.getJournalsByDates.length = 0;
      callLog.getAllJournals = 0;
      callLog.getRecentEntries = 0;
      callLog.saveDailyJournal.length = 0;
      callLog.setDailyTarget.length = 0;
      callLog.upsertEntry.length = 0;
      callLog.deleteEntry.length = 0;
      callLog.clearDay.length = 0;
      callLog.saveDailyJournalsBatch.length = 0;
      callLog.clearAllJournals = 0;
    },
    callLog,
    setErrors(opts: { read?: Error | null; write?: Error | null }) {
      if ("read" in opts) injectedReadError = opts.read ?? null;
      if ("write" in opts) injectedWriteError = opts.write ?? null;
    },
    setHydrateHook(fn: typeof hydrateHook) {
      hydrateHook = fn;
    },
    setRangeHook(fn: typeof rangeHook) {
      rangeHook = fn;
    },
  };
}

test("Phase 2: bounded hydration, on-demand loading, incremental durability, analytics/backup/sync history, error recovery, and revision isolation", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
  };

  const originalWindow = (globalThis as any).window;
  (globalThis as any).window = { localStorage: storage };

  let currentAccountKeyFn = () => "default";
  const fakeRepo = createFakeJournalRepositoryModule(() => currentAccountKeyFn());

  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const originalLoad = loader._load;
  const moduleMock = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: { OS: "web" } };
      if (name === "expo-constants") return { __esModule: true, default: {} };
      if (
        name === "@/lib/journalRepository" ||
        name === "./journalRepository" ||
        name === "../journalRepository" ||
        name.endsWith("/journalRepository") ||
        name.endsWith("\\journalRepository") ||
        name.endsWith("journalRepository.ts")
      ) {
        return fakeRepo.exports;
      }
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  let serverMealsSnapshot: any[] = [];
  let mealsFetchMode: "offline" | "online" = "offline";
  const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init?: RequestInit) => {
    const url = String(urlInput);
    const method = String(init?.method || "GET").toUpperCase();
    if (mealsFetchMode === "online" && url.endsWith("/meals") && method === "GET") {
      return {
        ok: true,
        status: 200,
        json: async () => ({ meals: serverMealsSnapshot }),
      } as Response;
    }
    throw new TypeError("Offline");
  });

  try {
    clearModuleCacheMatching([
      "useJournalStore",
      "journalSync",
      "accountBackup",
      "analyticsApi",
      "backgroundSync",
      "accountLifecycle",
      "accountScope",
      "sessionStorage",
      "journalStorage",
      "useAuthStore",
      "useOnboardingStore",
    ]);

    const { setAccountScope, accountStorageKey } = require("../accountScope");
    currentAccountKeyFn = () => accountStorageKey("repo");

    const { useJournalStore, getTodayDateKey } = require("../../stores/useJournalStore");
    const { useAuthStore } = require("../../stores/useAuthStore");
    const { sessionStorage } = require("../sessionStorage");
    const { analyticsApi } = require("../api/analyticsApi");
    const {
      buildAccountBackupPayload,
      restoreAccountBackupJson,
    } = require("../accountBackup");
    const {
      configureJournalSync,
      pullServerMealsIntoJournal,
      clearJournalSyncQueueForCurrentAccount,
      getPendingJournalSyncDateKeys,
    } = require("../journalSync");
    const { executeClearAllJournals } = require("../journalReset");
    const { flushAllBackgroundSync } = require("../backgroundSync");

    configureJournalSync({
      requestTimeoutMs: 200,
      baseBackoffMs: 5,
      maxBackoffMs: 10,
      maxImmediateRetries: 0,
    });

    const today = getTodayDateKey();
    const email = "phase2@example.com";
    setAccountScope(email);
    const repoScope = accountStorageKey("repo");

    // -----------------------------------------------------------------------
    // 1. Bounded initial hydration across 60 historical days (only recent 30 + pending kept)
    // -----------------------------------------------------------------------
    // Seed 60 calendar days: day -59 .. day 0 (with meals on days -59..-35 and -10..0,
    // leaving days -34..-11 unlogged, plus an old pending sync entry on day -45)
    for (let offset = 59; offset >= 0; offset--) {
      const dk = shiftCalendarDateKey(today, -offset);
      const isLoggedDay = offset >= 35 || offset <= 10;
      fakeRepo.seedDay(repoScope, {
        date: dk,
        targetCalories: 2000,
        entries: isLoggedDay
          ? [
              makeEntry(`m-${offset}`, `Menu Hari -${offset}`, dk, {
                calories: 450,
                estimatedCostIdr: 20000,
              }),
            ]
          : [],
      });
    }

    // Queue a pending sync op on day -45 so initialize() pins it via getPendingJournalSyncDateKeys()
    const pendingOldDate = shiftCalendarDateKey(today, -45);
    values.set(
      accountStorageKey("journal_sync_queue_v2"),
      JSON.stringify([
        {
          opId: "pending-op-old",
          kind: "upsert",
          dateKey: pendingOldDate,
          entryId: "m-45",
          path: "/meals",
          method: "POST",
          body: { id: "m-45", dateKey: pendingOldDate },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          attempts: 0,
          nextRetryAt: 0,
          status: "pending",
          permanentFailure: false,
        },
      ])
    );

    const pendingKeys = await getPendingJournalSyncDateKeys();
    assert.deepEqual(pendingKeys, [pendingOldDate]);

    await useJournalStore.getState().initialize();
    const stateAfterInit = useJournalStore.getState();

    assert.equal(stateAfterInit.isHydrated, true);
    assert.equal(stateAfterInit.hasOlderHistory, true);
    assert.equal(stateAfterInit.storageError, null);
    assert.ok(stateAfterInit.journals[today], "Today must be hydrated");
    assert.ok(
      stateAfterInit.journals[pendingOldDate],
      "Pending sync date older than 30d must be pinned in initial hydration"
    );
    // Days -59..-48 are >30d old, outside 14 most recent logged days, and not pending -> NOT in memory
    const veryOldDate = shiftCalendarDateKey(today, -55);
    assert.equal(
      stateAfterInit.journals[veryOldDate],
      undefined,
      "55-day-old day must NOT be eagerly loaded into Zustand memory"
    );
    assert.ok(
      Object.keys(stateAfterInit.journals).length < 60,
      `Expected bounded journals in memory (< 60), got ${Object.keys(stateAfterInit.journals).length}`
    );

    // -----------------------------------------------------------------------
    // 2. On-demand loading (setActiveDate / loadJournalDate / loadJournalRange)
    //    + incremental mutations on unhydrated historical dates never clobber disk
    // -----------------------------------------------------------------------
    fakeRepo.resetCallLog();

    useJournalStore.getState().setActiveDate(veryOldDate);
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(
      useJournalStore.getState().journals[veryOldDate],
      "setActiveDate on unhydrated historical date must load it on demand"
    );
    assert.equal(useJournalStore.getState().loadedDates[veryOldDate], true);

    // Empty unhydrated historical date (not on disk): queried once, marked loadedDates, never written empty
    const emptyHistoricalDate = shiftCalendarDateKey(today, -120);
    await useJournalStore.getState().loadJournalDate(emptyHistoricalDate);
    assert.equal(useJournalStore.getState().loadedDates[emptyHistoricalDate], true);
    assert.equal(useJournalStore.getState().journals[emptyHistoricalDate], undefined);
    const readsAfterFirstEmpty = fakeRepo.callLog.getDailyJournal.length;
    useJournalStore.getState().setActiveDate(emptyHistoricalDate);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(
      fakeRepo.callLog.getDailyJournal.length,
      readsAfterFirstEmpty,
      "Revisiting empty historical date marked in loadedDates must not re-query DB"
    );
    assert.equal(fakeRepo.callLog.saveDailyJournal.length, 0);

    // Mutate an unhydrated date (-52) WITHOUT loading it into store first -> must read disk first & write incrementally!
    const unhydratedAddDate = shiftCalendarDateKey(today, -52);
    assert.equal(useJournalStore.getState().journals[unhydratedAddDate], undefined);
    fakeRepo.resetCallLog();

    const addedOld = await useJournalStore.getState().addEntry(
      {
        id: "new-on-52",
        title: "Sup Jagung Tambahan",
        category: "Dinner",
        calories: 280,
        proteinGrams: 12,
      },
      unhydratedAddDate
    );
    assert.ok(fakeRepo.callLog.getDailyJournal.includes(unhydratedAddDate));
    assert.deepEqual(fakeRepo.callLog.upsertEntry, [
      { dateKey: unhydratedAddDate, entryId: addedOld.id },
    ]);
    assert.equal(fakeRepo.callLog.saveDailyJournal.length, 0);
    assert.equal(fakeRepo.callLog.saveDailyJournalsBatch.length, 0);
    assert.equal(
      fakeRepo.getBucket(repoScope)?.get(unhydratedAddDate)?.entries.length,
      2,
      "Pre-existing entry on unhydrated date -52 must be preserved alongside added entry"
    );

    // Update entry on another unhydrated date (-53)
    const unhydratedUpdateDate = shiftCalendarDateKey(today, -53);
    assert.equal(useJournalStore.getState().journals[unhydratedUpdateDate], undefined);
    fakeRepo.resetCallLog();
    const updatedOk = await useJournalStore
      .getState()
      .updateEntry("m-53", { quantity: 2 }, unhydratedUpdateDate);
    assert.equal(updatedOk, true);
    assert.ok(fakeRepo.callLog.getDailyJournal.includes(unhydratedUpdateDate));
    assert.deepEqual(fakeRepo.callLog.upsertEntry, [
      { dateKey: unhydratedUpdateDate, entryId: "m-53" },
    ]);
    assert.equal(fakeRepo.getBucket(repoScope)?.get(unhydratedUpdateDate)?.entries[0].calories, 900);

    // Remove entry + undo on another unhydrated date (-54)
    const unhydratedRemoveDate = shiftCalendarDateKey(today, -54);
    assert.equal(useJournalStore.getState().journals[unhydratedRemoveDate], undefined);
    fakeRepo.resetCallLog();
    const removedOk = await useJournalStore.getState().removeEntry("m-54", unhydratedRemoveDate);
    assert.equal(removedOk, true);
    assert.ok(fakeRepo.callLog.getDailyJournal.includes(unhydratedRemoveDate));
    assert.deepEqual(fakeRepo.callLog.deleteEntry, [
      { dateKey: unhydratedRemoveDate, entryId: "m-54" },
    ]);
    assert.equal(fakeRepo.getBucket(repoScope)?.get(unhydratedRemoveDate)?.entries.length, 0);
    await useJournalStore.getState().undoLastAction();
    assert.deepEqual(fakeRepo.callLog.saveDailyJournal, [unhydratedRemoveDate]);
    assert.equal(fakeRepo.getBucket(repoScope)?.get(unhydratedRemoveDate)?.entries.length, 1);

    // clearDay on unhydrated date (-56)
    const unhydratedClearDate = shiftCalendarDateKey(today, -56);
    assert.equal(useJournalStore.getState().journals[unhydratedClearDate], undefined);
    fakeRepo.resetCallLog();
    await useJournalStore.getState().clearDay(unhydratedClearDate);
    assert.ok(fakeRepo.callLog.getDailyJournal.includes(unhydratedClearDate));
    assert.deepEqual(fakeRepo.callLog.clearDay, [unhydratedClearDate]);
    assert.equal(fakeRepo.getBucket(repoScope)?.get(unhydratedClearDate)?.entries.length, 0);
    await useJournalStore.getState().undoLastAction();
    assert.equal(fakeRepo.getBucket(repoScope)?.get(unhydratedClearDate)?.entries.length, 1);

    // setTargetCalories on unhydrated date (-57) preserves entries
    const unhydratedTargetDate = shiftCalendarDateKey(today, -57);
    assert.equal(useJournalStore.getState().journals[unhydratedTargetDate], undefined);
    fakeRepo.resetCallLog();
    await useJournalStore.getState().setTargetCalories(2450, unhydratedTargetDate);
    assert.ok(fakeRepo.callLog.getDailyJournal.includes(unhydratedTargetDate));
    assert.deepEqual(fakeRepo.callLog.setDailyTarget, [unhydratedTargetDate]);
    assert.equal(fakeRepo.getBucket(repoScope)?.get(unhydratedTargetDate)?.targetCalories, 2450);
    assert.equal(fakeRepo.getBucket(repoScope)?.get(unhydratedTargetDate)?.entries.length, 1);

    // Deduplicated loadJournalRange
    fakeRepo.resetCallLog();
    const rStart = shiftCalendarDateKey(today, -59);
    const rEnd = shiftCalendarDateKey(today, -58);
    const [r1, r2] = await Promise.all([
      useJournalStore.getState().loadJournalRange(rStart, rEnd),
      useJournalStore.getState().loadJournalRange(rStart, rEnd),
    ]);
    assert.equal(fakeRepo.callLog.getJournalsInRange.length, 1, "Concurrent range loads must deduplicate");
    assert.ok(r1[rStart] && r2[rEnd]);

    // -----------------------------------------------------------------------
    // 3. getRecentLoggedMeals returns >30d meals via recentConsumedHistory
    // -----------------------------------------------------------------------
    const isolatedEmail = "old-only@example.com";
    setAccountScope(isolatedEmail);
    const isolatedScope = accountStorageKey("repo");
    // Seed 14 recent days (-1..-14) with the same meal title/category so recentLoggedDaysLimit=14
    // fills with -1..-14, leaving >30d days (-40 and -42) unhydrated in journals while present in recentConsumedHistory
    for (let offset = 1; offset <= 14; offset++) {
      const recentDk = shiftCalendarDateKey(today, -offset);
      fakeRepo.seedDay(isolatedScope, {
        date: recentDk,
        targetCalories: 2000,
        entries: [makeEntry(`rutin-${offset}`, "Menu Rutin", recentDk, { calories: 380 })],
      });
    }
    const oldMealDate1 = shiftCalendarDateKey(today, -40);
    const oldMealDate2 = shiftCalendarDateKey(today, -42);
    fakeRepo.seedDay(isolatedScope, {
      date: oldMealDate1,
      targetCalories: 2000,
      entries: [makeEntry("old-1", "Gado-Gado Spesial", oldMealDate1, { calories: 480 })],
    });
    fakeRepo.seedDay(isolatedScope, {
      date: oldMealDate2,
      targetCalories: 2000,
      entries: [makeEntry("old-2", "Pepes Ikan Mas", oldMealDate2, { calories: 360 })],
    });

    await useJournalStore.getState().initialize();
    assert.equal(useJournalStore.getState().journals[oldMealDate1], undefined);
    assert.equal(useJournalStore.getState().journals[oldMealDate2], undefined);
    const recentOlder = useJournalStore.getState().getRecentLoggedMeals(6);
    assert.deepEqual(
      recentOlder.map((e: JournalEntry) => e.title),
      ["Menu Rutin", "Gado-Gado Spesial", "Pepes Ikan Mas"],
      "getRecentLoggedMeals must surface meals >30 days old from recentConsumedHistory and deduplicate"
    );

    // -----------------------------------------------------------------------
    // 4. Analytics (30d & custom >30d), CSV/JSON export, and Backup/Restore
    //    preserve full historical visibility outside bounded store window
    // -----------------------------------------------------------------------
    setAccountScope(email);
    await clearJournalSyncQueueForCurrentAccount();
    await useJournalStore.getState().initialize();
    // Day -55 was loaded above; re-initialize guarantees bounded window (-34..0 only for logged days: -10..0 + -45..-35)
    assert.equal(useJournalStore.getState().journals[shiftCalendarDateKey(today, -59)], undefined);

    const report30d = await analyticsApi.computeLocalAnalytics("30d", undefined, undefined, today);
    assert.equal(report30d.dailyTrends.length, 30);
    assert.equal(report30d.consistency.loggedDaysCount, 11); // offsets 0..10

    const customStart60 = shiftCalendarDateKey(today, -59);
    const report60d = await analyticsApi.computeLocalAnalytics("custom", customStart60, today, today);
    assert.equal(report60d.dailyTrends.length, 60);
    // Days -59..-35 (25 days) + -10..0 (11 days) = 36 logged days
    assert.equal(report60d.consistency.loggedDaysCount, 36);
    assert.equal(report60d.consistency.longestStreakDays, 25);

    const csvExport = await analyticsApi.exportNutritionData("csv");
    assert.ok(String(csvExport).includes("Menu Hari -59"));

    // Account backup export & idempotent restore on >30d historical dates
    await sessionStorage.saveSession({
      user: { id: "u-p2", name: "Phase Two", email },
      isAuthenticated: true,
      onboardingCompleted: true,
      token: "tok-p2",
    });
    useAuthStore.setState({
      user: { id: "u-p2", name: "Phase Two", email, isAuthenticated: true },
      isAuthenticated: true,
      onboardingCompleted: true,
      isLoading: false,
    });

    const backupPayload = await buildAccountBackupPayload();
    assert.ok(
      backupPayload.meals.some((m: any) => m.dateKey === shiftCalendarDateKey(today, -59)),
      "Account backup must include meals older than the 30-day store window"
    );

    // Re-restoring the same backup must check SQLite via getJournalsByDates and skip all duplicates
    fakeRepo.resetCallLog();
    const repeatRestore = await restoreAccountBackupJson(JSON.stringify(backupPayload));
    assert.equal(repeatRestore.addedMeals, 0);
    assert.equal(repeatRestore.skippedDuplicateMeals, backupPayload.meals.length);
    assert.ok(fakeRepo.callLog.getJournalsByDates.length >= 1);

    // Small single-date restore on an unhydrated old date (-58): persists via batch and becomes visible immediately
    const restoreOldDate = shiftCalendarDateKey(today, -58);
    const singleRestorePayload = {
      ...backupPayload,
      meals: [
        {
          id: "restored-single-58",
          type: "Lunch",
          name: "Rendang Sapi",
          calories: 560,
          proteinGrams: 35,
          carbsGrams: 22,
          fatGrams: 34,
          fiberGrams: 2,
          estimatedCostIdr: 30000,
          quantity: 1,
          dateKey: restoreOldDate,
          loggedAt: new Date(`${restoreOldDate}T12:00:00.000Z`).toISOString(),
          updatedAt: new Date(`${restoreOldDate}T12:00:00.000Z`).toISOString(),
        },
      ],
    };
    const singleRestoreRes = await restoreAccountBackupJson(JSON.stringify(singleRestorePayload));
    assert.equal(singleRestoreRes.addedMeals, 1);
    assert.ok(
      useJournalStore.getState().journals[restoreOldDate]?.entries.some((e: JournalEntry) => e.id === "restored-single-58"),
      "Small restore (<=14 touched dates) must populate restored date in store immediately"
    );

    // Multi-year restore (>14 older touched dates) keeps Zustand memory bounded while persisting all to repo
    const multiYearMeals = Array.from({ length: 20 }, (_, i) => {
      const dk = shiftCalendarDateKey(today, -(200 + i));
      return {
        id: `multi-year-${i}`,
        type: "Lunch",
        name: `Historic Meal ${i}`,
        calories: 400,
        proteinGrams: 20,
        carbsGrams: 40,
        fatGrams: 12,
        fiberGrams: 4,
        estimatedCostIdr: 15000,
        quantity: 1,
        dateKey: dk,
        loggedAt: new Date(`${dk}T12:00:00.000Z`).toISOString(),
        updatedAt: new Date(`${dk}T12:00:00.000Z`).toISOString(),
      };
    });
    const multiYearRes = await restoreAccountBackupJson(
      JSON.stringify({ ...backupPayload, meals: multiYearMeals })
    );
    assert.equal(multiYearRes.addedMeals, 20);
    const farOldDk = shiftCalendarDateKey(today, -210);
    assert.equal(
      useJournalStore.getState().journals[farOldDk],
      undefined,
      "Large multi-year restore (>14 dates) must not bloat Zustand journals in memory"
    );
    assert.equal(fakeRepo.getBucket(repoScope)?.get(farOldDk)?.entries[0]?.id, "multi-year-10");

    // -----------------------------------------------------------------------
    // 5. pullServerMealsIntoJournal preserves LWW & pruning across older unhydrated dates,
    //    writes ONLY changed dates, and keeps Zustand memory bounded
    // -----------------------------------------------------------------------
    // Clear backup restore key so pullServerMealsIntoJournal runs cleanly
    values.delete(accountStorageKey("account_backup_restore_v1"));
    await useJournalStore.getState().initialize();

    const oldLwwServerWinsDate = shiftCalendarDateKey(today, -50);
    const oldLwwLocalWinsDate = shiftCalendarDateKey(today, -51);
    const oldPrunedDate = shiftCalendarDateKey(today, -59);
    const oldNewFromServerDate = shiftCalendarDateKey(today, -90);

    // Ensure local -51 has a newer updatedAt than server
    const newerLocalTs = new Date(Date.now() + 120_000).toISOString();
    const olderServerTs = new Date(Date.now() - 120_000).toISOString();
    const newerServerTs = new Date(Date.now() + 240_000).toISOString();
    fakeRepo.seedDay(repoScope, {
      date: oldLwwLocalWinsDate,
      targetCalories: 2000,
      entries: [
        makeEntry("m-51", "Local Newer -51", oldLwwLocalWinsDate, {
          calories: 499,
          updatedAt: newerLocalTs,
        }),
      ],
    });
    fakeRepo.seedDay(repoScope, {
      date: oldLwwServerWinsDate,
      targetCalories: 2000,
      entries: [
        makeEntry("m-50", "Local Older -50", oldLwwServerWinsDate, {
          calories: 410,
          updatedAt: olderServerTs,
        }),
      ],
    });

    // Build authoritative server snapshot: keep all meals EXCEPT m-59 (pruned on server),
    // update m-50 with newer timestamp, send older m-51 (should lose to local LWW), add new m-90
    const allRepoNow = await fakeRepo.exports.journalRepository.getAllJournals();
    serverMealsSnapshot = [];
    for (const [dk, day] of Object.entries(allRepoNow)) {
      for (const e of (day as DailyJournal).entries) {
        if (e.id === "m-59") continue; // pruned on another device
        if (e.id === "m-50") {
          serverMealsSnapshot.push({
            id: "m-50",
            name: "Server Newer -50",
            type: "Lunch",
            calories: 620,
            quantity: 1,
            dateKey: oldLwwServerWinsDate,
            loggedAt: e.loggedAt,
            updatedAt: newerServerTs,
          });
          continue;
        }
        if (e.id === "m-51") {
          serverMealsSnapshot.push({
            id: "m-51",
            name: "Server Older -51",
            type: "Lunch",
            calories: 300,
            quantity: 1,
            dateKey: oldLwwLocalWinsDate,
            loggedAt: e.loggedAt,
            updatedAt: olderServerTs,
          });
          continue;
        }
        serverMealsSnapshot.push({
          id: e.id,
          name: e.title,
          type: e.category,
          calories: e.calories,
          quantity: e.quantity,
          dateKey: dk,
          loggedAt: e.loggedAt,
          updatedAt: e.updatedAt,
        });
      }
    }
    serverMealsSnapshot.push({
      id: "m-90-server",
      name: "Remote Device Meal -90",
      type: "Dinner",
      calories: 510,
      quantity: 1,
      dateKey: oldNewFromServerDate,
      loggedAt: new Date(`${oldNewFromServerDate}T19:00:00.000Z`).toISOString(),
      updatedAt: newerServerTs,
    });

    mealsFetchMode = "online";
    fakeRepo.resetCallLog();
    await pullServerMealsIntoJournal();

    assert.equal(fakeRepo.callLog.saveDailyJournalsBatch.length, 1);
    const batchDates = fakeRepo.callLog.saveDailyJournalsBatch[0].sort();
    assert.deepEqual(
      batchDates,
      [oldNewFromServerDate, oldPrunedDate, oldLwwServerWinsDate].sort(),
      "pullServerMealsIntoJournal must persist ONLY actually changed dates"
    );

    assert.equal(
      fakeRepo.getBucket(repoScope)?.get(oldLwwServerWinsDate)?.entries[0]?.title,
      "Server Newer -50"
    );
    assert.equal(
      fakeRepo.getBucket(repoScope)?.get(oldLwwLocalWinsDate)?.entries[0]?.title,
      "Local Newer -51"
    );
    assert.equal(
      fakeRepo.getBucket(repoScope)?.get(oldPrunedDate)?.entries.length,
      0,
      "Deleted server meal on older unhydrated date must be pruned in repository"
    );
    assert.equal(
      fakeRepo.getBucket(repoScope)?.get(oldNewFromServerDate)?.entries[0]?.id,
      "m-90-server"
    );
    assert.equal(
      useJournalStore.getState().journals[oldNewFromServerDate],
      undefined,
      "Older synced dates must stay out of bounded Zustand memory"
    );

    // -----------------------------------------------------------------------
    // 6. executeClearAllJournals clears via journalRepository.clearAllJournals()
    // -----------------------------------------------------------------------
    fakeRepo.resetCallLog();
    await executeClearAllJournals({
      resetServerMeals: async () => {},
      clearLocalSyncQueue: clearJournalSyncQueueForCurrentAccount,
      clearLocalJournals: () => fakeRepo.exports.journalRepository.clearAllJournals(),
      resetStoreState: () => {
        const t = getTodayDateKey();
        useJournalStore.setState({
          journals: {
            [t]: { date: t, targetCalories: 2000, entries: [] },
          },
          activeDate: t,
          lastUndoAction: null,
          recentConsumedHistory: [],
          hasOlderHistory: false,
          storageError: null,
          loadedDates: { [t]: true },
        });
      },
    });
    assert.equal(fakeRepo.callLog.clearAllJournals, 1);
    assert.equal(fakeRepo.getBucket(repoScope)?.size, 0);
    assert.deepEqual(useJournalStore.getState().recentConsumedHistory, []);
    assert.equal(useJournalStore.getState().hasOlderHistory, false);

    // -----------------------------------------------------------------------
    // 7. Retryable DB/encryption failure during initialize() & writes sets storageError
    //    non-destructively without hanging and recovers on retryHydration / backgroundSync
    // -----------------------------------------------------------------------
    mealsFetchMode = "offline";
    const recoverEmail = "recover@example.com";
    setAccountScope(recoverEmail);
    const recoverScope = accountStorageKey("repo");
    fakeRepo.seedDay(recoverScope, {
      date: today,
      targetCalories: 2000,
      entries: [makeEntry("keep-1", "Preserved Encrypted Meal", today, { calories: 420 })],
    });
    await sessionStorage.saveSession({
      user: { id: "u-rec", name: "Recover User", email: recoverEmail },
      isAuthenticated: true,
      onboardingCompleted: true,
      token: "tok-rec",
    });

    const dbErr = Object.assign(new Error("Keychain locked"), {
      name: "EncryptedDbError",
      code: "KEY_STORAGE_UNAVAILABLE",
      retryable: true,
    });
    fakeRepo.setErrors({ read: dbErr, write: dbErr });
    fakeRepo.resetCallLog();
    useJournalStore.setState(useJournalStore.getInitialState());

    await useJournalStore.getState().initialize();
    const errState = useJournalStore.getState();
    assert.equal(errState.isHydrated, true, "Hydration failure must never hang");
    assert.equal(errState.storageError?.hasError, true);
    assert.equal(errState.storageError?.retryable, true);
    assert.equal(errState.storageError?.code, "KEY_STORAGE_UNAVAILABLE");
    assert.equal(
      fakeRepo.callLog.saveDailyJournal.length,
      0,
      "Failed initialize() must NEVER overwrite persistent DB with an empty day"
    );
    assert.equal(
      fakeRepo.getBucket(recoverScope)?.get(today)?.entries[0]?.title,
      "Preserved Encrypted Meal"
    );

    // Write while DB/encryption unavailable sets storageError and propagates safely
    await assert.rejects(
      () =>
        useJournalStore.getState().addEntry(
          { title: "Should Fail", category: "Lunch", calories: 300 },
          today
        ),
      /Keychain locked/
    );
    assert.equal(useJournalStore.getState().storageError?.code, "KEY_STORAGE_UNAVAILABLE");
    assert.equal(
      useJournalStore.getState().journals[today]?.entries.length,
      0,
      "Failed write must not pollute in-memory store with unpersisted entry"
    );

    // DB/Keychain unlocks -> flushAllBackgroundSync() retries hydration and recovers cleanly
    fakeRepo.setErrors({ read: null, write: null });
    await flushAllBackgroundSync();

    const recoveredState = useJournalStore.getState();
    assert.equal(recoveredState.storageError, null);
    assert.equal(
      recoveredState.journals[today]?.entries[0]?.title,
      "Preserved Encrypted Meal"
    );

    // -----------------------------------------------------------------------
    // 8. Async account switch during hydration & loadJournalRange discards stale results
    // -----------------------------------------------------------------------
    setAccountScope("account-a@example.com");
    const deferredHydrate = createDeferred<any>();
    fakeRepo.setHydrateHook(() => deferredHydrate.promise);
    const staleInitPromise = useJournalStore.getState().initialize();

    // Switch to account B before account A finishes hydrating
    fakeRepo.setHydrateHook(null);
    setAccountScope("account-b@example.com");
    const scopeB = accountStorageKey("repo");
    fakeRepo.seedDay(scopeB, {
      date: today,
      targetCalories: 2100,
      entries: [makeEntry("b-1", "Account B Safe Meal", today, { calories: 350 })],
    });
    useJournalStore.setState(useJournalStore.getInitialState());
    await useJournalStore.getState().initialize();

    deferredHydrate.resolve({
      journals: {
        [today]: {
          date: today,
          targetCalories: 1800,
          entries: [makeEntry("a-stale", "Account A Secret", today, { calories: 999 })],
        },
      },
      hydratedDates: [today],
      windowStartDate: shiftCalendarDateKey(today, -29),
      windowEndDate: today,
      totalDaysInStore: 1,
      hasOlderHistory: false,
    });
    await staleInitPromise;

    assert.equal(
      JSON.stringify(useJournalStore.getState().journals).includes("Account A Secret"),
      false,
      "Stale account A hydration must be discarded after account switch"
    );
    assert.equal(
      useJournalStore.getState().journals[today]?.entries[0]?.title,
      "Account B Safe Meal"
    );

    // Stale loadJournalRange across account switch
    const deferredRange = createDeferred<Record<string, DailyJournal>>();
    fakeRepo.setRangeHook(() => deferredRange.promise);
    const staleRangePromise = useJournalStore
      .getState()
      .loadJournalRange("2025-01-01", "2025-01-05");

    fakeRepo.setRangeHook(null);
    setAccountScope("account-c@example.com");
    useJournalStore.setState(useJournalStore.getInitialState());

    deferredRange.resolve({
      "2025-01-02": {
        date: "2025-01-02",
        targetCalories: 2000,
        entries: [makeEntry("b-range-stale", "Account B Stale Range", "2025-01-02")],
      },
    });
    const staleRangeRes = await staleRangePromise;
    assert.deepEqual(staleRangeRes, {});
    assert.equal(useJournalStore.getState().journals["2025-01-02"], undefined);
  } finally {
    moduleMock.mock.restore();
    fetchMock.mock.restore();
    (globalThis as any).window = originalWindow;
  }
});
