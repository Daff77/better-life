import { fetchApi, fetchApiWithTimeout } from "@/lib/api/transport";
import {
  isRecipeEligible,
  explainRecipeSelection,
  inspectIngredientsToVerify,
} from "@better-life/shared";
import { API_BASE_URL } from "./config";
import { accountRevision } from "../accountScope";
import { notifyUnauthorizedSession } from "../authToken";
import {
  MealPlanPreferences,
  MealPlanRecord,
  MealSlot,
  SubstitutionCandidate,
} from "../mealPlannerDomain";
import { MOCK_RECIPES, FoodItem } from "../../data/mockRecipes";
import { getCurrentLanguage } from "@/lib/i18n";

export interface MealPlanPreviewResponse {
  feature: string;
  description: string;
  entitlementRequired: string;
  sampleDay: any;
  sampleSummary: any;
  capabilities: string[];
}

let cachedLocalPlan: MealPlanRecord | null = null;
export function resetMealPlanCache() {
  cachedLocalPlan = null;
}

const DAYS_OF_WEEK = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function getSlotCalorieTarget(dailyTarget: number, slot: MealSlot, slots: MealSlot[]): number {
  const weights: Record<MealSlot, number> = {
    Breakfast: 0.25,
    Lunch: 0.35,
    Dinner: 0.3,
    Snack: 0.1,
  };
  const totalWeight = slots.reduce((s, item) => s + (weights[item] || 0.25), 0) || 1;
  return Math.round(dailyTarget * ((weights[slot] || 0.25) / totalWeight));
}

function generateLocalPlan(preferences: MealPlanPreferences): MealPlanRecord {
  const activeLang = getCurrentLanguage();
  const isEn = activeLang === "en";
  const slots: MealSlot[] =
    preferences.preferredMealSlots && preferences.preferredMealSlots.length > 0
      ? preferences.preferredMealSlots
      : ["Breakfast", "Lunch", "Dinner", "Snack"];

  // Single shared source of truth: NEVER relax allergy or dietary restrictions!
  const safeRecipes = MOCK_RECIPES.filter((r) =>
    isRecipeEligible(r, {
      allergies: preferences.allergies,
      dietaryRestrictions: preferences.dietaryRestrictions,
    })
  );

  if (!safeRecipes.length) {
    throw new Error(
      isEn
        ? "No recipes match your allergy and dietary restrictions. Safety filters are never relaxed."
        : "Tidak ada resep yang memenuhi filter alergi dan pembatasan diet Anda. Filter keamanan tidak dilonggarkan demi melindungi Anda."
    );
  }

  const dailyTarget = preferences.dailyCalorieTarget || 2000;
  const dailyBudget = preferences.dailyBudgetIdr ?? 50000;

  const days = DAYS_OF_WEEK.map((dayName, dayIdx) => {
    const dayMeals = slots.map((slot, sIdx) => {
      const slotMatches = safeRecipes.filter(
        (r) => r.category.toLowerCase() === slot.toLowerCase()
      );
      const available = slotMatches.length > 0 ? slotMatches : safeRecipes;
      const recipe = available[(dayIdx + sIdx) % available.length];
      const slotTarget = getSlotCalorieTarget(dailyTarget, slot, slots);

      return {
        slot,
        recipe,
        selectionReasons: explainRecipeSelection(
          recipe,
          {
            slotCalorieTarget: slotTarget,
            dailyBudgetIdr: dailyBudget,
            allergies: preferences.allergies,
            dietaryRestrictions: preferences.dietaryRestrictions,
          },
          activeLang
        ),
        ingredientsToVerify: inspectIngredientsToVerify(
          recipe,
          preferences.allergies,
          activeLang
        ),
      };
    });

    const dayCals = dayMeals.reduce((sum, m) => sum + (m.recipe.calories || 0), 0);
    const dayP = dayMeals.reduce((sum, m) => sum + (m.recipe.nutrition?.proteinGrams || 0), 0);
    const dayC = dayMeals.reduce((sum, m) => sum + (m.recipe.nutrition?.carbsGrams || 0), 0);
    const dayF = dayMeals.reduce((sum, m) => sum + (m.recipe.nutrition?.fatGrams || 0), 0);
    const dayFib = dayMeals.reduce((sum, m) => sum + (m.recipe.nutrition?.fiberGrams || 0), 0);
    const dayCost = dayMeals.reduce((sum, m) => sum + (m.recipe.estimatedCostIdr || 0), 0);

    return {
      day: dayName,
      meals: dayMeals,
      totals: {
        calories: dayCals,
        proteinGrams: dayP,
        carbsGrams: dayC,
        fatGrams: dayF,
        fiberGrams: dayFib,
        estimatedCostIdr: dayCost,
      },
    };
  });

  const totalWeeklyCals = days.reduce((sum, d) => sum + d.totals.calories, 0);
  const totalWeeklyCost = days.reduce((sum, d) => sum + d.totals.estimatedCostIdr, 0);
  const avgCals = Math.round(totalWeeklyCals / 7);
  const avgCost = Math.round(totalWeeklyCost / 7);

  const totalWeeklyP = days.reduce((s, d) => s + d.totals.proteinGrams, 0);
  const totalWeeklyC = days.reduce((s, d) => s + d.totals.carbsGrams, 0);
  const totalWeeklyF = days.reduce((s, d) => s + d.totals.fatGrams, 0);
  const macroSumKcal = totalWeeklyP * 4 + totalWeeklyC * 4 + totalWeeklyF * 9 || 1;
  const pPct = Math.round(((totalWeeklyP * 4) / macroSumKcal) * 100);
  const cPct = Math.round(((totalWeeklyC * 4) / macroSumKcal) * 100);
  const fPct = Math.max(0, 100 - pPct - cPct);

  const ingredientMap = new Map<string, string>();
  for (const d of days) {
    for (const m of d.meals) {
      for (const ing of m.recipe.ingredients) {
        if (!ingredientMap.has(ing.name)) {
          ingredientMap.set(ing.name, ing.amount);
        }
      }
    }
  }

  const plan: MealPlanRecord = {
    id: `plan-${Date.now()}`,
    userId: "current-user",
    title: isEn ? "Personalized 7-Day Meal Plan" : "Rencana Makan 7 Hari Terpersonalisasi",
    status: "active",
    preferences,
    days,
    summary: {
      totalDays: 7,
      weeklyCalories: totalWeeklyCals,
      averageDailyCalories: avgCals,
      weeklyEstimatedCostIdr: totalWeeklyCost,
      averageDailyEstimatedCostIdr: avgCost,
      macroBalance: {
        proteinGrams: Math.round(totalWeeklyP / 7),
        carbsGrams: Math.round(totalWeeklyC / 7),
        fatGrams: Math.round(totalWeeklyF / 7),
        proteinPct: pPct,
        carbsPct: cPct,
        fatPct: fPct,
      },
      tradeOffNotes: isEn
        ? [
            "All meals are strictly filtered against your allergies and dietary rules.",
            "Ingredient cost estimates reflect local market benchmarks.",
          ]
        : [
            "Seluruh menu disaring ketat mengikuti aturan alergi dan pembatasan diet Anda.",
            "Estimasi biaya bahan dihitung berdasarkan harga pasar lokal.",
          ],
      disclaimer: isEn
        ? "Nutrition estimates use whole-food reference data. Check packaged sauce labels and consult a dietitian for medical conditions."
        : "Estimasi nutrisi disusun dari database bahan makanan utuh. Periksa kemasan bumbu/saus dan konsultasikan dengan ahli gizi untuk kondisi medis khusus.",
    },
    shoppingList: [
      {
        category: isEn ? "Weekly Groceries" : "Bahan Belanja Mingguan",
        items: Array.from(ingredientMap.entries()).map(([name, amount], idx) => ({
          id: `shop-${idx + 1}`,
          name,
          amount,
          category: isEn ? "Main Ingredients" : "Bahan Utama",
          checked: false,
        })),
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  cachedLocalPlan = plan;
  return plan;
}

export const mealPlannerApi = {
  async getPreview(): Promise<MealPlanPreviewResponse> {
    const isEn = getCurrentLanguage() === "en";
    try {
      const res = await fetchApi(`${API_BASE_URL}/meal-plans/preview`);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // offline preview fallback
    }
    return {
      feature: isEn ? "7-Day Meal Plan" : "Rencana Makan 7 Hari",
      description: isEn
        ? "Weekly menu schedule with strict allergen filtering and daily grocery estimates."
        : "Jadwal menu mingguan dengan penyaringan alergen ketat dan estimasi belanja harian.",
      entitlementRequired: "MEAL_PLANNER",
      sampleDay: {
        day: "Monday",
        meals: [],
        totals: {
          calories: 1850,
          proteinGrams: 110,
          carbsGrams: 210,
          fatGrams: 55,
          fiberGrams: 28,
          estimatedCostIdr: 75000,
        },
      },
      sampleSummary: { totalDays: 7, averageDailyCalories: 1850 },
      capabilities: isEn
        ? [
            "Personalized 7-day schedule",
            "Strict allergy & diet filtering with zero relaxation",
            "Selection fit notes & packaged ingredients to check",
            "Estimated local grocery cost",
          ]
        : [
            "Jadwal 7 hari terpersonalisasi",
            "Penyaringan alergi & diet ketat tanpa pelonggaran",
            "Penjelasan alasan pemilihan tiap menu & bahan yang perlu diperiksa",
            "Estimasi biaya belanja bahan lokal",
          ],
    };
  },

  async getSavedPlan(token?: string | null): Promise<MealPlanRecord | null> {
    const revision = accountRevision();
    if (token) {
      try {
        const res = await fetchApi(`${API_BASE_URL}/meal-plans/saved`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });

        if (res.status === 401) {
          await notifyUnauthorizedSession(revision);
          return null;
        }

        if (res.status === 404) {
          return cachedLocalPlan;
        }

        if (res.ok) {
          const plan = await res.json();
          if (revision !== accountRevision()) return null;
          cachedLocalPlan = plan;
          return plan;
        }
      } catch {
        // Fallback silently to cached plan
      }
    }

    return cachedLocalPlan;
  },

  async generatePlan(
    preferences: MealPlanPreferences,
    token?: string | null
  ): Promise<MealPlanRecord> {
    if (!token) return generateLocalPlan(preferences);
    return this.writePlan("generate", preferences, token);
  },

  async savePlan(plan: MealPlanRecord, token?: string | null): Promise<MealPlanRecord> {
    return this.writePlan("save", plan, token);
  },

  async writePlan(
    action: "generate" | "save" | "replace-meal",
    input: MealPlanRecord | MealPlanPreferences | {
      dayIndex: number; slot: MealSlot; newRecipeId: string; currentPlan: MealPlanRecord;
    },
    token?: string | null,
  ): Promise<MealPlanRecord> {
    const isEn = getCurrentLanguage() === "en";
    if (!token) {
      throw new Error(
        isEn
          ? "Please sign in to save your meal plan."
          : "Silakan masuk untuk menyimpan rencana makan."
      );
    }
    const revision = accountRevision();
    const res = await fetchApiWithTimeout(`${API_BASE_URL}/meal-plans/${action}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }, 15_000);
    if (revision !== accountRevision()) {
      throw new Error(isEn ? "Active account changed." : "Akun aktif berubah.");
    }
    if (res.status === 401) await notifyUnauthorizedSession(revision);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(
        body?.message ||
          (isEn
            ? "Could not save your meal plan. Please try again."
            : "Rencana belum tersimpan. Silakan coba lagi.")
      );
    }
    const data = await res.json();
    if (revision !== accountRevision()) {
      throw new Error(isEn ? "Active account changed." : "Akun aktif berubah.");
    }
    cachedLocalPlan = data.plan ?? data;
    return data.plan ?? data;
  },

  async getSubstitutions(
    slot: MealSlot,
    currentRecipeId: string,
    preferences?: MealPlanPreferences,
    token?: string | null
  ): Promise<SubstitutionCandidate[]> {
    const revision = accountRevision();
    if (token) {
      try {
        const res = await fetchApi(`${API_BASE_URL}/meal-plans/substitute`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            slot,
            currentRecipeId,
            preferences,
          }),
        });

        if (res.status === 401) {
          await notifyUnauthorizedSession(revision);
          return [];
        }

        if (res.ok) {
          const data = await res.json();
          return data.substitutions || [];
        }
      } catch {
        // Fallback silently to local substitutions
      }
    }

    const current = MOCK_RECIPES.find((r) => r.id === currentRecipeId);
    const currentCals = current?.calories || 0;
    const currentCost = current?.estimatedCostIdr || 0;

    return MOCK_RECIPES.filter(
      (r) =>
        r.id !== currentRecipeId &&
        r.category.toLowerCase() === slot.toLowerCase() &&
        isRecipeEligible(r, {
          allergies: preferences?.allergies || [],
          dietaryRestrictions: preferences?.dietaryRestrictions || [],
        })
    ).map((r) => ({
      recipe: r,
      calorieDiff: r.calories - currentCals,
      costDiffIdr: (r.estimatedCostIdr || 0) - currentCost,
    }));
  },

  async replaceMeal(
    dayIndex: number,
    slot: MealSlot,
    newRecipeId: string,
    currentPlan: MealPlanRecord,
    token?: string | null
  ): Promise<MealPlanRecord> {
    return this.writePlan("replace-meal", { dayIndex, slot, newRecipeId, currentPlan }, token);
  },
};
