import { accountRevision } from "./accountScope";
import { sessionStorage } from "./sessionStorage";
import { flushJournalSyncQueue, pullServerMealsIntoJournal } from "./journalSync";
import { chatHistoryKey, syncChatHistoryToCloud } from "./chatHistory";

let appStateSub: { remove?: () => void } | null = null;
let onlineHandler: (() => void) | null = null;
let focusHandler: (() => void) | null = null;
let visibilityHandler: (() => void) | null = null;
let listenersInitialized = false;
let activeFlushPromise: Promise<void> | null = null;

const refreshListeners = new Set<() => void>();

export function subscribeBackgroundSyncRefresh(listener: () => void): () => void {
  refreshListeners.add(listener);
  return () => {
    refreshListeners.delete(listener);
  };
}

function refreshActiveQueries(): void {
  for (const listener of refreshListeners) {
    try {
      listener();
    } catch {
      // Listener errors must never disrupt background sync
    }
  }
}

/**
 * Silently flushes all pending local account mutations to the backend without
 * surfacing UI alerts, banners, or badges on transient offline/5xx failures.
 */
export function flushAllBackgroundSync(): Promise<void> {
  if (activeFlushPromise) return activeFlushPromise;

  const rev = accountRevision();
  const run = (async () => {
    try {
      const { useJournalStore } = require("../stores/useJournalStore");
      const journalState = useJournalStore.getState();
      if (journalState.storageError?.retryable && rev === accountRevision()) {
        await journalState.retryHydration().catch(() => false);
        if (rev !== accountRevision()) return;
      }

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

      if (rev === accountRevision()) {
        await pullServerMealsIntoJournal(rev).catch(() => undefined);
        refreshActiveQueries();
      }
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
    focusHandler = () => {
      void flushAllBackgroundSync();
    };
    window.addEventListener("online", onlineHandler);
    window.addEventListener("focus", focusHandler);
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    visibilityHandler = () => {
      if (document.visibilityState === "visible") {
        void flushAllBackgroundSync();
      }
    };
    document.addEventListener("visibilitychange", visibilityHandler);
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

  if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
    if (onlineHandler) {
      try {
        window.removeEventListener("online", onlineHandler);
      } catch {
        // ignore
      }
    }
    if (focusHandler) {
      try {
        window.removeEventListener("focus", focusHandler);
      } catch {
        // ignore
      }
    }
  }
  if (
    visibilityHandler &&
    typeof document !== "undefined" &&
    typeof document.removeEventListener === "function"
  ) {
    try {
      document.removeEventListener("visibilitychange", visibilityHandler);
    } catch {
      // ignore
    }
  }
  onlineHandler = null;
  focusHandler = null;
  visibilityHandler = null;
  listenersInitialized = false;
  activeFlushPromise = null;
}
