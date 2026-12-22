import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import { MOCK_RECIPES } from "../../data/mockRecipes";
import { INGREDIENTS_DATABASE } from "../../data/ingredientsDatabase";
import {
  getRecipeMainTimerId,
  getStepDurationMinutes,
  getStepTimerId,
  resolveCookingRecipeAccess,
} from "../cookingTimer";
import {
  buildJournalMealSnapshot,
  createIngredientDraftState,
  evaluateCookingNutrition,
  evaluateCookingSafety,
  replaceIngredientInDraft,
  setDraftServings,
} from "../recipeIngredients";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

describe("Cooking Flow End-to-End Integration & Regression Guards", () => {
  it("1. recipe-detail, profile, MealLogModal, IngredientSwapSheet, and accountLifecycle enforce all static wiring contracts", () => {
    const recipeDetailSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, "app/(app)/recipe-detail.tsx"),
      "utf8"
    );
    const profileSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, "app/(app)/(tabs)/profile.tsx"),
      "utf8"
    );
    const mealLogModalSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, "components/ui/MealLogModal.tsx"),
      "utf8"
    );
    const swapSheetSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, "components/ui/IngredientSwapSheet.tsx"),
      "utf8"
    );
    const lifecycleSrc = fs.readFileSync(
      path.join(MOBILE_ROOT, "lib/accountLifecycle.ts"),
      "utf8"
    );

    // Profile backup & clear-journal rows remain clean without subtitles
    assert.equal(profileSrc.includes('subtitle="Cadangan JSON"'), false);
    assert.equal(profileSrc.includes('subtitle="Hapus seluruh catatan makanan"'), false);

    // Reactive subscription reads instead of stale hasEntitlement selector
    assert.ok(recipeDetailSrc.includes("state.tier"));
    assert.ok(recipeDetailSrc.includes("state.status"));
    assert.ok(recipeDetailSrc.includes("state.currentPeriodEnd"));
    assert.ok(recipeDetailSrc.includes("resolveCookingRecipeAccess("));
    assert.ok(recipeDetailSrc.includes("clearRecipeTimers(recipe.id)"));

    // Never fabricate a default 3-minute step timer
    assert.equal(recipeDetailSrc.includes("step.timerMinutes || 3"), false);
    assert.ok(recipeDetailSrc.includes("getStepDurationMinutes(step)"));

    // Wired timer & editable ingredient swap/nutrition components + journal snapshot props
    assert.ok(recipeDetailSrc.includes("<CookingTimerPanel"));
    assert.ok(recipeDetailSrc.includes("<CookingTimerMiniBar"));
    assert.ok(recipeDetailSrc.includes("<IngredientThumb"));
    assert.ok(recipeDetailSrc.includes("<IngredientSwapSheet"));
    assert.ok(recipeDetailSrc.includes("replaceIngredientInDraft("));
    assert.ok(recipeDetailSrc.includes("addIngredientToDraft("));
    assert.ok(recipeDetailSrc.includes("removeIngredientFromDraft("));
    assert.ok(recipeDetailSrc.includes("buildUpdatedCustomRecipe("));
    assert.ok(recipeDetailSrc.includes("evaluateCookingNutrition("));
    assert.ok(recipeDetailSrc.includes("evaluateCookingSafety("));
    assert.ok(recipeDetailSrc.includes("nutritionNotice={journalSnapshot.nutritionNotice}"));
    assert.ok(recipeDetailSrc.includes("isModifiedRecipe={journalSnapshot.isModifiedForJournal}"));
    assert.ok(recipeDetailSrc.includes("fadeDuration={ANDROID_ZERO_FADE}"));

    // Web + native foreground resume listeners present
    const timerEffects = fs.readFileSync(path.join(MOBILE_ROOT, "components/CookingTimerEffects.tsx"), "utf8");
    assert.ok(timerEffects.includes("visibilitychange"));
    assert.ok(timerEffects.includes('window.addEventListener("focus"'));
    assert.ok(timerEffects.includes('AppState.addEventListener("change"'));

    // MealLogModal deduplicates modified recipe snapshots & displays nutritionNotice
    assert.ok(mealLogModalSrc.includes("isModifiedRecipe"));
    assert.ok(mealLogModalSrc.includes("nutritionNotice"));
    assert.ok(mealLogModalSrc.includes("list.filter((item) => item.id !== meal.id)"));

    // IngredientSwapSheet avoids flex-1 collapse inside maxHeight-only ModalSheet
    assert.equal(swapSheetSrc.includes('className="flex-1 min-h-0"'), false);
    assert.ok(swapSheetSrc.includes("flexShrink: 1, minHeight: 0"));
    assert.ok(swapSheetSrc.includes("windowHeight >= 620"));

    // Account switch resets cooking timers synchronously
    assert.ok(lifecycleSrc.includes("useCookingTimerStore"));
    assert.ok(lifecycleSrc.includes("resetForAccountChange()"));
  });

  it("2. Modified legacy custom recipe preserves saved totals initially, then logs exact modified amounts to journal", async () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        values.set(k, v);
      },
      removeItem: (k: string) => {
        values.delete(k);
      },
    };
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = { localStorage: storage };

    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") {
          return { Platform: { OS: "web" }, Alert: { alert: () => {} } };
        }
        if (name === "expo-constants") return { __esModule: true, default: {} };
        return originalLoad.apply(this, [name, ...args]);
      }
    );
    const fetchMock = mock.method(globalThis, "fetch", async () => {
      throw new TypeError("Offline");
    });

    try {
      const { useJournalStore } = await import("../../stores/useJournalStore");
      const { useCookingTimerStore } = await import("../../stores/useCookingTimerStore");
      const { configureJournalSync } = await import("../journalSync");
      configureJournalSync({ baseBackoffMs: 10, maxImmediateRetries: 0 });

      const chicken = INGREDIENTS_DATABASE.find((i) => i.id === "ing-dada-ayam")!;
      const tempe = INGREDIENTS_DATABASE.find((i) => i.id === "ing-tempe")!;
      const rice = INGREDIENTS_DATABASE.find((i) => i.id === "ing-nasi-merah")!;

      // Legacy custom recipe with baked-in kcal string and original saved nutrition
      const legacyCustom = {
        id: "custom-recipe-legacy-1",
        title: "Ayam Nasi Lama",
        category: "Lunch" as const,
        calories: 500,
        prepTimeMinutes: 15,
        difficulty: "Easy" as const,
        description: "Resep lama",
        svgIcon: "Lunch" as const,
        estimatedCostIdr: 20000,
        nutrition: { proteinGrams: 40, carbsGrams: 45, fatGrams: 12, fiberGrams: 4 },
        ingredients: [
          { name: `${chicken.name} (198 kcal · P 37.2g)`, amount: "120 g" },
          { name: `${rice.name} (167 kcal · P 3.9g)`, amount: "150 g" },
        ],
        instructions: [
          { step: 1, text: "Cuci bersih bahan." },
          { step: 2, text: "Masak hingga matang.", timerMinutes: 8 },
        ],
        dietaryTags: ["Resep Saya"],
        allergens: [],
      };

      // Step 1 without timerMinutes must NOT fabricate 3 minutes
      assert.equal(getStepDurationMinutes(legacyCustom.instructions[0]), null);
      assert.equal(getStepDurationMinutes(legacyCustom.instructions[1]), 8);

      // Unmodified load preserves original saved totals (no silent recalculation)
      let draft = createIngredientDraftState(legacyCustom);
      let summary = evaluateCookingNutrition(legacyCustom, draft);
      assert.equal(summary.mode, "saved_recipe");
      assert.equal(summary.perServing.calories, 500);

      // Swap chicken (120g) -> tempe (150g), cook 2 servings
      draft = replaceIngredientInDraft(draft, "row-0", tempe, 150);
      draft = setDraftServings(draft, 2);
      summary = evaluateCookingNutrition(legacyCustom, draft);
      assert.equal(summary.mode, "live_ingredients");
      assert.equal(summary.completeness, "complete");

      // Safety re-check catches newly introduced Soy allergen from tempe
      const safety = evaluateCookingSafety(legacyCustom, draft, {
        allergies: ["Soy"],
        dietaryRestrictions: [],
      });
      assert.equal(safety.allergy.safe, false);

      // Journal snapshot carries exact modified per-serving nutrition & gram amounts
      const snapshot = buildJournalMealSnapshot(legacyCustom, draft, summary);
      assert.equal(snapshot.isModifiedForJournal, true);
      assert.ok(snapshot.meal.title.endsWith("(disesuaikan)"));
      assert.equal(snapshot.meal.calories, summary.perServing.calories);
      assert.deepEqual(
        snapshot.meal.ingredients.map((i) => i.amount),
        ["75 g", "75 g"]
      );

      // Save modified snapshot to journal & verify portion scaling preserves consistency
      const logged = await useJournalStore.getState().addEntry(
        {
          mealId: snapshot.meal.id,
          title: snapshot.meal.title,
          category: "Lunch",
          calories: snapshot.meal.calories,
          baseCalories: snapshot.meal.calories,
          quantity: 1,
          proteinGrams: snapshot.meal.nutrition.proteinGrams,
          carbsGrams: snapshot.meal.nutrition.carbsGrams,
          fatGrams: snapshot.meal.nutrition.fatGrams,
          fiberGrams: snapshot.meal.nutrition.fiberGrams,
          estimatedCostIdr: snapshot.meal.estimatedCostIdr ?? 0,
        },
        "2026-12-21"
      );
      assert.equal(logged.calories, summary.perServing.calories);
      assert.equal(logged.title, "Ayam Nasi Lama (disesuaikan)");

      await useJournalStore.getState().updateEntry(logged.id, { quantity: 1.5 }, "2026-12-21");
      const updated = useJournalStore.getState().getJournal("2026-12-21").entries[0];
      assert.equal(updated.calories, Math.round(summary.perServing.calories * 1.5));

      // Timer store multi-timer + entitlement drop clearing + account switch wipe
      const timerStore = useCookingTimerStore.getState();
      timerStore.resetForAccountChange();
      timerStore.ensureRecipeTimer("wagyu-macro-bowl", 22);
      const mainId = getRecipeMainTimerId("wagyu-macro-bowl");
      timerStore.startOrResumeTimer(mainId, 1_000);
      timerStore.startOrToggleStepTimer("wagyu-macro-bowl", 2, 5, 2_000);
      const step2Id = getStepTimerId("wagyu-macro-bowl", 2);

      assert.equal(useCookingTimerStore.getState().timers[mainId]?.status, "running");
      assert.equal(useCookingTimerStore.getState().timers[step2Id]?.status, "running");

      const lostAccess = resolveCookingRecipeAccess(
        { isPremium: true, isLocked: false },
        { tier: "free", status: "expired", currentPeriodEnd: null }
      );
      assert.equal(lostAccess.canCook, false);
      useCookingTimerStore.getState().clearRecipeTimers("wagyu-macro-bowl");
      assert.equal(useCookingTimerStore.getState().timers[mainId], undefined);
      assert.equal(useCookingTimerStore.getState().timers[step2Id], undefined);
    } finally {
      fetchMock.mock.restore();
      moduleMock.mock.restore();
      (globalThis as any).window = originalWindow;
    }
  });

  it("3. Partial swap on catalog recipe with household/unmatched units emits blunt incomplete warnings", () => {
    const avocadoToast = MOCK_RECIPES.find((r) => r.id === "avocado-toast")!;
    const egg = INGREDIENTS_DATABASE.find((i) => i.id === "ing-telur-ayam")!;

    let draft = createIngredientDraftState(avocadoToast);
    // Replace only one row; remaining rows include household units & "to taste"
    draft = replaceIngredientInDraft(draft, "row-2", egg, 110);

    const summary = evaluateCookingNutrition(avocadoToast, draft);
    assert.equal(summary.mode, "live_ingredients");
    assert.equal(summary.completeness, "partial");
    assert.ok(summary.missingIngredients.length > 0);
    assert.equal(summary.deltaFromOriginalCalories, null);

    const snapshot = buildJournalMealSnapshot(avocadoToast, draft, summary);
    assert.equal(snapshot.isModifiedForJournal, true);
    assert.ok(snapshot.nutritionNotice?.includes("Estimasi belum lengkap"));
  });
});
