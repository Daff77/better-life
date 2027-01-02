import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import { TunasModeSchema, UserPreferencesSchema } from "../schemas";
import { translate } from "../i18n";
import { setAccountScope } from "../accountScope";
import {
  TUNAS_CELEBRATIONS_BASE_KEY,
  buildCelebrationKey,
  canAnimateTunas,
  canCelebrateTunas,
  hasCelebratedGoal,
  hasPlayedHomeWave,
  markGoalCelebrated,
  markHomeWavePlayed,
  resetTunasSessionState,
  shouldCelebrateGoalTransition,
  shouldShowTunasBubble,
} from "../tunasState";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function readMobile(relPath: string): string {
  return fs.readFileSync(path.join(MOBILE_ROOT, relPath), "utf8");
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    api: {
      get length() {
        return map.size;
      },
      key: (idx: number) => Array.from(map.keys())[idx] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    },
  };
}

describe("Tunas mascot stages 2–4: preferences, motion gates, celebrations, bubbles & wiring", () => {
  it("defaults tunasMode to active, validates allowed modes, and rejects invalid values", () => {
    const parsedDefault = UserPreferencesSchema.parse({});
    assert.equal(parsedDefault.tunasMode, "active");

    assert.equal(TunasModeSchema.parse("active"), "active");
    assert.equal(TunasModeSchema.parse("quiet"), "quiet");
    assert.equal(TunasModeSchema.parse("off"), "off");
    assert.equal(TunasModeSchema.safeParse("loud").success, false);
  });

  it("persists tunasMode across cold-start rehydration via usePreferencesStore", async () => {
    const mem = createMemoryStorage();
    const prevWindow = (globalThis as any).window;
    (globalThis as any).window = { localStorage: mem.api };

    try {
      const { usePreferencesStore } = await import("../../stores/usePreferencesStore");
      usePreferencesStore.getState().setTunasMode("quiet");
      assert.equal(usePreferencesStore.getState().preferences.tunasMode, "quiet");

      usePreferencesStore.setState({
        preferences: { ...usePreferencesStore.getState().preferences, tunasMode: "active" },
        isHydrated: false,
      });
      await usePreferencesStore.getState().hydratePreferences();
      assert.equal(usePreferencesStore.getState().preferences.tunasMode, "quiet");

      usePreferencesStore.getState().setTunasMode("off");
      assert.equal(usePreferencesStore.getState().preferences.tunasMode, "off");

      usePreferencesStore.getState().setTunasMode("active");
      assert.equal(usePreferencesStore.getState().preferences.tunasMode, "active");
    } finally {
      (globalThis as any).window = prevWindow;
    }
  });

  it("gates animations, celebrations, and bubbles strictly on mode, live reduced motion, app active, and screen focus", () => {
    assert.equal(
      canAnimateTunas({ tunasMode: "active", reducedMotion: false, appActive: true, screenFocused: true }),
      true
    );
    assert.equal(
      canAnimateTunas({ tunasMode: "quiet", reducedMotion: false, appActive: true, screenFocused: true }),
      false
    );
    assert.equal(
      canAnimateTunas({ tunasMode: "off", reducedMotion: false, appActive: true, screenFocused: true }),
      false
    );
    assert.equal(
      canAnimateTunas({ tunasMode: "active", reducedMotion: true, appActive: true, screenFocused: true }),
      false
    );
    assert.equal(
      canAnimateTunas({ tunasMode: "active", reducedMotion: null, appActive: true, screenFocused: true }),
      false
    );
    assert.equal(
      canAnimateTunas({ tunasMode: "active", reducedMotion: false, appActive: false, screenFocused: true }),
      false
    );
    assert.equal(
      canAnimateTunas({ tunasMode: "active", reducedMotion: false, appActive: true, screenFocused: false }),
      false
    );

    assert.equal(canCelebrateTunas({ tunasMode: "active", reducedMotion: false }), true);
    assert.equal(canCelebrateTunas({ tunasMode: "quiet", reducedMotion: false }), false);
    assert.equal(canCelebrateTunas({ tunasMode: "off", reducedMotion: false }), false);
    assert.equal(canCelebrateTunas({ tunasMode: "active", reducedMotion: true }), false);
    assert.equal(canCelebrateTunas({ tunasMode: "active", reducedMotion: null }), false);

    assert.equal(shouldShowTunasBubble("active"), true);
    assert.equal(shouldShowTunasBubble("quiet"), false);
    assert.equal(shouldShowTunasBubble("off"), false);
  });

  it("celebrates strictly on confirmed below-to-at/above goal transitions with no stale initial celebrations", () => {
    assert.equal(
      shouldCelebrateGoalTransition({ previousValue: null, nextValue: 8, goal: 8, alreadyCelebrated: false }),
      false,
      "Must never celebrate on initial hydration even if goal is already met"
    );
    assert.equal(
      shouldCelebrateGoalTransition({ previousValue: 8, nextValue: 9, goal: 8, alreadyCelebrated: false }),
      false,
      "Must not re-celebrate when already at or above goal"
    );
    assert.equal(
      shouldCelebrateGoalTransition({ previousValue: 6, nextValue: 7, goal: 8, alreadyCelebrated: false }),
      false,
      "Must not celebrate before reaching goal"
    );
    assert.equal(
      shouldCelebrateGoalTransition({ previousValue: 7, nextValue: 8, goal: 8, alreadyCelebrated: true }),
      false,
      "Must not repeat an already-celebrated goal for the day"
    );
    assert.equal(
      shouldCelebrateGoalTransition({ previousValue: 0, nextValue: 1, goal: 0, alreadyCelebrated: false }),
      false
    );
    assert.equal(
      shouldCelebrateGoalTransition({ previousValue: 7, nextValue: 8, goal: 8, alreadyCelebrated: false }),
      true
    );
    assert.equal(
      shouldCelebrateGoalTransition({ previousValue: 5900, nextValue: 6150, goal: 6000, alreadyCelebrated: false }),
      true
    );
  });

  it("persists goal celebrations per account, date, and goal across simulated restarts and tracks home wave once per session", async () => {
    const mem = createMemoryStorage();
    const prevWindow = (globalThis as any).window;
    (globalThis as any).window = { localStorage: mem.api };

    try {
      resetTunasSessionState();
      setAccountScope("tunas.a@example.com");

      assert.equal(buildCelebrationKey("water", "2026-12-23", 8), "water:2026-12-23:8");
      assert.equal(await hasCelebratedGoal("water", "2026-12-23", 8), false);

      const claims = await Promise.all([
        markGoalCelebrated("water", "2026-12-23", 8),
        markGoalCelebrated("water", "2026-12-23", 8),
        markGoalCelebrated("steps", "2026-12-23", 7000),
      ]);
      assert.deepEqual(claims, [true, false, true]);
      assert.equal(await hasCelebratedGoal("steps", "2026-12-23", 7000), true);
      assert.equal(await hasCelebratedGoal("water", "2026-12-23", 8), true);
      // Different date or different goal target is tracked independently.
      assert.equal(await hasCelebratedGoal("water", "2026-12-24", 8), false);
      assert.equal(await hasCelebratedGoal("water", "2026-12-23", 10), false);
      assert.equal(await hasCelebratedGoal("steps", "2026-12-23", 6000), false);

      // Account B is isolated from Account A.
      setAccountScope("tunas.b@example.com");
      assert.equal(await hasCelebratedGoal("water", "2026-12-23", 8), false);

      // Simulate cold restart (clear in-memory caches while keeping persisted storage).
      resetTunasSessionState();
      setAccountScope("tunas.a@example.com");
      assert.equal(await hasCelebratedGoal("water", "2026-12-23", 8), true);

      // Home wave plays once per session per account and resets on session reset.
      assert.equal(hasPlayedHomeWave("tunas.a@example.com"), false);
      markHomeWavePlayed("tunas.a@example.com");
      assert.equal(hasPlayedHomeWave("tunas.a@example.com"), true);
      assert.equal(hasPlayedHomeWave("tunas.b@example.com"), false);
      resetTunasSessionState();
      assert.equal(hasPlayedHomeWave("tunas.a@example.com"), false);
    } finally {
      setAccountScope(undefined);
      resetTunasSessionState();
      (globalThis as any).window = prevWindow;
    }
  });

  it("gates haptics strictly to native + active mode + live reduced motion off", () => {
    let currentOS: "web" | "android" = "web";
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") {
          return { Platform: { get OS() { return currentOS; } } };
        }
        if (name === "expo-haptics") {
          return {
            ImpactFeedbackStyle: { Light: "light" },
            impactAsync: async () => {},
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      const hapticsPath = require.resolve("../haptics");
      delete require.cache[hapticsPath];
      const { canTriggerTunasHaptic } = require("../haptics");

      currentOS = "web";
      assert.equal(canTriggerTunasHaptic({ tunasMode: "active", reducedMotion: false }), false);

      currentOS = "android";
      assert.equal(canTriggerTunasHaptic({ tunasMode: "active", reducedMotion: false }), true);
      assert.equal(canTriggerTunasHaptic({ tunasMode: "quiet", reducedMotion: false }), false);
      assert.equal(canTriggerTunasHaptic({ tunasMode: "off", reducedMotion: false }), false);
      assert.equal(canTriggerTunasHaptic({ tunasMode: "active", reducedMotion: true }), false);
      assert.equal(canTriggerTunasHaptic({ tunasMode: "active", reducedMotion: null }), false);
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("provides bilingual ID/EN strings and wires Stage 2–4 components cleanly without regressions", () => {
    const keys = [
      "settings.tunas",
      "settings.tunasActive",
      "settings.tunasQuiet",
      "settings.tunasOff",
      "home.logMealBtn",
      "home.waterTipTitle",
      "home.waterTipBody",
      "home.waterGoalCelebration",
      "home.stepsGoalCelebration",
      "home.tunasWaveBubble",
      "home.tunasBowlBubble",
      "home.tunasWaterBubble",
      "tunas.talkA11y",
      "tunas.dismissBubbleA11y",
      "tunas.waterEduTitle",
      "tunas.waterEduBody",
      "articles.resetSearch",
    ] as const;

    for (const key of keys) {
      const idVal = translate("id", key);
      const enVal = translate("en", key);
      assert.ok(idVal && idVal !== key, `Missing Indonesian translation for ${key}`);
      assert.ok(enVal && enVal !== key, `Missing English translation for ${key}`);
    }

    const mascotSrc = readMobile("components/ui/Mascot.tsx");
    assert.ok(mascotSrc.includes("useLiveReducedMotion"));
    assert.ok(mascotSrc.includes("useAppActive"));
    assert.ok(mascotSrc.includes("useIsFocused"));
    assert.ok(mascotSrc.includes("cancelAnimation"));
    assert.ok(mascotSrc.includes("MotionDurations.enter"));
    assert.ok(mascotSrc.includes("MotionDurations.press"));
    assert.ok(mascotSrc.includes('motion === "empty"'));
    assert.ok(mascotSrc.includes("minWidth: 44"));
    assert.ok(mascotSrc.includes("minHeight: 44"));
    assert.ok(mascotSrc.includes("accessibilityElementsHidden"));

    const settingsSrc = readMobile("app/(app)/settings.tsx");
    assert.ok(settingsSrc.includes('t("settings.tunas")'));
    assert.ok(settingsSrc.includes("setTunasMode"));
    assert.equal(/\b(subtitle|caption)=/.test(settingsSrc), false);

    const deletionSrc = readMobile("lib/accountDeletion.ts");
    assert.ok(deletionSrc.includes(TUNAS_CELEBRATIONS_BASE_KEY));

    const checkoutSrc = readMobile("app/checkout-return.tsx");
    assert.equal(checkoutSrc.includes('pose={paid ? "celebrate"'), false, "Must not celebrate unverified checkout return");

    const gridSrc = readMobile("components/dashboard/ActivityMetricsGrid.tsx");
    assert.ok(gridSrc.includes("triggerLightHaptic"));
    assert.ok(gridSrc.includes("onWaterConfirmed"));
    assert.ok(gridSrc.includes("shouldCelebrateGoalTransition"));

    const progressRingSrc = readMobile("components/ui/ProgressRing.tsx");
    assert.ok(progressRingSrc.includes("useLiveReducedMotion"));
    assert.ok(progressRingSrc.includes("MotionDurations.fill"));

    const communitySrc = readMobile("app/(app)/community.tsx");
    assert.ok(communitySrc.includes('pose="map"'));
    assert.ok(communitySrc.includes('pose="focus"'));
    assert.ok(communitySrc.includes("showArticleMascot"));

    const timerEffectsSrc = readMobile("components/CookingTimerEffects.tsx");
    assert.ok(timerEffectsSrc.includes("globalOverlay"));
    assert.ok(timerEffectsSrc.includes('tunasMode !== "off"'));

    const mealsSrc = readMobile("app/(app)/(tabs)/meals.tsx");
    assert.ok(mealsSrc.includes('budgetId !== "all" ? "shop" : "bowl"'));

    const homeSrc = readMobile("app/(app)/(tabs)/index.tsx");
    const homeWaveSrc = readMobile("components/dashboard/HomeWaveMascot.tsx");
    assert.ok(homeSrc.includes("HomeWaveMascot"));
    assert.ok(homeWaveSrc.includes("hasPlayedHomeWave"));
    assert.equal(/\buseActivityStats\b/.test(homeSrc), false);
    assert.ok(homeSrc.includes('t("home.logMealBtn")'));
  });
});
