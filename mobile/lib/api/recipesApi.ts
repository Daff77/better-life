import type {
  RecipeComment,
  RecipeCommentPage,
  RecipeRatingSummary,
  RecipeSortOption,
} from "@better-life/shared";
import { accountRevision } from "@/lib/accountScope";
import { fetchApi, fetchApiWithTimeout } from "@/lib/api/transport";
import { FoodItem, FoodItemSchema } from "@/lib/schemas";
import { MOCK_RECIPES } from "@/data/mockRecipes";
import { sessionStorage } from "@/lib/sessionStorage";
import { sortRecipes } from "@/lib/recipeSort";
import { API_BASE_URL } from "./config";

function applyOfflineEntitlementGate(recipe: FoodItem): FoodItem {
  if (recipe.isPremium) {
    return {
      ...recipe,
      isLocked: true,
      instructions: [
        {
          step: 1,
          text: "Unlock full chef recipe & timer with Better Life Premium.",
        },
      ],
    };
  }
  return recipe;
}

async function authHeaders(): Promise<Record<string, string>> {
  const session = await sessionStorage.getSession();
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

async function requireAuthRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const revision = accountRevision();
  const session = await sessionStorage.getSession();
  if (!session?.token || revision !== accountRevision()) {
    throw new Error("AUTH_REQUIRED");
  }
  const res = await fetchApiWithTimeout(
    `${API_BASE_URL}/recipes${path}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${session.token}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
    },
    15_000
  );
  if (revision !== accountRevision()) {
    throw new Error("ACCOUNT_CHANGED");
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    const err = new Error(detail?.message || detail?.error || `HTTP_${res.status}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const recipesApi = {
  getRecipes: async (sort: RecipeSortOption = "newest"): Promise<FoodItem[]> => {
    try {
      const headers = await authHeaders();
      const query = sort && sort !== "newest" ? `?sort=${encodeURIComponent(sort)}` : "";
      const res = await fetchApi(`${API_BASE_URL}/recipes${query}`, { headers });
      if (res.ok) {
        const data = await res.json();
        return data.map((item: unknown) => FoodItemSchema.parse(item));
      }
    } catch {
      // Keep the bundled catalog available offline.
    }
    const fallback = MOCK_RECIPES.map((recipe) =>
      applyOfflineEntitlementGate(FoodItemSchema.parse(recipe))
    );
    return sortRecipes(fallback, sort);
  },

  getRecipeById: async (id: string): Promise<FoodItem | null> => {
    try {
      const headers = await authHeaders();
      const res = await fetchApi(`${API_BASE_URL}/recipes/${encodeURIComponent(id)}`, { headers });
      if (res.ok) {
        const data = await res.json();
        return FoodItemSchema.parse(data);
      }
      if (res.status === 404 || res.status === 401) return null;
    } catch {
      // Keep the bundled catalog available offline.
    }
    const found = MOCK_RECIPES.find((r) => r.id === id);
    if (!found) return null;
    return applyOfflineEntitlementGate(FoodItemSchema.parse(found));
  },

  rateRecipe: (id: string, rating: number): Promise<RecipeRatingSummary> =>
    requireAuthRequest<RecipeRatingSummary>(`/${encodeURIComponent(id)}/rating`, {
      method: "PUT",
      body: JSON.stringify({ rating }),
    }),

  removeRecipeRating: (id: string): Promise<RecipeRatingSummary> =>
    requireAuthRequest<RecipeRatingSummary>(`/${encodeURIComponent(id)}/rating`, {
      method: "DELETE",
    }),

  getRecipeComments: async (
    id: string,
    cursor: string | null = null,
    signal?: AbortSignal
  ): Promise<RecipeCommentPage> => {
    const headers = await authHeaders();
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const res = await fetchApiWithTimeout(
      `${API_BASE_URL}/recipes/${encodeURIComponent(id)}/comments${qs}`,
      { headers, signal },
      15_000
    );
    if (!res.ok) {
      const err = new Error(`HTTP_${res.status}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return res.json();
  },

  addRecipeComment: (id: string, body: string, rating?: number): Promise<RecipeComment> =>
    requireAuthRequest<RecipeComment>(`/${encodeURIComponent(id)}/comments`, {
      method: "POST",
      body: JSON.stringify(rating !== undefined ? { body, rating } : { body }),
    }),

  deleteRecipeComment: (id: string, commentId: string): Promise<void> =>
    requireAuthRequest<void>(
      `/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE" }
    ),
};
