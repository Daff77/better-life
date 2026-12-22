import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { RecipeSortOption } from "@better-life/shared";
import { recipesApi } from "@/lib/api/recipesApi";
import { sortRecipes } from "@/lib/recipeSort";
import { FoodItem } from "@/lib/schemas";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";

export const RECIPES_QUERY_KEY = ["recipes"];

export function useRecipes(sort: RecipeSortOption = "newest") {
  const customRecipes = useCustomRecipesStore((state) => state.customRecipes);
  const isHydrated = useCustomRecipesStore((state) => state.isHydrated);
  const hydrate = useCustomRecipesStore((state) => state.hydrate);
  const userId = useAuthStore((state) => state.user?.id ?? "guest");
  const isPremium = useSubscriptionStore((state) => state.isPremium);

  useEffect(() => {
    if (!isHydrated) {
      hydrate();
    }
  }, [isHydrated, hydrate]);

  const query = useQuery<FoodItem[]>({
    queryKey: [...RECIPES_QUERY_KEY, userId, isPremium ? "premium" : "free", sort],
    queryFn: () => recipesApi.getRecipes(sort),
  });

  const { mergedData, customIds } = useMemo(() => {
    const base = query.data ?? [];
    const customIds = new Set(customRecipes.map((r) => r.id));
    const combined = [
      ...(customRecipes as FoodItem[]),
      ...base.filter((r) => !customIds.has(r.id)),
    ];
    return {
      customIds,
      mergedData: sort === "newest" ? combined : sortRecipes(combined, sort),
    };
  }, [customRecipes, query.data, sort]);

  return {
    ...query,
    data: mergedData,
    customIds,
  };
}

export function useRecipe(id: string) {
  const customRecipes = useCustomRecipesStore((state) => state.customRecipes);
  const isHydrated = useCustomRecipesStore((state) => state.isHydrated);
  const hydrate = useCustomRecipesStore((state) => state.hydrate);
  const userId = useAuthStore((state) => state.user?.id ?? "guest");
  const isPremium = useSubscriptionStore((state) => state.isPremium);

  useEffect(() => {
    if (!isHydrated) {
      hydrate();
    }
  }, [isHydrated, hydrate]);

  const customMatch = useMemo(
    () => (customRecipes.find((r) => r.id === id) as FoodItem | undefined) ?? null,
    [customRecipes, id]
  );

  const query = useQuery<FoodItem | null>({
    queryKey: [...RECIPES_QUERY_KEY, "detail", id, userId, isPremium ? "premium" : "free"],
    queryFn: () => recipesApi.getRecipeById(id),
    enabled: Boolean(id) && !id.startsWith("custom-recipe-") && !customMatch,
  });

  return {
    ...query,
    isCustomRecipe: customMatch !== null,
    data: customMatch ?? query.data ?? null,
  };
}
