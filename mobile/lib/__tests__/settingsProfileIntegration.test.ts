import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import { ageOn, filterEligibleRecipes } from "@better-life/shared";
import { validateBirthDate } from "../birthDate";
import { setAccountScope } from "../accountScope";
import { getRecipeMainTimerId, getStepTimerId } from "../cookingTimer";

function createStorageMock() {
  const map = new Map<string, string>();
  return {
    map,
    api: {
      get length() {
        return map.size;
      },
      key(index: number) {
        return Array.from(map.keys())[index] ?? null;
      },
      getItem(k: string) {
        return map.get(k) ?? null;
      },
      setItem(k: string, v: string) {
        map.set(k, v);
      },
      removeItem(k: string) {
        map.delete(k);
      },
    },
  };
}

describe("Settings, Profile, BirthDate, Timer Notification Isolation, Dietary Filters, Photo & Full Wipe", () => {
  it("validates birthDate Feb 29 leap years, non-leap errors, and pre-birthday / boundary ages", () => {
    const preBirthday = new Date(2026, 1, 28, 12, 0, 0);
    const afterBirthday = new Date(2026, 2, 1, 12, 0, 0);

    const leapValid = validateBirthDate({ day: 29, month: "February", year: 2004 }, preBirthday);
    assert.equal(leapValid.valid, true);
    if (leapValid.valid) {
      assert.equal(leapValid.age, 21);
      assert.equal(leapValid.dateKey, "2004-02-29");
    }

    assert.equal(ageOn({ day: 29, month: "February", year: 2004 }, afterBirthday), 22);

    const nonLeap = validateBirthDate({ day: 29, month: "February", year: 2001 }, afterBirthday);
    assert.equal(nonLeap.valid, false);
    if (!nonLeap.valid) {
      assert.match(nonLeap.error, /tidak ada dalam kalender/);
    }

    // Age 14 boundary: day before 14th birthday must fail; exact birthday passes
    const refDay = new Date(2026, 5, 15, 12, 0, 0);
    assert.equal(validateBirthDate({ day: 16, month: "June", year: 2012 }, refDay).valid, false);
    assert.equal(validateBirthDate({ day: 15, month: "June", year: 2012 }, refDay).valid, true);
  });

  it("isolates cooking timer alerts from daily reminders, multi-timer completion, async account races, and native cancelAll", async () => {
    const ls = createStorageMock();
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = { localStorage: ls.api, location: { origin: "http://localhost" } };
    (globalThis as any).localStorage = ls.api;

    let currentOS: "web" | "android" = "web";
    const nativeScheduled = new Map<string, any>();
    const nativeCancelled: string[] = [];
    let nativePermissionResolve: ((val: any) => void) | null = null;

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
            Platform: {
              get OS() {
                return currentOS;
              },
            },
          };
        }
        if (name === "expo-constants") return { __esModule: true, default: {} };
        if (name === "expo-notifications") {
          return {
            SchedulableTriggerInputTypes: { DAILY: "daily", WEEKLY: "weekly", TIME_INTERVAL: "timeInterval" },
            AndroidImportance: { HIGH: 4 },
            setNotificationHandler: () => {},
            setNotificationChannelAsync: async () => {},
            getPermissionsAsync: async () =>
              nativePermissionResolve
                ? await new Promise((r) => {
                    nativePermissionResolve = r;
                  })
                : { granted: true },
            requestPermissionsAsync: async () => ({ granted: true }),
            scheduleNotificationAsync: async (req: any) => {
              const id = req.identifier || `native-${nativeScheduled.size + 1}`;
              nativeScheduled.set(id, req);
              return id;
            },
            getAllScheduledNotificationsAsync: async () =>
              Array.from(nativeScheduled.entries()).map(([identifier, req]) => ({
                identifier,
                content: req.content,
              })),
            cancelScheduledNotificationAsync: async (id: string) => {
              nativeCancelled.push(id);
              nativeScheduled.delete(id);
            },
            cancelAllScheduledNotificationsAsync: async () => {
              throw new Error("defaultAdapter.cancelAll must NEVER call unfiltered cancelAllScheduledNotificationsAsync when getAllScheduledNotificationsAsync is available");
            },
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    const fetchMock = mock.method(globalThis, "fetch", async () => {
      throw new TypeError("Offline");
    });

    try {
      const {
        notificationScheduler,
        setNotificationAdapterForTests,
      } = require("../notificationScheduler");
      const { useReminderStore } = require("../../stores/useReminderStore");
      const { useCookingTimerStore } = require("../../stores/useCookingTimerStore");

      // Part A: Adapter-level isolation (daily reminder sync vs cooking timers & multi-timer completion)
      let scheduledReminderSpecs: any[] = [];
      const activeCookingAlerts = new Map<string, { label: string; delayMs: number }>();

      setNotificationAdapterForTests({
        getPlatformSupport: () => ({
          platform: "android",
          mode: "native_os",
          supportsBackgroundDelivery: true,
          headline: "Test",
          detail: "Test",
        }),
        getPermissionStatus: async () => "granted",
        requestPermission: async () => "granted",
        cancelAll: async () => {
          scheduledReminderSpecs = [];
        },
        scheduleSpecs: async (specs: any[]) => {
          scheduledReminderSpecs = specs;
          return specs.length;
        },
        scheduleCookingTimer: async (timerId: string, label: string, delayMs: number) => {
          activeCookingAlerts.set(timerId, { label, delayMs });
        },
        cancelCookingTimer: async (timerId: string) => {
          activeCookingAlerts.delete(timerId);
        },
        cancelAllCookingTimers: async () => {
          activeCookingAlerts.clear();
        },
      });

      setAccountScope("timer.a@example.com");
      await useReminderStore.getState().hydrateForAccount(false);
      await useCookingTimerStore.getState().hydrate();

      const now = Date.now();
      const tMain = getRecipeMainTimerId("soto-ayam");
      const tStep = getStepTimerId("soto-ayam", 2);
      useCookingTimerStore.getState().ensureRecipeTimer("soto-ayam", 10);
      useCookingTimerStore.getState().startOrResumeTimer(tMain, now);
      useCookingTimerStore.getState().startOrToggleStepTimer("soto-ayam", 2, 5, now);

      await new Promise((r) => setTimeout(r, 20));
      assert.equal(activeCookingAlerts.has(tMain), true);
      assert.equal(activeCookingAlerts.has(tStep), true);
      assert.ok(scheduledReminderSpecs.length > 0);

      // Disabling masterEnabled must clear daily/weekly reminders ONLY and preserve both active cooking timer alerts
      useReminderStore.getState().setMasterEnabled(false);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(scheduledReminderSpecs.length, 0);
      assert.equal(activeCookingAlerts.has(tMain), true);
      assert.equal(activeCookingAlerts.has(tStep), true);

      // Re-enabling masterEnabled reschedules reminders without touching active cooking alerts
      useReminderStore.getState().setMasterEnabled(true);
      await new Promise((r) => setTimeout(r, 30));
      assert.ok(scheduledReminderSpecs.length > 0);
      assert.equal(activeCookingAlerts.has(tMain), true);
      assert.equal(activeCookingAlerts.has(tStep), true);

      // Turning cookingTimerAlertEnabled OFF cancels ALL cooking alerts while keeping daily reminders
      useReminderStore.getState().setCookingTimerAlertEnabled(false);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(activeCookingAlerts.size, 0);
      assert.ok(scheduledReminderSpecs.length > 0);

      // Turning cookingTimerAlertEnabled back ON reschedules BOTH still-running timers
      useReminderStore.getState().setCookingTimerAlertEnabled(true);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(activeCookingAlerts.has(tMain), true);
      assert.equal(activeCookingAlerts.has(tStep), true);

      // Completing BOTH timers at the same timestamp must cancel BOTH cooking timer alerts
      useCookingTimerStore.getState().reconcileAll(now + 20 * 60_000);
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(useCookingTimerStore.getState().timers[tMain]?.status, "completed");
      assert.equal(useCookingTimerStore.getState().timers[tStep]?.status, "completed");
      assert.equal(activeCookingAlerts.size, 0);

      // Restarting a timer and hydrating from storage schedules persisted running timers
      const tResume = getStepTimerId("soto-ayam", 4);
      useCookingTimerStore.getState().startOrToggleStepTimer("soto-ayam", 4, 8, Date.now());
      await new Promise((r) => setTimeout(r, 30));
      useCookingTimerStore.getState().resetForAccountChange();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(activeCookingAlerts.size, 0);
      await useCookingTimerStore.getState().hydrate();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(activeCookingAlerts.has(tResume), true);

      // Account switch must NOT cancel running alerts prematurely via hydrateForAccount race; logout clears everything
      await useReminderStore.getState().resetForLogout();
      assert.equal(activeCookingAlerts.size, 0);
      assert.equal(scheduledReminderSpecs.length, 0);

      // Part B: Native defaultAdapter isolation & async accountRevision race protection
      setNotificationAdapterForTests(null);
      currentOS = "android";
      setAccountScope("native.a@example.com");

      await notificationScheduler.scheduleCookingTimerAlert("pasta-1", "Rebus pasta", 120_000);
      assert.equal(nativeScheduled.has("betterlife-cook-pasta-1"), true);

      await notificationScheduler.syncSchedule({
        masterEnabled: true,
        waterReminderEnabled: false,
        morningWaterEnabled: true,
        morningWaterTime: "07:00",
        waterIntervalHours: 2,
        waterStartHour: "07:00",
        waterEndHour: "21:00",
        mealSlots: [{ id: "breakfast", label: "Sarapan", subtitle: "", time: "07:00", enabled: true }],
        eveningJournalEnabled: false,
        eveningJournalTime: "21:00",
        weeklyWeightEnabled: false,
        weeklyWeightTime: "07:00",
        cookingTimerAlertEnabled: true,
      });

      // syncSchedule must have kept betterlife-cook-pasta-1 intact while scheduling betterlife-morning-water!
      assert.equal(nativeScheduled.has("betterlife-cook-pasta-1"), true);
      assert.equal(nativeScheduled.has("betterlife-morning-water"), true);

      // Turning daily reminders OFF cancels daily reminder ONLY, leaving cooking timer native entry intact
      await notificationScheduler.cancelReminderNotifications();
      assert.equal(nativeScheduled.has("betterlife-morning-water"), false);
      assert.equal(nativeScheduled.has("betterlife-cook-pasta-1"), true);

      // Simulate async permission resolution finishing AFTER account switch -> must NOT leak ghost timer into Account B!
      let resolvePerm!: (v: any) => void;
      nativePermissionResolve = (v: any) => {
        resolvePerm = v;
      };
      const pendingSched = notificationScheduler.scheduleCookingTimerAlert("ghost-1", "Ghost", 60_000);
      await new Promise((r) => setTimeout(r, 10));
      setAccountScope("native.b@example.com");
      await notificationScheduler.cancelAllNotifications();
      if (nativePermissionResolve) {
        (nativePermissionResolve as any)({ granted: true });
      } else if (typeof resolvePerm === "function") {
        resolvePerm({ granted: true });
      }
      await pendingSched;
      assert.equal(nativeScheduled.has("betterlife-cook-ghost-1"), false);
      assert.equal(nativeScheduled.has("betterlife-cook-pasta-1"), false);
    } finally {
      setAccountScope(undefined);
      moduleMock.mock.restore();
      fetchMock.mock.restore();
      (globalThis as any).window = originalWindow;
      delete (globalThis as any).localStorage;
    }
  });

  it("wipes ALL local account data across userId + email scopes on account deletion while isolating other accounts", async () => {
    const ls = createStorageMock();
    const ss = createStorageMock();
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = {
      sessionStorage: ss.api,
    };

    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "android" } };
        if (name === "expo-constants") return { __esModule: true, default: {} };
        if (name === "expo-secure-store") {
          return {
            getItemAsync: async (k: string) => ls.map.get(k) ?? null,
            setItemAsync: async (k: string, v: string) => {
              ls.map.set(k, v);
            },
            deleteItemAsync: async (k: string) => {
              ls.map.delete(k);
            },
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init?: RequestInit) => {
      const url = String(urlInput);
      if (url.endsWith("/auth/account") && init?.method === "DELETE") {
        return new Response(
          JSON.stringify({
            deleted: true,
            deletedAt: new Date().toISOString(),
            message: "Deleted",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new TypeError("Offline");
    });

    try {
      const { encodeAccountScope, accountStorageKeyFor } = require("../accountScope");
      const { sessionStorage } = require("../sessionStorage");
      const { activityApi } = require("../api/activityApi");
      const { setStorageItem } = require("../journalStorage");
      const { useAuthStore } = require("../../stores/useAuthStore");
      const { useStepTrackerStore } = require("../../stores/useStepTrackerStore");

      const emailA = "wipe.a@example.com";
      const userIdA = "usr-wipe-a-999";
      const emailB = "keep.b@example.com";
      const userIdB = "usr-keep-b-888";

      // Seed Account B first so we verify Account A deletion never touches Account B
      setAccountScope(emailB);
      await sessionStorage.saveAccountMeta({
        id: userIdB,
        name: "Keep B",
        email: emailB,
        onboardingCompleted: true,
      });
      await setStorageItem(accountStorageKeyFor(emailB, "betterlife_personalization_v1"), JSON.stringify({ weight: 60 }));
      await setStorageItem(`betterlife_activity_v2_${encodeAccountScope(userIdB)}_2026-04-01`, JSON.stringify({ steps: 5000 }));

      // Seed Account A across EVERY local store / storage bucket (incl. userId-keyed activity + email-keyed keys)
      setAccountScope(emailA);
      await sessionStorage.saveSession({
        token: "jwt-wipe-a",
        user: { id: userIdA, name: "Wipe A", email: emailA, photoUrl: "data:image/jpeg;base64,abc", isAuthenticated: true },
        isAuthenticated: true,
        onboardingCompleted: true,
      });
      await sessionStorage.savePersonalization({
        goal: "Lose weight",
        weight: 80,
        targetWeight: 72,
        height: 175,
        gender: "Male",
        birthDate: { day: 10, month: "May", year: 1995 },
        cookingSkill: "Middle",
        dietType: "Vegan",
        allergies: ["Nuts"],
        targetCalories: 2050,
        targetProteinGrams: 130,
        targetCarbGrams: 240,
        targetFatGrams: 55,
      });
      await setStorageItem(accountStorageKeyFor(emailA, "betterlife_journals_v1"), JSON.stringify({ "2026-04-01": { entries: [] } }));
      await setStorageItem(accountStorageKeyFor(emailA, "betterlife_reminders_v1"), JSON.stringify({ masterEnabled: true }));
      await setStorageItem(accountStorageKeyFor(emailA, "betterlife_favorites_v1"), JSON.stringify([{ itemId: "r-1" }]));
      await setStorageItem(accountStorageKeyFor(emailA, "betterlife_custom_recipes_v1"), JSON.stringify([{ id: "c-1" }]));
      await setStorageItem(accountStorageKeyFor(emailA, "assistant_chats_v1"), JSON.stringify([{ id: "th-1" }]));
      await setStorageItem(`${accountStorageKeyFor(emailA, "assistant_chats_v1")}_deleted_ids_v1`, JSON.stringify(["del-1"]));
      await setStorageItem(accountStorageKeyFor(emailA, "betterlife_cooking_timers_v1"), JSON.stringify({ version: 1, timers: {} }));
      await setStorageItem(accountStorageKeyFor(emailA, "account_backup_restore_v1"), JSON.stringify({ next: 0 }));

      // Seed activity stats keyed by userIdA AND legacy emailA (plus pending sync date beyond 90d!)
      await activityApi.setTrackingEnabled(userIdA, true);
      await setStorageItem(`betterlife_activity_v2_${encodeAccountScope(userIdA)}_2020-01-01`, JSON.stringify({ steps: 1234 }));
      await setStorageItem(
        `betterlife_activity_pending_sync_v1_${encodeAccountScope(userIdA)}`,
        JSON.stringify(["2020-01-01"])
      );
      await setStorageItem(`betterlife_activity_v2_${encodeAccountScope(emailA)}_2026-04-01`, JSON.stringify({ steps: 321 }));

      ss.api.setItem("betterlife_google_state", "s");
      ss.api.setItem("betterlife_google_nonce", "n");

      useAuthStore.setState({
        user: { id: userIdA, name: "Wipe A", email: emailA, isAuthenticated: true },
        isAuthenticated: true,
        onboardingCompleted: true,
      });
      useStepTrackerStore.setState({ status: "tracking", enabled: true });

      const delResult = await useAuthStore.getState().deleteAccount({
        confirmation: "HAPUS AKUN",
        password: "Password123!",
      });
      assert.equal(delResult.success, true);
      assert.equal(useAuthStore.getState().isAuthenticated, false);
      assert.equal(useAuthStore.getState().user, null);
      assert.equal(useStepTrackerStore.getState().enabled, false);
      assert.equal(useStepTrackerStore.getState().status, "idle");

      // Zero keys referencing encoded userIdA or emailA may remain anywhere in storage
      const encA = encodeAccountScope(emailA);
      const encUserIdA = encodeAccountScope(userIdA);
      const remainingA = Array.from(ls.map.keys()).filter(
        (k) => k.includes(encA) || k.includes(encUserIdA) || k === "betterlife_session_v2"
      );
      assert.deepEqual(remainingA, []);
      assert.equal(await sessionStorage.getAccountMeta(emailA), null);
      assert.equal(ss.api.getItem("betterlife_google_state"), null);

      // Account B remains intact
      assert.ok(await sessionStorage.getAccountMeta(emailB));
      assert.ok(ls.map.has(accountStorageKeyFor(emailB, "betterlife_personalization_v1")));
      assert.ok(ls.map.has(`betterlife_activity_v2_${encodeAccountScope(userIdB)}_2026-04-01`));
    } finally {
      setAccountScope(undefined);
      moduleMock.mock.restore();
      fetchMock.mock.restore();
      (globalThis as any).window = originalWindow;
      delete (globalThis as any).localStorage;
    }
  });

  it("wires dietary preferences, avoided ingredients filtering, meal-planner sync, photo picking, and route targets cleanly", async () => {
    const ls = createStorageMock();
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = { localStorage: ls.api, location: { origin: "http://localhost" } };
    (globalThis as any).localStorage = ls.api;

    let pickerResult: any = { canceled: true };
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "android" } };
        if (name === "expo-constants") return { __esModule: true, default: {} };
        if (name === "expo-image-picker") {
          return {
            requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
            requestCameraPermissionsAsync: async () => ({ granted: true }),
            launchImageLibraryAsync: async () => pickerResult,
            launchCameraAsync: async () => pickerResult,
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    const fetchMock = mock.method(globalThis, "fetch", async (urlInput: any, init?: RequestInit) => {
      const url = String(urlInput);
      if (url.endsWith("/profile/me") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            user: {
              id: "usr-pref",
              name: body.name || "Pref Tester",
              email: "pref@example.com",
              photoUrl: body.photoUrl === null ? null : "data:image/jpeg;base64,/9j/sanitized",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/profile/personalization") && init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ profile: body }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new TypeError("Offline");
    });

    try {
      const { sessionStorage } = require("../sessionStorage");
      const { useAuthStore } = require("../../stores/useAuthStore");
      const { useOnboardingStore } = require("../../stores/useOnboardingStore");
      const { useMealPlannerStore } = require("../../stores/useMealPlannerStore");
      const { pickAvatarFromGallery } = require("../imagePicker");

      setAccountScope("pref@example.com");
      await sessionStorage.saveSession({
        token: "jwt-pref",
        user: { id: "usr-pref", name: "Pref Tester", email: "pref@example.com", isAuthenticated: true },
        isAuthenticated: true,
        onboardingCompleted: true,
      });
      useAuthStore.setState({
        user: { id: "usr-pref", name: "Pref Tester", email: "pref@example.com", isAuthenticated: true },
        isAuthenticated: true,
        onboardingCompleted: true,
      });

      // Set initial metrics, then update food prefs ONLY: metrics & targetWeight stay intact, meal planner syncs!
      await useOnboardingStore.getState().savePersonalization({
        goal: "Lose weight",
        weight: 74,
        targetWeight: 67,
        height: 170,
        gender: "Female",
        birthDate: { day: 12, month: "March", year: 1998 },
        targetCalories: 1750,
      });
      const updated = await useOnboardingStore.getState().savePersonalization({
        dietType: "Vegan",
        cookingSkill: "High",
        allergies: ["Nuts", "terasi"],
      });
      assert.equal(updated.success, true);
      assert.equal(updated.metrics?.weight, 74);
      assert.equal(updated.metrics?.targetWeight, 67);
      assert.equal(updated.metrics?.height, 170);
      assert.equal(updated.metrics?.dietType, "Vegan");
      assert.deepEqual(updated.metrics?.allergies, ["Nuts", "terasi"]);

      const mpPrefs = useMealPlannerStore.getState().preferences;
      assert.deepEqual(mpPrefs.dietaryRestrictions, ["Vegan"]);
      assert.deepEqual(mpPrefs.allergies, ["Nuts", "terasi"]);

      // Custom avoided ingredient & diet filtering works consistently
      const sampleRecipes = [
        { id: "r1", title: "Sambal Kangkung", category: "Lunch", calories: 220, dietaryTags: ["Vegan"], ingredients: [{ name: "Kangkung" }, { name: "Terasi bakar" }] },
        { id: "r2", title: "Tumis Tahu Jamur", category: "Lunch", calories: 280, dietaryTags: ["Vegan"], ingredients: [{ name: "Tahu" }, { name: "Jamur tiram" }] },
        { id: "r3", title: "Ayam Panggang", category: "Lunch", calories: 420, dietaryTags: ["Omnivore"], ingredients: [{ name: "Ayam" }] },
      ];
      const eligible = filterEligibleRecipes(sampleRecipes, {
        dietaryRestrictions: [updated.metrics!.dietType],
        allergies: updated.metrics!.allergies,
      });
      assert.deepEqual(
        eligible.map((r: any) => r.id),
        ["r2"]
      );

      // Native avatar picker rejects non-image & oversized >940KB payloads, accepts JPEG magic bytes
      pickerResult = { canceled: false, assets: [{ uri: "file:///a.gif", base64: "R0lGODdhAQABAIAAAP" }] };
      assert.match((await pickAvatarFromGallery()).error || "", /JPG, PNG, atau WebP/);

      pickerResult = { canceled: false, assets: [{ uri: "file:///big.jpg", base64: "/9j/" + "A".repeat(950_000) }] };
      assert.match((await pickAvatarFromGallery()).error || "", /terlalu besar/);

      pickerResult = { canceled: false, assets: [{ uri: "file:///ok.jpg", base64: "/9j/4AAQSkZJRg==" }] };
      const validPick = await pickAvatarFromGallery();
      assert.match(validPick.uri || "", /^data:image\/jpeg;base64,/);

      // Profile photo persists & clears through auth store & storage
      const up = await useAuthStore.getState().updateProfileIdentity({ photoUrl: validPick.uri });
      assert.equal(up.success, true);
      assert.equal(useAuthStore.getState().user?.photoUrl, "data:image/jpeg;base64,/9j/sanitized");
      assert.equal((await sessionStorage.getSession())?.user.photoUrl, "data:image/jpeg;base64,/9j/sanitized");

      const rm = await useAuthStore.getState().updateProfileIdentity({ photoUrl: null });
      assert.equal(rm.success, true);
      assert.equal(useAuthStore.getState().user?.photoUrl, undefined);

      // Static route & dietary integration wiring assertions
      const profileSrc = fs.readFileSync(path.resolve(__dirname, "../../app/(app)/(tabs)/profile.tsx"), "utf8");
      const helpSrc = fs.readFileSync(path.resolve(__dirname, "../../app/(app)/help.tsx"), "utf8");
      const recipesSrc = fs.readFileSync(path.resolve(__dirname, "../../app/(app)/(tabs)/recipes.tsx"), "utf8");
      assert.doesNotMatch(profileSrc, /\/\(app\)\/articles/);
      assert.match(profileSrc, /\/\(app\)\/community/);
      assert.doesNotMatch(helpSrc, /router\.push\("\/hapus-akun"/);
      assert.match(helpSrc, /Linking\.openURL\(publicDeletionUrl\)/);
      assert.match(recipesSrc, /useState<boolean>\(hasFoodFilterPrefs\)/);
    } finally {
      setAccountScope(undefined);
      moduleMock.mock.restore();
      fetchMock.mock.restore();
      (globalThis as any).window = originalWindow;
      delete (globalThis as any).localStorage;
    }
  });
});
