import {
  checkRecipeAllergies,
  checkRecipeDietaryRestrictions,
  inspectIngredientsToVerify,
  type IngredientVerificationNote,
  type RecipeLike,
} from "@better-life/shared";
import {
  INGREDIENTS_DATABASE,
  calculateIngredientNutrition,
  type IngredientItem,
  type IngredientNutrition,
} from "../data/ingredientsDatabase";
import type { FoodItem } from "../data/mockRecipes";
import type { AppLanguage } from "./i18n/types";

function resolveIngredientsLang(lang?: AppLanguage): AppLanguage {
  if (lang) return lang;
  try {
    const { getCurrentLanguage } = require("@/stores/usePreferencesStore") as typeof import("@/stores/usePreferencesStore");
    return getCurrentLanguage();
  } catch {
    return "id";
  }
}

export type RecipeInput = Pick<
  FoodItem,
  | "id"
  | "title"
  | "category"
  | "calories"
  | "estimatedCostIdr"
  | "nutrition"
  | "ingredients"
  | "dietaryTags"
  | "allergens"
>;

export interface ParsedLegacyIngredientName {
  displayName: string;
  embeddedSummary: string | null;
  wasLegacyAnnotated: boolean;
}

export interface ParsedIngredientAmount {
  gramsEquivalent: number | null;
  displayAmount: string;
  unit: "g" | "kg" | "mg" | "ml" | "unknown";
  rawAmount: string;
  isVolumeEstimated: boolean;
  unparsedReason: string | null;
}

export interface IngredientCatalogMatch {
  catalogItem: IngredientItem | null;
  parsedName: ParsedLegacyIngredientName;
  matchKind: "id" | "exact" | "alias" | "none";
}

export interface CookingIngredientDraft {
  rowId: string;
  originalName: string;
  originalAmount: string;
  name: string;
  amount: string;
  catalogId: string | null;
  grams: number | null;
  isVolumeEstimated: boolean;
  isLegacyAnnotated: boolean;
  isModified: boolean;
  isAdded: boolean;
}

export interface CookingIngredientDraftState {
  recipeId: string;
  baseServings: number;
  servings: number;
  items: CookingIngredientDraft[];
  originalRowCount: number;
  hasModifications: boolean;
}

export interface NutritionTotals extends IngredientNutrition {
  estimatedCostIdr: number | null;
}

export interface IngredientNutritionEvaluation {
  rowId: string;
  name: string;
  displayAmount: string;
  catalogItem: IngredientItem | null;
  grams: number | null;
  isVolumeEstimated: boolean;
  isLegacyAnnotated: boolean;
  status: "calculated" | "needs_grams" | "unmatched";
  statusReason: string | null;
  nutrition: NutritionTotals | null;
}

export interface CookingNutritionSummary {
  mode: "saved_recipe" | "live_ingredients";
  completeness: "saved" | "complete" | "partial" | "unavailable";
  matchedCount: number;
  totalCount: number;
  missingIngredients: Array<{ rowId: string; name: string; reason: string }>;
  volumeEstimatedCount: number;
  servings: number;
  totalMenu: NutritionTotals;
  perServing: NutritionTotals;
  originalPerServing: NutritionTotals;
  deltaFromOriginalCalories: number | null;
  bannerText: string | null;
  rows: IngredientNutritionEvaluation[];
}

export interface CookingSafetyResult {
  allergy: { safe: boolean; violatedAllergen?: string };
  dietary: { compliant: boolean; violatedRestriction?: string };
  cautions: IngredientVerificationNote[];
  allergens: string[];
  dietaryTags: string[];
}

export interface JournalMealSnapshot {
  meal: FoodItem;
  nutritionNotice: string | null;
  isModifiedForJournal: boolean;
}

/**
 * Carefully audited high-confidence 1-to-1 aliases matching catalog recipe
 * strings (`MOCK_RECIPES` and `backend/src/data/seedData.ts`) to existing
 * `INGREDIENTS_DATABASE` IDs. Combined, ambiguous, or missing ingredients are
 * intentionally excluded so we never guess nutrition values.
 */
export const INGREDIENT_EXACT_ALIASES: Readonly<Record<string, string>> = {
  "boneless chicken breast": "ing-dada-ayam",
  "wild atlantic salmon fillet": "ing-ikan-salmon",
  "fresh soybean tempeh": "ing-tempe",
  "organic firm tofu cubes": "ing-tahu-putih",
  "yellow organic tofu": "ing-tahu-putih",
  "greek yogurt (non-fat or low-fat)": "ing-greek-yogurt",
  "raw chia seeds": "ing-chia-seeds",
  "black chia seeds": "ing-chia-seeds",
  "natural blossom honey": "ing-madu-murni",
  "artisan sourdough bread": "ing-roti-sourdough",
  "ripe hass avocado": "ing-alpukat",
  "hass avocado slices": "ing-alpukat",
  "free-range farm egg": "ing-telur-ayam",
  "pasture-raised eggs": "ing-telur-ayam",
  "omega-3 farm eggs": "ing-telur-ayam",
  "ripe cavendish banana": "ing-pisang",
  "unsweetened almond milk": "ing-susu-almond",
  "whole rolled oats": "ing-rolled-oats",
  "fresh baby spinach": "ing-bayam",
  "extra virgin olive oil": "ing-minyak-zaitun",
  "steamed brown rice": "ing-nasi-merah",
  "steamed jasmine rice": "ing-nasi-putih",
  "green beans (buncis)": "ing-buncis",
  "cooked organic quinoa": "ing-quinoa-matang",
  "cooked tri-color quinoa": "ing-quinoa-matang",
  "fresh broccoli florets": "ing-brokoli",
  "steamed broccolini spears": "ing-brokoli",
  "lean sirloin beef strips": "ing-daging-sapi-has",
  "lean grass-fed beef tenderloin": "ing-daging-sapi-has",
  "light coconut milk": "ing-santan",
  "unsalted roasted almonds": "ing-kacang-almond",
  "green granny smith apple": "ing-apel",
  "green edamame pods": "ing-edamame",
  "crisp cucumber spears": "ing-timun",
  "ceremonial uji matcha powder": "ing-bubuk-matcha",
};

const MIN_SERVINGS = 1;
const MAX_SERVINGS = 12;
const MIN_GRAMS = 1;
const MAX_GRAMS = 2000;
const MODIFIED_TITLE_SUFFIX = " (disesuaikan)";

const INGREDIENTS_BY_ID = new Map<string, IngredientItem>();
const INGREDIENTS_BY_LOWER_NAME = new Map<string, IngredientItem>();
for (const item of INGREDIENTS_DATABASE) {
  INGREDIENTS_BY_ID.set(item.id, item);
  INGREDIENTS_BY_LOWER_NAME.set(normalizeLookupKey(item.name), item);
}

const LEGACY_SUFFIX_RE =
  /^(.*?)\s*\((\d+(?:[.,]\d+)?\s*kcal\s*[·•|/-]\s*P\s*\d+(?:[.,]\d+)?\s*g)\)\s*$/i;
const WEIGHT_VOLUME_RE =
  /^(\d+(?:[.,]\d+)?)\s*(kg|kilogram|mg|miligram|g|gr|gram|ml|mililiter)$/i;
const TO_TASTE_RE = /^(to taste|secukupnya|pinch|sejumput|a pinch)$/i;
const RANGE_RE =
  /^\d+(?:[.,]\d+)?\s*(?:-|–|to|s\/d)\s*\d+(?:[.,]\d+)?\s*(?:kg|kilogram|mg|miligram|g|gr|gram|ml|mililiter)?$/i;

function normalizeLookupKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function roundCostIdr(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value / 500) * 500;
}

function formatCompactNumber(value: number): string {
  const rounded = round4(value);
  return String(rounded).replace(".", ",");
}

function clampGrams(grams: number, fallback = 100): number {
  if (!Number.isFinite(grams) || grams <= 0) {
    return Math.min(MAX_GRAMS, Math.max(MIN_GRAMS, Math.round(fallback)));
  }
  return Math.min(MAX_GRAMS, Math.max(MIN_GRAMS, round1(grams)));
}

function formatGramsAmount(grams: number): string {
  const clean = Number.isInteger(grams) ? String(grams) : String(round1(grams));
  return `${clean} g`;
}

function formatPerServingGrams(grams: number, servings: number): string {
  const perServing = grams / Math.max(1, servings);
  if (perServing >= 0.5) {
    return `${Math.round(perServing)} g`;
  }
  const rounded = round1(perServing);
  return `${Math.max(0.1, rounded)} g`;
}

function hasRowModifications(
  items: CookingIngredientDraft[],
  originalRowCount: number
): boolean {
  return (
    items.length !== originalRowCount ||
    items.some((item) => item.isModified || item.isAdded)
  );
}

function getOriginalPerServing(recipe: RecipeInput): NutritionTotals {
  return {
    calories: Math.round(Number(recipe.calories) || 0),
    proteinGrams: round1(Number(recipe.nutrition?.proteinGrams) || 0),
    carbsGrams: round1(Number(recipe.nutrition?.carbsGrams) || 0),
    fatGrams: round1(Number(recipe.nutrition?.fatGrams) || 0),
    fiberGrams: round1(Number(recipe.nutrition?.fiberGrams) || 0),
    estimatedCostIdr:
      typeof recipe.estimatedCostIdr === "number" &&
      Number.isFinite(recipe.estimatedCostIdr)
        ? recipe.estimatedCostIdr
        : null,
  };
}

/**
 * Strips the legacy `CreateRecipeModal` baked-in nutrition suffix such as
 * `" (198 kcal · P 37.2g)"` while preserving legitimate parenthetical notes
 * like `"(Mentah)"`, `"(Low-Fat)"`, or `"(Extra Virgin Olive Oil)"`.
 */
export function parseLegacyIngredientName(
  rawName: string
): ParsedLegacyIngredientName {
  const trimmed = rawName.trim();
  const match = LEGACY_SUFFIX_RE.exec(trimmed);
  if (!match) {
    return {
      displayName: trimmed,
      embeddedSummary: null,
      wasLegacyAnnotated: false,
    };
  }
  const cleanName = match[1].trim();
  if (!cleanName) {
    return {
      displayName: trimmed,
      embeddedSummary: null,
      wasLegacyAnnotated: false,
    };
  }
  return {
    displayName: cleanName,
    embeddedSummary: match[2].trim(),
    wasLegacyAnnotated: true,
  };
}

/**
 * Strictly parses unambiguous weight/volume strings into grams equivalent.
 * Household units, ranges, zero/negative values, and blanks remain unparsed
 * so the app never invents gram weights.
 */
export function parseIngredientAmount(
  rawAmount: string,
  lang?: AppLanguage
): ParsedIngredientAmount {
  const isEn = resolveIngredientsLang(lang) === "en";
  const trimmed = rawAmount.trim();
  if (!trimmed) {
    return {
      gramsEquivalent: null,
      displayAmount: "",
      unit: "unknown",
      rawAmount,
      isVolumeEstimated: false,
      unparsedReason: isEn ? "Amount is empty" : "Takaran belum diisi",
    };
  }

  if (TO_TASTE_RE.test(trimmed)) {
    return {
      gramsEquivalent: null,
      displayAmount: trimmed,
      unit: "unknown",
      rawAmount,
      isVolumeEstimated: false,
      unparsedReason: isEn ? "To taste" : "Takaran secukupnya",
    };
  }

  if (RANGE_RE.test(trimmed)) {
    return {
      gramsEquivalent: null,
      displayAmount: trimmed,
      unit: "unknown",
      rawAmount,
      isVolumeEstimated: false,
      unparsedReason: isEn ? "Range needs a single exact weight" : "Rentang takaran perlu satu angka pasti",
    };
  }

  const match = WEIGHT_VOLUME_RE.exec(trimmed);
  if (!match) {
    return {
      gramsEquivalent: null,
      displayAmount: trimmed,
      unit: "unknown",
      rawAmount,
      isVolumeEstimated: false,
      unparsedReason: isEn ? "Unit needs conversion to g/ml" : "Satuan perlu dikonversi ke gram/ml",
    };
  }

  const value = Number(match[1].replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) {
    return {
      gramsEquivalent: null,
      displayAmount: trimmed,
      unit: "unknown",
      rawAmount,
      isVolumeEstimated: false,
      unparsedReason: isEn ? "Amount must be greater than 0" : "Takaran harus lebih dari 0",
    };
  }

  const rawUnit = match[2].toLowerCase();
  const formattedVal = formatCompactNumber(value);

  if (rawUnit === "kg" || rawUnit === "kilogram") {
    return {
      gramsEquivalent: round4(value * 1000),
      displayAmount: `${formattedVal} kg`,
      unit: "kg",
      rawAmount,
      isVolumeEstimated: false,
      unparsedReason: null,
    };
  }

  if (rawUnit === "mg" || rawUnit === "miligram") {
    return {
      gramsEquivalent: round4(value / 1000),
      displayAmount: `${formattedVal} mg`,
      unit: "mg",
      rawAmount,
      isVolumeEstimated: false,
      unparsedReason: null,
    };
  }

  if (rawUnit === "ml" || rawUnit === "mililiter") {
    return {
      gramsEquivalent: round4(value),
      displayAmount: `${formattedVal} ml`,
      unit: "ml",
      rawAmount,
      isVolumeEstimated: true,
      unparsedReason: null,
    };
  }

  return {
    gramsEquivalent: round4(value),
    displayAmount: `${formattedVal} g`,
    unit: "g",
    rawAmount,
    isVolumeEstimated: false,
    unparsedReason: null,
  };
}

/**
 * Matches an ingredient name strictly by explicit ID, exact database name, or
 * audited 1-to-1 alias. No blind substring or keyword guessing is allowed.
 */
export function matchIngredientToCatalog(
  rawName: string,
  explicitCatalogId?: string | null
): IngredientCatalogMatch {
  const parsedName = parseLegacyIngredientName(rawName);

  if (explicitCatalogId) {
    const byId = INGREDIENTS_BY_ID.get(explicitCatalogId);
    if (byId) {
      return {
        catalogItem: byId,
        parsedName,
        matchKind: "id",
      };
    }
  }

  const key = normalizeLookupKey(parsedName.displayName);
  if (!key) {
    return {
      catalogItem: null,
      parsedName,
      matchKind: "none",
    };
  }

  const exact = INGREDIENTS_BY_LOWER_NAME.get(key);
  if (exact) {
    return {
      catalogItem: exact,
      parsedName,
      matchKind: "exact",
    };
  }

  const aliasId = INGREDIENT_EXACT_ALIASES[key];
  if (aliasId) {
    const aliased = INGREDIENTS_BY_ID.get(aliasId) ?? null;
    if (aliased) {
      return {
        catalogItem: aliased,
        parsedName,
        matchKind: "alias",
      };
    }
  }

  return {
    catalogItem: null,
    parsedName,
    matchKind: "none",
  };
}

export function createIngredientDraftState(
  recipe: RecipeInput
): CookingIngredientDraftState {
  const items: CookingIngredientDraft[] = (recipe.ingredients ?? []).map(
    (ing, index) => {
      const match = matchIngredientToCatalog(ing.name);
      const parsedAmount = parseIngredientAmount(ing.amount ?? "");
      return {
        rowId: `row-${index}`,
        originalName: ing.name,
        originalAmount: ing.amount ?? "",
        name: match.parsedName.displayName,
        amount: parsedAmount.displayAmount,
        catalogId: match.catalogItem?.id ?? null,
        grams: parsedAmount.gramsEquivalent,
        isVolumeEstimated: parsedAmount.isVolumeEstimated,
        isLegacyAnnotated: match.parsedName.wasLegacyAnnotated,
        isModified: false,
        isAdded: false,
      };
    }
  );

  return {
    recipeId: recipe.id,
    baseServings: MIN_SERVINGS,
    servings: MIN_SERVINGS,
    items,
    originalRowCount: items.length,
    hasModifications: false,
  };
}

export function replaceIngredientInDraft(
  state: CookingIngredientDraftState,
  rowId: string,
  replacement: IngredientItem,
  grams: number
): CookingIngredientDraftState {
  const targetExists = state.items.some((item) => item.rowId === rowId);
  if (!targetExists) return state;

  const safeGrams = clampGrams(grams, replacement.defaultServingGrams);
  const items = state.items.map((item) =>
    item.rowId === rowId
      ? {
          ...item,
          name: replacement.name,
          amount: formatGramsAmount(safeGrams),
          catalogId: replacement.id,
          grams: safeGrams,
          isVolumeEstimated: false,
          isLegacyAnnotated: false,
          isModified: true,
        }
      : item
  );

  return {
    ...state,
    items,
    hasModifications:
      hasRowModifications(items, state.originalRowCount) ||
      state.servings !== state.baseServings,
  };
}

export function updateIngredientGramsInDraft(
  state: CookingIngredientDraftState,
  rowId: string,
  grams: number
): CookingIngredientDraftState {
  const targetExists = state.items.some((item) => item.rowId === rowId);
  if (!targetExists) return state;

  const safeGrams = clampGrams(grams, 100);
  const items = state.items.map((item) =>
    item.rowId === rowId
      ? {
          ...item,
          amount: formatGramsAmount(safeGrams),
          grams: safeGrams,
          isVolumeEstimated: false,
          isModified: true,
        }
      : item
  );

  return {
    ...state,
    items,
    hasModifications:
      hasRowModifications(items, state.originalRowCount) ||
      state.servings !== state.baseServings,
  };
}

function nextAddedRowId(items: CookingIngredientDraft[]): string {
  let maxIndex = 0;
  for (const item of items) {
    const match = /^added-(\d+)$/.exec(item.rowId);
    if (match) {
      const idx = Number(match[1]);
      if (idx > maxIndex) maxIndex = idx;
    }
  }
  return `added-${maxIndex + 1}`;
}

export function addIngredientToDraft(
  state: CookingIngredientDraftState,
  item: IngredientItem,
  grams: number
): CookingIngredientDraftState {
  const safeGrams = clampGrams(grams, item.defaultServingGrams);
  const formattedAmount = formatGramsAmount(safeGrams);
  const addedRow: CookingIngredientDraft = {
    rowId: nextAddedRowId(state.items),
    originalName: item.name,
    originalAmount: formattedAmount,
    name: item.name,
    amount: formattedAmount,
    catalogId: item.id,
    grams: safeGrams,
    isVolumeEstimated: false,
    isLegacyAnnotated: false,
    isModified: true,
    isAdded: true,
  };

  const items = [...state.items, addedRow];
  return {
    ...state,
    items,
    hasModifications: true,
  };
}

export function removeIngredientFromDraft(
  state: CookingIngredientDraftState,
  rowId: string
): CookingIngredientDraftState {
  const items = state.items.filter((item) => item.rowId !== rowId);
  if (items.length === state.items.length) return state;

  return {
    ...state,
    items,
    hasModifications:
      hasRowModifications(items, state.originalRowCount) ||
      state.servings !== state.baseServings,
  };
}

export function setDraftServings(
  state: CookingIngredientDraftState,
  servings: number
): CookingIngredientDraftState {
  if (!Number.isFinite(servings)) return state;
  const clamped = Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, Math.round(servings)));
  if (clamped === state.servings) return state;

  return {
    ...state,
    servings: clamped,
    hasModifications:
      hasRowModifications(state.items, state.originalRowCount) ||
      clamped !== state.baseServings,
  };
}

export function resetIngredientDraft(
  recipe: RecipeInput
): CookingIngredientDraftState {
  return createIngredientDraftState(recipe);
}

function evaluateDraftRows(draft: CookingIngredientDraftState, lang?: AppLanguage): {
  rows: IngredientNutritionEvaluation[];
  matchedCount: number;
  volumeEstimatedCount: number;
  missingIngredients: Array<{ rowId: string; name: string; reason: string }>;
  rawCalories: number;
  rawProtein: number;
  rawCarbs: number;
  rawFat: number;
  rawFiber: number;
  rawCost: number;
} {
  const isEn = resolveIngredientsLang(lang) === "en";
  const rows: IngredientNutritionEvaluation[] = [];
  const missingIngredients: Array<{
    rowId: string;
    name: string;
    reason: string;
  }> = [];

  let matchedCount = 0;
  let volumeEstimatedCount = 0;
  let rawCalories = 0;
  let rawProtein = 0;
  let rawCarbs = 0;
  let rawFat = 0;
  let rawFiber = 0;
  let rawCost = 0;

  for (const item of draft.items) {
    const catalogItem = item.catalogId
      ? INGREDIENTS_BY_ID.get(item.catalogId) ?? null
      : null;

    if (!catalogItem) {
      const reason = isEn ? "Not in catalog yet" : "Belum tersedia di katalog";
      rows.push({
        rowId: item.rowId,
        name: item.name,
        displayAmount: item.amount,
        catalogItem: null,
        grams: item.grams,
        isVolumeEstimated: item.isVolumeEstimated,
        isLegacyAnnotated: item.isLegacyAnnotated,
        status: "unmatched",
        statusReason: reason,
        nutrition: null,
      });
      missingIngredients.push({ rowId: item.rowId, name: item.name, reason });
      continue;
    }

    if (item.grams === null || !Number.isFinite(item.grams) || item.grams <= 0) {
      const parsed = parseIngredientAmount(item.amount || item.originalAmount, lang);
      const reason =
        parsed.unparsedReason ??
        (isEn ? "Unit needs conversion to g/ml" : "Satuan perlu dikonversi ke gram/ml");
      rows.push({
        rowId: item.rowId,
        name: item.name,
        displayAmount: item.amount,
        catalogItem,
        grams: null,
        isVolumeEstimated: false,
        isLegacyAnnotated: item.isLegacyAnnotated,
        status: "needs_grams",
        statusReason: reason,
        nutrition: null,
      });
      missingIngredients.push({ rowId: item.rowId, name: item.name, reason });
      continue;
    }

    const ratio = item.grams / 100;
    rawCalories += catalogItem.per100g.calories * ratio;
    rawProtein += catalogItem.per100g.proteinGrams * ratio;
    rawCarbs += catalogItem.per100g.carbsGrams * ratio;
    rawFat += catalogItem.per100g.fatGrams * ratio;
    rawFiber += catalogItem.per100g.fiberGrams * ratio;
    rawCost += catalogItem.estimatedCostPer100g * ratio;

    matchedCount += 1;
    if (item.isVolumeEstimated) {
      volumeEstimatedCount += 1;
    }

    const rowCalc = calculateIngredientNutrition(catalogItem, item.grams);
    rows.push({
      rowId: item.rowId,
      name: item.name,
      displayAmount: item.amount,
      catalogItem,
      grams: item.grams,
      isVolumeEstimated: item.isVolumeEstimated,
      isLegacyAnnotated: item.isLegacyAnnotated,
      status: "calculated",
      statusReason: item.isVolumeEstimated
        ? isEn
          ? "Est. 1 ml ≈ 1 g"
          : "Estimasi 1 ml ≈ 1 g"
        : null,
      nutrition: {
        calories: rowCalc.calories,
        proteinGrams: rowCalc.proteinGrams,
        carbsGrams: rowCalc.carbsGrams,
        fatGrams: rowCalc.fatGrams,
        fiberGrams: rowCalc.fiberGrams,
        estimatedCostIdr: rowCalc.estimatedCostIdr,
      },
    });
  }

  return {
    rows,
    matchedCount,
    volumeEstimatedCount,
    missingIngredients,
    rawCalories,
    rawProtein,
    rawCarbs,
    rawFat,
    rawFiber,
    rawCost,
  };
}

/**
 * Evaluates nutrition for the current cooking draft without silently
 * recalculating unmodified recipes. Uses raw floating-point accumulation
 * across all calculated rows before rounding totals and per-serving figures,
 * with no artificial minimum Rp 5.000 floor on cost.
 */
export function evaluateCookingNutrition(
  recipe: RecipeInput,
  draft: CookingIngredientDraftState,
  lang?: AppLanguage
): CookingNutritionSummary {
  const activeLang = resolveIngredientsLang(lang);
  const isEn = activeLang === "en";
  const safeServings = Math.max(MIN_SERVINGS, draft.servings);
  const originalPerServing = getOriginalPerServing(recipe);
  const rowEdits = hasRowModifications(draft.items, draft.originalRowCount);
  const evaluated = evaluateDraftRows(draft, activeLang);
  const totalCount = draft.items.length;

  if (!rowEdits) {
    const totalMenu: NutritionTotals = {
      calories: Math.round(originalPerServing.calories * safeServings),
      proteinGrams: round1(originalPerServing.proteinGrams * safeServings),
      carbsGrams: round1(originalPerServing.carbsGrams * safeServings),
      fatGrams: round1(originalPerServing.fatGrams * safeServings),
      fiberGrams: round1(originalPerServing.fiberGrams * safeServings),
      estimatedCostIdr:
        originalPerServing.estimatedCostIdr === null
          ? null
          : roundCostIdr(originalPerServing.estimatedCostIdr * safeServings),
    };

    const hasLegacyRow = draft.items.some((item) => item.isLegacyAnnotated);
    let bannerText: string | null = null;
    if (safeServings !== draft.baseServings) {
      bannerText = isEn
        ? `Scaled from original recipe values for ${safeServings} servings.`
        : `Skala dari nilai bawaan resep untuk ${safeServings} porsi.`;
    } else if (hasLegacyRow) {
      bannerText = isEn
        ? "Nutrition values use saved legacy recipe data."
        : "Angka gizi memakai data tersimpan resep lama.";
    }

    return {
      mode: "saved_recipe",
      completeness: "saved",
      matchedCount: evaluated.matchedCount,
      totalCount,
      missingIngredients: evaluated.missingIngredients,
      volumeEstimatedCount: evaluated.volumeEstimatedCount,
      servings: safeServings,
      totalMenu,
      perServing: originalPerServing,
      originalPerServing,
      deltaFromOriginalCalories: null,
      bannerText,
      rows: evaluated.rows,
    };
  }

  if (totalCount === 0 || evaluated.matchedCount === 0) {
    const emptyTotals: NutritionTotals = {
      calories: 0,
      proteinGrams: 0,
      carbsGrams: 0,
      fatGrams: 0,
      fiberGrams: 0,
      estimatedCostIdr: null,
    };
    return {
      mode: "live_ingredients",
      completeness: "unavailable",
      matchedCount: 0,
      totalCount,
      missingIngredients: evaluated.missingIngredients,
      volumeEstimatedCount: 0,
      servings: safeServings,
      totalMenu: emptyTotals,
      perServing: emptyTotals,
      originalPerServing,
      deltaFromOriginalCalories: null,
      bannerText: isEn
        ? "No ingredients could be auto-calculated yet. Journal uses original recipe figures unless edited manually."
        : "Belum ada bahan yang bisa dihitung otomatis. Nilai jurnal memakai angka awal resep kecuali Anda ubah manual.",
      rows: evaluated.rows,
    };
  }

  const totalMenu: NutritionTotals = {
    calories: Math.round(evaluated.rawCalories),
    proteinGrams: round1(evaluated.rawProtein),
    carbsGrams: round1(evaluated.rawCarbs),
    fatGrams: round1(evaluated.rawFat),
    fiberGrams: round1(evaluated.rawFiber),
    estimatedCostIdr: roundCostIdr(evaluated.rawCost),
  };

  const perServing: NutritionTotals = {
    calories: Math.round(evaluated.rawCalories / safeServings),
    proteinGrams: round1(evaluated.rawProtein / safeServings),
    carbsGrams: round1(evaluated.rawCarbs / safeServings),
    fatGrams: round1(evaluated.rawFat / safeServings),
    fiberGrams: round1(evaluated.rawFiber / safeServings),
    estimatedCostIdr: roundCostIdr(evaluated.rawCost / safeServings),
  };

  const completeness =
    evaluated.matchedCount === totalCount ? "complete" : "partial";
  const volumeNote =
    evaluated.volumeEstimatedCount > 0
      ? isEn
        ? "Some ml amounts are approximated using 1 ml ≈ 1 g."
        : "Sebagian takaran ml dihitung dengan perkiraan 1 ml ≈ 1 g."
      : "";

  let bannerText: string | null = null;
  if (completeness === "partial") {
    bannerText = isEn
      ? `Incomplete estimate: ${evaluated.matchedCount} of ${totalCount} ingredients calculated. Other items are excluded from calories and macros.${
          volumeNote ? ` ${volumeNote}` : ""
        }`
      : `Estimasi belum lengkap: ${evaluated.matchedCount} dari ${totalCount} bahan terhitung. Bahan lain belum masuk ke hitungan kalori dan makro.${
          volumeNote ? ` ${volumeNote}` : ""
        }`;
  } else if (volumeNote) {
    bannerText = volumeNote;
  }

  return {
    mode: "live_ingredients",
    completeness,
    matchedCount: evaluated.matchedCount,
    totalCount,
    missingIngredients: evaluated.missingIngredients,
    volumeEstimatedCount: evaluated.volumeEstimatedCount,
    servings: safeServings,
    totalMenu,
    perServing,
    originalPerServing,
    deltaFromOriginalCalories:
      completeness === "complete"
        ? perServing.calories - originalPerServing.calories
        : null,
    bannerText,
    rows: evaluated.rows,
  };
}

function normalizeAllergenToken(value: string): string {
  const token = value.trim().toLowerCase();
  if (token === "tree nuts") return "nuts";
  if (token === "fish" || token === "shellfish") return "seafood";
  if (token === "egg") return "eggs";
  if (token === "lactose") return "dairy";
  if (token === "gluten") return "wheat/gluten";
  return token;
}

function collectActiveAllergensAndTags(
  recipe: RecipeInput,
  draft: CookingIngredientDraftState
): { allergens: string[]; dietaryTags: string[] } {
  const rowEdits = hasRowModifications(draft.items, draft.originalRowCount);
  if (!rowEdits) {
    return {
      allergens: [...(recipe.allergens ?? [])],
      dietaryTags: [...(recipe.dietaryTags ?? [])],
    };
  }

  const allergenSet = new Set<string>();
  let hasUnmodifiedUnmatchedRow = false;
  const remainingUnmodifiedAllergenTokens = new Set<string>();

  for (const item of draft.items) {
    const catalogItem = item.catalogId
      ? INGREDIENTS_BY_ID.get(item.catalogId) ?? null
      : null;
    if (catalogItem) {
      for (const allergen of catalogItem.allergens ?? []) {
        allergenSet.add(allergen);
        if (!item.isModified && !item.isAdded) {
          remainingUnmodifiedAllergenTokens.add(
            normalizeAllergenToken(allergen)
          );
        }
      }
    } else if (!item.isModified && !item.isAdded) {
      hasUnmodifiedUnmatchedRow = true;
    }
  }

  if (hasUnmodifiedUnmatchedRow && (recipe.allergens?.length ?? 0) > 0) {
    // Identify allergens owned by original rows that were removed or replaced
    // so we do not falsely keep e.g. Tree Nuts after replacing Almond Milk.
    const replacedOrRemovedAllergenTokens = new Set<string>();
    const activeOriginalRowIds = new Set(draft.items.map((i) => i.rowId));
    for (let idx = 0; idx < (recipe.ingredients?.length ?? 0); idx++) {
      const orig = recipe.ingredients[idx];
      const rowId = `row-${idx}`;
      const current = draft.items.find((i) => i.rowId === rowId);
      const wasChanged = !activeOriginalRowIds.has(rowId) || Boolean(current?.isModified);
      if (!wasChanged) continue;
      const origMatch = matchIngredientToCatalog(orig.name);
      for (const allergen of origMatch.catalogItem?.allergens ?? []) {
        replacedOrRemovedAllergenTokens.add(normalizeAllergenToken(allergen));
      }
    }

    for (const origAllergen of recipe.allergens ?? []) {
      const norm = normalizeAllergenToken(origAllergen);
      const droppedByEdit =
        replacedOrRemovedAllergenTokens.has(norm) &&
        !remainingUnmodifiedAllergenTokens.has(norm);
      if (!droppedByEdit) {
        allergenSet.add(origAllergen);
      }
    }
  }

  // Never preserve original Gluten-Free / Dairy-Free / Vegan claims blindly
  // after ingredients are edited. Intersect tags only across matched catalog items
  // when every row is matched.
  const matchedItems = draft.items
    .map((item) =>
      item.catalogId ? INGREDIENTS_BY_ID.get(item.catalogId) ?? null : null
    )
    .filter((entry): entry is IngredientItem => entry !== null);

  let dietaryTags: string[] = [];
  if (matchedItems.length > 0 && matchedItems.length === draft.items.length) {
    const firstTags = new Set(matchedItems[0].dietaryTags ?? []);
    for (const entry of matchedItems.slice(1)) {
      const current = new Set(entry.dietaryTags ?? []);
      for (const tag of Array.from(firstTags)) {
        if (!current.has(tag)) firstTags.delete(tag);
      }
    }
    dietaryTags = Array.from(firstTags);
  }

  return {
    allergens: Array.from(allergenSet),
    dietaryTags,
  };
}

/**
 * Re-runs allergy, dietary restriction, and packaged-ingredient checks against
 * the active cooking draft using `@better-life/shared`.
 */
export function evaluateCookingSafety(
  recipe: RecipeInput,
  draft: CookingIngredientDraftState,
  prefs: { allergies?: string[]; dietaryRestrictions?: string[] },
  lang?: AppLanguage
): CookingSafetyResult {
  const activeLang = resolveIngredientsLang(lang);
  const summary = evaluateCookingNutrition(recipe, draft, activeLang);
  const { allergens, dietaryTags } = collectActiveAllergensAndTags(recipe, draft);

  const rowEdits = hasRowModifications(draft.items, draft.originalRowCount);
  const activeNutrition =
    summary.mode === "live_ingredients" && summary.completeness === "complete"
      ? {
          proteinGrams: summary.perServing.proteinGrams,
          carbsGrams: summary.perServing.carbsGrams,
          fatGrams: summary.perServing.fatGrams,
          fiberGrams: summary.perServing.fiberGrams,
        }
      : recipe.nutrition;

  const tempRecipe: RecipeLike = {
    id: recipe.id,
    title: recipe.title,
    category: recipe.category,
    calories:
      summary.mode === "live_ingredients" && summary.completeness === "complete"
        ? summary.perServing.calories
        : recipe.calories,
    estimatedCostIdr: recipe.estimatedCostIdr,
    nutrition: activeNutrition,
    ingredients: draft.items.map((item) => ({
      name: item.name,
      amount: item.amount,
    })),
    allergens,
    // Drop original dietary safety tags after edits so Gluten-Free / Dairy-Free
    // checks evaluate actual active ingredients instead of stale labels.
    dietaryTags: rowEdits ? [] : dietaryTags,
  };

  return {
    allergy: checkRecipeAllergies(tempRecipe, prefs.allergies),
    dietary: checkRecipeDietaryRestrictions(
      tempRecipe,
      prefs.dietaryRestrictions
    ),
    cautions: inspectIngredientsToVerify(tempRecipe, prefs.allergies, activeLang),
    allergens,
    dietaryTags,
  };
}

/**
 * Produces a per-serving `FoodItem` snapshot suitable for `MealLogModal`.
 * Unmodified recipes pass through untouched. Partial or unavailable live
 * calculations emit blunt Bahasa Indonesia notices and never save fake `0 kcal`.
 */
export function buildJournalMealSnapshot(
  recipe: FoodItem,
  draft: CookingIngredientDraftState,
  summary: CookingNutritionSummary,
  lang?: AppLanguage
): JournalMealSnapshot {
  const isEn = resolveIngredientsLang(lang) === "en";
  const rowEdits = hasRowModifications(draft.items, draft.originalRowCount);
  if (!draft.hasModifications || (!rowEdits && draft.servings === draft.baseServings)) {
    return {
      meal: recipe,
      nutritionNotice: null,
      isModifiedForJournal: false,
    };
  }

  if (!rowEdits) {
    return {
      meal: recipe,
      nutritionNotice: isEn
        ? `Cooking batch set to ${summary.servings} servings. Journal values are per 1 serving (${summary.perServing.calories} kcal).`
        : `Takaran masak diatur ke ${summary.servings} porsi. Nilai jurnal dihitung per 1 porsi (${summary.perServing.calories} kcal).`,
      isModifiedForJournal: false,
    };
  }

  const useOriginalNutrition = summary.completeness === "unavailable";
  const sourceTotals = useOriginalNutrition
    ? summary.originalPerServing
    : summary.perServing;

  const baseTitle = recipe.title.trim();
  const titleSuffix = summary.completeness === "partial"
    ? isEn
      ? " (ingredient subtotal)"
      : " (subtotal bahan)"
    : useOriginalNutrition
      ? isEn
        ? " (original)"
        : " (nilai awal)"
      : isEn
        ? " (adjusted)"
        : MODIFIED_TITLE_SUFFIX;
  const title = baseTitle.endsWith(titleSuffix)
    ? baseTitle
    : `${baseTitle.slice(0, 120 - titleSuffix.length)}${titleSuffix}`;

  let nutritionNotice: string | null = null;
  if (summary.completeness === "partial") {
    const volumeNote =
      summary.volumeEstimatedCount > 0
        ? isEn
          ? " Some ml amounts use the 1 ml ≈ 1 g estimate."
          : " Sebagian takaran ml dihitung dengan perkiraan 1 ml ≈ 1 g."
        : "";
    nutritionNotice = isEn
      ? `Incomplete estimate: ${summary.matchedCount} of ${summary.totalCount} ingredients calculated. Excluded items are omitted from calories/macros; review before saving.${volumeNote}`
      : `Estimasi belum lengkap: ${summary.matchedCount} dari ${summary.totalCount} bahan terhitung. Bahan lain belum masuk ke kalori/makro; periksa sebelum menyimpan.${volumeNote}`;
  } else if (summary.completeness === "unavailable") {
    nutritionNotice = isEn
      ? "No ingredients could be auto-calculated. Journal values use original recipe figures unless edited manually."
      : "Belum ada bahan yang terhitung otomatis. Nilai jurnal memakai angka awal resep atau ubah manual.";
  } else if (summary.volumeEstimatedCount > 0) {
    nutritionNotice = isEn
      ? "Some ml amounts are approximated using 1 ml ≈ 1 g."
      : "Sebagian takaran ml dihitung dengan perkiraan 1 ml ≈ 1 g.";
  }

  const { allergens, dietaryTags } = collectActiveAllergensAndTags(recipe, draft);
  const meal: FoodItem = {
    ...recipe,
    title,
    calories: sourceTotals.calories,
    estimatedCostIdr: sourceTotals.estimatedCostIdr ?? undefined,
    nutrition: {
      proteinGrams: sourceTotals.proteinGrams,
      carbsGrams: sourceTotals.carbsGrams,
      fatGrams: sourceTotals.fatGrams,
      fiberGrams: sourceTotals.fiberGrams,
    },
    ingredients: draft.items.map((item) => ({
      name: item.name,
      amount:
        item.grams !== null && item.grams > 0
          ? formatPerServingGrams(item.grams, summary.servings)
          : item.amount,
    })),
    allergens,
    dietaryTags,
  };

  return {
    meal,
    nutritionNotice,
    isModifiedForJournal: true,
  };
}

/**
 * Builds an updated custom recipe `FoodItem` for explicit user save ONLY when
 * live ingredient evaluation is complete and every row has valid gram weights.
 * Ingredient names are stored clean without baked-in kcal suffixes.
 */
export function buildUpdatedCustomRecipe(
  recipe: FoodItem,
  draft: CookingIngredientDraftState,
  summary: CookingNutritionSummary
): FoodItem | null {
  if (
    summary.mode !== "live_ingredients" ||
    summary.completeness !== "complete" ||
    draft.items.length === 0
  ) {
    return null;
  }

  const hasInvalidWeight = draft.items.some(
    (item) => item.grams === null || !Number.isFinite(item.grams) || item.grams <= 0
  );
  if (hasInvalidWeight) return null;

  const { allergens, dietaryTags } = collectActiveAllergensAndTags(recipe, draft);
  const hadMyRecipeTag = (recipe.dietaryTags ?? []).includes("Resep Saya");
  const nextTags = hadMyRecipeTag
    ? ["Resep Saya", ...dietaryTags.filter((tag) => tag !== "Resep Saya")]
    : dietaryTags;

  return {
    ...recipe,
    calories: summary.perServing.calories,
    estimatedCostIdr: summary.perServing.estimatedCostIdr ?? undefined,
    nutrition: {
      proteinGrams: summary.perServing.proteinGrams,
      carbsGrams: summary.perServing.carbsGrams,
      fatGrams: summary.perServing.fatGrams,
      fiberGrams: summary.perServing.fiberGrams,
    },
    ingredients: draft.items.map((item) => ({
      name: item.name,
      amount: formatPerServingGrams(item.grams!, summary.servings),
    })),
    allergens,
    dietaryTags: nextTags,
  };
}
