import { create } from "zustand";
import {
  MealPlanRecord,
  MealPlanPreferences,
  DEFAULT_MEAL_PLAN_PREFERENCES,
  MealSlot,
  SubstitutionCandidate,
} from "../lib/mealPlannerDomain";
import { mealPlannerApi } from "../lib/api/mealPlannerApi";
import { sessionStorage } from "../lib/sessionStorage";
import { useOnboardingStore } from "./useOnboardingStore";
import { accountRevision } from "../lib/accountScope";
import { PersonalizationMetrics } from "../lib/schemas";

interface SubstitutionModalState {
  isOpen: boolean;
  dayIndex: number;
  slot: MealSlot;
  currentRecipeId: string;
  candidates: SubstitutionCandidate[];
  isLoading: boolean;
}

interface MealPlannerState {
  activePlan: MealPlanRecord | null;
  selectedDayIndex: number;
  preferences: MealPlanPreferences;
  isLoading: boolean;
  isGenerating: boolean;
  isSaving: boolean;
  hasUnsavedChanges: boolean;
  error: string | null;
  checkedShoppingItemIds: string[];
  preferenceModalOpen: boolean;
  substitutionModal: SubstitutionModalState;

  // Actions
  setSelectedDayIndex: (index: number) => void;
  setPreferenceModalOpen: (open: boolean) => void;
  updatePreferences: (partial: Partial<MealPlanPreferences>) => void;
  syncProfilePreferences: (profile: Partial<PersonalizationMetrics>) => void;
  loadSavedPlan: () => Promise<void>;
  generatePlan: (preferences?: MealPlanPreferences) => Promise<void>;
  savePlan: () => Promise<void>;
  openSubstitutionModal: (dayIndex: number, slot: MealSlot, currentRecipeId: string) => Promise<void>;
  closeSubstitutionModal: () => void;
  replaceMeal: (newRecipeId: string) => Promise<void>;
  toggleShoppingItem: (itemId: string) => void;
  clearCheckedShoppingItems: () => void;
}

export const useMealPlannerStore = create<MealPlannerState>((set, get) => ({
  activePlan: null,
  selectedDayIndex: 0,
  preferences: DEFAULT_MEAL_PLAN_PREFERENCES,
  isLoading: false,
  isGenerating: false,
  isSaving: false,
  hasUnsavedChanges: false,
  error: null,
  checkedShoppingItemIds: [],
  preferenceModalOpen: false,
  substitutionModal: {
    isOpen: false,
    dayIndex: 0,
    slot: "Breakfast",
    currentRecipeId: "",
    candidates: [],
    isLoading: false,
  },

  setSelectedDayIndex: (index: number) => set({ selectedDayIndex: index }),

  setPreferenceModalOpen: (open: boolean) => set({ preferenceModalOpen: open }),

  updatePreferences: (partial: Partial<MealPlanPreferences>) =>
    set((state) => ({
      preferences: { ...state.preferences, ...partial },
      hasUnsavedChanges: true,
    })),

  syncProfilePreferences: (profile: Partial<PersonalizationMetrics>) => {
    const state = get();
    if (state.activePlan || state.hasUnsavedChanges) return;
    const profileDiet = profile.dietType?.trim();
    const derivedRestrictions =
      profileDiet && profileDiet !== "Omnivore" ? [profileDiet] : [];
    const derivedAllergies = Array.isArray(profile.allergies) ? [...profile.allergies] : [];
    const derivedCalories =
      profile.targetCalories && profile.targetCalories >= 800
        ? Math.min(6000, Math.round(profile.targetCalories))
        : state.preferences.dailyCalorieTarget;

    set({
      preferences: {
        ...state.preferences,
        dailyCalorieTarget: derivedCalories,
        allergies: derivedAllergies,
        dietaryRestrictions: derivedRestrictions,
      },
    });
  },

  loadSavedPlan: async () => {
    const revision = accountRevision();
    set({ isLoading: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      const token = session?.token;
      const plan = await mealPlannerApi.getSavedPlan(token);
      if (revision !== accountRevision()) return;

      if (plan) {
        set({
          activePlan: plan,
          preferences: plan.preferences,
          hasUnsavedChanges: false,
          isLoading: false,
        });
      } else {
        // Hydrate default planner preferences from the user's onboarding profile (calories, diet, allergies)
        const profile = useOnboardingStore.getState().personalization;
        const profileDiet = profile?.dietType?.trim();
        const derivedRestrictions =
          profileDiet && profileDiet !== "Omnivore" ? [profileDiet] : [];
        const derivedAllergies = Array.isArray(profile?.allergies) ? [...profile.allergies] : [];
        const derivedCalories =
          profile?.targetCalories && profile.targetCalories >= 800
            ? Math.min(6000, Math.round(profile.targetCalories))
            : DEFAULT_MEAL_PLAN_PREFERENCES.dailyCalorieTarget;

        set((state) => ({
          preferences: {
            ...state.preferences,
            dailyCalorieTarget: derivedCalories,
            allergies: derivedAllergies,
            dietaryRestrictions: derivedRestrictions,
          },
          isLoading: false,
        }));
      }
    } catch (err: any) {
      if (revision === accountRevision()) set({ error: err.message, isLoading: false });
    }
  },

  generatePlan: async (preferences = get().preferences) => {
    const revision = accountRevision();
    set({ isGenerating: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      const token = session?.token;
      if (revision !== accountRevision()) return;
      const newPlan = await mealPlannerApi.generatePlan(preferences, token);
      if (revision !== accountRevision()) return;
      set({
        activePlan: newPlan,
        preferences: newPlan.preferences,
        checkedShoppingItemIds: [],
        selectedDayIndex: 0,
        hasUnsavedChanges: !token,
        isGenerating: false,
        preferenceModalOpen: false,
      });
    } catch (err: any) {
      if (revision === accountRevision()) set({ error: err.message, isGenerating: false });
      throw err;
    }
  },

  savePlan: async () => {
    const revision = accountRevision();
    const { activePlan } = get();
    if (!activePlan) return;

    set({ isSaving: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      const token = session?.token;

      if (revision !== accountRevision()) return;
      const saved = await mealPlannerApi.savePlan(activePlan, token);
      if (revision !== accountRevision()) return;
      set({
        activePlan: saved,
        hasUnsavedChanges: false,
        isSaving: false,
      });
    } catch (err: any) {
      if (revision === accountRevision()) set({ error: err.message, isSaving: false });
      throw err;
    }
  },

  openSubstitutionModal: async (dayIndex: number, slot: MealSlot, currentRecipeId: string) => {
    const revision = accountRevision();
    set({
      substitutionModal: {
        isOpen: true,
        dayIndex,
        slot,
        currentRecipeId,
        candidates: [],
        isLoading: true,
      },
    });

    const modal = get().substitutionModal;
    const isCurrent = () => revision === accountRevision() && modal === get().substitutionModal;
    try {
      const session = await sessionStorage.getSession();
      if (!isCurrent()) return;
      const token = session?.token;
      const { preferences } = get();

      const candidates = await mealPlannerApi.getSubstitutions(
        slot,
        currentRecipeId,
        preferences,
        token
      );

      if (!isCurrent()) return;
      set((state) => ({
        substitutionModal: {
          ...state.substitutionModal,
          candidates,
          isLoading: false,
        },
      }));
    } catch (err: any) {
      if (!isCurrent()) return;
      set((state) => ({
        substitutionModal: {
          ...state.substitutionModal,
          isLoading: false,
        },
        error: err.message,
      }));
    }
  },

  closeSubstitutionModal: () => {
    set((state) => ({
      substitutionModal: {
        ...state.substitutionModal,
        isOpen: false,
      },
    }));
  },

  replaceMeal: async (newRecipeId: string) => {
    const revision = accountRevision();
    const { activePlan, substitutionModal } = get();
    if (!activePlan) return;

    const { dayIndex, slot } = substitutionModal;
    set({ isLoading: true, error: null });

    try {
      const session = await sessionStorage.getSession();
      const token = session?.token;

      if (revision !== accountRevision()) return;
      const updatedPlan = await mealPlannerApi.replaceMeal(
        dayIndex,
        slot,
        newRecipeId,
        activePlan,
        token
      );

      if (revision !== accountRevision()) return;
      set({
        activePlan: updatedPlan,
        checkedShoppingItemIds: [],
        hasUnsavedChanges: false,
        isLoading: false,
        substitutionModal: {
          ...substitutionModal,
          isOpen: false,
        },
      });
    } catch (err: any) {
      if (revision === accountRevision()) set({ error: err.message, isLoading: false });
      throw err;
    }
  },

  toggleShoppingItem: (itemId: string) => {
    set((state) => {
      const exists = state.checkedShoppingItemIds.includes(itemId);
      const updated = exists
        ? state.checkedShoppingItemIds.filter((id) => id !== itemId)
        : [...state.checkedShoppingItemIds, itemId];
      return { checkedShoppingItemIds: updated };
    });
  },

  clearCheckedShoppingItems: () => {
    set({ checkedShoppingItemIds: [] });
  },
}));
