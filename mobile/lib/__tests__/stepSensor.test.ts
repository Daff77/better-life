import { test, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { emptyActivity } from "../activityDomain";

test("sensor access handles web, Expo Go, permission denial, native history and listener cleanup", async () => {
  const platform = { OS: "web" };
  const constants = { executionEnvironment: "standalone" };
  let permission = { granted: true, canAskAgain: true };
  let available = true;
  let permissionRequests = 0;
  let removed = false;
  let callback: ((result: { steps: number }) => void) | undefined;
  let historyRequest: unknown;
  let healthPermission = false;
  let healthRequests = 0;
  const pedometer = {
    requestPermissionsAsync: async () => {
      permissionRequests++;
      return permission;
    },
    getPermissionsAsync: async () => permission,
    isAvailableAsync: async () => available,
    getStepCountAsync: async (start: Date, end: Date) => {
      historyRequest = { start, end };
      return { steps: 4567 };
    },
    watchStepCount: (handler: typeof callback) => {
      callback = handler;
      return {
        remove: () => {
          removed = true;
        },
      };
    },
  };
  const health = {
    initialize: async () => true,
    getGrantedPermissions: async () =>
      healthPermission ? [{ accessType: "read", recordType: "Steps" }] : [],
    requestPermission: async (requested: unknown) => {
      healthRequests++;
      assert.deepEqual(requested, [{ accessType: "read", recordType: "Steps" }]);
      healthPermission = true;
      return [{ accessType: "read", recordType: "Steps" }];
    },
    aggregateRecord: async (request: unknown) => {
      historyRequest = request;
      return { COUNT_TOTAL: 6789 };
    },
  };
  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const original = loader._load;
  const replacement = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: platform };
      if (name === "expo-constants") return { __esModule: true, default: constants };
      if (name === "expo-sensors") return { Pedometer: pedometer };
      if (name === "react-native-health-connect") return health;
      return original.apply(this, [name, ...args]);
    }
  );
  try {
    const sensor = require("../stepSensor") as typeof import("../stepSensor");
    assert.equal(await sensor.stepAccess(true), "unavailable");
    platform.OS = "android";
    constants.executionEnvironment = "storeClient";
    assert.equal(await sensor.stepAccess(true), "build-required");
    assert.equal(permissionRequests, 0);
    constants.executionEnvironment = "standalone";
    permission = { granted: false, canAskAgain: true };
    assert.equal(await sensor.stepAccess(true), "denied");
    permission.canAskAgain = false;
    assert.equal(await sensor.stepAccess(false), "blocked");
    permission.granted = true;
    available = false;
    assert.equal(await sensor.stepAccess(false), "history-only");
    available = true;
    assert.equal(await sensor.stepAccess(false), "ready");
    const start = new Date(2026, 10, 16, 0);
    const end = new Date(2026, 10, 16, 12);
    assert.equal(await sensor.readStepHistory(start, end), null);
    assert.equal(await sensor.readStepHistory(start, end, true), 6789);
    assert.equal(await sensor.readStepHistory(start, end, true), 6789);
    assert.equal(healthRequests, 1, "Refresh should reuse existing Health Connect permission");
    assert.deepEqual(historyRequest, {
      recordType: "Steps",
      timeRangeFilter: {
        operator: "between",
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      },
    });
    const counts: number[] = [];
    const androidSubscription = sensor.watchSteps((count) => counts.push(count));
    callback!({ steps: 1 });
    callback!({ steps: 1 });
    assert.deepEqual(counts, [], "Reopening while standing still must not add a step");
    callback!({ steps: 6 });
    callback!({ steps: NaN });
    callback!({ steps: 4 });
    callback!({ steps: 8 });
    assert.deepEqual(counts, [5, 7]);
    androidSubscription.remove();
    removed = false;
    platform.OS = "ios";
    available = false;
    assert.equal(await sensor.stepAccess(true), "unavailable");
    available = true;
    assert.equal(await sensor.readStepHistory(start, end), 4567);
    assert.deepEqual(historyRequest, { start, end });
    let observed = 0;
    const subscription = sensor.watchSteps((count) => {
      observed = count;
    });
    callback!({ steps: 42 });
    assert.equal(observed, 42);
    subscription.remove();
    assert.equal(removed, true);
  } finally {
    replacement.mock.restore();
  }
});

test("Health Connect can provide steps without a live counter and automatic updates stop with tracking", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const loader = Module as unknown as { _load: (name: string, ...args: unknown[]) => unknown };
  const original = loader._load;
  const replacement = mock.method(loader, "_load", function (this: unknown, name: string, ...args: unknown[]) {
    if (name === "react-native") return { Platform: { OS: "android" }, AppState: {} };
    if (name === "expo-constants") return { __esModule: true, default: {} };
    if (name === "expo-sensors") return { Pedometer: {} };
    return original.apply(this, [name, ...args]);
  });

  try {
    const { createStepTrackingController, STEP_HISTORY_REFRESH_MS } =
      require("../../hooks/useStepTracking") as typeof import("../../hooks/useStepTracking");
    let enabled = false;
    let history: number | null = 900;
    let saved = 0;
    const state = { status: "idle", enabled: false };
    const deps: Parameters<typeof createStepTrackingController>[0] = {
      account: "watch-user",
      date: "2026-12-19",
      explicitRequest: true,
      disableRequested: false,
      getAppState: () => "active",
      getTodayDateKey: () => "2026-12-19",
      getTrackingEnabled: async () => enabled,
      setTrackingEnabled: async (_, value) => { enabled = value; },
      getSensorSteps: async () => saved,
      setSensorSteps: async (_, __, total) => {
        saved = total;
        return { ...emptyActivity(), steps: total };
      },
      flushSensorSync: async () => {},
      stepAccess: async () => "history-only",
      readStepHistory: async () => history,
      watchSteps: () => { throw new Error("No local hardware"); },
      onQueryStepsUpdate: () => {},
      setStoreState: (values) => { Object.assign(state, values); },
    };
    const controller = createStepTrackingController(deps);
    controller.startIfActive();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(state.status, "history-only");
    assert.equal(saved, 900);
    assert.equal(enabled, true);

    history = 925;
    t.mock.timers.tick(STEP_HISTORY_REFRESH_MS);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved, 925, "History-only devices update without a button press");
    history = null;
    controller.handleAppStateChange("active");
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(state.status, "unavailable");
    assert.equal(saved, 925);
    assert.equal(state.enabled, true);
    history = 940;
    t.mock.timers.tick(STEP_HISTORY_REFRESH_MS);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved, 940, "Recover automatically after a temporary history outage");
    controller.handleAppStateChange("background");
    history = 950;
    t.mock.timers.tick(STEP_HISTORY_REFRESH_MS);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved, 940, "Stop reading while in the background");
    controller.handleAppStateChange("active");
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved, 950, "Resume reads immediately on foreground");
    controller.dispose();

    const stop = createStepTrackingController({ ...deps, explicitRequest: false, disableRequested: true });
    stop.startIfActive();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(state.status, "idle");
    assert.equal(enabled, false);
    assert.equal(state.enabled, false);
    stop.dispose();

    saved = 900;
    history = 900;
    const listeners: Array<(steps: number) => void> = [];
    let removals = 0;
    const live = createStepTrackingController({
      ...deps,
      stepAccess: async () => "ready",
      watchSteps: (handler) => {
        listeners.push(handler);
        return { remove: () => { removals++; } };
      },
    });
    live.startIfActive();
    await new Promise<void>((resolve) => setImmediate(resolve));
    listeners[0](10);
    t.mock.timers.tick(STEP_HISTORY_REFRESH_MS);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved, 910, "Older history must not override live steps");
    history = 930;
    t.mock.timers.tick(STEP_HISTORY_REFRESH_MS);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved, 930);
    assert.equal(listeners.length, 1);
    assert.equal(removals, 0, "Refresh must not reset Android's counter");
    listeners[0](15);
    live.dispose();
    assert.equal(saved, 935, "Only the next five live steps are new");
    assert.equal(removals, 1);
    history = 1100;
    t.mock.timers.tick(STEP_HISTORY_REFRESH_MS);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(saved, 935, "Disposed controllers cannot accept late history");
  } finally {
    replacement.mock.restore();
  }
});
