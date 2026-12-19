import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import fs from "node:fs";
import path from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { emptyActivity } from "../activityDomain";
import { ActivityStats } from "../schemas";

function clearModuleCacheMatching(substrings: string[]) {
  for (const key of Object.keys(require.cache)) {
    if (substrings.some((s) => key.includes(s))) {
      delete require.cache[key];
    }
  }
}

describe("Phase 1 Activity, Weekly Summary & Sensor Performance", () => {
  it("1. activityApi.setSensorSteps is a true no-op on non-increasing or invalid steps and writes immediately on increase", async () => {
    const storeMap = new Map<string, string>();
    let setCalls = 0;
    const secureStore = {
      getItemAsync: async (key: string) => storeMap.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => {
        setCalls++;
        storeMap.set(key, value);
      },
      deleteItemAsync: async (key: string) => {
        storeMap.delete(key);
      },
    };

    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "ios" } };
        if (name === "expo-secure-store") return secureStore;
        if (name === "@/lib/sessionStorage") {
          return {
            sessionStorage: {
              getSession: async () => ({
                token: "tok-sensor-noop",
                user: { id: "u-noop", email: "noop@example.test" },
              }),
            },
          };
        }
        if (name === "@/lib/api/config") return { API_BASE_URL: "http://localhost:4000/api" };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    const putCalls: Array<{ url: string; body: any }> = [];
    const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init: any = {}) => {
      const url = String(urlInput);
      const method = String(init.method || "GET").toUpperCase();
      if (method === "PUT") {
        putCalls.push({ url, body: JSON.parse(String(init.body)) });
      }
      return Response.json({
        steps: 600,
        sensorSteps: 600,
        manualSteps: 0,
        waterGlasses: 0,
        stepGoal: 6000,
        waterGoal: 8,
      });
    });

    try {
      clearModuleCacheMatching(["activityApi", "accountScope", "journalStorage"]);
      const {
        activityApi,
        configureActivitySyncForTests,
        resetActivitySyncForTests,
      } = require("../api/activityApi") as typeof import("../api/activityApi");

      configureActivitySyncForTests({ sensorSyncThrottleMs: 50 });

      // 0 on empty day (stored sensorSteps === 0) -> zero writes, zero PUTs
      const zeroRes = await activityApi.setSensorSteps("u-noop", "2026-12-18", 0);
      assert.equal(zeroRes.steps, 0);
      assert.equal(setCalls, 0);
      assert.equal(putCalls.length, 0);

      // Invalid/negative inputs -> zero writes, zero PUTs
      await activityApi.setSensorSteps("u-noop", "2026-12-18", -25);
      await activityApi.setSensorSteps("u-noop", "2026-12-18", Number.NaN);
      await activityApi.setSensorSteps("u-noop", "2026-12-18", Number.POSITIVE_INFINITY);
      assert.equal(setCalls, 0);
      assert.equal(putCalls.length, 0);

      // Increasing steps -> immediate local write (daily key + pending patch map), throttled server sync
      const incRes = await activityApi.setSensorSteps("u-noop", "2026-12-18", 600);
      assert.equal(incRes.steps, 600);
      assert.equal(await activityApi.getSensorSteps("u-noop", "2026-12-18"), 600);
      assert.equal(setCalls, 2);
      assert.equal(putCalls.length, 0, "Server PUT should be throttled rather than immediate");

      // Non-increasing calls after 600 -> zero additional writes, zero PUTs
      const writesBeforeNoops = setCalls;
      assert.equal((await activityApi.setSensorSteps("u-noop", "2026-12-18", 600)).steps, 600);
      assert.equal((await activityApi.setSensorSteps("u-noop", "2026-12-18", 450)).steps, 600);
      assert.equal(setCalls, writesBeforeNoops);

      resetActivitySyncForTests();
    } finally {
      fetchMock.mock.restore();
      moduleMock.mock.restore();
    }
  });

  it("2. activityApi throttles/coalesces sensor PUTs while keeping flushSensorSync, flushPendingSync, setManualSteps, and addWater immediate", async () => {
    const storeMap = new Map<string, string>();
    const secureStore = {
      getItemAsync: async (key: string) => storeMap.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => {
        storeMap.set(key, value);
      },
      deleteItemAsync: async (key: string) => {
        storeMap.delete(key);
      },
    };

    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "ios" } };
        if (name === "expo-secure-store") return secureStore;
        if (name === "@/lib/sessionStorage") {
          return {
            sessionStorage: {
              getSession: async () => ({
                token: "tok-throttle",
                user: { id: "u-throttle", email: "throttle@example.test" },
              }),
            },
          };
        }
        if (name === "@/lib/api/config") return { API_BASE_URL: "http://localhost:4000/api" };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    let serverState = {
      steps: 0,
      sensorSteps: 0,
      manualSteps: 0,
      waterGlasses: 0,
      stepGoal: 6000,
      waterGoal: 8,
    };
    let offline = false;
    const requests: Array<{ url: string; method: string; body: any }> = [];
    const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init: any = {}) => {
      if (offline) throw new TypeError("Offline");
      const url = String(urlInput);
      const method = String(init.method || "GET").toUpperCase();
      const body = init.body ? JSON.parse(String(init.body)) : null;
      requests.push({ url, method, body });

      if (url.includes("/activity/water") && method === "POST") {
        serverState = {
          ...serverState,
          waterGlasses: serverState.waterGlasses + (body?.glasses ?? 0),
        };
        return Response.json(serverState);
      }
      if (url.includes("/activity") && method === "PUT") {
        const nextSensor = body?.sensorSteps ?? serverState.sensorSteps;
        const nextManual = body?.manualSteps ?? serverState.manualSteps;
        serverState = {
          ...serverState,
          sensorSteps: nextSensor,
          manualSteps: nextManual,
          steps: Math.max(nextSensor, nextManual),
        };
        return Response.json(serverState);
      }
      return Response.json(serverState);
    });

    try {
      clearModuleCacheMatching(["activityApi", "accountScope", "journalStorage"]);
      const {
        activityApi,
        configureActivitySyncForTests,
        resetActivitySyncForTests,
        subscribeActivityServerSync,
      } = require("../api/activityApi") as typeof import("../api/activityApi");

      configureActivitySyncForTests({ sensorSyncThrottleMs: 40 });

      const syncEvents: Array<{ source?: string; affectsWeeklySummary?: boolean }> = [];
      const unsub = subscribeActivityServerSync((_acc, _date, _stats, meta) => {
        syncEvents.push({
          source: meta?.source,
          affectsWeeklySummary: meta?.affectsWeeklySummary,
        });
      });

      try {
        // Rapidly burst 5 sensor updates -> coalesced into 1 PUT after throttle window
        await activityApi.setSensorSteps("u-throttle", "2026-12-18", 100);
        await activityApi.setSensorSteps("u-throttle", "2026-12-18", 110);
        await activityApi.setSensorSteps("u-throttle", "2026-12-18", 120);
        await activityApi.setSensorSteps("u-throttle", "2026-12-18", 130);
        await activityApi.setSensorSteps("u-throttle", "2026-12-18", 140);

        assert.equal(
          requests.length,
          0,
          "Rapid sensor updates must coalesce instead of firing immediate PUTs"
        );
        assert.equal(await activityApi.getSensorSteps("u-throttle", "2026-12-18"), 140);

        await new Promise((r) => setTimeout(r, 85));
        assert.equal(requests.length, 1, "Throttled burst should result in exactly 1 PUT");
        assert.equal(requests[0].body.sensorSteps, 140);
        assert.deepEqual(syncEvents[0], {
          source: "sensor",
          affectsWeeklySummary: false,
        });

        // flushSensorSync flushes immediately without waiting for throttle window
        await activityApi.setSensorSteps("u-throttle", "2026-12-18", 200);
        assert.equal(requests.length, 1);
        await activityApi.flushSensorSync("u-throttle");
        assert.equal(requests.length, 2);
        assert.equal(requests[1].body.sensorSteps, 200);
        assert.deepEqual(syncEvents[1], {
          source: "sensor",
          affectsWeeklySummary: false,
        });

        // Wait past throttle window to prove timer was cancelled and no duplicate PUT fires
        await new Promise((r) => setTimeout(r, 70));
        assert.equal(requests.length, 2);

        // setManualSteps & addWater sync immediately and mark affectsWeeklySummary: true
        await activityApi.setManualSteps("u-throttle", "2026-12-18", 350);
        await activityApi.addWater("u-throttle", "2026-12-18", 1);
        await new Promise((r) => setTimeout(r, 25));

        const manualPut = requests.find((r) => r.method === "PUT" && r.body.manualSteps === 350);
        const waterPost = requests.find((r) => r.method === "POST" && r.url.includes("/activity/water"));
        assert.ok(manualPut, "setManualSteps must sync immediately");
        assert.ok(waterPost, "addWater must sync immediately");
        assert.ok(
          syncEvents.some((e) => e.affectsWeeklySummary === true),
          "Manual/water syncs must flag affectsWeeklySummary: true"
        );

        // Offline sensor update + flushPendingSync recovery marks recovery & affectsWeeklySummary: true
        offline = true;
        await activityApi.setSensorSteps("u-throttle", "2026-12-18", 410);
        await new Promise((r) => setTimeout(r, 60));
        offline = false;
        const countBeforeRecovery = syncEvents.length;
        await activityApi.flushPendingSync("u-throttle");
        assert.equal(syncEvents.length, countBeforeRecovery + 1);
        assert.deepEqual(syncEvents[syncEvents.length - 1], {
          source: "recovery",
          affectsWeeklySummary: true,
        });
      } finally {
        unsub();
        resetActivitySyncForTests();
      }
    } finally {
      fetchMock.mock.restore();
      moduleMock.mock.restore();
    }
  });

  it("3. useStepTracking controller skips no-op baseline, batches writes by 10s/25 steps, and flushes on background/dispose/midnight", async () => {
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
            Platform: { OS: "ios" },
            AppState: { currentState: "active", addEventListener: () => ({ remove: () => {} }) },
          };
        }
        if (name === "expo-constants") return { __esModule: true, default: {} };
        if (name === "expo-sensors") return { Pedometer: {} };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearModuleCacheMatching(["useStepTracking"]);
      const { createStepTrackingController } = require("../../hooks/useStepTracking") as typeof import("../../hooks/useStepTracking");

      let todayKey = "2026-12-18";
      let appState: string | null = "active";
      let sensorCallback: (steps: number) => void = () => assert.fail("Sensor not subscribed");
      let removedListener = false;
      const savedWrites: Array<{ account: string; date: string; total: number; flushServerSync?: boolean }> = [];
      const flushSyncCalls: string[] = [];
      const queryUpdates: number[] = [];
      const storeStates: any[] = [];
      const scheduledTimers: Array<{ id: number; cb: () => void; ms: number; cleared: boolean }> = [];
      let nextTimerId = 1;

      const controller = createStepTrackingController({
        account: "u-walk",
        date: "2026-12-18",
        explicitRequest: false,
        disableRequested: false,
        getAppState: () => appState,
        getTodayDateKey: () => todayKey,
        getTrackingEnabled: async () => true,
        setTrackingEnabled: async () => {},
        getSensorSteps: async () => 500,
        setSensorSteps: async (account, date, total, options) => {
          savedWrites.push({
            account,
            date,
            total,
            flushServerSync: options?.flushServerSync,
          });
          return { ...emptyActivity(), steps: total };
        },
        flushSensorSync: async (account) => {
          flushSyncCalls.push(account);
        },
        stepAccess: async () => "ready",
        readStepHistory: async () => 400, // <= stored 500 -> baseline save skipped!
        watchSteps: (cb) => {
          sensorCallback = cb;
          return {
            remove: () => {
              removedListener = true;
            },
          };
        },
        onQueryStepsUpdate: (total, stats) => {
          if (!stats) queryUpdates.push(total);
        },
        setStoreState: (s) => storeStates.push(s),
        batchIntervalMs: 10_000,
        batchStepDelta: 25,
        setTimeoutFn: ((cb: () => void, ms: number) => {
          const entry = { id: nextTimerId++, cb, ms, cleared: false };
          scheduledTimers.push(entry);
          return entry.id as unknown as ReturnType<typeof setTimeout>;
        }) as typeof setTimeout,
        clearTimeoutFn: ((id: ReturnType<typeof setTimeout>) => {
          const entry = scheduledTimers.find((t) => t.id === (id as unknown as number));
          if (entry) entry.cleared = true;
        }) as typeof clearTimeout,
      });

      controller.startIfActive();
      // Wait microtasks for async start()
      await new Promise((r) => setTimeout(r, 15));

      assert.equal(savedWrites.length, 0, "Must skip save(baseline) when baseline <= stored");
      assert.ok(sensorCallback, "watchSteps should be subscribed");
      assert.equal(storeStates[storeStates.length - 1]?.status, "tracking");

      // Duplicate 0 count -> no UI update, no timer, no write
      sensorCallback!(0);
      assert.equal(queryUpdates.length, 0);
      assert.equal(scheduledTimers.length, 0);

      // Small increments (<25 delta) -> live UI updates, 1 batched 10s timer, zero immediate disk writes
      sensorCallback!(5);
      sensorCallback!(10);
      sensorCallback!(10); // duplicate count ignored
      assert.deepEqual(queryUpdates, [505, 510]);
      assert.equal(scheduledTimers.length, 1);
      assert.equal(scheduledTimers[0].ms, 10_000);
      assert.equal(savedWrites.length, 0);

      // Crossing >= 25 steps -> flushes immediately and clears timer
      sensorCallback!(25);
      await new Promise((r) => setTimeout(r, 5));
      assert.equal(savedWrites.length, 1);
      assert.deepEqual(savedWrites[0], {
        account: "u-walk",
        date: "2026-12-18",
        total: 525,
        flushServerSync: undefined,
      });
      assert.equal(scheduledTimers[0].cleared, true);

      // Next small increment arms new 10s timer, then AppState background flushes immediately with flushServerSync
      sensorCallback!(33); // 533 (delta 8 from 525)
      assert.equal(scheduledTimers.length, 2);
      appState = "background";
      controller.handleAppStateChange("background");
      await new Promise((r) => setTimeout(r, 5));

      assert.equal(removedListener, true);
      assert.equal(scheduledTimers[1].cleared, true);
      assert.equal(savedWrites.length, 2);
      assert.deepEqual(savedWrites[1], {
        account: "u-walk",
        date: "2026-12-18",
        total: 533,
        flushServerSync: true,
      });
      assert.equal(storeStates[storeStates.length - 1]?.status, "paused");

      // Backgrounding when pendingTotal is null still calls flushSensorSync immediately
      appState = "active";
      removedListener = false;
      controller.handleAppStateChange("active");
      await new Promise((r) => setTimeout(r, 15));
      appState = "background";
      controller.handleAppStateChange("background");
      await new Promise((r) => setTimeout(r, 5));
      assert.deepEqual(flushSyncCalls, ["u-walk"]);

      // Resume, step +4, then simulate midnight rollover + dispose()
      appState = "active";
      controller.handleAppStateChange("active");
      await new Promise((r) => setTimeout(r, 15));
      sensorCallback!(4); // 504 (baseline 500 from mock getSensorSteps)
      todayKey = "2026-12-19"; // midnight passed!
      sensorCallback!(15); // post-midnight callback on old controller MUST be ignored!
      assert.equal(
        queryUpdates[queryUpdates.length - 1],
        504,
        "Post-midnight callback must not pollute previous day"
      );

      // Dispose flushes pre-midnight pendingTotal (504) to 2026-12-18 with flushServerSync: true
      controller.dispose();
      await new Promise((r) => setTimeout(r, 5));
      assert.deepEqual(savedWrites[savedWrites.length - 1], {
        account: "u-walk",
        date: "2026-12-18",
        total: 504,
        flushServerSync: true,
      });
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("4. attachActivitySyncBridge deduplicates listeners per QueryClient and skips weekly-summary invalidations for sensor-only syncs", async () => {
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const activityListeners = new Set<any>();
    const journalListeners = new Set<() => void>();
    const bgListeners = new Set<() => void>();

    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") {
          return {
            Platform: { OS: "ios" },
            AppState: { currentState: "active", addEventListener: () => ({ remove: () => {} }) },
          };
        }
        if (name === "@/lib/api/activityApi") {
          return {
            activityApi: {},
            subscribeActivityServerSync: (cb: any) => {
              activityListeners.add(cb);
              return () => activityListeners.delete(cb);
            },
          };
        }
        if (name === "@/lib/journalSync") {
          return {
            subscribeJournalServerSync: (cb: () => void) => {
              journalListeners.add(cb);
              return () => journalListeners.delete(cb);
            },
          };
        }
        if (name === "@/lib/backgroundSync") {
          return {
            subscribeBackgroundSyncRefresh: (cb: () => void) => {
              bgListeners.add(cb);
              return () => bgListeners.delete(cb);
            },
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearModuleCacheMatching(["useActivityQuery", "useActivityIdentity", "activityDateClock"]);
      const {
        attachActivitySyncBridge,
        activityQueryKey,
        WEEKLY_SUMMARY_QUERY_KEY,
        WEEKLY_SUMMARY_STALE_TIME_MS,
      } = require("../../hooks/useActivityQuery") as typeof import("../../hooks/useActivityQuery");

      assert.ok(WEEKLY_SUMMARY_STALE_TIME_MS >= 30_000);

      const client = new QueryClient();
      const invalidatedKeys: unknown[] = [];
      const originalInvalidate = client.invalidateQueries.bind(client);
      client.invalidateQueries = (async (filters?: any, options?: any) => {
        invalidatedKeys.push(filters?.queryKey);
        return originalInvalidate(filters, options);
      }) as typeof client.invalidateQueries;

      // Simulate 4 mounted hooks sharing the same QueryClient
      const rel1 = attachActivitySyncBridge(client);
      const rel2 = attachActivitySyncBridge(client);
      const rel3 = attachActivitySyncBridge(client);
      const rel4 = attachActivitySyncBridge(client);

      assert.equal(activityListeners.size, 1);
      assert.equal(journalListeners.size, 1);
      assert.equal(bgListeners.size, 1);

      const updatedStats: ActivityStats = { ...emptyActivity(), steps: 1234 };
      for (const listener of activityListeners) {
        listener("acc-1", "2026-12-18", updatedStats, {
          source: "sensor",
          affectsWeeklySummary: false,
        });
      }
      assert.deepEqual(
        client.getQueryData(activityQueryKey("acc-1", "2026-12-18")),
        updatedStats
      );
      assert.equal(
        invalidatedKeys.length,
        0,
        "Sensor-only sync must NOT invalidate weekly-summary"
      );

      // Identical payload must preserve query data reference equality; stale sensor sync must not regress live steps
      const refBeforeDup = client.getQueryData(activityQueryKey("acc-1", "2026-12-18"));
      for (const listener of activityListeners) {
        listener("acc-1", "2026-12-18", { ...updatedStats }, {
          source: "sensor",
          affectsWeeklySummary: false,
        });
      }
      assert.equal(
        client.getQueryData(activityQueryKey("acc-1", "2026-12-18")),
        refBeforeDup,
        "Identical activity sync payload must preserve existing object reference"
      );

      client.setQueryData(activityQueryKey("acc-1", "2026-12-18"), {
        ...updatedStats,
        steps: 1260,
      });
      for (const listener of activityListeners) {
        listener("acc-1", "2026-12-18", updatedStats, {
          source: "sensor",
          affectsWeeklySummary: false,
        });
      }
      assert.equal(
        client.getQueryData<ActivityStats>(activityQueryKey("acc-1", "2026-12-18"))?.steps,
        1260,
        "Lagging sensor sync response must not regress higher live in-memory steps"
      );

      // Water / manual sync invalidates weekly-summary exactly ONCE
      for (const listener of activityListeners) {
        listener("acc-1", "2026-12-18", { ...updatedStats, waterGlasses: 2 }, {
          source: "water",
          affectsWeeklySummary: true,
        });
      }
      assert.equal(invalidatedKeys.length, 1);
      assert.deepEqual(invalidatedKeys[0], WEEKLY_SUMMARY_QUERY_KEY);

      // Journal sync invalidates weekly-summary exactly ONCE
      for (const listener of journalListeners) listener();
      assert.equal(invalidatedKeys.length, 2);

      // Background sync refresh invalidates activity & weekly-summary ONCE
      for (const listener of bgListeners) listener();
      assert.equal(invalidatedKeys.length, 4);

      rel1();
      rel2();
      rel3();
      assert.equal(activityListeners.size, 1, "Bridge stays active until last holder releases");
      rel4();
      assert.equal(activityListeners.size, 0, "Bridge cleans up when refCount reaches 0");
      assert.equal(journalListeners.size, 0);
      assert.equal(bgListeners.size, 0);
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("5. analyticsApi.getWeeklySummary local fallback uses cached local activity without HTTP calls & HomeScreen isolates live steps", async () => {
    const storeMap = new Map<string, string>();
    const secureStore = {
      getItemAsync: async (key: string) => storeMap.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => {
        storeMap.set(key, value);
      },
    };
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "ios" } };
        if (name === "expo-secure-store") return secureStore;
        if (name === "expo-constants") return { __esModule: true, default: {} };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    let fetchCount = 0;
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      fetchCount++;
      throw new TypeError("Offline");
    });

    try {
      clearModuleCacheMatching([
        "analyticsApi",
        "activityApi",
        "sessionStorage",
        "journalStorage",
        "accountScope",
      ]);
      const { analyticsApi } = require("../api/analyticsApi") as typeof import("../api/analyticsApi");
      const { activityApi } = require("../api/activityApi") as typeof import("../api/activityApi");
      const { journalRepository } = require("../journalRepository") as typeof import("../journalRepository");
      const readJournals = mock.method(journalRepository, "getJournalsInRange", async () => ({}));

      try {
        await activityApi.setManualSteps("signed-out", "2026-12-18", 2500);
        const summary = await analyticsApi.getWeeklySummary("2026-12-18");
        assert.equal(summary.endDate, "2026-12-18");
        assert.equal(summary.totalSteps, 2500);
        assert.equal(fetchCount, 0, "Local fallback must not fire 7 GET /api/activity calls");
      } finally {
        readJournals.mock.restore();
      }

      // Structural guarantees for Phase 1 dashboard isolation and polling removal
      const mobileRoot = path.resolve(__dirname, "../..");
      const indexSrc = fs.readFileSync(
        path.join(mobileRoot, "app/(app)/(tabs)/index.tsx"),
        "utf8"
      );
      const analyticsSrc = fs.readFileSync(
        path.join(mobileRoot, "app/(app)/analytics.tsx"),
        "utf8"
      );
      const gridSrc = fs.readFileSync(
        path.join(mobileRoot, "components/dashboard/ActivityMetricsGrid.tsx"),
        "utf8"
      );
      const queryHookSrc = fs.readFileSync(
        path.join(mobileRoot, "hooks/useActivityQuery.ts"),
        "utf8"
      );

      assert.doesNotMatch(indexSrc, /\buseActivityStats\b/);
      assert.doesNotMatch(indexSrc, /\buseStepTrackerStore\b/);
      assert.doesNotMatch(indexSrc, /\buseAddWaterMutation\b/);
      assert.doesNotMatch(indexSrc, /\bgetTodayDateKey\b/);
      assert.match(indexSrc, /\bActivityMetricsGrid\b/);
      assert.match(indexSrc, /\buseRefetchWeeklySummaryOnNutritionChange\b/);
      assert.match(analyticsSrc, /\buseRefetchWeeklySummaryOnNutritionChange\b/);
      assert.match(gridSrc, /React\.memo/);
      assert.match(gridSrc, /StepsMetricCard/);
      assert.match(gridSrc, /WaterMetricCard/);
      assert.doesNotMatch(queryHookSrc, /setInterval\s*\(/);
      assert.match(queryHookSrc, /useActivityIdentity/);
    } finally {
      fetchMock.mock.restore();
      moduleMock.mock.restore();
    }
  });
});
