import { ageOn } from "@better-life/shared";
import { fetchApi } from "@/lib/api/transport";
import { create } from "zustand";
import { PersonalizationMetrics, PersonalizationSchema } from "@/lib/schemas";
import { useAuthStore } from "@/stores/useAuthStore";
import { sessionStorage } from "@/lib/sessionStorage";
import { API_BASE_URL } from "@/lib/api/config";
import { accountRevision, accountStorageKey } from "@/lib/accountScope";
import { deleteStorageItem, getStorageItem, setStorageItem } from "@/lib/journalStorage";
import { notifyUnauthorizedSession } from "@/lib/authToken";
import { calculatePersonalizedPlan } from "@/lib/nutritionDomain";
export { calculatePersonalizedPlan } from "@/lib/nutritionDomain";

const PERSONALIZATION_PENDING_SYNC_PREFIX = "betterlife_personalization_pending_sync_v1";

async function setPersonalizationPendingSync(pending: boolean): Promise<void> {
  const key = accountStorageKey(PERSONALIZATION_PENDING_SYNC_PREFIX);
  try {
    if (pending) {
      await setStorageItem(key, "1");
    } else {
      await deleteStorageItem(key);
    }
  } catch {
    // Non-fatal marker error
  }
}

async function isPersonalizationPendingSync(): Promise<boolean> {
  try {
    return (await getStorageItem(accountStorageKey(PERSONALIZATION_PENDING_SYNC_PREFIX))) === "1";
  } catch {
    return false;
  }
}

async function pushPersonalizationToServer(
  updatedMetrics: PersonalizationMetrics,
  expectedRevision: number
): Promise<boolean> {
  let hasSession = false;
  try {
    const session = await sessionStorage.getSession();
    if (!session?.token || expectedRevision !== accountRevision()) return false;
    hasSession = true;
    const res = await fetchApi(`${API_BASE_URL}/profile/personalization`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${session.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        goal: updatedMetrics.goal,
        weight: updatedMetrics.weight,
        targetWeight: updatedMetrics.targetWeight,
        height: updatedMetrics.height,
        gender: updatedMetrics.gender,
        birthDate: updatedMetrics.birthDate,
        age: ageOn(updatedMetrics.birthDate) ?? undefined,
        targetCalories: updatedMetrics.targetCalories,
        dietType: updatedMetrics.dietType,
        cookingSkill: updatedMetrics.cookingSkill,
        allergies: updatedMetrics.allergies,
        onboardingCompleted: true,
      }),
    });
    if (res.status === 401 && expectedRevision === accountRevision()) {
      await setPersonalizationPendingSync(true);
      const { t } = require("@/lib/i18n") as typeof import("@/lib/i18n");
      await notifyUnauthorizedSession(t("auth.err.sessionExpired"));
      return false;
    }
    if (res.ok) {
      if (expectedRevision === accountRevision()) {
        await setPersonalizationPendingSync(false);
      }
      return true;
    }
    if ((res.status >= 500 || res.status === 429) && expectedRevision === accountRevision()) {
      await setPersonalizationPendingSync(true);
    }
    return false;
  } catch {
    if (hasSession && expectedRevision === accountRevision()) {
      await setPersonalizationPendingSync(true);
    }
    return false;
  }
}

export interface PlanCalculationResult {
  bmr: number;
  tdee: number;
  targetCalories: number;
  targetProteinGrams: number;
  targetCarbGrams: number;
  targetFatGrams: number;
}

interface OnboardingState {
  onboardingCompleted: boolean;
  isHydrated: boolean;
  personalization: PersonalizationMetrics;

  initializePersonalization: (syncLocal?: boolean) => Promise<void>;
  savePersonalization: (data: Partial<PersonalizationMetrics>) => Promise<{
    success: boolean;
    error?: string;
    metrics?: PersonalizationMetrics;
  }>;
  completeOnboarding: () => Promise<void>;
  calculateCalories: () => PlanCalculationResult;
  flushPendingSync: () => Promise<void>;
}

export const DEFAULT_PERSONALIZATION: PersonalizationMetrics = {
  goal: "Eat balanced",
  weight: 70,
  targetWeight: 65,
  height: 175,
  gender: "Male",
  birthDate: { day: 15, month: "June", year: 2000 },
  cookingSkill: "Middle",
  dietType: "Omnivore",
  allergies: [],
  targetCalories: 2582,
  bmr: 1720,
  tdee: 2582,
  targetProteinGrams: 161,
  targetCarbGrams: 323,
  targetFatGrams: 72,
};

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  onboardingCompleted: false,
  isHydrated: false,
  personalization: DEFAULT_PERSONALIZATION,

  initializePersonalization: async (syncLocal = true) => {
    const revision = accountRevision();
    try {
      const persisted = await sessionStorage.getPersonalization();
      if (revision !== accountRevision()) return;
      if (persisted) {
        set({
          personalization: persisted,
          onboardingCompleted: true,
          isHydrated: true,
        });
      } else {
        set({ personalization: DEFAULT_PERSONALIZATION, isHydrated: true });
      }

      // Reconcile profile from backend when authenticated (especially important on new device login)
      const session = await sessionStorage.getSession();
      if (session?.token && revision === accountRevision()) {
        if (persisted && (await isPersonalizationPendingSync())) {
          if (syncLocal) await pushPersonalizationToServer(persisted, revision);
          return;
        }
        try {
          const res = await fetchApi(`${API_BASE_URL}/profile`, {
            headers: { Authorization: `Bearer ${session.token}` },
          });
          if (res.status === 401 && revision === accountRevision()) {
            const { t } = require("@/lib/i18n") as typeof import("@/lib/i18n");
            await notifyUnauthorizedSession(t("auth.err.sessionExpired"));
            return;
          }
          if (res.ok && revision === accountRevision()) {
            const payload = await res.json();
            const remoteProfile = payload?.profile;
            if (remoteProfile && remoteProfile.weight && remoteProfile.height) {
              const plan = calculatePersonalizedPlan({
                weight: remoteProfile.weight,
                height: remoteProfile.height,
                gender: remoteProfile.gender,
                birthDate: remoteProfile.birthDate,
                goal: remoteProfile.goal,
              });
              const hydratedMetrics: PersonalizationMetrics = {
                goal: remoteProfile.goal,
                weight: remoteProfile.weight,
                targetWeight: remoteProfile.targetWeight ?? persisted?.targetWeight ?? remoteProfile.weight,
                height: remoteProfile.height,
                gender: remoteProfile.gender,
                birthDate: remoteProfile.birthDate ?? DEFAULT_PERSONALIZATION.birthDate,
                cookingSkill: remoteProfile.cookingSkill ?? "Middle",
                dietType: remoteProfile.dietType ?? "Omnivore",
                allergies: Array.isArray(remoteProfile.allergies) ? remoteProfile.allergies : [],
                ...plan,
                targetCalories: remoteProfile.targetCalories || plan.targetCalories,
              };
              if (!persisted) {
                set({
                  personalization: hydratedMetrics,
                  onboardingCompleted: Boolean(remoteProfile.onboardingCompleted),
                  isHydrated: true,
                });
                await sessionStorage.savePersonalization(hydratedMetrics);
              }
            }
          }
        } catch {
          // Offline safe
        }
      }
    } catch {
      if (revision !== accountRevision()) return;
      set({ personalization: DEFAULT_PERSONALIZATION, isHydrated: true });
    }
  },

  savePersonalization: async (data: Partial<PersonalizationMetrics>) => {
    const { getCurrentLanguage } = require("@/lib/i18n") as typeof import("@/lib/i18n");
    const isEn = getCurrentLanguage() === "en";
    const revision = accountRevision();
    const current = get().personalization;
    const merged = { ...current, ...data };

    if (merged.weight <= 0 || isNaN(merged.weight) || merged.weight < 30 || merged.weight > 300) {
      return {
        success: false,
        error: isEn
          ? "Weight must be between 30 and 300 kg."
          : "Berat badan harus antara 30 dan 300 kg.",
      };
    }

    if (
      merged.targetWeight !== undefined &&
      (isNaN(merged.targetWeight) || merged.targetWeight < 30 || merged.targetWeight > 300)
    ) {
      return {
        success: false,
        error: isEn
          ? "Target weight must be between 30 and 300 kg."
          : "Berat sasaran harus antara 30 dan 300 kg.",
      };
    }

    if (merged.height <= 0 || isNaN(merged.height) || merged.height < 100 || merged.height > 250) {
      return {
        success: false,
        error: isEn
          ? "Height must be between 100 and 250 cm."
          : "Tinggi badan harus antara 100 dan 250 cm.",
      };
    }

    if (merged.gender !== "Female" && merged.gender !== "Male") {
      return {
        success: false,
        error: isEn ? "Gender must be Female or Male." : "Jenis kelamin harus Perempuan atau Laki-laki.",
      };
    }

    if (
      merged.goal !== "Eat balanced" &&
      merged.goal !== "Lose weight" &&
      merged.goal !== "Gain muscle"
    ) {
      return {
        success: false,
        error: isEn ? "Please select a valid nutrition goal." : "Pilih tujuan nutrisi yang sesuai.",
      };
    }

    const age = ageOn(merged.birthDate);
    if (age === null || age < 14 || age > 100) {
      return {
        success: false,
        error: isEn
          ? "Check birth date. Age must be between 14 and 100 years."
          : "Periksa tanggal lahir. Usia harus antara 14 dan 100 tahun.",
      };
    }

    const parseResult = PersonalizationSchema.safeParse(merged);
    if (!parseResult.success) {
      return {
        success: false,
        error: parseResult.error.issues[0]?.message || (isEn ? "Invalid personalization data." : "Data personalisasi tidak valid."),
      };
    }

    const plan = calculatePersonalizedPlan({
      weight: merged.weight,
      height: merged.height,
      gender: merged.gender,
      birthDate: merged.birthDate,
      goal: merged.goal,
    });

    const updatedMetrics: PersonalizationMetrics = {
      ...merged,
      ...plan,
    };

    try {
      await sessionStorage.savePersonalization(updatedMetrics);
    } catch {
      return {
        success: false,
        error: isEn
          ? "Could not save profile on this device. Please try again."
          : "Profil gagal disimpan di perangkat. Silakan coba lagi.",
      };
    }
    if (revision !== accountRevision()) {
      return {
        success: false,
        error: isEn ? "Active account changed. Please try again." : "Akun telah berubah. Silakan ulangi.",
      };
    }

    set({ personalization: updatedMetrics });
    await pushPersonalizationToServer(updatedMetrics, revision);
    if (revision !== accountRevision()) {
      return {
        success: false,
        error: isEn ? "Active account changed. Please try again." : "Akun telah berubah. Silakan ulangi.",
      };
    }

    try {
      const { useJournalStore, getTodayDateKey } = require("@/stores/useJournalStore");
      const journalStore = useJournalStore.getState();
      const today = getTodayDateKey();
      await journalStore.setTargetCalories(updatedMetrics.targetCalories, today);
    } catch {
      // Non-fatal if journal store is not yet ready
    }

    try {
      const { useMealPlannerStore } = require("@/stores/useMealPlannerStore");
      useMealPlannerStore.getState().syncProfilePreferences(updatedMetrics);
    } catch {
      // Non-fatal if meal planner store is not loaded
    }

    return { success: true, metrics: updatedMetrics };
  },

  completeOnboarding: async () => {
    const { getCurrentLanguage } = require("@/lib/i18n") as typeof import("@/lib/i18n");
    const isEn = getCurrentLanguage() === "en";
    const revision = accountRevision();
    // The final form step already saved the plan and today's journal target.
    const saved = await sessionStorage.getPersonalization();
    if (!saved || revision !== accountRevision()) {
      throw new Error(
        isEn
          ? "Return to the form and save your personalization details."
          : "Kembali ke formulir dan simpan personalisasi Anda."
      );
    }
    await useAuthStore.getState().setOnboardingCompleted(true);
    if (revision !== accountRevision() || !useAuthStore.getState().onboardingCompleted) {
      throw new Error(
        isEn ? "Your session changed. Please sign in again." : "Sesi telah berubah. Silakan masuk kembali."
      );
    }
    set({ onboardingCompleted: true });
  },

  calculateCalories: () => {
    const plan = calculatePersonalizedPlan(get().personalization);

    set((state) => ({
      personalization: {
        ...state.personalization,
        ...plan,
      },
    }));

    return plan;
  },

  flushPendingSync: async () => {
    const revision = accountRevision();
    if (!(await isPersonalizationPendingSync())) return;
    const persisted = await sessionStorage.getPersonalization();
    if (!persisted || revision !== accountRevision()) return;
    await pushPersonalizationToServer(persisted, revision);
  },
}));
