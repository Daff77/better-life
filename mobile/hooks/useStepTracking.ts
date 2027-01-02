import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { activityApi } from "@/lib/api/activityApi";
import { activityDateKey, emptyActivity, withSteps } from "@/lib/activityDomain";
import { ActivityStats } from "@/lib/schemas";
import { readStepHistory, StepAccess, stepAccess, watchSteps } from "@/lib/stepSensor";
import { TrackingStatus, useStepTrackerStore } from "@/stores/useStepTrackerStore";
import { activityQueryKey, STREAK_QUERY_KEY, useActivityIdentity } from "./useActivityQuery";

export const STEP_HISTORY_REFRESH_MS = 60_000;
export const STEP_PERSIST_BATCH_MS = 10_000;
export const STEP_PERSIST_BATCH_DELTA = 25;

export interface StepTrackingControllerDeps {
  account: string;
  date: string;
  explicitRequest: boolean;
  disableRequested: boolean;
  getAppState: () => string | null | undefined;
  getTodayDateKey: () => string;
  getTrackingEnabled: (account: string) => Promise<boolean>;
  setTrackingEnabled: (account: string, enabled: boolean) => Promise<void>;
  getSensorSteps: (account: string, date: string) => Promise<number>;
  setSensorSteps: (
    account: string,
    date: string,
    total: number,
    options?: { flushServerSync?: boolean }
  ) => Promise<ActivityStats>;
  flushSensorSync: (account: string) => Promise<void>;
  stepAccess: (request: boolean) => Promise<StepAccess>;
  readStepHistory: (start: Date, end: Date, request: boolean) => Promise<number | null>;
  watchSteps: (callback: (steps: number) => void) => { remove: () => void };
  onQueryStepsUpdate: (total: number, stats?: ActivityStats) => void;
  setStoreState: (state: {
    status?: TrackingStatus;
    enabled?: boolean;
    historyAvailable?: boolean;
    error?: string | null;
  }) => void;
  batchIntervalMs?: number;
  batchStepDelta?: number;
  setTimeoutFn?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
}

export function createStepTrackingController(deps: StepTrackingControllerDeps) {
  let disposed = false;
  let generation = 0;
  let subscription: { remove: () => void } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let historyTimer: ReturnType<typeof setTimeout> | undefined;
  let pendingTotal: number | null = null;
  let lastQueuedTotal = 0;
  let lastPersistedTotal = 0;
  let baseline = 0;
  let liveCount = 0;
  let explicitRequest = deps.explicitRequest;
  let disableRequested = deps.disableRequested;
  let starting = false;

  const batchIntervalMs = deps.batchIntervalMs ?? STEP_PERSIST_BATCH_MS;
  const batchStepDelta = deps.batchStepDelta ?? STEP_PERSIST_BATCH_DELTA;
  const setTimeoutFn: NonNullable<StepTrackingControllerDeps["setTimeoutFn"]> =
    deps.setTimeoutFn ?? setTimeout;
  const clearTimeoutFn = deps.clearTimeoutFn ?? clearTimeout;

  const set = (state: {
    status?: TrackingStatus;
    enabled?: boolean;
    historyAvailable?: boolean;
    error?: string | null;
  }) => {
    if (!disposed) deps.setStoreState(state);
  };

  const fail = () =>
    set({
      status: "error",
      error: "Langkah belum bisa dibaca atau disimpan. Coba lagi.",
    });

  const clearTimer = () => {
    if (timer !== undefined) {
      clearTimeoutFn(timer);
      timer = undefined;
    }
  };

  const save = (total: number, flushServerSync = false) =>
    deps
      .setSensorSteps(
        deps.account,
        deps.date,
        total,
        flushServerSync ? { flushServerSync: true } : undefined
      )
      .then((stats) => {
        if (!disposed) deps.onQueryStepsUpdate(stats.steps, stats);
      });

  const flush = (flushServerSync = false) => {
    clearTimer();
    if (pendingTotal !== null) {
      const totalToSave = pendingTotal;
      pendingTotal = null;
      lastPersistedTotal = Math.max(lastPersistedTotal, totalToSave);
      void save(totalToSave, flushServerSync).catch(fail);
    } else if (flushServerSync) {
      void deps.flushSensorSync(deps.account).catch(() => undefined);
    }
  };

  const stop = (flushServerSync = false) => {
    generation++;
    if (historyTimer !== undefined) clearTimeout(historyTimer);
    historyTimer = undefined;
    subscription?.remove();
    subscription = undefined;
    flush(flushServerSync);
  };

  const historyToday = async (request: boolean, end = new Date()) => {
    const midnight = new Date(end);
    midnight.setHours(0, 0, 0, 0);
    try {
      return await deps.readStepHistory(midnight, end, request);
    } catch {
      return null; // A missing history provider must not disable the live sensor.
    }
  };

  // Keep one sensor subscription. Only read history while this account and day
  // are active, and schedule the next read after the previous one has settled.
  const scheduleHistory = (current: () => boolean, sensorStart?: Date) => {
    historyTimer = setTimeout(async () => {
      historyTimer = undefined;
      if (!current()) return;
      const history = await historyToday(false);
      if (!current()) return;

      if (history !== null && history > lastQueuedTotal) {
        // A provider may report steps before the phone emits its next batch.
        // Only backfill steps from before this subscription into the baseline.
        if (sensorStart) {
          const prior = await historyToday(false, sensorStart);
          if (!current()) return;
          // A provider can round the cutoff or include an overlapping batch.
          // The combined total must never exceed the history we just read.
          baseline = Math.max(baseline, Math.min(prior ?? 0, history - liveCount));
        }
        if (history > lastQueuedTotal) {
          lastQueuedTotal = history;
          pendingTotal = history;
          deps.onQueryStepsUpdate(history);
          flush();
        }
      }
      if (sensorStart) {
        set({ historyAvailable: history !== null });
      } else {
        set({ historyAvailable: history !== null, status: history === null ? "unavailable" : "history-only" });
      }
      scheduleHistory(current, sensorStart);
    }, STEP_HISTORY_REFRESH_MS);
  };

  const start = async (request: boolean) => {
    if (starting) return;
    starting = true;
    stop(false);
    const run = generation;
    const current = () =>
      !disposed && run === generation && deps.getTodayDateKey() === deps.date;
    try {
      if (disableRequested) {
        await deps.setTrackingEnabled(deps.account, false);
        disableRequested = false;
        if (current()) set({ status: "idle", enabled: false, historyAvailable: false, error: null });
        return;
      }
      const enabled = await deps.getTrackingEnabled(deps.account);
      if (!current()) return;
      if (!request && !enabled) {
        set({ status: "idle", enabled: false, historyAvailable: false, error: null });
        return;
      }
      if (request && !enabled) await deps.setTrackingEnabled(deps.account, true);
      if (!current()) return;
      set({ status: "checking", enabled: true, error: null });
      const access = await deps.stepAccess(request);
      if (!current()) return;
      if (access !== "ready" && access !== "history-only") {
        set({ status: access, historyAvailable: false });
        return;
      }

      const history = await historyToday(request);
      if (!current()) return;
      const stored = await deps.getSensorSteps(deps.account, deps.date);
      if (!current()) return;
      baseline = Math.max(stored, history ?? 0);
      liveCount = 0;
      lastQueuedTotal = baseline;
      lastPersistedTotal = baseline;
      if (baseline > stored) {
        await save(baseline, false);
        if (!current()) return;
      }
      const appState = deps.getAppState();
      if (appState !== "active" && appState != null) {
        set({ status: "paused", historyAvailable: history !== null });
        return;
      }
      if (access === "history-only") {
        set({ status: history === null ? "unavailable" : "history-only", historyAvailable: history !== null });
        scheduleHistory(current);
        return;
      }
      const sensorStart = new Date();
      subscription = deps.watchSteps((count) => {
        if (!current()) return;
        liveCount = count;
        const nextTotal = baseline + count;
        if (nextTotal <= lastQueuedTotal) return;
        lastQueuedTotal = nextTotal;
        pendingTotal = nextTotal;
        // Update the card immediately; batch durable writes to avoid writing on every step.
        deps.onQueryStepsUpdate(nextTotal);
        if (nextTotal - lastPersistedTotal >= batchStepDelta) {
          flush(false);
        } else if (timer === undefined) {
          timer = setTimeoutFn(() => {
            timer = undefined;
            flush(false);
          }, batchIntervalMs);
        }
      });
      set({ status: "tracking", historyAvailable: history !== null });
      scheduleHistory(current, sensorStart);
    } catch {
      if (current()) fail();
    } finally {
      starting = false;
    }
  };

  const startIfActive = () => {
    set({
      status: explicitRequest || disableRequested ? "checking" : "idle",
      enabled: false,
      historyAvailable: false,
      error: null,
    });
    const appState = deps.getAppState();
    if (appState === "active" || appState == null) {
      const req = explicitRequest;
      explicitRequest = false;
      void start(req);
    } else if (disableRequested) {
      disableRequested = false;
      void deps.setTrackingEnabled(deps.account, false).catch(() => undefined);
    }
  };

  const handleAppStateChange = (state: string) => {
    if (state === "active") {
      const req = explicitRequest;
      explicitRequest = false;
      void start(req);
    } else if (state === "background") {
      // Permission dialogs can background the app. Let that request finish before resubscribing.
      if (!starting) {
        stop(true);
        set({ status: "paused" });
      }
    }
  };

  const dispose = () => {
    disposed = true;
    stop(true);
  };

  return {
    startIfActive,
    handleAppStateChange,
    dispose,
    flush,
  };
}

export function useStepTracking() {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();
  const requestVersion = useStepTrackerStore((s) => s.requestVersion);
  const command = useStepTrackerStore((s) => s.command);
  const handledRequest = useRef(requestVersion);

  useEffect(() => {
    const isNewRequest = requestVersion !== handledRequest.current;
    handledRequest.current = requestVersion;

    let persistedGoalMet = false;
    const controller = createStepTrackingController({
      account,
      date,
      explicitRequest: isNewRequest && command === "enable",
      disableRequested: isNewRequest && command === "disable",
      getAppState: () => AppState.currentState,
      getTodayDateKey: activityDateKey,
      getTrackingEnabled: activityApi.getTrackingEnabled,
      setTrackingEnabled: activityApi.setTrackingEnabled,
      getSensorSteps: activityApi.getSensorSteps,
      setSensorSteps: activityApi.setSensorSteps,
      flushSensorSync: activityApi.flushSensorSync,
      stepAccess,
      readStepHistory,
      watchSteps,
      onQueryStepsUpdate: (total, stats) => {
        // Only refresh after persistence, independently of the visible screen or mascot mode.
        if (stats) {
          const met = stats.stepGoal > 0 && stats.steps >= stats.stepGoal;
          if (met !== persistedGoalMet) {
            persistedGoalMet = met;
            void client.invalidateQueries({ queryKey: STREAK_QUERY_KEY });
          }
        }
        client.setQueryData(
          activityQueryKey(account, date),
          (previous: ActivityStats | undefined) => {
            if (stats) {
              if (previous && previous.steps >= stats.steps) {
                if (
                  previous.steps === stats.steps &&
                  previous.stepGoal === stats.stepGoal &&
                  previous.waterGlasses === stats.waterGlasses &&
                  previous.waterGoal === stats.waterGoal
                ) {
                  return previous;
                }
                return withSteps(stats, previous.steps);
              }
              return stats;
            }
            if (previous && total <= previous.steps) return previous;
            return withSteps(previous ?? emptyActivity(), total);
          }
        );
      },
      setStoreState: (partial) => {
        const current = useStepTrackerStore.getState();
        if (
          (partial.status === undefined || partial.status === current.status) &&
          (partial.enabled === undefined || partial.enabled === current.enabled) &&
          (partial.historyAvailable === undefined ||
            partial.historyAvailable === current.historyAvailable) &&
          (partial.error === undefined || partial.error === current.error)
        ) {
          return;
        }
        useStepTrackerStore.setState(partial);
      },
    });

    controller.startIfActive();
    const listener = AppState.addEventListener("change", controller.handleAppStateChange);
    return () => {
      controller.dispose();
      listener.remove();
    };
  }, [account, date, requestVersion, command, client]);
}
