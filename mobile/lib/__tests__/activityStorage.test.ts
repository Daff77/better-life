import { test, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { activityApi } from "../api/activityApi";

test("daily activity storage isolates accounts, survives repeated reads, serializes writes and reports failures", async () => {
  const data = new Map<string, string>();
  let blocked = false;
  let signIn = false;
  const secureStore = {
    getItemAsync: async (key: string) => data.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      if (blocked) throw new Error("storage unavailable");
      await new Promise((resolve) => setTimeout(resolve, 2));
      data.set(key, value);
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
      if (name === "react-native") return { Platform: { OS: "ios" } };
      if (name === "expo-secure-store") return secureStore;
      if (name === "@/lib/sessionStorage") {
        return { sessionStorage: { getSession: async () => signIn
          ? { token: "audit-session", user: { id: "account-id", email: "alice@example.invalid" } }
          : null } };
      }
      if (name === "@/lib/api/config") return { API_BASE_URL: "http://localhost:4000/api" };
      return original.apply(this, [name, ...args]);
    }
  );
  try {
    await Promise.all([
      activityApi.setSensorSteps("alice", "2026-11-16", 9000),
      activityApi.addWater("alice", "2026-11-16", 1),
      activityApi.addWater("alice", "2026-11-16", 1),
      activityApi.setManualSteps("alice", "2026-11-16", 8500),
    ]);
    let stats = await activityApi.getActivityStats("alice", "2026-11-16");
    assert.equal(stats.steps, 9000);
    assert.equal(stats.waterGlasses, 2);
    assert.equal((await activityApi.getActivityStats("bob", "2026-11-16")).steps, 0);
    assert.equal((await activityApi.getActivityStats("alice", "2026-11-17")).steps, 0);
    await activityApi.setSensorSteps("alice", "2026-11-16", 100);
    assert.equal((await activityApi.getActivityStats("alice", "2026-11-16")).steps, 9000);
    await activityApi.setTrackingEnabled("alice", true);
    assert.equal(await activityApi.getTrackingEnabled("alice"), true);
    assert.equal(await activityApi.getTrackingEnabled("bob"), false);
    assert.ok([...data.values()].some((raw) => raw.includes('"sensorSteps":9000')));
    blocked = true;
    await assert.rejects(
      activityApi.setManualSteps("alice", "2026-11-16", 12000),
      /storage unavailable/
    );
    blocked = false;
    stats = await activityApi.getActivityStats("alice", "2026-11-16");
    assert.equal(stats.steps, 9000);
    await activityApi.setManualSteps("alice", "2026-11-16", 12000);
    assert.equal(
      (await activityApi.getActivityStats("alice", "2026-11-16")).steps,
      12000
    );
    signIn = true;
    let serverState = {
      steps: 4321,
      sensorSteps: 0,
      manualSteps: 4321,
      waterGlasses: 2,
      stepGoal: 6000,
      waterGoal: 8,
    };
    const requests: Array<{ url: string; method: string; body: any }> = [];
    const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init: any = {}) => {
      const url = String(urlInput);
      const method = String(init.method || "GET").toUpperCase();
      const body = init.body ? JSON.parse(String(init.body)) : null;
      requests.push({ url, method, body });

      if (url.includes("/activity/water") && method === "POST") {
        serverState = { ...serverState, waterGlasses: serverState.waterGlasses + (body?.glasses ?? 0) };
        return Response.json(serverState);
      }
      if (url.includes("/activity") && method === "PUT") {
        if (body?.manualSteps !== undefined) {
          serverState = {
            ...serverState,
            manualSteps: body.manualSteps,
            steps: Math.max(serverState.sensorSteps, body.manualSteps),
          };
        }
        return Response.json(serverState);
      }
      return Response.json(serverState);
    });
    try {
      assert.equal((await activityApi.getLocalActivityStats("account-id", "2026-11-15")).steps, 0);
      assert.equal(await activityApi.getSensorSteps("account-id", "2026-11-15"), 0);
      assert.equal(fetchMock.mock.callCount(), 0, "Empty local reads must stay offline");
      const remote = await activityApi.getActivityStats("account-id", "2026-11-18");
      assert.equal(remote.steps, 4321);
      assert.equal(remote.exerciseCalories, 173);
      assert.equal(remote.waterGlasses, 2);
      assert.equal((await activityApi.getActivityStats("another-id", "2026-11-18")).steps, 0);
      assert.equal(fetchMock.mock.callCount(), 1);

      // Server updates steps via another session while this device still has cached 4321 steps
      serverState = { ...serverState, steps: 5000, manualSteps: 5000 };
      const refreshed = await activityApi.getActivityStats("account-id", "2026-11-18");
      assert.equal(refreshed.steps, 5000);

      // Simulate stale local cache (steps: 5000) while another session bumps server steps to 5400,
      // then this device adds 1 glass of water -> must NOT overwrite server steps!
      serverState = { ...serverState, steps: 5400, manualSteps: 5400 };
      await activityApi.addWater("account-id", "2026-11-18", 1);
      await new Promise((resolve) => setTimeout(resolve, 25));

      const waterReq = requests.find((r) => r.url.includes("/activity/water") && r.method === "POST");
      assert.ok(waterReq, "addWater must use atomic POST /activity/water");
      assert.equal(waterReq.body.glasses, 1);
      assert.equal(serverState.steps, 5400, "addWater must preserve newer server steps");
      assert.equal(serverState.waterGlasses, 3);

      const mergedAfterWater = await activityApi.getActivityStats("account-id", "2026-11-18");
      assert.equal(mergedAfterWater.steps, 5400);
      assert.equal(mergedAfterWater.waterGlasses, 3);
      serverState = { ...serverState, steps: 6500, sensorSteps: 6500, waterGlasses: 18 };
      await activityApi.getActivityStats("account-id", "2026-11-18");
      serverState = { ...serverState, steps: 5400, sensorSteps: 5100 };
      const stale = await activityApi.getActivityStats("account-id", "2026-11-18");
      assert.equal(stale.steps, 6500);
      assert.equal(stale.exerciseCalories, 260);
      assert.equal((await activityApi.addWater("account-id", "2026-11-18")).waterGlasses, 19);
      await activityApi.flushPendingSync();
      assert.equal(serverState.waterGlasses, 19);

      signIn = false;
      const offlineDate = "2026-11-19";
      const capped = await activityApi.addWater("account-id", offlineDate, 35);
      assert.equal(capped.waterGlasses, 32);
      await activityApi.setSensorSteps("account-id", offlineDate, 200);
      serverState = { ...serverState, waterGlasses: 0 };
      signIn = true;
      await activityApi.flushPendingSync();
      const replay = requests.filter((r) =>
        r.url.includes("/activity/water") && r.body?.date === offlineDate
      );
      assert.deepEqual(replay.map((r) => r.body.glasses), [16, 16]);
      assert.equal(serverState.waterGlasses, 32);
      await activityApi.flushPendingSync();
      assert.equal(serverState.waterGlasses, 32, "A completed replay must not run twice");
    } finally {
      fetchMock.mock.restore();
    }
  } finally {
    replacement.mock.restore();
  }
});
