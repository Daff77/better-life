import { create } from "zustand";
import { getStorageItem, setStorageItem } from "@/lib/journalStorage";
import {
  AppLanguage,
  AppLanguageSchema,
  TunasMode,
  TunasModeSchema,
  UserPreferences,
  UserPreferencesSchema,
} from "@/lib/schemas";

const PREFERENCES_STORAGE_KEY = "betterlife_preferences_v1";

const DEFAULT_PREFERENCES: UserPreferences = {
  notificationsEnabled: true,
  theme: "system",
  unitSystem: "metric",
  language: "id",
  tunasMode: "active",
};

function readInitialPreferencesSync(): UserPreferences {
  try {
    const ls = (globalThis as { window?: { localStorage?: Storage } })?.window?.localStorage;
    const raw = ls?.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = UserPreferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

async function persistPreferences(prefs: UserPreferences): Promise<void> {
  try {
    await setStorageItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Non-fatal persistence failure
  }
}

function syncNotificationsWithLanguage(): void {
  try {
    const { useReminderStore } = require("./useReminderStore") as typeof import("./useReminderStore");
    const state = useReminderStore.getState();
    if (state.isHydrated) {
      void state.refreshNotificationStatus();
      const { syncRunningCookingTimerAlerts } = require("./useCookingTimerStore") as typeof import("./useCookingTimerStore");
      syncRunningCookingTimerAlerts(state.cookingTimerAlertEnabled !== false);
    }
  } catch {
    // Non-fatal in headless test environments
  }
}

interface PreferencesState {
  preferences: UserPreferences;
  isHydrated: boolean;
  hydratePreferences: () => Promise<void>;
  toggleNotifications: () => void;
  setTheme: (theme: UserPreferences["theme"]) => void;
  setUnitSystem: (unit: UserPreferences["unitSystem"]) => void;
  setLanguage: (language: AppLanguage) => void;
  setTunasMode: (mode: TunasMode) => void;
  updatePreferences: (data: Partial<UserPreferences>) => void;
}

let inflightHydration: Promise<void> | null = null;

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  preferences: readInitialPreferencesSync(),
  isHydrated: false,

  hydratePreferences: async () => {
    if (get().isHydrated) return;
    if (inflightHydration) return inflightHydration;

    inflightHydration = (async () => {
      try {
        const raw = await getStorageItem(PREFERENCES_STORAGE_KEY);
        if (raw) {
          const prevLang = get().preferences.language;
          const parsed = UserPreferencesSchema.safeParse(JSON.parse(raw));
          if (parsed.success) {
            set({ preferences: parsed.data, isHydrated: true });
            if (parsed.data.language !== prevLang) {
              syncNotificationsWithLanguage();
            }
            return;
          }
        }
      } catch {
        // Fall back to defaults / synchronous initial state
      }
      set({ isHydrated: true });
    })().finally(() => {
      inflightHydration = null;
    });

    return inflightHydration;
  },

  toggleNotifications: () => {
    set((state) => {
      const updated: UserPreferences = {
        ...state.preferences,
        notificationsEnabled: !state.preferences.notificationsEnabled,
      };
      void persistPreferences(updated);
      return { preferences: updated };
    });
  },

  setTheme: (theme) => {
    set((state) => {
      const updated: UserPreferences = { ...state.preferences, theme };
      void persistPreferences(updated);
      return { preferences: updated };
    });
  },

  setUnitSystem: (unitSystem) => {
    set((state) => {
      const updated: UserPreferences = { ...state.preferences, unitSystem };
      void persistPreferences(updated);
      return { preferences: updated };
    });
  },

  setLanguage: (language) => {
    const parsedLang = AppLanguageSchema.safeParse(language);
    if (!parsedLang.success) return;
    const prevLang = get().preferences.language;
    const updated: UserPreferences = {
      ...get().preferences,
      language: parsedLang.data,
    };
    set({ preferences: updated, isHydrated: true });
    void persistPreferences(updated);
    if (prevLang !== parsedLang.data) {
      syncNotificationsWithLanguage();
    }
  },

  setTunasMode: (mode) => {
    const parsedMode = TunasModeSchema.safeParse(mode);
    if (!parsedMode.success) return;
    set((state) => {
      const updated: UserPreferences = {
        ...state.preferences,
        tunasMode: parsedMode.data,
      };
      void persistPreferences(updated);
      return { preferences: updated, isHydrated: true };
    });
  },

  updatePreferences: (data) => {
    set((state) => {
      const candidate = { ...state.preferences, ...data };
      const parsed = UserPreferencesSchema.safeParse(candidate);
      const updated = parsed.success ? parsed.data : state.preferences;
      void persistPreferences(updated);
      if (parsed.success && state.preferences.language !== updated.language) {
        syncNotificationsWithLanguage();
      }
      return { preferences: updated };
    });
  },
}));

export function getCurrentLanguage(): AppLanguage {
  return usePreferencesStore.getState().preferences.language;
}
