import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";

function makeJwtWithExp(expSeconds: number, email = "user@example.com"): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ userId: "u-1", email, exp: expSeconds })).toString(
    "base64url"
  );
  return `${header}.${payload}.sig`;
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("activateAccount parallelizes independent hydrations, aligns empty-day target, and aborts on accountRevision change", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
  };

  const originalWindow = (globalThis as any).window;
  (globalThis as any).window = { localStorage: storage };

  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const originalLoad = loader._load;
  let getStorageItemOverride:
    | ((realFn: (key: string) => Promise<string | null>, key: string) => Promise<string | null>)
    | null = null;
  let wrappedJournalStorageExports: any = null;

  const moduleMock = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: { OS: "web" } };
      if (name === "expo-constants") return { __esModule: true, default: {} };
      if (
        name === "@/lib/journalStorage" ||
        name === "./journalStorage" ||
        name === "../journalStorage" ||
        name.endsWith("journalStorage") ||
        name.endsWith("journalStorage.ts")
      ) {
        if (!wrappedJournalStorageExports) {
          const real = originalLoad.apply(this, [name, ...args]) as Record<string, any>;
          const realGetStorageItem = real.getStorageItem;
          wrappedJournalStorageExports = {
            ...real,
            getStorageItem: (key: string) =>
              getStorageItemOverride
                ? getStorageItemOverride(realGetStorageItem, key)
                : realGetStorageItem(key),
          };
        }
        return wrappedJournalStorageExports;
      }
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  const fetchMock = mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Offline");
  });

  try {
    const journalStorageMod = require("../journalStorage");
    const sessionStorageMod = require("../sessionStorage");
    const { setNotificationAdapterForTests } = require("../notificationScheduler");
    const { activateAccount } = require("../accountLifecycle");
    const { setAccountScope } = require("../accountScope");
    const { useOnboardingStore, DEFAULT_PERSONALIZATION } = require("../../stores/useOnboardingStore");
    const { useJournalStore, getTodayDateKey } = require("../../stores/useJournalStore");
    const { useCustomRecipesStore } = require("../../stores/useCustomRecipesStore");
    const { useSubscriptionStore } = require("../../stores/useSubscriptionStore");

    let mode: "parallel" | "stale" | "fresh" = "parallel";
    const started: string[] = [];

    const onboardingDef = createDeferred<any>();
    const journalDef = createDeferred<any>();
    const customRecipesDef = createDeferred<string | null>();
    const reminderDef = createDeferred<void>();
    const favoritesDef = createDeferred<string | null>();

    const staleOnboardingDef = createDeferred<any>();
    const staleJournalDef = createDeferred<any>();
    const staleCustomDef = createDeferred<string | null>();
    const staleReminderDef = createDeferred<void>();
    const staleFavoritesDef = createDeferred<string | null>();

    getStorageItemOverride = async (realGetStorageItem, key: string) => {
      if (key.startsWith("betterlife_custom_recipes_v1")) {
        if (mode === "parallel") {
          started.push("customRecipes");
          return customRecipesDef.promise;
        }
        if (mode === "stale") {
          return staleCustomDef.promise;
        }
        return JSON.stringify([{ id: "fresh-custom", title: "Fresh Recipe" }]);
      }
      if (key.startsWith("betterlife_favorites_v1")) {
        if (mode === "parallel") {
          started.push("favorites");
          return favoritesDef.promise;
        }
        if (mode === "stale") {
          return staleFavoritesDef.promise;
        }
        return JSON.stringify([]);
      }
      return realGetStorageItem(key);
    };

    const origGetPersonalization = sessionStorageMod.sessionStorage.getPersonalization.bind(
      sessionStorageMod.sessionStorage
    );
    const getPersonalizationSpy = mock.method(
      sessionStorageMod.sessionStorage,
      "getPersonalization",
      async () => {
        if (mode === "parallel") {
          started.push("onboarding");
          return onboardingDef.promise;
        }
        if (mode === "stale") {
          return staleOnboardingDef.promise;
        }
        return { ...DEFAULT_PERSONALIZATION, targetCalories: 2100 };
      }
    );

    const origGetJournals = journalStorageMod.journalStorage.getJournals.bind(
      journalStorageMod.journalStorage
    );
    const getJournalsSpy = mock.method(
      journalStorageMod.journalStorage,
      "getJournals",
      async (key?: string) => {
        if (mode === "parallel") {
          started.push("journal");
          return journalDef.promise;
        }
        if (mode === "stale") {
          return staleJournalDef.promise;
        }
        return origGetJournals(key);
      }
    );

    setNotificationAdapterForTests({
      getPlatformSupport: () => ({
        platform: "web",
        mode: "web_browser",
        supportsBackgroundDelivery: false,
        headline: "Web",
        detail: "Web",
      }),
      getPermissionStatus: async () => "granted",
      requestPermission: async () => "granted",
      cancelAll: async () => {
        if (mode === "parallel") {
          started.push("reminders");
          await reminderDef.promise;
        } else if (mode === "stale") {
          await staleReminderDef.promise;
        }
      },
      scheduleSpecs: async (specs: any[]) => specs.length,
    });

    const origSubStatus = useSubscriptionStore.getState().fetchStatus;
    let fetchStatusCalls = 0;
    useSubscriptionStore.setState({
      fetchStatus: async () => {
        fetchStatusCalls++;
      },
    });

    try {
      const firstRun = activateAccount("first@example.com");
      // Journal hydration now checks the pending sync queue before loading dates.
      await new Promise<void>((resolve) => setImmediate(resolve));

      // All 5 store hydrations must start concurrently before any single one resolves
      assert.deepEqual([...started].sort(), [
        "customRecipes",
        "favorites",
        "journal",
        "onboarding",
        "reminders",
      ]);

      // Simulate journal resolving BEFORE personalization on a new empty day
      journalDef.resolve({});
      await new Promise((r) => setTimeout(r, 10));
      onboardingDef.resolve({ ...DEFAULT_PERSONALIZATION, targetCalories: 1850 });
      customRecipesDef.resolve(null);
      reminderDef.resolve();
      favoritesDef.resolve(null);
      await firstRun;

      assert.equal(
        useJournalStore.getState().journals[getTodayDateKey()]?.targetCalories,
        1850,
        "Empty day's targetCalories must align to hydrated profile target even when journal resolves first"
      );
      assert.equal(fetchStatusCalls, 1);

      // Now test accountRevision cancellation mid-flight when a newer account activates
      mode = "stale";
      fetchStatusCalls = 0;
      const staleActivation = activateAccount("stale@example.com");

      mode = "fresh";
      await activateAccount("fresh@example.com");
      assert.equal(fetchStatusCalls, 1);
      assert.equal(useOnboardingStore.getState().personalization.targetCalories, 2100);
      assert.equal(useCustomRecipesStore.getState().customRecipes[0]?.id, "fresh-custom");

      // Resolve superseded stale activation — must bail out via accountRevision checks
      staleOnboardingDef.resolve({ ...DEFAULT_PERSONALIZATION, targetCalories: 9999 });
      staleJournalDef.resolve({
        [getTodayDateKey()]: {
          date: getTodayDateKey(),
          targetCalories: 9999,
          entries: [{ id: "stale-e", title: "Stale Secret", category: "Lunch", calories: 500, baseCalories: 500, quantity: 1, proteinGrams: 10, carbsGrams: 10, fatGrams: 10, fiberGrams: 1, loggedAt: new Date().toISOString() }],
        },
      });
      staleCustomDef.resolve(JSON.stringify([{ id: "stale-custom", title: "Stale Recipe" }]));
      staleReminderDef.resolve();
      staleFavoritesDef.resolve(JSON.stringify([]));
      await staleActivation;

      assert.equal(fetchStatusCalls, 1, "Superseded activation must not invoke fetchStatus");
      assert.equal(useOnboardingStore.getState().personalization.targetCalories, 2100);
      assert.equal(useCustomRecipesStore.getState().customRecipes[0]?.id, "fresh-custom");
      assert.equal(
        JSON.stringify(useJournalStore.getState().journals).includes("Stale Secret"),
        false,
        "Superseded journal hydration must not overwrite active account"
      );
    } finally {
      getStorageItemOverride = null;
      getPersonalizationSpy.mock.restore();
      getJournalsSpy.mock.restore();
      setNotificationAdapterForTests(null);
      setAccountScope(undefined);
      useSubscriptionStore.setState({ fetchStatus: origSubStatus });
    }
  } finally {
    moduleMock.mock.restore();
    fetchMock.mock.restore();
    (globalThis as any).window = originalWindow;
  }
});

test("useAuthStore.initializeAuth parallelizes sanitizeLegacyStorage & getSession, skips redundant native clearSession, and guards accountRevision", async () => {
  const originalWindow = (globalThis as any).window;
  delete (globalThis as any).window;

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
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  const fetchMock = mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Offline");
  });

  try {
    const { sessionStorage } = require("../sessionStorage");
    const { useAuthStore } = require("../../stores/useAuthStore");
    const { setAccountScope } = require("../accountScope");

    const origSanitize = sessionStorage.sanitizeLegacyStorage;
    const origGetSession = sessionStorage.getSession;
    const origClearSession = sessionStorage.clearSession;

    const sanitizeDef = createDeferred<void>();
    const sessionDef = createDeferred<any>();
    const callOrder: string[] = [];
    let clearSessionCalls = 0;

    sessionStorage.sanitizeLegacyStorage = async () => {
      callOrder.push("sanitize");
      await sanitizeDef.promise;
    };
    sessionStorage.getSession = async () => {
      callOrder.push("getSession");
      return sessionDef.promise;
    };
    sessionStorage.clearSession = async () => {
      clearSessionCalls++;
    };

    try {
      setAccountScope(undefined);
      useAuthStore.setState({ isLoading: true, isAuthenticated: false, user: null });

      const initPromise = useAuthStore.getState().initializeAuth();
      // Both sanitizeLegacyStorage and getSession must start without waiting for each other
      assert.deepEqual(callOrder, ["sanitize", "getSession"]);

      sanitizeDef.resolve();
      sessionDef.resolve(null);
      await initPromise;

      assert.equal(useAuthStore.getState().isLoading, false);
      assert.equal(useAuthStore.getState().isAuthenticated, false);
      // On native with null session, redundant SecureStore clearSession delete is skipped
      assert.equal(clearSessionCalls, 0);

      // Expired JWT must clear session before completing
      const expiredToken = makeJwtWithExp(Math.floor(Date.now() / 1000) - 60, "exp@example.com");
      sessionStorage.sanitizeLegacyStorage = async () => undefined;
      sessionStorage.getSession = async () => ({
        isAuthenticated: true,
        onboardingCompleted: true,
        user: { id: "u-exp", name: "Exp", email: "exp@example.com" },
        token: expiredToken,
      });

      await useAuthStore.getState().initializeAuth();
      assert.equal(clearSessionCalls, 1);
      assert.equal(useAuthStore.getState().isAuthenticated, false);
      assert.ok(useAuthStore.getState().sessionNotice?.includes("kedaluwarsa"));

      // Concurrent account switch while getSession is pending aborts initializeAuth safely
      const raceSessionDef = createDeferred<any>();
      sessionStorage.getSession = () => raceSessionDef.promise;
      useAuthStore.setState({ isAuthenticated: true, isLoading: false, user: { id: "u-2", name: "Keep", email: "keep@example.com", isAuthenticated: true } });

      const staleInit = useAuthStore.getState().initializeAuth();
      setAccountScope("keep@example.com");
      raceSessionDef.resolve(null);
      await staleInit;

      assert.equal(useAuthStore.getState().isAuthenticated, true);
      assert.equal(useAuthStore.getState().user?.email, "keep@example.com");
    } finally {
      sessionStorage.sanitizeLegacyStorage = origSanitize;
      sessionStorage.getSession = origGetSession;
      sessionStorage.clearSession = origClearSession;
      setAccountScope(undefined);
    }
  } finally {
    moduleMock.mock.restore();
    fetchMock.mock.restore();
    (globalThis as any).window = originalWindow;
  }
});

test("entry waits only for session readiness and routes by onboarding state", () => {
  const { resolveEntrySplashRoute } = require("../entrySplashRoute");
  const route = (isLoading: boolean, isAuthenticated: boolean, onboardingCompleted: boolean) =>
    resolveEntrySplashRoute({ isLoading, isAuthenticated, onboardingCompleted });
  assert.equal(route(true, false, false), null);
  assert.equal(route(true, true, true), null);
  assert.equal(route(false, false, false), "/(auth)/get-started");
  assert.equal(route(false, true, false), "/(onboarding)");
  assert.equal(route(false, true, true), "/(app)/(tabs)");
});

test("SkeletonPulse shares one Reanimated repeat driver across all mounted instances and cleans up when last unmounts", () => {
  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const originalLoad = loader._load;

  let withRepeatCalls = 0;
  let cancelCalls = 0;

  const moduleMock = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: { OS: "android" } };
      if (name === "react-native-reanimated") {
        return {
          __esModule: true,
          Easing: { bezier: () => (t: number) => t },
          makeMutable: (initial: number) => ({ value: initial }),
          withTiming: (to: number) => to,
          withRepeat: (anim: unknown) => {
            withRepeatCalls++;
            return anim;
          },
          cancelAnimation: () => {
            cancelCalls++;
          },
          useAnimatedStyle: () => ({}),
          useReducedMotion: () => false,
        };
      }
      if (name === "@/lib/nativewindInterop" || name.endsWith("nativewindInterop.ts")) {
        return { AnimatedView: () => null };
      }
      if (name === "@/components/ThemeProvider" || name.endsWith("ThemeProvider.tsx")) {
        return {
          useTheme: () => ({
            preference: "light",
            scheme: "light",
            isDark: false,
            colors: { skeleton: "#dfe6e1" },
            setTheme: () => {},
          }),
        };
      }
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  try {
    const {
      subscribeSharedSkeletonPulse,
      unsubscribeSharedSkeletonPulse,
      getActiveSkeletonPulseSubscribersForTests,
    } = require("../../components/ui/SkeletonPulse");

    for (let i = 0; i < 16; i++) {
      subscribeSharedSkeletonPulse();
    }
    assert.equal(getActiveSkeletonPulseSubscribersForTests(), 16);
    assert.equal(withRepeatCalls, 1, "16 skeletons must share 1 withRepeat driver");
    assert.equal(cancelCalls, 0);

    for (let i = 0; i < 15; i++) {
      unsubscribeSharedSkeletonPulse();
    }
    assert.equal(getActiveSkeletonPulseSubscribersForTests(), 1);
    assert.equal(cancelCalls, 0, "Shared pulse must stay alive while 1 skeleton remains mounted");

    unsubscribeSharedSkeletonPulse();
    assert.equal(getActiveSkeletonPulseSubscribersForTests(), 0);
    assert.equal(cancelCalls, 1, "Shared pulse must cancel once the last skeleton unmounts");
  } finally {
    moduleMock.mock.restore();
  }
});

test("Static startup & UI optimization invariants in _layout, tabs layout, and Android image fadeDuration", () => {
  const mobileRoot = path.resolve(__dirname, "../..");

  const rootLayout = fs.readFileSync(path.join(mobileRoot, "app/_layout.tsx"), "utf8");
  assert.ok(rootLayout.includes("SPLASH_SAFETY_TIMEOUT_MS"));
  assert.ok(rootLayout.includes("isAuthLoading"));
  assert.ok(rootLayout.includes("SplashScreen.hideAsync()"));

  const tabsLayout = fs.readFileSync(path.join(mobileRoot, "app/(app)/(tabs)/_layout.tsx"), "utf8");
  assert.ok(tabsLayout.includes("lazy: true"));
  assert.ok(tabsLayout.includes("freezeOnBlur: true"));
  assert.ok(tabsLayout.includes("detachInactiveScreens={false}"));
  assert.ok(!/useEffect\(\(\)\s*=>\s*\{\s*onSyncNav\([^)]*\);\s*\}\);/.test(tabsLayout));

  const androidFadeFiles = [
    "components/ui/MealCard.tsx",
    "components/ui/RecipeCard.tsx",
    "components/ui/FoodCard.tsx",
    "components/ui/Avatar.tsx",
    "components/ui/BrandLogo.tsx",
    "components/ui/MealLogModal.tsx",
    "components/ui/CreateRecipeModal.tsx",
    "app/(app)/(tabs)/meals.tsx",
    "app/(app)/(tabs)/recipes.tsx",
    "app/(app)/meal-planner.tsx",
    "app/(app)/recipe-detail.tsx",
    "app/(auth)/get-started.tsx",
    "app/(auth)/login.tsx",
    "app/(auth)/signup.tsx",
    "app/index.tsx",
  ];

  for (const relPath of androidFadeFiles) {
    const content = fs.readFileSync(path.join(mobileRoot, relPath), "utf8");
    assert.ok(
      content.includes("fadeDuration={ANDROID_ZERO_FADE}"),
      `${relPath} must pass fadeDuration={ANDROID_ZERO_FADE} on <Image> elements`
    );
  }
});
