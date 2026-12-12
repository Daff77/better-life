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
    const fetchMock = mock.method(globalThis, "fetch", async () => Response.json({
      steps: 4321,
      sensorSteps: 0,
      manualSteps: 4321,
      waterGlasses: 2,
    }));
    try {
      const remote = await activityApi.getActivityStats("account-id", "2026-11-18");
      assert.equal(remote.steps, 4321);
      assert.equal(remote.exerciseCalories, 173);
      assert.equal(remote.waterGlasses, 2);
      assert.equal((await activityApi.getActivityStats("another-id", "2026-11-18")).steps, 0);
      assert.equal(fetchMock.mock.callCount(), 1);
    } finally {
      fetchMock.mock.restore();
    }
  } finally {
    replacement.mock.restore();
  }
});
