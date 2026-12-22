import { create } from "zustand";
import { accountRevision, accountStorageKey } from "@/lib/accountScope";
import {
  deleteStorageItem,
  getStorageItem,
  setStorageItem,
} from "@/lib/journalStorage";
import { notificationScheduler } from "@/lib/notificationScheduler";
import {
  type CookingTimerState,
  MAX_TIMER_MINUTES,
  adjustTimerDuration,
  createTimerState,
  getRecipeMainTimerId,
  getStepTimerId,
  pauseTimer,
  reconcileTimerMap,
  resetTimer,
  resumeTimer,
  sanitizePersistedTimers,
  startTimer,
} from "@/lib/cookingTimer";

const STORAGE_KEY_PREFIX = "betterlife_cooking_timers_v1";
const MAX_PERSISTED_TIMERS = 20;

export type CookingTimerEventKind =
  | "started"
  | "paused"
  | "resumed"
  | "reset"
  | "completed";

export interface CookingTimerEvent {
  timerId: string;
  kind: CookingTimerEventKind;
  seq: number;
}

interface CookingTimerStoreState {
  timers: Record<string, CookingTimerState>;
  focusedTimerByRecipe: Record<string, string>;
  isHydrated: boolean;
  lastEvent: CookingTimerEvent | null;

  hydrate: () => Promise<void>;
  resetForAccountChange: () => void;
  ensureRecipeTimer: (recipeId: string, durationMinutes: number) => void;
  setFocusedTimer: (recipeId: string, timerId: string) => void;
  selectTimer: (recipeId: string, timerId: string) => void;
  toggleRecipeTimer: (
    recipeId: string,
    durationMinutes?: number,
    nowMs?: number
  ) => void;
  startOrToggleStepTimer: (
    recipeId: string,
    stepNumber: number,
    minutes: number,
    nowMs?: number
  ) => void;
  startOrResumeTimer: (timerId: string, nowMs?: number) => void;
  pauseTimerById: (timerId: string, nowMs?: number) => void;
  resetTimerById: (timerId: string, nowMs?: number) => void;
  adjustTimerById: (timerId: string, deltaMs: number, nowMs?: number) => void;
  clearRecipeTimers: (recipeId: string) => void;
  reconcileAll: (nowMs?: number) => void;
}

const STATUS_PERSIST_PRIORITY: Record<CookingTimerState["status"], number> = {
  running: 0,
  paused: 1,
  completed: 2,
  idle: 3,
};

let hydratedRevision: number | null = null;
let inflightHydrate: { revision: number; promise: Promise<void> } | null = null;
let eventSeq = 0;

function nextEvent(timerId: string, kind: CookingTimerEventKind): CookingTimerEvent {
  eventSeq += 1;
  return { timerId, kind, seq: eventSeq };
}

function selectPersistableTimers(
  timers: Record<string, CookingTimerState>
): Record<string, CookingTimerState> {
  const entries = Object.values(timers)
    .filter((timer) => timer.status !== "idle")
    .sort((a, b) => {
      const rankDiff =
        STATUS_PERSIST_PRIORITY[a.status] - STATUS_PERSIST_PRIORITY[b.status];
      if (rankDiff !== 0) return rankDiff;
      return b.updatedAtMs - a.updatedAtMs;
    })
    .slice(0, MAX_PERSISTED_TIMERS);

  const compact: Record<string, CookingTimerState> = {};
  for (const timer of entries) {
    compact[timer.id] = timer;
  }
  return compact;
}

async function persistTimers(
  timers: Record<string, CookingTimerState>,
  expectedRevision: number
): Promise<void> {
  if (expectedRevision !== accountRevision()) return;
  const key = accountStorageKey(STORAGE_KEY_PREFIX);
  const compact = selectPersistableTimers(timers);
  const count = Object.keys(compact).length;

  try {
    if (expectedRevision !== accountRevision()) return;
    if (count === 0) {
      await deleteStorageItem(key);
    } else {
      await setStorageItem(key, JSON.stringify({ version: 1, timers: compact }));
    }
  } catch {
    // Storage write failures must never crash cooking timer UI
  }
}

function toSafeDurationMs(durationMinutes: number): number {
  const safeMinutes =
    typeof durationMinutes === "number" && Number.isFinite(durationMinutes) && durationMinutes > 0
      ? Math.min(MAX_TIMER_MINUTES, Math.max(1, durationMinutes))
      : 15;
  return Math.round(safeMinutes * 60_000);
}

function syncTimerAlertSchedule(timer: CookingTimerState): void {
  try {
    const { useReminderStore } = require("./useReminderStore") as typeof import("./useReminderStore");
    const enabled = useReminderStore.getState().cookingTimerAlertEnabled;
    if (enabled && timer.status === "running" && timer.remainingMs > 0) {
      void notificationScheduler.scheduleCookingTimerAlert(
        timer.id,
        timer.label,
        timer.remainingMs,
        timer.recipeId
      );
      return;
    }
  } catch {
    // non-fatal in headless test environments
  }
  void notificationScheduler.cancelCookingTimerAlert(timer.id);
}

export function syncRunningCookingTimerAlerts(enabled: boolean): void {
  if (!enabled) {
    void notificationScheduler.cancelAllCookingTimerAlerts();
    return;
  }
  const now = Date.now();
  for (const timer of Object.values(useCookingTimerStore.getState().timers)) {
    if (timer.status === "running" && timer.deadlineMs && timer.deadlineMs > now) {
      void notificationScheduler.scheduleCookingTimerAlert(
        timer.id,
        timer.label,
        timer.deadlineMs - now,
        timer.recipeId
      );
    }
  }
}

export const useCookingTimerStore = create<CookingTimerStoreState>((set, get) => ({
  timers: {},
  focusedTimerByRecipe: {},
  isHydrated: false,
  lastEvent: null,

  hydrate: async () => {
    const rev = accountRevision();
    if (hydratedRevision === rev && get().isHydrated) {
      return;
    }
    if (inflightHydrate && inflightHydrate.revision === rev) {
      return inflightHydrate.promise;
    }

    const promise = (async () => {
      const key = accountStorageKey(STORAGE_KEY_PREFIX);
      let persisted: Record<string, CookingTimerState> = {};
      const runningIdsInRaw = new Set<string>();
      let rawEntryCount = 0;

      try {
        const raw = await getStorageItem(key);
        if (rev !== accountRevision()) return;
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
            const parsedObj = parsed as Record<string, unknown>;
            const rawSource =
              typeof parsedObj.timers === "object" &&
              parsedObj.timers !== null &&
              !Array.isArray(parsedObj.timers)
                ? (parsedObj.timers as Record<string, unknown>)
                : parsedObj;
            rawEntryCount = Object.keys(rawSource).length;
            for (const entry of Object.values(rawSource)) {
              if (
                typeof entry === "object" &&
                entry !== null &&
                !Array.isArray(entry) &&
                (entry as Record<string, unknown>).status === "running" &&
                typeof (entry as Record<string, unknown>).id === "string"
              ) {
                runningIdsInRaw.add(((entry as Record<string, unknown>).id as string).trim());
              }
            }
          }
          persisted = sanitizePersistedTimers(parsed, Date.now());
        }
      } catch {
        persisted = {};
      }

      if (rev !== accountRevision()) return;

      const live = get().timers;
      // Preserve timers already created or interacted with during async hydration
      const merged: Record<string, CookingTimerState> = { ...persisted, ...live };
      const focused = { ...get().focusedTimerByRecipe };

      const expiredCompletedIds: string[] = [];
      for (const timer of Object.values(merged)) {
        if (timer.status !== "idle" && !focused[timer.recipeId]) {
          focused[timer.recipeId] = timer.id;
        }
        if (
          runningIdsInRaw.has(timer.id) &&
          !live[timer.id] &&
          timer.status === "completed"
        ) {
          expiredCompletedIds.push(timer.id);
        }
      }

      const latestExpiredId =
        expiredCompletedIds.length > 0
          ? expiredCompletedIds[expiredCompletedIds.length - 1]
          : null;

      hydratedRevision = rev;
      set({
        timers: merged,
        focusedTimerByRecipe: focused,
        isHydrated: true,
        ...(latestExpiredId
          ? { lastEvent: nextEvent(latestExpiredId, "completed") }
          : {}),
      });

      const now = Date.now();
      for (const timer of Object.values(merged)) {
        if (timer.status === "running" && timer.deadlineMs && timer.deadlineMs > now) {
          syncTimerAlertSchedule({
            ...timer,
            remainingMs: Math.max(0, timer.deadlineMs - now),
          });
        }
      }
      for (const expiredId of expiredCompletedIds) {
        void notificationScheduler.cancelCookingTimerAlert(expiredId);
      }
      if (expiredCompletedIds.length > 0 || rawEntryCount > Object.keys(persisted).length) {
        void persistTimers(merged, rev);
      }
    })().finally(() => {
      if (inflightHydrate && inflightHydrate.revision === rev) {
        inflightHydrate = null;
      }
    });

    inflightHydrate = { revision: rev, promise };
    return promise;
  },

  resetForAccountChange: () => {
    hydratedRevision = null;
    inflightHydrate = null;
    void notificationScheduler.cancelAllCookingTimerAlerts();
    set({
      timers: {},
      focusedTimerByRecipe: {},
      isHydrated: false,
      lastEvent: null,
    });
  },

  ensureRecipeTimer: (recipeId, durationMinutes) => {
    const cleanId = recipeId.trim();
    if (!cleanId) return;

    const timerId = getRecipeMainTimerId(cleanId);
    const desiredMs = toSafeDurationMs(durationMinutes);
    const state = get();
    const existing = state.timers[timerId];

    if (!existing) {
      const created = createTimerState({
        id: timerId,
        recipeId: cleanId,
        source: "recipe",
        stepNumber: null,
        label: "Timer memasak",
        durationMs: desiredMs,
      });
      set({
        timers: { ...state.timers, [timerId]: created },
        focusedTimerByRecipe: state.focusedTimerByRecipe[cleanId]
          ? state.focusedTimerByRecipe
          : { ...state.focusedTimerByRecipe, [cleanId]: timerId },
      });
      return;
    }

    if (
      existing.status === "idle" &&
      !existing.isCustomDuration &&
      existing.totalMs !== desiredMs
    ) {
      const updated: CookingTimerState = {
        ...existing,
        totalMs: desiredMs,
        remainingMs: desiredMs,
        updatedAtMs: Date.now(),
      };
      set({
        timers: { ...state.timers, [timerId]: updated },
      });
    }
  },

  setFocusedTimer: (recipeId, timerId) => {
    const cleanRecipeId = recipeId.trim();
    if (!cleanRecipeId) return;
    const state = get();
    const timer = state.timers[timerId];
    if (timer && timer.recipeId !== cleanRecipeId) return;
    if (state.focusedTimerByRecipe[cleanRecipeId] === timerId) return;

    set({
      focusedTimerByRecipe: {
        ...state.focusedTimerByRecipe,
        [cleanRecipeId]: timerId,
      },
    });
  },

  selectTimer: (recipeId, timerId) => {
    get().setFocusedTimer(recipeId, timerId);
  },

  toggleRecipeTimer: (recipeId, durationMinutes = 15, nowMs = Date.now()) => {
    const cleanId = recipeId.trim();
    if (!cleanId) return;

    const state = get();
    const mainId = getRecipeMainTimerId(cleanId);
    const focusedId = state.focusedTimerByRecipe[cleanId];
    const targetId = focusedId && state.timers[focusedId] ? focusedId : mainId;

    if (!state.timers[targetId]) {
      get().ensureRecipeTimer(cleanId, durationMinutes);
    }

    const current = get().timers[targetId];
    if (!current) return;

    if (current.status === "running") {
      get().pauseTimerById(targetId, nowMs);
    } else {
      get().startOrResumeTimer(targetId, nowMs);
    }
  },

  startOrToggleStepTimer: (recipeId, stepNumber, minutes, nowMs = Date.now()) => {
    const cleanId = recipeId.trim();
    if (!cleanId) return;
    if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) {
      return;
    }
    if (!Number.isInteger(stepNumber) || stepNumber <= 0) {
      return;
    }

    const rev = accountRevision();
    const clampedMinutes = Math.min(MAX_TIMER_MINUTES, minutes);
    const timerId = getStepTimerId(cleanId, stepNumber);
    const state = get();
    const existing = state.timers[timerId];

    if (!existing) {
      const created = createTimerState({
        id: timerId,
        recipeId: cleanId,
        source: "step",
        stepNumber,
        label: `Langkah ${stepNumber}`,
        durationMs: Math.round(clampedMinutes * 60_000),
        nowMs,
      });
      const started = startTimer(created, nowMs);
      const nextTimers = { ...state.timers, [timerId]: started };
      set({
        timers: nextTimers,
        focusedTimerByRecipe: { ...state.focusedTimerByRecipe, [cleanId]: timerId },
        lastEvent: nextEvent(timerId, "started"),
      });
      syncTimerAlertSchedule(started);
      void persistTimers(nextTimers, rev);
      return;
    }

    if (existing.status === "running") {
      const paused = pauseTimer(existing, nowMs);
      const nextTimers = { ...state.timers, [timerId]: paused };
      set({
        timers: nextTimers,
        focusedTimerByRecipe: { ...state.focusedTimerByRecipe, [cleanId]: timerId },
        lastEvent: nextEvent(timerId, paused.status === "completed" ? "completed" : "paused"),
      });
      syncTimerAlertSchedule(paused);
      void persistTimers(nextTimers, rev);
      return;
    }

    const kind: CookingTimerEventKind =
      existing.status === "paused" && existing.remainingMs > 0 ? "resumed" : "started";
    const nextTimer =
      kind === "resumed" ? resumeTimer(existing, nowMs) : startTimer(existing, nowMs);
    const nextTimers = { ...state.timers, [timerId]: nextTimer };

    set({
      timers: nextTimers,
      focusedTimerByRecipe: { ...state.focusedTimerByRecipe, [cleanId]: timerId },
      lastEvent: nextEvent(timerId, kind),
    });
    syncTimerAlertSchedule(nextTimer);
    void persistTimers(nextTimers, rev);
  },

  startOrResumeTimer: (timerId, nowMs = Date.now()) => {
    const rev = accountRevision();
    const state = get();
    const existing = state.timers[timerId];
    if (!existing) return;

    const wasPaused = existing.status === "paused" && existing.remainingMs > 0;
    const nextTimer = wasPaused
      ? resumeTimer(existing, nowMs)
      : startTimer(existing, nowMs);

    const kind: CookingTimerEventKind =
      nextTimer.status === "completed"
        ? "completed"
        : wasPaused
        ? "resumed"
        : "started";

    const nextTimers = { ...state.timers, [timerId]: nextTimer };
    set({
      timers: nextTimers,
      focusedTimerByRecipe: {
        ...state.focusedTimerByRecipe,
        [existing.recipeId]: timerId,
      },
      lastEvent: nextEvent(timerId, kind),
    });
    syncTimerAlertSchedule(nextTimer);
    void persistTimers(nextTimers, rev);
  },

  pauseTimerById: (timerId, nowMs = Date.now()) => {
    const rev = accountRevision();
    const state = get();
    const existing = state.timers[timerId];
    if (!existing || existing.status !== "running") return;

    const paused = pauseTimer(existing, nowMs);
    const nextTimers = { ...state.timers, [timerId]: paused };
    set({
      timers: nextTimers,
      lastEvent: nextEvent(timerId, paused.status === "completed" ? "completed" : "paused"),
    });
    syncTimerAlertSchedule(paused);
    void persistTimers(nextTimers, rev);
  },

  resetTimerById: (timerId, nowMs = Date.now()) => {
    const rev = accountRevision();
    const state = get();
    const existing = state.timers[timerId];
    if (!existing) return;

    const updated = resetTimer(existing, nowMs);
    const nextTimers = { ...state.timers, [timerId]: updated };
    set({
      timers: nextTimers,
      lastEvent: nextEvent(timerId, "reset"),
    });
    syncTimerAlertSchedule(updated);
    void persistTimers(nextTimers, rev);
  },

  adjustTimerById: (timerId, deltaMs, nowMs = Date.now()) => {
    const rev = accountRevision();
    const state = get();
    const existing = state.timers[timerId];
    if (!existing) return;

    const updated = adjustTimerDuration(existing, deltaMs, nowMs);
    if (updated === existing) return;

    const nextTimers = { ...state.timers, [timerId]: updated };
    set({ timers: nextTimers });
    syncTimerAlertSchedule(updated);
    void persistTimers(nextTimers, rev);
  },

  clearRecipeTimers: (recipeId) => {
    const cleanId = recipeId.trim();
    if (!cleanId) return;

    const rev = accountRevision();
    const state = get();
    let changed = false;
    const nextTimers: Record<string, CookingTimerState> = {};

    for (const [id, timer] of Object.entries(state.timers)) {
      if (timer.recipeId === cleanId) {
        changed = true;
        void notificationScheduler.cancelCookingTimerAlert(id);
      } else {
        nextTimers[id] = timer;
      }
    }

    const hadFocus = cleanId in state.focusedTimerByRecipe;
    if (!changed && !hadFocus) return;

    const nextFocused = { ...state.focusedTimerByRecipe };
    delete nextFocused[cleanId];

    set({
      timers: nextTimers,
      focusedTimerByRecipe: nextFocused,
      lastEvent:
        state.lastEvent && !nextTimers[state.lastEvent.timerId] ? null : state.lastEvent,
    });
    void persistTimers(nextTimers, rev);
  },

  reconcileAll: (nowMs = Date.now()) => {
    const rev = accountRevision();
    const state = get();
    const { timers: nextTimers, changed } = reconcileTimerMap(state.timers, nowMs);
    if (!changed) return;

    const newlyCompletedIds: string[] = [];
    for (const [id, timer] of Object.entries(nextTimers)) {
      const prev = state.timers[id];
      if (prev && prev.status === "running" && timer.status === "completed") {
        newlyCompletedIds.push(id);
      }
    }

    const latestCompletedId =
      newlyCompletedIds.length > 0
        ? newlyCompletedIds[newlyCompletedIds.length - 1]
        : null;

    set({
      timers: nextTimers,
      lastEvent: latestCompletedId
        ? nextEvent(latestCompletedId, "completed")
        : state.lastEvent,
    });

    for (const completedId of newlyCompletedIds) {
      void notificationScheduler.cancelCookingTimerAlert(completedId);
    }
    // A running timer is restored from its deadline. Ordinary display ticks need no disk write.
    if (Object.values(nextTimers).some(timer => timer.deadlineMs !== state.timers[timer.id]?.deadlineMs)) {
      void persistTimers(nextTimers, rev);
    }
  },
}));
