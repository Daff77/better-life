import { activityDateKey } from "./activityDomain";

/**
 * Maximum 32-bit signed integer delay accepted by JavaScript `setTimeout`
 * (~24.85 days). Delays above this value overflow to 1 ms in Node, browsers, and RN.
 */
export const MAX_TIMEOUT_MS = 2_147_483_647;

const INVALID_DATE_FALLBACK_MS = 60_000;
const DEFAULT_EARLY_WAKEUP_FLOOR_MS = 50;

export type ActivityDateListener = () => void;
export type TimeoutHandle = ReturnType<typeof setTimeout>;
export type Unsubscribe = () => void;

export interface ActivityDateClockDeps {
  now?: () => Date;
  getDateKey?: (date: Date) => string;
  msUntilNextMidnight?: (date: Date) => number;
  setTimeout?: (callback: () => void, ms: number) => TimeoutHandle;
  clearTimeout?: (handle: TimeoutHandle) => void;
  subscribeAppState?: (
    onChange: (nextState?: string) => void
  ) => Unsubscribe | { remove?: () => void } | void;
  subscribeVisibility?: (onVisible: () => void) => Unsubscribe | void;
  earlyWakeupFloorMs?: number;
}

export interface ActivityDateClock {
  subscribe: (listener: ActivityDateListener) => Unsubscribe;
  getSnapshot: () => string;
  refresh: () => boolean;
  dispose: () => void;
  getSubscriberCount: () => number;
}

/**
 * Computes exact milliseconds until local 00:00:00.000 of the next calendar day,
 * safely clamped for JS `setTimeout` limits and clock/DST anomalies.
 */
export function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const currentMs = now.getTime();
  if (!Number.isFinite(currentMs)) {
    return INVALID_DATE_FALLBACK_MS;
  }

  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  const diff = nextMidnight.getTime() - currentMs;
  if (!Number.isFinite(diff) || diff <= 0) {
    return 1;
  }

  return Math.min(MAX_TIMEOUT_MS, Math.ceil(diff));
}

function toUnsubscribe(
  handle: Unsubscribe | { remove?: () => void } | void | null | undefined
): Unsubscribe {
  if (typeof handle === "function") {
    return () => {
      try {
        handle();
      } catch {
        // Ignore teardown errors
      }
    };
  }
  if (handle && typeof handle.remove === "function") {
    return () => {
      try {
        handle.remove?.();
      } catch {
        // Ignore teardown errors
      }
    };
  }
  return () => {};
}

function defaultSubscribeAppState(
  onChange: (nextState?: string) => void
): Unsubscribe {
  try {
    const rn = require("react-native") as {
      AppState?: {
        addEventListener?: (
          type: "change",
          listener: (state: string) => void
        ) => { remove?: () => void } | Unsubscribe | undefined;
      };
    };
    const appState = rn?.AppState;
    if (!appState || typeof appState.addEventListener !== "function") {
      return () => {};
    }
    const sub = appState.addEventListener("change", (nextState: string) => {
      onChange(nextState);
    });
    return toUnsubscribe(sub);
  } catch {
    // Non-RN Node test environments without a react-native mock
    return () => {};
  }
}

function defaultSubscribeVisibility(onVisible: () => void): Unsubscribe {
  const cleanups: Unsubscribe[] = [];

  const doc = typeof document !== "undefined" ? document : undefined;
  if (
    doc &&
    typeof doc.addEventListener === "function" &&
    typeof doc.removeEventListener === "function"
  ) {
    const onVisibilityChange = () => {
      if (doc.visibilityState === undefined || doc.visibilityState === "visible") {
        onVisible();
      }
    };
    doc.addEventListener("visibilitychange", onVisibilityChange);
    cleanups.push(() => {
      try {
        doc.removeEventListener("visibilitychange", onVisibilityChange);
      } catch {
        // Ignore DOM teardown errors
      }
    });
  }

  const win = typeof window !== "undefined" ? window : undefined;
  if (
    win &&
    typeof win.addEventListener === "function" &&
    typeof win.removeEventListener === "function"
  ) {
    const onFocus = () => {
      onVisible();
    };
    win.addEventListener("focus", onFocus);
    cleanups.push(() => {
      try {
        win.removeEventListener("focus", onFocus);
      } catch {
        // Ignore window teardown errors
      }
    });
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}

/**
 * Creates an isolated activity date clock sharing a single midnight timeout
 * and a single foreground/visibility listener across any number of subscribers.
 */
export function createActivityDateClock(
  deps: ActivityDateClockDeps = {}
): ActivityDateClock {
  const getNow = deps.now ?? (() => new Date());
  const getDateKey = deps.getDateKey ?? activityDateKey;
  const computeRawDelay = deps.msUntilNextMidnight ?? msUntilNextLocalMidnight;
  const setTimer =
    deps.setTimeout ?? ((callback: () => void, ms: number) => globalThis.setTimeout(callback, ms));
  const clearTimer =
    deps.clearTimeout ?? ((handle: TimeoutHandle) => globalThis.clearTimeout(handle));
  const subscribeAppState = deps.subscribeAppState ?? defaultSubscribeAppState;
  const subscribeVisibility = deps.subscribeVisibility ?? defaultSubscribeVisibility;
  const earlyWakeupFloorMs =
    deps.earlyWakeupFloorMs !== undefined && Number.isFinite(deps.earlyWakeupFloorMs)
      ? Math.max(1, Math.floor(deps.earlyWakeupFloorMs))
      : DEFAULT_EARLY_WAKEUP_FLOOR_MS;

  const listeners = new Set<ActivityDateListener>();
  let snapshot = getDateKey(getNow());
  let timerHandle: TimeoutHandle | null = null;
  let timerToken = 0;
  let appStateUnsub: Unsubscribe | null = null;
  let visibilityUnsub: Unsubscribe | null = null;
  let isStarted = false;

  const computeDelay = (now: Date): number => {
    const raw = computeRawDelay(now);
    if (!Number.isFinite(raw) || raw <= 0) {
      return 1;
    }
    return Math.min(MAX_TIMEOUT_MS, Math.ceil(raw));
  };

  const clearPendingTimer = () => {
    timerToken++;
    if (timerHandle !== null) {
      const handle = timerHandle;
      timerHandle = null;
      clearTimer(handle);
    }
  };

  const stopRuntime = () => {
    clearPendingTimer();
    if (appStateUnsub) {
      const unsub = appStateUnsub;
      appStateUnsub = null;
      unsub();
    }
    if (visibilityUnsub) {
      const unsub = visibilityUnsub;
      visibilityUnsub = null;
      unsub();
    }
    isStarted = false;
  };

  const checkAndNotify = (): boolean => {
    const nextKey = getDateKey(getNow());
    if (nextKey === snapshot) {
      return false;
    }
    snapshot = nextKey;
    for (const listener of Array.from(listeners)) {
      if (!listeners.has(listener)) continue;
      try {
        listener();
      } catch {
        // Isolate subscriber errors so remaining subscribers and clock rescheduling survive
      }
    }
    return true;
  };

  const scheduleNextMidnight = (isEarlyWakeupRetry = false) => {
    clearPendingTimer();
    if (listeners.size === 0) return;

    const token = timerToken;
    const rawDelay = computeDelay(getNow());
    const delay = isEarlyWakeupRetry
      ? Math.min(MAX_TIMEOUT_MS, Math.max(earlyWakeupFloorMs, rawDelay))
      : rawDelay;

    let fired = false;
    const handle = setTimer(() => {
      fired = true;
      if (token !== timerToken || listeners.size === 0) {
        return;
      }
      timerHandle = null;

      const changed = checkAndNotify();
      if (token !== timerToken || listeners.size === 0) {
        return;
      }

      // If the OS woke the timer before local midnight actually arrived,
      // reschedule with a small positive floor instead of missing rollover.
      scheduleNextMidnight(!changed);
    }, delay);

    if (!fired && token === timerToken && listeners.size > 0) {
      timerHandle = handle;
    }
  };

  const handleResume = () => {
    if (listeners.size === 0) return;
    const tokenBefore = timerToken;
    checkAndNotify();
    // Always reschedule on foreground resume even if the date stayed the same,
    // because OS sleep or clock/timezone edits invalidate the remaining delay.
    if (listeners.size > 0 && timerToken === tokenBefore) {
      scheduleNextMidnight(false);
    }
  };

  const startRuntime = () => {
    if (isStarted) return;
    isStarted = true;
    // Catch any midnight rollover that occurred while zero subscribers were active.
    snapshot = getDateKey(getNow());

    appStateUnsub = toUnsubscribe(
      subscribeAppState((nextState) => {
        if (nextState === undefined || nextState === "active") {
          handleResume();
        }
      })
    );

    visibilityUnsub = toUnsubscribe(
      subscribeVisibility(() => {
        handleResume();
      })
    );

    scheduleNextMidnight(false);
  };

  const subscribe = (listener: ActivityDateListener): Unsubscribe => {
    listeners.add(listener);
    if (!isStarted) {
      startRuntime();
    }

    let unsubscribed = false;
    return () => {
      if (unsubscribed) return;
      unsubscribed = true;
      listeners.delete(listener);
      if (listeners.size === 0) {
        stopRuntime();
      }
    };
  };

  const getSnapshot = (): string => {
    if (listeners.size === 0) {
      snapshot = getDateKey(getNow());
    }
    return snapshot;
  };

  const refresh = (): boolean => {
    if (listeners.size === 0) {
      const nextKey = getDateKey(getNow());
      const changed = nextKey !== snapshot;
      snapshot = nextKey;
      return changed;
    }
    const changed = checkAndNotify();
    if (listeners.size > 0) {
      scheduleNextMidnight(false);
    }
    return changed;
  };

  const dispose = () => {
    listeners.clear();
    stopRuntime();
  };

  const getSubscriberCount = (): number => listeners.size;

  return {
    subscribe,
    getSnapshot,
    refresh,
    dispose,
    getSubscriberCount,
  };
}

let defaultClock: ActivityDateClock | null = null;

function getDefaultClock(): ActivityDateClock {
  if (!defaultClock) {
    defaultClock = createActivityDateClock();
  }
  return defaultClock;
}

export function subscribeActivityDate(listener: ActivityDateListener): Unsubscribe {
  return getDefaultClock().subscribe(listener);
}

export function getActivityDateSnapshot(): string {
  return getDefaultClock().getSnapshot();
}

export function refreshActivityDate(): boolean {
  return getDefaultClock().refresh();
}

export function resetActivityDateClockForTests(): void {
  if (defaultClock) {
    defaultClock.dispose();
    defaultClock = null;
  }
}
