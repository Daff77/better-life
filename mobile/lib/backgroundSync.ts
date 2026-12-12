import { accountRevision } from "./accountScope";
import { sessionStorage } from "./sessionStorage";
import { flushJournalSyncQueue } from "./journalSync";
import { chatHistoryKey, syncChatHistoryToCloud } from "./chatHistory";

let appStateSub: { remove?: () => void } | null = null;
let onlineHandler: (() => void) | null = null;
let listenersInitialized = false;
let activeFlushPromise: Promise<void> | null = null;

/**
 * Silently flushes all pending local account mutations to the backend without
 * surfacing UI alerts, banners, or badges on transient offline/5xx failures.
 */
export function flushAllBackgroundSync(): Promise<void> {
  if (activeFlushPromise) return activeFlushPromise;

  const rev = accountRevision();
  const run = (async () => {
    try {
      const session = await sessionStorage.getSession();
      if (!session?.token || rev !== accountRevision()) return;

      const { activityApi } = require("./api/activityApi");
      const { useOnboardingStore } = require("../stores/useOnboardingStore");
      const { useReminderStore } = require("../stores/useReminderStore");
      const { useFavoritesStore } = require("../stores/useFavoritesStore");

      const { flushPendingAccountRestore } = require("./accountBackup");
      await Promise.allSettled([
        flushPendingAccountRestore(),
        flushJournalSyncQueue(),
        syncChatHistoryToCloud(chatHistoryKey()).catch(() => undefined),
        activityApi.flushPendingSync(),
        useOnboardingStore.getState().flushPendingSync(),
        useReminderStore.getState().flushPendingSync(),
        useFavoritesStore.getState().flushPendingSync(),
      ]);
    } catch {
      // Silent background sync must never throw to callers or UI
    }
  })().finally(() => {
    activeFlushPromise = null;
  });

  activeFlushPromise = run;
  return run;
}

export function initBackgroundSyncListeners(): void {
  if (listenersInitialized) return;
  listenersInitialized = true;

  try {
    const { AppState } = require("react-native");
    if (AppState && typeof AppState.addEventListener === "function") {
      appStateSub = AppState.addEventListener("change", (nextState: string) => {
        if (nextState === "active") {
          void flushAllBackgroundSync();
        }
      });
    }
  } catch {
    // Non-RN test environment
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    onlineHandler = () => {
      void flushAllBackgroundSync();
    };
    window.addEventListener("online", onlineHandler);
  }
}

export const initBackgroundSync = initBackgroundSyncListeners;
export const startBackgroundSync = initBackgroundSyncListeners;
export const flushBackgroundSync = flushAllBackgroundSync;

export function resetBackgroundSyncForTests(): void {
  try {
    appStateSub?.remove?.();
  } catch {
    // ignore
  }
  appStateSub = null;

  if (onlineHandler && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
    try {
      window.removeEventListener("online", onlineHandler);
    } catch {
      // ignore
    }
  }
  onlineHandler = null;
  listenersInitialized = false;
  activeFlushPromise = null;
}
