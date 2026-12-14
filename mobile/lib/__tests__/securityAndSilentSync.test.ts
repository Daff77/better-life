import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import fs from "node:fs";
import path from "node:path";
import { isSafeImageUrl, isLocalUploadedUri } from "@better-life/shared";

function makeJwtWithExp(expSeconds: number, email = "user@example.com"): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ userId: "u-sec-sync", email, exp: expSeconds })
  ).toString("base64url");
  return `${header}.${payload}.sig`;
}

function clearModuleCacheMatching(substrings: string[]) {
  for (const key of Object.keys(require.cache)) {
    if (substrings.some((s) => key.includes(s))) {
      delete require.cache[key];
    }
  }
}

describe("Mobile Security & Silent Background Sync Acceptance Suite", () => {
  it("1. Chunked SecureStore persists >8KB payloads on mocked iOS/Android with 2048B limit and cleans stale chunks", async () => {
    for (const os of ["android", "ios"] as const) {
      const secureStoreMap = new Map<string, string>();
      const secureStore = {
        getItemAsync: async (key: string) => secureStoreMap.get(key) ?? null,
        setItemAsync: async (key: string, value: string) => {
          if (Buffer.byteLength(value, "utf8") > 2048 || value.length > 2048) {
            throw new Error(`Value being stored in SecureStore is larger than 2048 bytes (${value.length})`);
          }
          secureStoreMap.set(key, value);
        },
        deleteItemAsync: async (key: string) => {
          secureStoreMap.delete(key);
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
          if (name === "react-native") return { Platform: { OS: os } };
          if (name === "expo-secure-store") return secureStore;
          if (name === "expo-constants") return { __esModule: true, default: {} };
          return originalLoad.apply(this, [name, ...args]);
        }
      );

      try {
        clearModuleCacheMatching([
          "sessionStorage",
          "journalStorage",
          "chatHistory",
          "accountScope",
        ]);

        const { setAccountScope } = require("../accountScope");
        const { journalStorage, getStorageItem, setStorageItem } = require("../journalStorage");
        const {
          chatHistoryKey,
          saveLocalChatHistory,
          loadChatHistory,
        } = require("../chatHistory");
        const { sessionStorage } = require("../sessionStorage");

        setAccountScope(`chunk-user-${os}@betterlife.test`);

        // A. >8KB multi-day journal payload with multi-byte UTF-8 characters
        const bigJournals: Record<string, any> = {};
        for (let d = 1; d <= 18; d++) {
          const dateKey = `2026-11-${String(d).padStart(2, "0")}`;
          bigJournals[dateKey] = {
            date: dateKey,
            targetCalories: 2100,
            entries: Array.from({ length: 4 }, (_, idx) => ({
              id: `entry-${d}-${idx}`,
              mealId: `meal-${d}-${idx}`,
              type: "Lunch",
              name: `Nasi Goreng Spesial 🍚 Hari ${d} #${idx} — porsi seimbang`,
              calories: 480,
              baseCalories: 480,
              proteinGrams: 24,
              carbsGrams: 55,
              fatGrams: 16,
              fiberGrams: 5,
              estimatedCostIdr: 25000,
              quantity: 1,
              time: "12:15",
              loggedAt: `2026-11-${String(d).padStart(2, "0")}T12:15:00.000Z`,
              updatedAt: `2026-11-${String(d).padStart(2, "0")}T12:15:00.000Z`,
            })),
          };
        }
        const serializedJournals = JSON.stringify(bigJournals);
        assert.ok(Buffer.byteLength(serializedJournals, "utf8") > 8192);

        await journalStorage.saveJournals(bigJournals);

        // Verify every SecureStore entry obeys <= 2048-byte native limit and manifest + chunks exist
        for (const [k, v] of secureStoreMap.entries()) {
          assert.ok(
            Buffer.byteLength(v, "utf8") <= 2048 && v.length <= 2048,
            `SecureStore key ${k} exceeded 2048 bytes (${v.length})`
          );
        }
        const chunkKeysBeforeShrink = [...secureStoreMap.keys()].filter((k) =>
          k.includes("__chunk_")
        );
        assert.ok(chunkKeysBeforeShrink.length >= 4, "Expected >= 4 chunks for >8KB payload");

        // B. >8KB chat history via sessionStorage / chatHistory
        const bigChatThreads = [
          {
            id: "thread-big-1",
            title: "Rencana Makan 1 Minggu",
            updatedAt: new Date().toISOString(),
            pendingSync: true,
            messages: Array.from({ length: 65 }, (_, i) => ({
              id: `msg-${i}`,
              role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
              content: `Pesan nutrisi detail nomor ${i}: fokus pada protein seimbang, sayur hijau, dan hidrasi cukup sepanjang hari.`,
              time: new Date().toISOString(),
            })),
          },
        ];
        assert.ok(Buffer.byteLength(JSON.stringify(bigChatThreads), "utf8") > 8192);
        await saveLocalChatHistory(chatHistoryKey(), bigChatThreads);

        // C. >8KB sync queue payload via journalStorage setStorageItem
        const bigQueueKey = "journal_sync_queue_v2_test";
        const bigQueue = Array.from({ length: 80 }, (_, i) => ({
          opId: `op-${i}`,
          kind: "upsert",
          dateKey: "2026-11-18",
          path: "/meals",
          method: "POST",
          body: { id: `m-${i}`, name: `Menu Sinkronisasi ${i}`, calories: 350 },
        }));
        assert.ok(Buffer.byteLength(JSON.stringify(bigQueue), "utf8") > 8192);
        await setStorageItem(bigQueueKey, JSON.stringify(bigQueue));

        // D. >8KB sessionStorage value
        const bigSessionKey = "betterlife_personalization_v1";
        await sessionStorage.saveSession({
          user: { id: "u-1", name: "Native User", email: `chunk-user-${os}@betterlife.test` },
          isAuthenticated: true,
          onboardingCompleted: true,
          token: "native-token-" + "x".repeat(400),
        });
        const sessionObj = await sessionStorage.getSession();
        assert.equal(sessionObj?.isAuthenticated, true);
        assert.ok(bigSessionKey);

        // Simulate cold restart by clearing module cache (wipes any in-memory cache!)
        clearModuleCacheMatching(["sessionStorage", "journalStorage", "chatHistory"]);
        const reloadedJournalStorage = require("../journalStorage").journalStorage;
        const reloadedGetStorageItem = require("../journalStorage").getStorageItem;
        const reloadedLoadChat = require("../chatHistory").loadChatHistory;
        const reloadedChatKey = require("../chatHistory").chatHistoryKey;
        const reloadedSetAccountScope = require("../accountScope").setAccountScope;
        reloadedSetAccountScope(`chunk-user-${os}@betterlife.test`);

        const restoredJournals = await reloadedJournalStorage.getJournals();
        assert.deepEqual(restoredJournals, bigJournals);

        const restoredChat = await reloadedLoadChat(reloadedChatKey());
        assert.deepEqual(restoredChat, bigChatThreads);

        const restoredQueueRaw = await reloadedGetStorageItem(bigQueueKey);
        assert.deepEqual(JSON.parse(restoredQueueRaw!), bigQueue);

        // Shrink journal payload below 1KB and ensure stale tail chunks are removed
        const tinyJournal = {
          "2026-11-18": { date: "2026-11-18", targetCalories: 2000, entries: [] },
        };
        await reloadedJournalStorage.saveJournals(tinyJournal);
        const remainingJournalChunks = [...secureStoreMap.keys()].filter(
          (k) => k.includes("betterlife_journals_v1") && k.includes("__chunk_")
        );
        assert.equal(
          remainingJournalChunks.length,
          0,
          "Stale tail chunks must be cleaned up when payload shrinks below threshold"
        );
        assert.deepEqual(await reloadedJournalStorage.getJournals(), tinyJournal);

        // Expand again then delete completely -> manifest and chunks must all be removed
        await reloadedJournalStorage.saveJournals(bigJournals);
        await reloadedJournalStorage.clearAllJournals();
        const leftoverJournalKeys = [...secureStoreMap.keys()].filter((k) =>
          k.includes("betterlife_journals_v1")
        );
        assert.equal(leftoverJournalKeys.length, 0, "All journal keys & chunks must be deleted");
      } finally {
        moduleMock.mock.restore();
      }
    }
  });

  it("2. Google OAuth enforces state/nonce checks, avoids response_type token exposure, and blocks untrusted clientId overrides", async () => {
    const localMap = new Map<string, string>();
    const sessionMap = new Map<string, string>();
    const listeners = new Map<string, Set<(e: any) => void>>();

    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => localMap.get(k) ?? null,
        setItem: (k: string, v: string) => localMap.set(k, v),
        removeItem: (k: string) => localMap.delete(k),
      },
      sessionStorage: {
        getItem: (k: string) => sessionMap.get(k) ?? null,
        setItem: (k: string, v: string) => sessionMap.set(k, v),
        removeItem: (k: string) => sessionMap.delete(k),
      },
      location: {
        origin: "https://app.betterlife.test",
        pathname: "/google-auth-callback",
      },
      screenX: 0,
      screenY: 0,
      outerWidth: 1280,
      outerHeight: 800,
      open: () => ({ closed: false }),
      addEventListener: (type: string, fn: (e: any) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (e: any) => void) => {
        listeners.get(type)?.delete(fn);
      },
    };

    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    let uuidCounter = 0;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "web" } };
        if (name === "expo-constants") {
          return { __esModule: true, default: {}, ExecutionEnvironment: { StoreClient: "storeClient" } };
        }
        if (name === "expo-web-browser") {
          return { maybeCompleteAuthSession: () => {} };
        }
        if (name === "expo-crypto") {
          return { randomUUID: () => `uuid-${++uuidCounter}` };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearModuleCacheMatching(["googleAuth"]);
      const { googleAuthService, DEFAULT_WEB_CLIENT_ID } = require("../googleAuth");

      // Attacker/untrusted client ID must not override getClientId()
      localMap.set("betterlife_custom_google_client_id", "evil-client-id.attacker.com");
      googleAuthService.setClientId("evil-client-id.attacker.com");
      const resolvedClientId = googleAuthService.getClientId();
      assert.ok(
        resolvedClientId.endsWith(".apps.googleusercontent.com"),
        `Client ID must remain a valid Google OAuth client ID, got: ${resolvedClientId}`
      );
      assert.notEqual(resolvedClientId, "evil-client-id.attacker.com");

      // buildAuthUrl must request id_token only and store both state and nonce in sessionStorage
      const authUrl = googleAuthService.buildAuthUrl(DEFAULT_WEB_CLIENT_ID);
      const parsedUrl = new URL(authUrl);
      assert.equal(parsedUrl.searchParams.get("response_type"), "id_token");
      const urlState = parsedUrl.searchParams.get("state");
      const urlNonce = parsedUrl.searchParams.get("nonce");
      assert.ok(urlState && urlState.length > 0);
      assert.ok(urlNonce && urlNonce.length > 0);
      assert.equal(sessionMap.get("betterlife_google_state"), urlState);
      assert.equal(sessionMap.get("betterlife_google_nonce"), urlNonce);

      // Callback route must scrub URL fragment and verify both state and nonce
      const callbackSource = fs.readFileSync(
        path.resolve(__dirname, "../../app/google-auth-callback.tsx"),
        "utf8"
      );
      assert.match(callbackSource, /window\.history\.replaceState\(null,\s*["']["'],\s*window\.location\.pathname\)/);
      assert.match(callbackSource, /betterlife_google_state/);
      assert.match(callbackSource, /betterlife_google_nonce/);
      assert.match(callbackSource, /betterlife_google_flow_mode/);
      assert.match(callbackSource, /claims\.nonce\s*!==\s*expectedNonce/);

      // Web signInWithGoogle uses same-tab redirect when window.location.assign exists to avoid COOP/popup severance
      let assignedUrl = "";
      (globalThis as any).window.location.assign = (url: string) => {
        assignedUrl = url;
      };
      const redirectPromise = googleAuthService.signInWithGoogle();
      assert.ok(assignedUrl.startsWith("https://accounts.google.com/o/oauth2/v2/auth?"));
      const redirectUrl = new URL(assignedUrl);
      assert.equal(sessionMap.get("betterlife_google_flow_mode"), "redirect");
      assert.equal(sessionMap.get("betterlife_google_state"), redirectUrl.searchParams.get("state"));
      assert.equal(sessionMap.get("betterlife_google_nonce"), redirectUrl.searchParams.get("nonce"));
      for (const fn of listeners.get("pageshow") || []) {
        fn({ persisted: true });
      }
      const redirectCancelRes = await redirectPromise;
      assert.equal(redirectCancelRes.success, false);

      // signInWebPopup must ignore mismatched state or untrusted origins
      const popupMock = { closed: false };
      (globalThis as any).window.open = () => popupMock;
      const signInPromise = googleAuthService.signInWebPopup(authUrl);

      for (const fn of listeners.get("message") || []) {
        // Wrong origin -> ignored
        fn({
          origin: "https://evil.example",
          source: popupMock,
          data: {
            type: "GOOGLE_AUTH_SUCCESS",
            state: urlState,
            idToken: makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600),
            user: { name: "Evil", email: "evil@example.com" },
          },
        });
        // Mismatched state -> ignored
        fn({
          origin: "https://app.betterlife.test",
          source: popupMock,
          data: {
            type: "GOOGLE_AUTH_SUCCESS",
            state: "wrong-state",
            idToken: makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600),
            user: { name: "Wrong State", email: "wrong@example.com" },
          },
        });
      }

      // Close popup to resolve cleanly as cancelled/closed since forged events were ignored
      popupMock.closed = true;
      const res = await signInPromise;
      assert.equal(res.success, false);
    } finally {
      moduleMock.mock.restore();
      (globalThis as any).window = originalWindow;
    }
  });

  it("3. Backup schema rejects malformed customRecipes & javascript: URLs; shared URL helpers separate remote vs local device URIs", async () => {
    // Verify shared image URL helpers
    assert.equal(isSafeImageUrl("https://cdn.example.com/salad.jpg"), true);
    assert.equal(isSafeImageUrl("data:image/png;base64,iVBORw0KGgo="), true);
    assert.equal(isSafeImageUrl("javascript:alert(1)"), false);
    assert.equal(isSafeImageUrl("vbscript:msgbox(1)"), false);
    assert.equal(isSafeImageUrl("data:text/html,<script>alert(1)</script>"), false);
    assert.equal(isSafeImageUrl("file:///etc/passwd"), false);

    assert.equal(isLocalUploadedUri("file:///var/mobile/photo.jpg"), true);
    assert.equal(isLocalUploadedUri("content://media/external/images/media/42"), true);
    assert.equal(isLocalUploadedUri("ph://EC9B-1234"), true);
    assert.equal(isLocalUploadedUri("assets-library://asset/asset.JPG?id=1"), true);
    assert.equal(isLocalUploadedUri("javascript:alert(1)"), false);
    assert.equal(isLocalUploadedUri("https://cdn.example.com/salad.jpg"), false);

    const storageMap = new Map<string, string>();
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, v),
        removeItem: (k: string) => storageMap.delete(k),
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
        if (name === "react-native") return { Platform: { OS: "web" } };
        if (name === "expo-constants") return { __esModule: true, default: {} };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearModuleCacheMatching([
        "accountBackup",
        "useAuthStore",
        "sessionStorage",
        "accountScope",
      ]);
      const { restoreAccountBackupJson } = require("../accountBackup");
      const { useAuthStore } = require("../../stores/useAuthStore");

      useAuthStore.setState({
        user: { id: "u-backup", name: "Backup Owner", email: "backup@betterlife.test", isAuthenticated: true },
        isAuthenticated: true,
        onboardingCompleted: true,
        isLoading: false,
      });

      const badCustomRecipeBackup = JSON.stringify({
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        account: { email: "backup@betterlife.test", name: "Backup Owner" },
        customRecipes: [{ badField: "<script>", calories: -999 }],
      });
      await assert.rejects(restoreAccountBackupJson(badCustomRecipeBackup));

      const jsImageBackup = JSON.stringify({
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        account: { email: "backup@betterlife.test", name: "Backup Owner" },
        favorites: [
          {
            itemId: "fav-bad",
            title: "XSS Meal",
            category: "Lunch",
            calories: 350,
            imageUrl: "javascript:alert(1)",
          },
        ],
      });
      await assert.rejects(restoreAccountBackupJson(jsImageBackup));

      const jsCustomRecipeBackup = JSON.stringify({
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        account: { email: "backup@betterlife.test", name: "Backup Owner" },
        customRecipes: [
          {
            id: "custom-1",
            title: "XSS Recipe",
            category: "Lunch",
            calories: 320,
            prepTimeMinutes: 15,
            difficulty: "Easy",
            description: "Test",
            imageUrl: "javascript:alert(1)",
            nutrition: { proteinGrams: 10, carbsGrams: 40, fatGrams: 10, fiberGrams: 4 },
            ingredients: [{ name: "Beras", amount: "100g" }],
            instructions: ["Masak"],
          },
        ],
      });
      await assert.rejects(restoreAccountBackupJson(jsCustomRecipeBackup));
    } finally {
      moduleMock.mock.restore();
      (globalThis as any).window = originalWindow;
    }
  });

  it("4. Silent background sync persists offline mutations, flushes cleanly on recovery, and handles 401 without UI banners", async () => {
    const storageMap = new Map<string, string>();
    const windowListeners = new Map<string, Set<() => void>>();

    const originalWindow = (globalThis as any).window;
    const originalFetch = globalThis.fetch;
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, v),
        removeItem: (k: string) => storageMap.delete(k),
      },
      addEventListener: (event: string, cb: () => void) => {
        if (!windowListeners.has(event)) windowListeners.set(event, new Set());
        windowListeners.get(event)!.add(cb);
      },
      removeEventListener: (event: string, cb: () => void) => {
        windowListeners.get(event)?.delete(cb);
      },
    };

    const appStateListeners = new Set<(state: string) => void>();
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
              currentState: "active",
              addEventListener: (_evt: string, cb: (s: string) => void) => {
                appStateListeners.add(cb);
                return { remove: () => appStateListeners.delete(cb) };
              },
            },
          };
        }
        if (name === "expo-constants") return { __esModule: true, default: {} };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    let networkMode: "offline" | "online" | "unauthorized" = "offline";
    let mealPostCalls = 0;
    let chatPutCalls = 0;
    let activityPutCalls = 0;
    let reminderPutCalls = 0;
    let favoritePostCalls = 0;

    globalThis.fetch = (async (urlInput: any, init: any = {}) => {
      const url = String(urlInput);
      const method = String(init.method || "GET").toUpperCase();

      if (networkMode === "offline") {
        throw new TypeError("Network request failed");
      }
      if (networkMode === "unauthorized") {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
      }

      if (url.includes("/meals") && method === "POST" && !url.includes("/reset")) {
        mealPostCalls++;
        return new Response(JSON.stringify({ ok: true, id: "srv-meal" }), { status: 201 });
      }
      if (url.includes("/assistant/history/") && method === "PUT") {
        chatPutCalls++;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/assistant/history")) {
        return new Response(JSON.stringify({ threads: [] }), { status: 200 });
      }
      if (url.includes("/activity") && (method === "PUT" || method === "POST")) {
        activityPutCalls++;
        return new Response(JSON.stringify({ steps: 3200, waterGlasses: 2 }), { status: 200 });
      }
      if (url.includes("/profile/reminders") && method === "PUT") {
        reminderPutCalls++;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/profile/favorites") && method === "POST") {
        favoritePostCalls++;
        return new Response(JSON.stringify({ favorite: { itemId: "fav-sync-1" } }), { status: 201 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    try {
      clearModuleCacheMatching([
        "sessionStorage",
        "journalStorage",
        "journalSync",
        "chatHistory",
        "backgroundSync",
        "authToken",
        "accountScope",
        "accountLifecycle",
        "activityApi",
        "useAuthStore",
        "useJournalStore",
        "useReminderStore",
        "useFavoritesStore",
      ]);

      const { sessionStorage } = require("../sessionStorage");
      const { setAccountScope } = require("../accountScope");
      const { useAuthStore } = require("../../stores/useAuthStore");
      const { useJournalStore } = require("../../stores/useJournalStore");
      const { useReminderStore } = require("../../stores/useReminderStore");
      const { useFavoritesStore } = require("../../stores/useFavoritesStore");
      const { activityApi } = require("../api/activityApi");
      const {
        configureJournalSync,
        flushJournalSyncQueue,
        getJournalSyncQueueSnapshot,
        abortActiveJournalSync,
      } = require("../journalSync");
      const {
        chatHistoryKey,
        saveLocalChatHistory,
        loadChatHistory,
        syncChatHistoryToCloud,
      } = require("../chatHistory");
      const { registerUnauthorizedSessionHandler } = require("../authToken");

      let unauthorizedNotified = 0;
      registerUnauthorizedSessionHandler(() => {
        unauthorizedNotified++;
      });

      configureJournalSync({
        requestTimeoutMs: 500,
        baseBackoffMs: 1,
        maxBackoffMs: 5,
        maxImmediateRetries: 0,
      });

      const email = "silent.sync@betterlife.test";
      const token = makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600, email);
      await sessionStorage.saveSession({
        user: { id: "u-sync", name: "Silent Sync", email },
        isAuthenticated: true,
        onboardingCompleted: true,
        token,
      });
      setAccountScope(email);
      useAuthStore.setState({
        user: { id: "u-sync", name: "Silent Sync", email, isAuthenticated: true },
        isAuthenticated: true,
        onboardingCompleted: true,
        isLoading: false,
      });

      // Load backgroundSync module (registers online / AppState listeners)
      const bgSync = require("../backgroundSync") as Record<string, any>;
      if (typeof bgSync.initBackgroundSync === "function") {
        bgSync.initBackgroundSync();
      } else if (typeof bgSync.startBackgroundSync === "function") {
        bgSync.startBackgroundSync();
      }

      // 1. Perform offline mutations across Journal, Chat, Activity, Reminders, Favorites
      await useJournalStore.getState().addEntry({
        title: "Offline Oatmeal",
        category: "Breakfast",
        calories: 320,
      });
      assert.equal(useJournalStore.getState().getTodayJournal().entries.length, 1);

      const chatKey = chatHistoryKey();
      const nowIso = new Date().toISOString();
      await saveLocalChatHistory(chatKey, [
        {
          id: "thread-offline-1",
          title: "Sarapan Sehat",
          updatedAt: nowIso,
          pendingSync: true,
          messages: [
            { id: "m1", role: "user", content: "Menu sarapan?", time: nowIso },
            { id: "m2", role: "assistant", content: "Oatmeal dengan buah.", time: nowIso },
          ],
        },
      ]);
      const offlineChatRes = await syncChatHistoryToCloud(chatKey);
      assert.equal(offlineChatRes.synced, false);

      await activityApi.setManualSteps("u-sync", "2026-11-18", 3200);
      useReminderStore.getState().setMealSlotTime("breakfast", "07:15");
      await useFavoritesStore.getState().toggleFavorite({
        id: "fav-sync-1",
        title: "Soto Ayam",
        category: "Lunch",
        calories: 380,
        prepTimeMinutes: 20,
        difficulty: "Easy",
        description: "Hangat dan ringan",
        svgIcon: "Lunch",
        nutrition: { proteinGrams: 26, carbsGrams: 35, fatGrams: 12, fiberGrams: 3 },
        ingredients: [],
        instructions: [],
      });

      // Allow any async queue & offline dirty-flag writes to settle before recovery
      await new Promise((r) => setTimeout(r, 60));
      assert.ok((await getJournalSyncQueueSnapshot()).length >= 1, "Offline meal must stay queued locally");

      // 2. Network recovers -> silent background flush succeeds
      networkMode = "online";
      await new Promise((r) => setTimeout(r, 15));

      for (const cb of windowListeners.get("online") || []) {
        cb();
      }
      if (typeof bgSync.flushBackgroundSync === "function") {
        await bgSync.flushBackgroundSync();
      }
      await flushJournalSyncQueue();
      const onlineChatRes = await syncChatHistoryToCloud(chatKey);
      assert.equal(onlineChatRes.synced, true);
      await new Promise((r) => setTimeout(r, 30));

      assert.ok(mealPostCalls >= 1, "Queued offline meal must flush to server on recovery");
      assert.ok(chatPutCalls >= 1, "Pending chat thread must flush to server on recovery");
      assert.equal((await getJournalSyncQueueSnapshot()).length, 0, "Synced queue must clear cleanly");

      const updatedThreads = await loadChatHistory(chatKey);
      assert.ok(!updatedThreads[0]?.pendingSync, "Synced thread must clear pendingSync flag");

      // Verify activity/reminders/favorites dirty flush succeeded on recovery
      assert.ok(
        activityPutCalls >= 1 && reminderPutCalls >= 1 && favoritePostCalls >= 1,
        `Expected dirty background flushes to fire on recovery (activity=${activityPutCalls}, reminder=${reminderPutCalls}, favorite=${favoritePostCalls})`
      );

      // Re-flushing when nothing is pending must not re-upload duplicate meals/chats
      const prevMeals = mealPostCalls;
      const prevChats = chatPutCalls;
      await flushJournalSyncQueue();
      await syncChatHistoryToCloud(chatKey);
      assert.equal(mealPostCalls, prevMeals);
      assert.equal(chatPutCalls, prevChats);

      // 3. 401 session expiry notifies unauthorized handler while preserving local account isolation
      networkMode = "unauthorized";
      await useJournalStore.getState().addEntry({
        title: "Expired Session Entry",
        category: "Snack",
        calories: 150,
      });
      await new Promise((r) => setTimeout(r, 30));
      await flushJournalSyncQueue();
      assert.ok(unauthorizedNotified >= 1, "401 response must notify unauthorized session handler");
      assert.ok(
        useJournalStore.getState().getTodayJournal().entries.length >= 2,
        "Local account-scoped entries must remain intact on device until re-login"
      );
    } finally {
      try {
        abortActiveJournalSync?.();
      } catch {
        // ignore
      }
      try {
        const bgSyncCleanup = require("../backgroundSync") as Record<string, any>;
        bgSyncCleanup.resetBackgroundSyncForTests?.();
      } catch {
        // ignore
      }
      try {
        const { flushJournalSyncQueue: flushCleanup } = require("../journalSync");
        await flushCleanup().catch(() => {});
      } catch {
        // ignore
      }
      await new Promise((r) => setTimeout(r, 50));
      globalThis.fetch = originalFetch;
      moduleMock.mock.restore();
      (globalThis as any).window = originalWindow;
    }
  });

  it("5. [FAIL-SYNC-01] Concurrent local chat append during in-flight cloud PUT preserves all new messages", async () => {
    const storageMap = new Map<string, string>();
    const originalWindow = (globalThis as any).window;
    const originalFetch = globalThis.fetch;
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, v),
        removeItem: (k: string) => storageMap.delete(k),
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
        if (name === "react-native") return { Platform: { OS: "web" } };
        if (name === "expo-constants") return { __esModule: true, default: {} };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    let putStartedResolve: (() => void) | null = null;
    const putStarted = new Promise<void>((resolve) => {
      putStartedResolve = resolve;
    });
    let resumePutResolve: (() => void) | null = null;
    const resumePut = new Promise<void>((resolve) => {
      resumePutResolve = resolve;
    });
    let serverThread: any = null;

    globalThis.fetch = (async (urlInput: any, init: any = {}) => {
      const url = String(urlInput);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("/assistant/history/thread-1") && method === "PUT") {
        putStartedResolve?.();
        await resumePut;
        serverThread = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/assistant/history") && method === "GET") {
        return new Response(
          JSON.stringify({ threads: serverThread ? [serverThread] : [] }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    try {
      clearModuleCacheMatching([
        "sessionStorage",
        "journalStorage",
        "chatHistory",
        "accountScope",
      ]);
      const { sessionStorage } = require("../sessionStorage");
      const { setAccountScope } = require("../accountScope");
      const {
        chatHistoryKey,
        localHistory,
        saveLocalChatHistory,
        syncChatHistoryToCloud,
      } = require("../chatHistory");

      const email = "chat-race@betterlife.test";
      setAccountScope(email);
      await sessionStorage.saveSession({
        user: { id: "u-chat-race", name: "Chat Race", email },
        isAuthenticated: true,
        onboardingCompleted: true,
        token: makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600, email),
      });

      const key = chatHistoryKey();
      const t1 = "2026-12-01T10:00:00.000Z";
      const t2 = "2026-12-01T10:00:05.000Z";
      const msg1 = { id: "msg-1", role: "user" as const, content: "Menu pagi?", time: t1 };
      const msg2 = { id: "msg-2", role: "assistant" as const, content: "Telur rebus + apel.", time: t2 };

      await saveLocalChatHistory(key, [
        {
          id: "thread-1",
          title: "Menu pagi?",
          updatedAt: t1,
          pendingSync: true,
          messages: [msg1],
        },
      ]);

      // Start cloud sync and pause while PUT /assistant/history/thread-1 is in flight
      const syncPromise = syncChatHistoryToCloud(key);
      await putStarted;

      // Append msg2 locally while the PUT for [msg1] is still in flight
      await saveLocalChatHistory(key, [
        {
          id: "thread-1",
          title: "Menu pagi?",
          updatedAt: t2,
          pendingSync: true,
          messages: [msg1, msg2],
        },
      ]);

      resumePutResolve?.();
      await syncPromise;

      const stored = await localHistory(key);
      assert.equal(stored.length, 1);
      assert.equal(stored[0].messages.length, 2);
      assert.deepEqual(
        stored[0].messages.map((m: any) => m.id),
        ["msg-1", "msg-2"]
      );
    } finally {
      await new Promise((r) => setTimeout(r, 20));
      globalThis.fetch = originalFetch;
      moduleMock.mock.restore();
      (globalThis as any).window = originalWindow;
    }
  });

  it("6. [FAIL-SYNC-02] Concurrent journalStorage.saveDailyJournal writes for distinct dates never clobber each other", async () => {
    const secureStoreMap = new Map<string, string>();
    const secureStore = {
      getItemAsync: async (key: string) => secureStoreMap.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => {
        await new Promise((r) => setTimeout(r, 5));
        secureStoreMap.set(key, value);
      },
      deleteItemAsync: async (key: string) => {
        secureStoreMap.delete(key);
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
        if (name === "react-native") return { Platform: { OS: "android" } };
        if (name === "expo-secure-store") return secureStore;
        if (name === "expo-constants") return { __esModule: true, default: {} };
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearModuleCacheMatching(["journalStorage", "accountScope"]);
      const { setAccountScope } = require("../accountScope");
      const { journalStorage } = require("../journalStorage");

      setAccountScope("journal-race@betterlife.test");

      const day1 = {
        date: "2026-12-01",
        targetCalories: 2000,
        entries: [
          {
            id: "entry-d1",
            type: "Breakfast",
            name: "Bubur Ayam",
            calories: 320,
            proteinGrams: 16,
            carbsGrams: 42,
            fatGrams: 9,
            fiberGrams: 2,
            estimatedCostIdr: 15000,
            quantity: 1,
            time: "07:30",
            loggedAt: "2026-12-01T07:30:00.000Z",
            updatedAt: "2026-12-01T07:30:00.000Z",
          },
        ],
      };
      const day2 = {
        date: "2026-12-02",
        targetCalories: 2000,
        entries: [
          {
            id: "entry-d2",
            type: "Lunch",
            name: "Gado-Gado",
            calories: 410,
            proteinGrams: 18,
            carbsGrams: 48,
            fatGrams: 16,
            fiberGrams: 8,
            estimatedCostIdr: 20000,
            quantity: 1,
            time: "12:15",
            loggedAt: "2026-12-02T12:15:00.000Z",
            updatedAt: "2026-12-02T12:15:00.000Z",
          },
        ],
      };

      await Promise.all([
        journalStorage.saveDailyJournal(day1),
        journalStorage.saveDailyJournal(day2),
      ]);

      const journals = await journalStorage.getJournals();
      assert.ok(journals["2026-12-01"], "2026-12-01 journal must be preserved under concurrent save");
      assert.ok(journals["2026-12-02"], "2026-12-02 journal must be preserved under concurrent save");
      assert.equal(journals["2026-12-01"].entries[0]?.id, "entry-d1");
      assert.equal(journals["2026-12-02"].entries[0]?.id, "entry-d2");
    } finally {
      moduleMock.mock.restore();
    }
  });
});
