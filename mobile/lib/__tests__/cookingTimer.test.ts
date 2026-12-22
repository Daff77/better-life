import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import {
  MAX_TIMER_DURATION_MS,
  MIN_ADJUST_DURATION_MS,
  adjustTimerDuration,
  createTimerState,
  formatTimerDisplay,
  getRecipeMainTimerId,
  getStepDurationMinutes,
  getStepTimerId,
  getTimerDisplaySeconds,
  getTimerProgress,
  getTimerStatusLabel,
  pauseTimer,
  reconcileTimer,
  reconcileTimerMap,
  resetTimer,
  resolveCookingRecipeAccess,
  resumeTimer,
  sanitizePersistedTimers,
  startTimer,
} from "../cookingTimer";
import { accountStorageKey, setAccountScope } from "../accountScope";

describe("cookingTimer domain helpers", () => {
  it("getStepDurationMinutes returns null for missing, zero, negative, or NaN and clamps valid values", () => {
    assert.equal(getStepDurationMinutes({}), null);
    assert.equal(getStepDurationMinutes({ timerMinutes: undefined }), null);
    assert.equal(getStepDurationMinutes({ timerMinutes: null }), null);
    assert.equal(getStepDurationMinutes({ timerMinutes: 0 }), null);
    assert.equal(getStepDurationMinutes({ timerMinutes: -5 }), null);
    assert.equal(getStepDurationMinutes({ timerMinutes: Number.NaN }), null);
    assert.equal(getStepDurationMinutes({ timerMinutes: Number.POSITIVE_INFINITY }), null);
    assert.equal(getStepDurationMinutes({ timerMinutes: 3 }), 3);
    assert.equal(getStepDurationMinutes({ timerMinutes: 4.5 }), 4.5);
    assert.equal(getStepDurationMinutes({ timerMinutes: 2000 }), 1440);
  });

  it("formatTimerDisplay formats MM:SS below 1 hour and HH:MM:SS at or above 1 hour", () => {
    assert.equal(formatTimerDisplay(-10), "00:00");
    assert.equal(formatTimerDisplay(Number.NaN), "00:00");
    assert.equal(formatTimerDisplay(0), "00:00");
    assert.equal(formatTimerDisplay(59), "00:59");
    assert.equal(formatTimerDisplay(180), "03:00");
    assert.equal(formatTimerDisplay(3599), "59:59");
    assert.equal(formatTimerDisplay(3600), "01:00:00");
    assert.equal(formatTimerDisplay(240 * 60), "04:00:00");
  });

  it("preserves exact sub-second precision across 10 pause/resume cycles", () => {
    const t0 = 1_700_000_000_000;
    const totalMs = 10_000;
    let timer = createTimerState({
      id: getRecipeMainTimerId("pasta"),
      recipeId: "pasta",
      source: "recipe",
      label: "Timer memasak",
      durationMs: totalMs,
      nowMs: t0,
    });

    timer = startTimer(timer, t0);
    assert.equal(timer.deadlineMs, t0 + totalMs);

    let now = t0;
    let elapsedRunningMs = 0;

    // First specific check: pause at t + 1234ms, resume at t + 5000ms
    now = t0 + 1_234;
    elapsedRunningMs += 1_234;
    timer = pauseTimer(timer, now);
    assert.equal(timer.status, "paused");
    assert.equal(timer.remainingMs, totalMs - elapsedRunningMs);
    assert.equal(timer.deadlineMs, null);

    now = t0 + 5_000;
    timer = resumeTimer(timer, now);
    assert.equal(timer.status, "running");
    assert.equal(timer.deadlineMs, now + (totalMs - elapsedRunningMs));

    // Remaining 9 pause/resume cycles with fractional-second offsets
    const stepDurations = [237, 519, 888, 111, 345, 678, 901, 422, 765];
    for (let i = 0; i < stepDurations.length; i += 1) {
      const runMs = stepDurations[i];
      now += runMs;
      elapsedRunningMs += runMs;
      timer = pauseTimer(timer, now);
      assert.equal(timer.status, "paused");
      assert.equal(timer.remainingMs, totalMs - elapsedRunningMs);

      now += 2_000 + i * 137;
      timer = resumeTimer(timer, now);
      assert.equal(timer.status, "running");
      assert.equal(timer.deadlineMs, now + (totalMs - elapsedRunningMs));
    }

    assert.equal(timer.remainingMs, totalMs - elapsedRunningMs);
    assert.equal(getTimerDisplaySeconds(timer), Math.ceil((totalMs - elapsedRunningMs) / 1000));
  });

  it("never displays 00:00 while sub-second time remains", () => {
    const t0 = 10_000;
    const timer = startTimer(
      createTimerState({
        id: "recipe:tea",
        recipeId: "tea",
        source: "recipe",
        label: "Timer memasak",
        durationMs: 5_000,
        nowMs: t0,
      }),
      t0
    );

    const almostDone = reconcileTimer(timer, t0 + 4_750);
    assert.equal(almostDone.status, "running");
    assert.equal(almostDone.remainingMs, 250);
    assert.equal(getTimerDisplaySeconds(almostDone), 1);
    assert.equal(formatTimerDisplay(getTimerDisplaySeconds(almostDone)), "00:01");
  });

  it("reconciles running timers past deadline to completed", () => {
    const t0 = 1_000_000;
    const timer = startTimer(
      createTimerState({
        id: "recipe:egg",
        recipeId: "egg",
        source: "recipe",
        label: "Timer memasak",
        durationMs: 5_000,
        nowMs: t0,
      }),
      t0
    );

    const finishedAt = t0 + 12_500;
    const reconciled = reconcileTimer(timer, finishedAt);
    assert.equal(reconciled.status, "completed");
    assert.equal(reconciled.remainingMs, 0);
    assert.equal(reconciled.deadlineMs, null);
    assert.equal(reconciled.completedAtMs, finishedAt);
    assert.equal(getTimerProgress(reconciled), 0);
    assert.equal(getTimerStatusLabel(reconciled.status), "Selesai");
  });

  it("clamps remainingMs to totalMs when the system clock rolls backwards", () => {
    const t0 = 1_700_000_050_000;
    const timer = startTimer(
      createTimerState({
        id: "recipe:soup",
        recipeId: "soup",
        source: "recipe",
        label: "Timer memasak",
        durationMs: 60_000,
        nowMs: t0,
      }),
      t0
    );

    const rolledBackNow = t0 - 30_000;
    const reconciled = reconcileTimer(timer, rolledBackNow);
    assert.equal(reconciled.status, "running");
    assert.equal(reconciled.remainingMs, 60_000);
    assert.equal(reconciled.deadlineMs, rolledBackNow + 60_000);

    const pausedAfterRollback = pauseTimer(timer, rolledBackNow);
    assert.equal(pausedAfterRollback.status, "paused");
    assert.equal(pausedAfterRollback.remainingMs, 60_000);
  });

  it("reconcileTimerMap preserves object reference when nothing changes", () => {
    const idle = createTimerState({
      id: "recipe:idle",
      recipeId: "idle",
      source: "recipe",
      label: "Timer memasak",
      durationMs: 60_000,
      nowMs: 1_000,
    });
    const map = { [idle.id]: idle };
    const result = reconcileTimerMap(map, 2_000);
    assert.equal(result.changed, false);
    assert.equal(result.timers, map);
  });

  it("keeps multiple timers independent and resets each to its own duration", () => {
    const t0 = 50_000;
    const main = startTimer(
      createTimerState({
        id: getRecipeMainTimerId("rendang"),
        recipeId: "rendang",
        source: "recipe",
        label: "Timer memasak",
        durationMs: 240 * 60_000,
        nowMs: t0,
      }),
      t0
    );
    const step1 = startTimer(
      createTimerState({
        id: getStepTimerId("rendang", 1),
        recipeId: "rendang",
        source: "step",
        stepNumber: 1,
        label: "Langkah 1",
        durationMs: 5 * 60_000,
        nowMs: t0,
      }),
      t0
    );
    const step3 = startTimer(
      createTimerState({
        id: getStepTimerId("rendang", 3),
        recipeId: "rendang",
        source: "step",
        stepNumber: 3,
        label: "Langkah 3",
        durationMs: 12 * 60_000,
        nowMs: t0 + 1_000,
      }),
      t0 + 1_000
    );

    const step3Reset = resetTimer(step3, t0 + 10_000);
    assert.equal(step3Reset.status, "idle");
    assert.equal(step3Reset.totalMs, 12 * 60_000);
    assert.equal(step3Reset.remainingMs, 12 * 60_000);
    assert.equal(step3Reset.deadlineMs, null);

    // Main timer and step 1 timer stay running undisturbed
    assert.equal(main.status, "running");
    assert.equal(main.deadlineMs, t0 + 240 * 60_000);
    assert.equal(step1.status, "running");
    assert.equal(step1.deadlineMs, t0 + 5 * 60_000);
  });

  it("adjustTimerDuration ignores running timers and clamps between 1 min and 24 hours", () => {
    const t0 = 10_000;
    const idle = createTimerState({
      id: "recipe:oats",
      recipeId: "oats",
      source: "recipe",
      label: "Timer memasak",
      durationMs: 60_000,
      nowMs: t0,
    });

    const clampedLow = adjustTimerDuration(idle, -120_000, t0);
    assert.equal(clampedLow.totalMs, MIN_ADJUST_DURATION_MS);
    assert.equal(clampedLow.remainingMs, MIN_ADJUST_DURATION_MS);
    assert.equal(clampedLow.status, "idle");

    const nearMax = createTimerState({
      id: "recipe:stock",
      recipeId: "stock",
      source: "recipe",
      label: "Timer memasak",
      durationMs: MAX_TIMER_DURATION_MS - 30_000,
      nowMs: t0,
    });
    const clampedHigh = adjustTimerDuration(nearMax, 60_000, t0);
    assert.equal(clampedHigh.totalMs, MAX_TIMER_DURATION_MS);
    assert.equal(clampedHigh.remainingMs, MAX_TIMER_DURATION_MS);

    const running = startTimer(idle, t0);
    const ignored = adjustTimerDuration(running, 60_000, t0 + 1_000);
    assert.equal(ignored, running);
  });

  it("resolveCookingRecipeAccess handles free, premium locked, entitled online, offline server-locked, and expired/revoked states", () => {
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();

    assert.deepEqual(
      resolveCookingRecipeAccess(null, { tier: "free", status: "free" }),
      { canCook: false, isLocked: false, requiresConnection: false, reason: "missing" }
    );

    assert.deepEqual(
      resolveCookingRecipeAccess(
        { isPremium: false, isLocked: false },
        { tier: "free", status: "free" }
      ),
      { canCook: true, isLocked: false, requiresConnection: false, reason: "ok" }
    );

    assert.deepEqual(
      resolveCookingRecipeAccess(
        { isPremium: true, isLocked: true },
        { tier: "free", status: "free" }
      ),
      {
        canCook: false,
        isLocked: true,
        requiresConnection: false,
        reason: "premium_required",
      }
    );

    assert.deepEqual(
      resolveCookingRecipeAccess(
        { isPremium: true, isLocked: false },
        { tier: "premium", status: "premium_active", currentPeriodEnd: futureIso }
      ),
      { canCook: true, isLocked: false, requiresConnection: false, reason: "ok" }
    );

    assert.deepEqual(
      resolveCookingRecipeAccess(
        { isPremium: true, isLocked: true },
        { tier: "premium", status: "premium_active", currentPeriodEnd: futureIso }
      ),
      {
        canCook: false,
        isLocked: false,
        requiresConnection: true,
        reason: "connection_required",
      }
    );

    assert.deepEqual(
      resolveCookingRecipeAccess(
        { isPremium: true, isLocked: false },
        { tier: "premium", status: "expired", currentPeriodEnd: pastIso }
      ),
      {
        canCook: false,
        isLocked: true,
        requiresConnection: false,
        reason: "premium_required",
      }
    );

    assert.deepEqual(
      resolveCookingRecipeAccess(
        { isPremium: true, isLocked: false },
        { tier: "premium", status: "revoked", currentPeriodEnd: futureIso }
      ),
      {
        canCook: false,
        isLocked: true,
        requiresConnection: false,
        reason: "premium_required",
      }
    );
  });

  it("sanitizePersistedTimers drops corrupt entries and reconciles running deadlines", () => {
    const now = 2_000_000;
    const raw = {
      version: 1,
      timers: {
        corruptNull: null,
        missingDeadline: {
          id: "recipe:bad",
          recipeId: "bad",
          source: "recipe",
          stepNumber: null,
          label: "Bad",
          totalMs: 60_000,
          remainingMs: 30_000,
          deadlineMs: null,
          status: "running",
          completedAtMs: null,
          updatedAtMs: now - 10_000,
        },
        badStep: {
          id: "step:x:0",
          recipeId: "x",
          source: "step",
          stepNumber: 0,
          label: "Invalid",
          totalMs: 60_000,
          remainingMs: 60_000,
          deadlineMs: null,
          status: "paused",
          completedAtMs: null,
          updatedAtMs: now - 10_000,
        },
        expiredRunning: {
          id: "recipe:done",
          recipeId: "done",
          source: "recipe",
          stepNumber: null,
          label: "Timer memasak",
          totalMs: 60_000,
          remainingMs: 10_000,
          deadlineMs: now - 5_000,
          status: "running",
          completedAtMs: null,
          updatedAtMs: now - 15_000,
        },
        validRunning: {
          id: "step:curry:2",
          recipeId: "curry",
          source: "step",
          stepNumber: 2,
          label: "Langkah 2",
          totalMs: 120_000,
          remainingMs: 100_000,
          deadlineMs: now + 45_250,
          status: "running",
          completedAtMs: null,
          updatedAtMs: now - 10_000,
        },
      },
    };

    const sanitized = sanitizePersistedTimers(raw, now);
    assert.deepEqual(Object.keys(sanitized).sort(), ["recipe:done", "step:curry:2"]);
    assert.equal(sanitized["recipe:done"].status, "completed");
    assert.equal(sanitized["recipe:done"].remainingMs, 0);
    assert.equal(sanitized["recipe:done"].deadlineMs, null);
    assert.equal(sanitized["recipe:done"].completedAtMs, now);
    assert.equal(sanitized["step:curry:2"].status, "running");
    assert.equal(sanitized["step:curry:2"].remainingMs, 45_250);
  });
});

describe("useCookingTimerStore account-scope isolation & persistence", () => {
  it("isolates persisted timers across accounts and clears timers on entitlement loss", async () => {
    let writes = 0;
    const values = new Map<string, string>();
    const storage = {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        writes++;
        values.set(k, v);
      },
      removeItem: (k: string) => {
        values.delete(k);
      },
    };

    const originalWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { localStorage: storage };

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
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      const { useCookingTimerStore } = await import("../../stores/useCookingTimerStore");

      // Account A starts main recipe timer and step 3 timer
      setAccountScope("a@example.com");
      useCookingTimerStore.getState().resetForAccountChange();
      await useCookingTimerStore.getState().hydrate();

      const now = Date.now();
      useCookingTimerStore.getState().ensureRecipeTimer("salmon-bowl", 20);
      useCookingTimerStore
        .getState()
        .startOrResumeTimer(getRecipeMainTimerId("salmon-bowl"), now);
      useCookingTimerStore
        .getState()
        .startOrToggleStepTimer("salmon-bowl", 3, 5, now + 500);

      // Flush queued storage writes
      await new Promise((resolve) => setTimeout(resolve, 25));

      assert.equal(
        useCookingTimerStore.getState().timers[getRecipeMainTimerId("salmon-bowl")]?.status,
        "running"
      );
      assert.equal(
        useCookingTimerStore.getState().timers[getStepTimerId("salmon-bowl", 3)]?.status,
        "running"
      );

      const writesBeforeTick = writes;
      useCookingTimerStore.getState().reconcileAll(now + 1500);
      await new Promise((resolve) => setTimeout(resolve, 25));
      assert.equal(writes, writesBeforeTick, "display ticks should not rewrite persisted deadlines");

      // Switch to Account B: zero timers should leak from Account A
      useCookingTimerStore.getState().resetForAccountChange();
      setAccountScope("b@example.com");
      await useCookingTimerStore.getState().hydrate();

      assert.deepEqual(useCookingTimerStore.getState().timers, {});
      assert.deepEqual(useCookingTimerStore.getState().focusedTimerByRecipe, {});

      // Switch back to Account A: persisted timers restore cleanly
      useCookingTimerStore.getState().resetForAccountChange();
      setAccountScope("a@example.com");
      await useCookingTimerStore.getState().hydrate();

      assert.equal(
        useCookingTimerStore.getState().timers[getRecipeMainTimerId("salmon-bowl")]?.status,
        "running"
      );
      assert.equal(
        useCookingTimerStore.getState().timers[getStepTimerId("salmon-bowl", 3)]?.status,
        "running"
      );

      // Resetting step 3 resets only step 3 to 5 min without disturbing main timer
      useCookingTimerStore
        .getState()
        .resetTimerById(getStepTimerId("salmon-bowl", 3), Date.now());
      assert.equal(
        useCookingTimerStore.getState().timers[getStepTimerId("salmon-bowl", 3)]?.totalMs,
        5 * 60_000
      );
      assert.equal(
        useCookingTimerStore.getState().timers[getStepTimerId("salmon-bowl", 3)]?.status,
        "idle"
      );
      assert.equal(
        useCookingTimerStore.getState().timers[getRecipeMainTimerId("salmon-bowl")]?.status,
        "running"
      );

      // Entitlement loss / deletion clears all timers for that recipe and persists removal
      useCookingTimerStore.getState().clearRecipeTimers("salmon-bowl");
      await new Promise((resolve) => setTimeout(resolve, 25));
      assert.deepEqual(useCookingTimerStore.getState().timers, {});
      assert.deepEqual(useCookingTimerStore.getState().focusedTimerByRecipe, {});

      // Re-hydrating Account A confirms cleared timers do not resurrect
      useCookingTimerStore.getState().resetForAccountChange();
      await useCookingTimerStore.getState().hydrate();
      assert.deepEqual(useCookingTimerStore.getState().timers, {});

      // Seed expired running timer & corrupt entry in storage -> hydrate completes it, emits completion event, and persists cleanup
      setAccountScope("c@example.com");
      useCookingTimerStore.getState().resetForAccountChange();
      const expiredId = getRecipeMainTimerId("oat-bowl");
      const nowExpired = Date.now();
      storage.setItem(
        accountStorageKey("betterlife_cooking_timers_v1"),
        JSON.stringify({
          version: 1,
          timers: {
            [expiredId]: {
              id: expiredId,
              recipeId: "oat-bowl",
              source: "recipe",
              stepNumber: null,
              label: "Timer memasak",
              totalMs: 60_000,
              remainingMs: 30_000,
              deadlineMs: nowExpired - 5_000,
              status: "running",
              completedAtMs: null,
              updatedAtMs: nowExpired - 35_000,
            },
            "corrupt:entry": { id: "", totalMs: -10, status: "running" },
          },
        })
      );

      await useCookingTimerStore.getState().hydrate();
      await new Promise((resolve) => setTimeout(resolve, 25));

      const hydratedState = useCookingTimerStore.getState();
      assert.equal(hydratedState.timers[expiredId]?.status, "completed");
      assert.equal(hydratedState.timers["corrupt:entry"], undefined);
      assert.equal(hydratedState.lastEvent?.timerId, expiredId);
      assert.equal(hydratedState.lastEvent?.kind, "completed");

      const repersistedRaw = storage.getItem(accountStorageKey("betterlife_cooking_timers_v1"));
      assert.ok(repersistedRaw);
      const repersisted = JSON.parse(repersistedRaw);
      assert.equal(repersisted.timers[expiredId]?.status, "completed");
      assert.equal(repersisted.timers["corrupt:entry"], undefined);
    } finally {
      moduleMock.mock.restore();
      (globalThis as { window?: unknown }).window = originalWindow;
      setAccountScope(undefined);
    }
  });
});
