import { test } from "node:test";
import assert from "node:assert/strict";
import { executeClearAllJournals } from "../journalReset";
import { setAccountScope } from "../accountScope";

test("executeClearAllJournals sends one server request, preserves local data on failure, and clears on retry", async () => {
  let serverCalls = 0;
  let queueCleared = 0;
  let journalsCleared = 0;
  let storeReset = 0;
  let shouldFailServer = true;

  const deps = {
    resetServerMeals: async () => {
      serverCalls += 1;
      if (shouldFailServer) {
        throw new Error("Server gagal mengosongkan jurnal");
      }
    },
    clearLocalSyncQueue: async () => {
      queueCleared += 1;
    },
    clearLocalJournals: async () => {
      journalsCleared += 1;
    },
    resetStoreState: () => {
      storeReset += 1;
    },
  };

  // Failure path: exactly 1 server call, zero local wipes
  await assert.rejects(() => executeClearAllJournals(deps), /Server gagal mengosongkan jurnal/);
  assert.equal(serverCalls, 1);
  assert.equal(queueCleared, 0);
  assert.equal(journalsCleared, 0);
  assert.equal(storeReset, 0);

  // Retry path when server recovers: sends 1 more request and clears local state
  shouldFailServer = false;
  await executeClearAllJournals(deps);
  assert.equal(serverCalls, 2);
  assert.equal(queueCleared, 1);
  assert.equal(journalsCleared, 1);
  assert.equal(storeReset, 1);
});

test("a delayed reset never clears journals belonging to the next account", async () => {
  setAccountScope("alice@example.test");
  try {
    await assert.rejects(() => executeClearAllJournals({
      resetServerMeals: async () => setAccountScope("bob@example.test"),
      clearLocalSyncQueue: async () => assert.fail("wrong queue"),
      clearLocalJournals: async () => assert.fail("wrong journal"),
      resetStoreState: () => assert.fail("wrong store"),
    }), /Akun aktif berubah/);
  } finally {
    setAccountScope(undefined);
  }
});
