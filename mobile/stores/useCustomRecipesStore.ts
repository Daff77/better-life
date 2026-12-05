import { create } from "zustand";
import { FoodItem } from "@/data/mockRecipes";
import { accountStorageKey, accountRevision } from "@/lib/accountScope";
import { getStorageItem, setStorageItem } from "@/lib/journalStorage";

const CUSTOM_RECIPES_KEY = "betterlife_custom_recipes_v1";

interface CustomRecipesState {
  customRecipes: FoodItem[];
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  addCustomRecipe: (recipe: FoodItem) => Promise<void>;
  removeCustomRecipe: (id: string) => Promise<void>;
}

export const useCustomRecipesStore = create<CustomRecipesState>((set, get) => ({
  customRecipes: [],
  isHydrated: false,

  hydrate: async () => {
    const revision = accountRevision();
    if (get().isHydrated) return;
    try {
      const raw = await getStorageItem(accountStorageKey(CUSTOM_RECIPES_KEY));
      if (revision !== accountRevision()) return;
      if (raw) {
        const parsed = JSON.parse(raw) as FoodItem[];
        if (Array.isArray(parsed)) {
          set({ customRecipes: parsed, isHydrated: true });
          return;
        }
      }
    } catch {
      // Ignore parse error
    }
    set({ isHydrated: true });
  },

  addCustomRecipe: async (recipe: FoodItem) => {
    const updated = [recipe, ...get().customRecipes.filter((r) => r.id !== recipe.id)];
    set({ customRecipes: updated });
    try {
      await setStorageItem(accountStorageKey(CUSTOM_RECIPES_KEY), JSON.stringify(updated));
    } catch {
      // Non-fatal storage error
    }
  },

  removeCustomRecipe: async (id: string) => {
    const updated = get().customRecipes.filter((r) => r.id !== id);
    set({ customRecipes: updated });
    try {
      await setStorageItem(accountStorageKey(CUSTOM_RECIPES_KEY), JSON.stringify(updated));
    } catch {
      // Non-fatal storage error
    }
  },
}));

