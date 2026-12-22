import { create } from "zustand";
import { FoodItem } from "@/data/mockRecipes";
import { accountStorageKey, accountRevision } from "@/lib/accountScope";
import { getStorageItem, setStorageItem } from "@/lib/journalStorage";

const CUSTOM_RECIPES_KEY = "betterlife_custom_recipes_v1";
let pendingWrite = Promise.resolve();

function persistChange(change: (current: FoodItem[]) => FoodItem[]): Promise<void> {
  const revision = accountRevision();
  const key = accountStorageKey(CUSTOM_RECIPES_KEY);
  const write = pendingWrite.then(async () => {
    if (revision !== accountRevision()) throw new Error("Akun aktif berubah.");
    const customRecipes = change(useCustomRecipesStore.getState().customRecipes);
    await setStorageItem(key, JSON.stringify(customRecipes));
    if (revision !== accountRevision()) throw new Error("Akun aktif berubah.");
    useCustomRecipesStore.setState({ customRecipes });
  });
  pendingWrite = write.catch(() => {});
  return write;
}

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

  addCustomRecipe: (recipe: FoodItem) =>
    persistChange((current) => [recipe, ...current.filter((r) => r.id !== recipe.id)]),

  removeCustomRecipe: (id: string) =>
    persistChange((current) => current.filter((r) => r.id !== id)),
}));

