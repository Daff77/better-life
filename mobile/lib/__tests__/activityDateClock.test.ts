import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import React from "react";
import {
  MAX_TIMEOUT_MS,
  createActivityDateClock,
  getActivityDateSnapshot,
  msUntilNextLocalMidnight,
  refreshActivityDate,
  resetActivityDateClockForTests,
  subscribeActivityDate,
} from "../activityDateClock";
import { activityDateKey } from "../activityDomain";

interface FakeTimerEntry {
  id: number;
  callback: () => void;
  delayMs: number;
  fireAtMs: number;
}

function createClockTestHarness(initialDate: Date) {
  let currentMs = initialDate.getTime();
  let nextTimerId = 1;
  const activeTimers = new Map<number, FakeTimerEntry>();
  const scheduledDelays: number[] = [];
  let setTimeoutCalls = 0;
  let clearTimeoutCalls = 0;

  let appStateListener: ((state?: string) => void) | null = null;
  let appStateSubscribeCalls = 0;
  let appStateUnsubscribeCalls = 0;

  let visibilityListener: (() => void) | null = null;
  let visibilitySubscribeCalls = 0;
  let visibilityUnsubscribeCalls = 0;

  const clock = createActivityDateClock({
    now: () => new Date(currentMs),
    setTimeout: (callback, ms) => {
      setTimeoutCalls++;
      scheduledDelays.push(ms);
      const id = nextTimerId++;
      activeTimers.set(id, {
        id,
        callback,
        delayMs: ms,
        fireAtMs: currentMs + ms,
      });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout: (handle) => {
      clearTimeoutCalls++;
      activeTimers.delete(handle as unknown as number);
    },
    subscribeAppState: (onChange) => {
      appStateSubscribeCalls++;
      appStateListener = onChange;
      return {
        remove: () => {
          appStateUnsubscribeCalls++;
          if (appStateListener === onChange) {
            appStateListener = null;
          }
        },
      };
    },
    subscribeVisibility: (onVisible) => {
      visibilitySubscribeCalls++;
      visibilityListener = onVisible;
      return () => {
        visibilityUnsubscribeCalls++;
        if (visibilityListener === onVisible) {
          visibilityListener = null;
        }
      };
    },
  });

  const advanceTo = (date: Date) => {
    currentMs = date.getTime();
  };

  const advanceBy = (ms: number) => {
    currentMs += ms;
  };

  const fireOnlyActiveTimer = () => {
    assert.equal(activeTimers.size, 1, "Expected exactly one active midnight timer");
    const [entry] = Array.from(activeTimers.values());
    activeTimers.delete(entry.id);
    entry.callback();
  };

  const emitAppState = (state?: string) => {
    assert.ok(appStateListener, "Expected an active AppState listener");
    appStateListener(state);
  };

  const emitVisibility = () => {
    assert.ok(visibilityListener, "Expected an active visibility listener");
    visibilityListener();
  };

  return {
    clock,
    advanceTo,
    advanceBy,
    fireOnlyActiveTimer,
    emitAppState,
    emitVisibility,
    getActiveTimerCount: () => activeTimers.size,
    getOnlyScheduledDelay: () => {
      assert.equal(activeTimers.size, 1);
      return Array.from(activeTimers.values())[0].delayMs;
    },
    getStats: () => ({
      setTimeoutCalls,
      clearTimeoutCalls,
      scheduledDelays: [...scheduledDelays],
      appStateSubscribeCalls,
      appStateUnsubscribeCalls,
      hasAppStateListener: appStateListener !== null,
      visibilitySubscribeCalls,
      visibilityUnsubscribeCalls,
      hasVisibilityListener: visibilityListener !== null,
    }),
  };
}

test("msUntilNextLocalMidnight handles exact midnight math, DST short/long days, midnight-skip DST, clamping, and invalid dates", () => {
  const originalTz = process.env.TZ;
  try {
    // Standard day calculations
    assert.equal(msUntilNextLocalMidnight(new Date(2026, 10, 16, 23, 59, 59, 500)), 500);
    assert.equal(msUntilNextLocalMidnight(new Date(2026, 10, 16, 23, 59, 59, 999)), 1);
    assert.equal(msUntilNextLocalMidnight(new Date(2026, 10, 16, 0, 0, 0, 0)), 86_400_000);

    // DST transitions in America/New_York
    process.env.TZ = "America/New_York";
    // Spring-forward (23-hour calendar day: 2026-03-08)
    assert.equal(
      msUntilNextLocalMidnight(new Date(2026, 2, 8, 0, 0, 0, 0)),
      23 * 60 * 60 * 1000
    );
    // Fall-back (25-hour calendar day: 2026-11-01)
    assert.equal(
      msUntilNextLocalMidnight(new Date(2026, 10, 1, 0, 0, 0, 0)),
      25 * 60 * 60 * 1000
    );

    // Midnight-skipping DST (America/Sao_Paulo 2018-11-03 23:30 -> 2018-11-04 01:00 = 30 min)
    process.env.TZ = "America/Sao_Paulo";
    assert.equal(
      msUntilNextLocalMidnight(new Date(2018, 10, 3, 23, 30, 0, 0)),
      30 * 60 * 1000
    );

    // Invalid Date falls back to a safe finite positive delay
    const invalidDelay = msUntilNextLocalMidnight(new Date(Number.NaN));
    assert.ok(Number.isFinite(invalidDelay) && invalidDelay > 0 && invalidDelay <= MAX_TIMEOUT_MS);

    // Clamping for extreme synthetic Date differences exceeding 32-bit setTimeout limit
    const hugeFakeNow = new Date(2026, 10, 16, 0, 0, 0, 0);
    Object.defineProperty(hugeFakeNow, "getTime", {
      value: () => new Date(2026, 10, 16, 0, 0, 0, 0).getTime() - MAX_TIMEOUT_MS - 5000,
    });
    assert.equal(msUntilNextLocalMidnight(hugeFakeNow), MAX_TIMEOUT_MS);

    // Non-positive anomalous diff is clamped to 1ms
    const futureFakeNow = new Date(2026, 10, 16, 0, 0, 0, 0);
    Object.defineProperty(futureFakeNow, "getTime", {
      value: () => new Date(2026, 10, 18, 0, 0, 0, 0).getTime(),
    });
    assert.equal(msUntilNextLocalMidnight(futureFakeNow), 1);
  } finally {
    if (originalTz === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTz;
    }
  }
});

test("multiple concurrent subscribers share ONE timer and ONE AppState/visibility listener and clean up to zero on unsubscribe", () => {
  const h = createClockTestHarness(new Date(2026, 10, 16, 14, 0, 0, 0));

  assert.equal(h.getActiveTimerCount(), 0);
  assert.equal(h.getStats().hasAppStateListener, false);
  assert.equal(h.getStats().hasVisibilityListener, false);
  assert.equal(h.clock.getSnapshot(), "2026-11-16");

  const counts = [0, 0, 0, 0, 0, 0];
  const unsubs = counts.map((_, idx) =>
    h.clock.subscribe(() => {
      counts[idx]++;
    })
  );

  assert.equal(h.clock.getSubscriberCount(), 6);
  assert.equal(h.getActiveTimerCount(), 1, "6 subscribers must share exactly 1 timer");
  assert.equal(h.getStats().setTimeoutCalls, 1);
  assert.equal(h.getStats().appStateSubscribeCalls, 1);
  assert.equal(h.getStats().visibilitySubscribeCalls, 1);
  assert.equal(h.getStats().hasAppStateListener, true);
  assert.equal(h.getStats().hasVisibilityListener, true);

  // Unsubscribing first 5 keeps the single timer & listeners active
  for (let i = 0; i < 5; i++) {
    unsubs[i]();
    // Repeated unsubscribe must be a safe no-op
    unsubs[i]();
  }
  assert.equal(h.clock.getSubscriberCount(), 1);
  assert.equal(h.getActiveTimerCount(), 1);
  assert.equal(h.getStats().hasAppStateListener, true);
  assert.equal(h.getStats().hasVisibilityListener, true);

  // Unsubscribing final subscriber clears timer and removes all listeners
  unsubs[5]();
  assert.equal(h.clock.getSubscriberCount(), 0);
  assert.equal(h.getActiveTimerCount(), 0);
  assert.equal(h.getStats().clearTimeoutCalls, 1);
  assert.equal(h.getStats().appStateUnsubscribeCalls, 1);
  assert.equal(h.getStats().visibilityUnsubscribeCalls, 1);
  assert.equal(h.getStats().hasAppStateListener, false);
  assert.equal(h.getStats().hasVisibilityListener, false);

  // While unsubscribed across midnight, getSnapshot() still reflects the new calendar day
  h.advanceTo(new Date(2026, 10, 17, 1, 0, 0, 0));
  assert.equal(h.clock.getSnapshot(), "2026-11-17");
  assert.equal(h.getActiveTimerCount(), 0);

  // Re-subscribing later cleanly restarts 1 timer and 1 listener set
  const resubUnsub = h.clock.subscribe(() => {});
  assert.equal(h.getActiveTimerCount(), 1);
  assert.equal(h.getStats().appStateSubscribeCalls, 2);
  assert.equal(h.getStats().visibilitySubscribeCalls, 2);
  resubUnsub();
  assert.equal(h.getActiveTimerCount(), 0);
});

test("exact midnight rollover, early OS wakeup jitter retry, and multi-day chaining", () => {
  const h = createClockTestHarness(new Date(2026, 10, 16, 23, 59, 59, 500));

  const seenSnapshots: string[][] = [[], []];
  const unsub1 = h.clock.subscribe(() => seenSnapshots[0].push(h.clock.getSnapshot()));
  const unsub2 = h.clock.subscribe(() => seenSnapshots[1].push(h.clock.getSnapshot()));

  assert.equal(h.clock.getSnapshot(), "2026-11-16");
  assert.equal(h.getOnlyScheduledDelay(), 500);

  // 1. Simulate OS firing the timer 20ms early at 23:59:59.980
  h.advanceBy(480);
  h.fireOnlyActiveTimer();

  assert.equal(h.clock.getSnapshot(), "2026-11-16");
  assert.deepEqual(seenSnapshots[0], []);
  assert.deepEqual(seenSnapshots[1], []);
  assert.equal(h.getActiveTimerCount(), 1, "Must schedule retry timer instead of missing midnight");
  assert.equal(
    h.getOnlyScheduledDelay(),
    50,
    "Early wakeup retry should clamp tiny remaining delay to positive floor (50ms)"
  );

  // 2. Advance 50ms past midnight -> 2026-11-17 00:00:00.030 and fire retry timer
  h.advanceBy(50);
  h.fireOnlyActiveTimer();

  assert.equal(h.clock.getSnapshot(), "2026-11-17");
  assert.deepEqual(seenSnapshots[0], ["2026-11-17"]);
  assert.deepEqual(seenSnapshots[1], ["2026-11-17"]);
  assert.equal(h.getActiveTimerCount(), 1);
  assert.equal(
    h.getOnlyScheduledDelay(),
    msUntilNextLocalMidnight(new Date(2026, 10, 17, 0, 0, 0, 30))
  );

  // 3. Multi-day chaining: advance to exact next midnight 2026-11-18 00:00:00.000 and fire
  h.advanceTo(new Date(2026, 10, 18, 0, 0, 0, 0));
  h.fireOnlyActiveTimer();

  assert.equal(h.clock.getSnapshot(), "2026-11-18");
  assert.deepEqual(seenSnapshots[0], ["2026-11-17", "2026-11-18"]);
  assert.deepEqual(seenSnapshots[1], ["2026-11-17", "2026-11-18"]);
  assert.equal(h.getActiveTimerCount(), 1);
  assert.equal(
    h.getOnlyScheduledDelay(),
    msUntilNextLocalMidnight(new Date(2026, 10, 18, 0, 0, 0, 0))
  );

  unsub1();
  unsub2();
  assert.equal(h.getActiveTimerCount(), 0);
});

test("overnight sleep / AppState active wakeup emits new date and reschedules midnight timer; same-day visibility resume reschedules cleanly", () => {
  const h = createClockTestHarness(new Date(2026, 10, 16, 22, 0, 0, 0));
  const notifications: string[] = [];
  const unsub = h.clock.subscribe(() => {
    notifications.push(h.clock.getSnapshot());
  });

  assert.equal(h.getOnlyScheduledDelay(), 2 * 60 * 60 * 1000);

  // Transition to background should not spuriously notify or remove the timer
  h.emitAppState("background");
  assert.deepEqual(notifications, []);
  assert.equal(h.getActiveTimerCount(), 1);

  // Overnight sleep across midnight, then resume active at 07:30:00 on 2026-11-17
  h.advanceTo(new Date(2026, 10, 17, 7, 30, 0, 0));
  h.emitAppState("active");

  assert.equal(h.clock.getSnapshot(), "2026-11-17");
  assert.deepEqual(notifications, ["2026-11-17"]);
  assert.equal(h.getActiveTimerCount(), 1);
  assert.equal(
    h.getOnlyScheduledDelay(),
    msUntilNextLocalMidnight(new Date(2026, 10, 17, 7, 30, 0, 0))
  );

  // Same-day clock/timezone shift + web visibility resume must NOT redundantly notify,
  // but MUST reschedule the single midnight timer to the new remaining duration.
  h.advanceTo(new Date(2026, 10, 17, 19, 0, 0, 0));
  h.emitVisibility();

  assert.equal(h.clock.getSnapshot(), "2026-11-17");
  assert.deepEqual(notifications, ["2026-11-17"]);
  assert.equal(h.getActiveTimerCount(), 1);
  assert.equal(h.getOnlyScheduledDelay(), 5 * 60 * 60 * 1000);

  unsub();
});

test("module singleton shares one RN AppState + DOM listener across subscribers and rolls over under mocked timers", () => {
  const originalWindow = (globalThis as any).window;
  const originalDocument = (globalThis as any).document;
  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const originalLoad = loader._load;

  let appStateListeners: Array<(state: string) => void> = [];
  let docListeners: Array<() => void> = [];
  let winListeners: Array<() => void> = [];
  let appStateAddCount = 0;
  let appStateRemoveCount = 0;

  (globalThis as any).document = {
    visibilityState: "visible",
    addEventListener: (event: string, cb: () => void) => {
      if (event === "visibilitychange") docListeners.push(cb);
    },
    removeEventListener: (event: string, cb: () => void) => {
      if (event === "visibilitychange") {
        docListeners = docListeners.filter((item) => item !== cb);
      }
    },
  };
  (globalThis as any).window = {
    addEventListener: (event: string, cb: () => void) => {
      if (event === "focus") winListeners.push(cb);
    },
    removeEventListener: (event: string, cb: () => void) => {
      if (event === "focus") {
        winListeners = winListeners.filter((item) => item !== cb);
      }
    },
  };

  const moduleMock = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") {
        return {
          Platform: { OS: "ios" },
          AppState: {
            addEventListener: (type: string, cb: (state: string) => void) => {
              assert.equal(type, "change");
              appStateAddCount++;
              appStateListeners.push(cb);
              return {
                remove: () => {
                  appStateRemoveCount++;
                  appStateListeners = appStateListeners.filter((item) => item !== cb);
                },
              };
            },
          },
        };
      }
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  resetActivityDateClockForTests();
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const start = new Date(2026, 10, 16, 23, 59, 59, 500);
    mock.timers.setTime(start.getTime());

    assert.equal(getActivityDateSnapshot(), "2026-11-16");

    const hits = [0, 0, 0, 0, 0];
    const unsubs = hits.map((_, idx) =>
      subscribeActivityDate(() => {
        hits[idx]++;
      })
    );

    assert.equal(appStateAddCount, 1);
    assert.equal(appStateListeners.length, 1);
    assert.equal(docListeners.length, 1);
    assert.equal(winListeners.length, 1);

    mock.timers.tick(500);
    assert.equal(getActivityDateSnapshot(), "2026-11-17");
    assert.deepEqual(hits, [1, 1, 1, 1, 1]);

    // Manual refresh when date changed externally updates snapshot too
    mock.timers.setTime(new Date(2026, 10, 18, 8, 0, 0, 0).getTime());
    assert.equal(refreshActivityDate(), true);
    assert.equal(getActivityDateSnapshot(), "2026-11-18");
    assert.deepEqual(hits, [2, 2, 2, 2, 2]);

    for (const unsub of unsubs) unsub();
    assert.equal(appStateRemoveCount, 1);
    assert.equal(appStateListeners.length, 0);
    assert.equal(docListeners.length, 0);
    assert.equal(winListeners.length, 0);
  } finally {
    resetActivityDateClockForTests();
    mock.timers.reset();
    moduleMock.mock.restore();
    (globalThis as any).window = originalWindow;
    (globalThis as any).document = originalDocument;
  }
});

test("useActivityIdentity exports cleanly, resolves account & shared date snapshot, and activityDateClock contains zero setInterval polling", async () => {
  const clockSource = fs.readFileSync(
    path.resolve(__dirname, "../activityDateClock.ts"),
    "utf8"
  );
  const hookSource = fs.readFileSync(
    path.resolve(__dirname, "../../hooks/useActivityIdentity.ts"),
    "utf8"
  );
  assert.equal(/\bsetInterval\b/.test(clockSource), false, "activityDateClock must not use setInterval");
  assert.equal(/\bsetInterval\b/.test(hookSource), false, "useActivityIdentity must not use setInterval");

  const originalWindow = (globalThis as any).window;
  const values = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
      removeItem: (k: string) => values.delete(k),
    },
  };

  let appStateAddCount = 0;
  let appStateRemoveCount = 0;

  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const originalLoad = loader._load;
  const moduleMock = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") {
        return {
          Platform: { OS: "web" },
          AppState: {
            addEventListener: () => {
              appStateAddCount++;
              return {
                remove: () => {
                  appStateRemoveCount++;
                },
              };
            },
          },
        };
      }
      if (name === "expo-constants") return { __esModule: true, default: {} };
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  resetActivityDateClockForTests();
  try {
    const { useActivityIdentity } = require("../../hooks/useActivityIdentity") as typeof import("../../hooks/useActivityIdentity");
    const { useAuthStore } = require("../../stores/useAuthStore") as typeof import("../../stores/useAuthStore");
    const { renderToStaticMarkup } = require("react-dom/server") as {
      renderToStaticMarkup: (element: React.ReactElement) => string;
    };

    assert.equal(typeof useActivityIdentity, "function");

    // 1. Real React 19 SSR render sanity check (useSyncExternalStore uses getServerSnapshot)
    function Probe() {
      const identity = useActivityIdentity();
      return React.createElement("span", null, `${identity.account}:${identity.date}`);
    }

    const expectedDate = activityDateKey();
    assert.equal(
      renderToStaticMarkup(React.createElement(Probe)),
      `<span>guest:${expectedDate}</span>`
    );

    // 2. Client hook behavior check: account selector, shared clock subscription across 5 hooks,
    //    midnight rollover propagation, and clean teardown on unmount.
    const unsubs: Array<() => void> = [];
    let invalidations = 0;
    const useSyncMock = mock.method(
      React,
      "useSyncExternalStore",
      <T,>(
        subscribe: (onStoreChange: () => void) => () => void,
        getSnapshot: () => T
      ): T => {
        unsubs.push(
          subscribe(() => {
            invalidations++;
          })
        );
        return getSnapshot();
      }
    );
    const useMemoMock = mock.method(
      React,
      "useMemo",
      <T,>(factory: () => T): T => factory()
    );
    const useCallbackMock = mock.method(
      React,
      "useCallback",
      <T extends (...args: never[]) => unknown>(fn: T): T => fn
    );
    const useDebugValueMock = mock.method(React, "useDebugValue", () => {});

    mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      mock.timers.setTime(new Date(2026, 10, 16, 23, 59, 59, 500).getTime());
      resetActivityDateClockForTests();

      useAuthStore.setState({ user: null });
      const guestIdentity = useActivityIdentity();
      assert.deepEqual(guestIdentity, { account: "guest", date: "2026-11-16" });

      useAuthStore.setState({
        user: {
          id: "",
          name: "Budi",
          email: "budi@example.com",
          isAuthenticated: true,
        },
      });
      const emailIdentity = useActivityIdentity();
      assert.deepEqual(emailIdentity, { account: "budi@example.com", date: "2026-11-16" });

      useAuthStore.setState({
        user: {
          id: "user-42",
          name: "Budi",
          email: "budi@example.com",
          isAuthenticated: true,
        },
      });
      const idIdentity = useActivityIdentity();
      assert.deepEqual(idIdentity, { account: "user-42", date: "2026-11-16" });

      // Mount two more instances (5 total hook calls -> 5 auth + 5 date subscriptions)
      useActivityIdentity();
      useActivityIdentity();

      assert.equal(appStateAddCount, 1, "5 mounted useActivityIdentity hooks must share 1 AppState listener");

      const invalidationsBeforeMidnight = invalidations;
      mock.timers.tick(500);
      assert.equal(
        invalidations - invalidationsBeforeMidnight,
        5,
        "All 5 mounted useActivityIdentity hooks should be notified on midnight rollover"
      );

      const afterMidnightIdentity = useActivityIdentity();
      assert.deepEqual(afterMidnightIdentity, { account: "user-42", date: "2026-11-17" });
    } finally {
      for (const unsub of unsubs) unsub();
      resetActivityDateClockForTests();
      mock.timers.reset();
      useDebugValueMock.mock.restore();
      useCallbackMock.mock.restore();
      useMemoMock.mock.restore();
      useSyncMock.mock.restore();
    }
    assert.equal(appStateRemoveCount, 1, "Unmounting all useActivityIdentity hooks must remove the AppState listener");
  } finally {
    resetActivityDateClockForTests();
    moduleMock.mock.restore();
    (globalThis as any).window = originalWindow;
  }
});
