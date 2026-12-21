import { isLocalUploadedUri } from "@better-life/shared";
import { MOCK_RECIPES } from "@/data/mockRecipes";

export type MealImageKey = "Breakfast" | "Lunch" | "Dinner" | "Snacks" | "Drinks";

const CATALOG_RECIPE_IDS = new Set(MOCK_RECIPES.map((recipe) => recipe.id));
const DATA_IMAGE_URI_RE = /^data:image\//i;

export function isCatalogRecipeId(id?: string | null): boolean {
  if (!id) return false;
  return CATALOG_RECIPE_IDS.has(id);
}

export function isUserUploadedImageUri(uri?: string | null): boolean {
  if (!uri) return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  return isLocalUploadedUri(trimmed) || DATA_IMAGE_URI_RE.test(trimmed);
}

/**
 * Resolve which remote/local URI should be shown for a recipe or journal item.
 * Returns `undefined` for catalog recipes (explicit `isCustom === false` or
 * matching a built-in catalog ID) so they consistently render local
 * `dashboard-meals` illustrations, while preserving user uploads, personal
 * recipes, community posts, and any non-catalog URLs.
 */
export function resolveRecipeDisplayImageUrl(input: {
  id?: string | null;
  imageUrl?: string | null;
  isCustom?: boolean;
}): string | undefined {
  const trimmed = input.imageUrl?.trim();
  if (!trimmed) return undefined;

  if (isUserUploadedImageUri(trimmed)) {
    return trimmed;
  }

  const id = input.id?.trim() ?? "";
  if (input.isCustom === true || id.startsWith("custom-recipe-") || id.startsWith("post-")) {
    return trimmed;
  }

  if (input.isCustom === false) {
    return undefined;
  }

  if (id && CATALOG_RECIPE_IDS.has(id)) {
    return undefined;
  }

  return trimmed;
}

export function resolveMealImageKey(slotOrCategory?: string): MealImageKey {
  if (!slotOrCategory) return "Breakfast";
  const normalized = slotOrCategory.trim().toLowerCase();
  if (normalized.includes("breakfast") || normalized.includes("sarapan")) {
    return "Breakfast";
  }
  if (normalized.includes("lunch") || normalized.includes("siang")) {
    return "Lunch";
  }
  if (normalized.includes("dinner") || normalized.includes("malam")) {
    return "Dinner";
  }
  if (
    normalized.includes("drink") ||
    normalized.includes("minum") ||
    normalized.includes("hidrasi") ||
    normalized.includes("smoothie") ||
    normalized.includes("juice") ||
    normalized.includes("jus")
  ) {
    return "Drinks";
  }
  if (normalized.includes("snack") || normalized.includes("camilan")) {
    return "Snacks";
  }
  return "Lunch";
}
