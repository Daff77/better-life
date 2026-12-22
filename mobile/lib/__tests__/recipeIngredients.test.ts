import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkRecipeDietaryRestrictions } from "@better-life/shared";
import {
  INGREDIENT_CATEGORIES,
  INGREDIENTS_DATABASE,
  calculateRecipeTotalNutrition,
  type IngredientItem,
} from "../../data/ingredientsDatabase";
import { MOCK_RECIPES, type FoodItem } from "../../data/mockRecipes";
import {
  INGREDIENT_VERIFIED_PHOTOS,
  getIngredientFallbackVisual,
  getIngredientPhoto,
} from "../ingredientPhotos";
import {
  INGREDIENT_EXACT_ALIASES,
  addIngredientToDraft,
  buildJournalMealSnapshot,
  buildUpdatedCustomRecipe,
  createIngredientDraftState,
  evaluateCookingNutrition,
  evaluateCookingSafety,
  matchIngredientToCatalog,
  parseIngredientAmount,
  parseLegacyIngredientName,
  removeIngredientFromDraft,
  replaceIngredientInDraft,
  resetIngredientDraft,
  setDraftServings,
  updateIngredientGramsInDraft,
  type RecipeInput,
} from "../recipeIngredients";

function requireCatalogItem(id: string): IngredientItem {
  const item = INGREDIENTS_DATABASE.find((entry) => entry.id === id);
  assert.ok(item, `Expected catalog item "${id}" to exist`);
  return item;
}

describe("recipeIngredients & ingredientPhotos", () => {
  it("rounds a new private recipe after summing its ingredients and has no minimum cost", () => {
    const ingredient: IngredientItem = {
      ...requireCatalogItem("ing-dada-ayam"),
      per100g: { calories: 20, proteinGrams: 2.4, carbsGrams: 0, fatGrams: 0, fiberGrams: 0 },
      estimatedCostPer100g: 3000,
    };
    const list = Array.from({ length: 4 }, () => ({ ingredient, grams: 2 }));
    const total = calculateRecipeTotalNutrition(list, 1);
    assert.equal(total.calories, 2);
    assert.equal(total.proteinGrams, 0.2);
    assert.equal(total.estimatedCostIdr, 240);
  });

  it("does not infer a diet claim from a single ingredient or override declared allergens", () => {
    const bread = requireCatalogItem("ing-roti-sourdough");
    const rice = requireCatalogItem("ing-nasi-merah");
    const mixed = calculateRecipeTotalNutrition([
      { ingredient: bread, grams: 30 },
      { ingredient: rice, grams: 100 },
    ]);
    assert.ok(!mixed.dietaryTags.includes("Gluten-Free"));
    const conflictingRecipe = {
      id: "mixed-dish",
      title: "Mixed dish",
      category: "Lunch",
      calories: 100,
      ingredients: [{ name: "bread" }, { name: "milk" }],
      dietaryTags: ["Gluten-Free", "Dairy-Free"],
      allergens: ["Wheat/Gluten", "Dairy"],
    };
    assert.equal(checkRecipeDietaryRestrictions(conflictingRecipe, ["Gluten-Free"]).compliant, false);
    assert.equal(checkRecipeDietaryRestrictions(conflictingRecipe, ["Dairy-Free"]).compliant, false);
  });

  it("parseLegacyIngredientName strips old CreateRecipeModal nutrition suffixes without harming valid parentheses", () => {
    const legacy = parseLegacyIngredientName(
      "Dada Ayam Tanpa Kulit (Mentah) (198 kcal · P 37.2g)"
    );
    assert.deepEqual(legacy, {
      displayName: "Dada Ayam Tanpa Kulit (Mentah)",
      embeddedSummary: "198 kcal · P 37.2g",
      wasLegacyAnnotated: true,
    });

    const yogurt = parseLegacyIngredientName(
      "Greek Yogurt Plain (Low-Fat) (110 kcal · P 15g)"
    );
    assert.deepEqual(yogurt, {
      displayName: "Greek Yogurt Plain (Low-Fat)",
      embeddedSummary: "110 kcal · P 15g",
      wasLegacyAnnotated: true,
    });

    const clean = parseLegacyIngredientName(
      "Minyak Zaitun (Extra Virgin Olive Oil)"
    );
    assert.deepEqual(clean, {
      displayName: "Minyak Zaitun (Extra Virgin Olive Oil)",
      embeddedSummary: null,
      wasLegacyAnnotated: false,
    });
  });

  it("parseIngredientAmount parses unambiguous weights/volumes and rejects household or invalid amounts", () => {
    assert.deepEqual(parseIngredientAmount("200 g"), {
      gramsEquivalent: 200,
      displayAmount: "200 g",
      unit: "g",
      rawAmount: "200 g",
      isVolumeEstimated: false,
      unparsedReason: null,
    });

    assert.equal(parseIngredientAmount("120g").gramsEquivalent, 120);
    assert.equal(parseIngredientAmount("150 gram").gramsEquivalent, 150);

    const kg = parseIngredientAmount("1,5 kg");
    assert.equal(kg.gramsEquivalent, 1500);
    assert.equal(kg.unit, "kg");
    assert.equal(kg.isVolumeEstimated, false);

    const mg = parseIngredientAmount("500 mg");
    assert.equal(mg.gramsEquivalent, 0.5);
    assert.equal(mg.unit, "mg");
    assert.equal(mg.isVolumeEstimated, false);

    const ml = parseIngredientAmount("100 ml");
    assert.equal(ml.gramsEquivalent, 100);
    assert.equal(ml.unit, "ml");
    assert.equal(ml.isVolumeEstimated, true);
    assert.equal(ml.unparsedReason, null);

    const rejected = [
      "1 cup",
      "2 slices",
      "1 medium",
      "2 large",
      "1 tbsp",
      "1 tsp",
      "to taste",
      "pinch",
      "half",
      "8 spears",
      "1 tbsp each",
      "100-150 g",
      "0 g",
      "-5 g",
      "",
    ];
    for (const raw of rejected) {
      const parsed = parseIngredientAmount(raw);
      assert.equal(
        parsed.gramsEquivalent,
        null,
        `Expected "${raw}" to stay unparsed`
      );
      assert.equal(parsed.unit, "unknown");
      assert.ok(
        parsed.unparsedReason && parsed.unparsedReason.length > 0,
        `Expected "${raw}" to carry an unparsedReason`
      );
    }
  });

  it("matchIngredientToCatalog matches only exact IDs, exact names, or audited 1-to-1 aliases", () => {
    const validIds = new Set(INGREDIENTS_DATABASE.map((i) => i.id));
    for (const [alias, id] of Object.entries(INGREDIENT_EXACT_ALIASES)) {
      assert.ok(
        validIds.has(id),
        `Alias "${alias}" references missing catalog ID "${id}"`
      );
    }

    const chicken = matchIngredientToCatalog("Boneless Chicken Breast");
    assert.equal(chicken.matchKind, "alias");
    assert.equal(chicken.catalogItem?.id, "ing-dada-ayam");

    const salmon = matchIngredientToCatalog("Wild Atlantic Salmon Fillet");
    assert.equal(salmon.matchKind, "alias");
    assert.equal(salmon.catalogItem?.id, "ing-ikan-salmon");

    const legacyCustom = matchIngredientToCatalog(
      "Dada Ayam Tanpa Kulit (Mentah) (198 kcal · P 37.2g)"
    );
    assert.equal(legacyCustom.matchKind, "exact");
    assert.equal(legacyCustom.catalogItem?.id, "ing-dada-ayam");
    assert.equal(legacyCustom.parsedName.wasLegacyAnnotated, true);

    const mustNotMatch = [
      "Zyxq",
      "Lemon Tahini Dressing",
      "Cherry Tomatoes & Cucumber",
      "Organic Lion's Mane Extract Powder",
      "Fresh Strawberries & Blueberries",
      "Steamed Brown Lentils",
      "Baby Bok Choy",
    ];
    for (const raw of mustNotMatch) {
      const res = matchIngredientToCatalog(raw);
      assert.equal(
        res.catalogItem,
        null,
        `Expected "${raw}" not to guess a catalog match`
      );
      assert.equal(res.matchKind, "none");
    }
  });

  it("never silently recalculates unmodified legacy, catalog, or premium recipes on load", () => {
    for (const recipe of MOCK_RECIPES) {
      const draft = createIngredientDraftState(recipe);
      assert.equal(draft.hasModifications, false);
      const summary = evaluateCookingNutrition(recipe, draft);
      assert.equal(summary.mode, "saved_recipe");
      assert.equal(summary.completeness, "saved");
      assert.equal(summary.perServing.calories, recipe.calories);
      assert.equal(
        summary.perServing.proteinGrams,
        recipe.nutrition.proteinGrams
      );
      assert.equal(
        summary.perServing.estimatedCostIdr,
        recipe.estimatedCostIdr ?? null
      );
      assert.equal(summary.deltaFromOriginalCalories, null);

      const snapshot = buildJournalMealSnapshot(recipe, draft, summary);
      assert.equal(snapshot.isModifiedForJournal, false);
      assert.equal(snapshot.nutritionNotice, null);
      assert.equal(snapshot.meal, recipe);
    }

    const legacyRecipe: FoodItem = {
      id: "custom-legacy-1",
      title: "Mangkuk Ayam Lama",
      category: "Lunch",
      calories: 500,
      prepTimeMinutes: 15,
      difficulty: "Easy",
      description: "Resep lama dengan label kalori di nama bahan.",
      svgIcon: "Lunch",
      estimatedCostIdr: 18500,
      nutrition: {
        proteinGrams: 40,
        carbsGrams: 45,
        fatGrams: 12,
        fiberGrams: 6,
      },
      ingredients: [
        {
          name: "Dada Ayam Tanpa Kulit (Mentah) (198 kcal · P 37.2g)",
          amount: "120 g",
        },
      ],
      instructions: [],
    };
    const draft = createIngredientDraftState(legacyRecipe);
    const summary = evaluateCookingNutrition(legacyRecipe, draft);
    assert.equal(summary.mode, "saved_recipe");
    assert.equal(summary.completeness, "saved");
    assert.equal(summary.perServing.calories, 500);
    assert.equal(draft.items[0].name, "Dada Ayam Tanpa Kulit (Mentah)");
    assert.equal(draft.items[0].isLegacyAnnotated, true);
    assert.ok(summary.bannerText?.includes("resep lama"));
  });

  it("scales unmodified recipes honestly when servings change", () => {
    const recipe = MOCK_RECIPES.find((r) => r.id === "chicken-bowl")!;
    const draft = setDraftServings(createIngredientDraftState(recipe), 2);
    assert.equal(draft.hasModifications, true);
    const summary = evaluateCookingNutrition(recipe, draft);
    assert.equal(summary.mode, "saved_recipe");
    assert.equal(summary.completeness, "saved");
    assert.equal(summary.perServing.calories, recipe.calories);
    assert.equal(summary.totalMenu.calories, recipe.calories * 2);
    assert.ok(summary.bannerText?.includes("nilai bawaan resep"));
  });

  it("accumulates exact float values across multiple ingredients and servings with no fake Rp 5.000 floor", () => {
    const spinach = requireCatalogItem("ing-bayam"); // 23 kcal, 1500/100g
    const egg = requireCatalogItem("ing-telur-ayam"); // 155 kcal, 3200/100g
    const rice = requireCatalogItem("ing-nasi-putih"); // 130 kcal, 1500/100g

    const baseRecipe: FoodItem = {
      id: "custom-float-test",
      title: "Telur Bayam Nasi",
      category: "Lunch",
      calories: 300,
      prepTimeMinutes: 10,
      difficulty: "Easy",
      description: "Uji presisi float.",
      svgIcon: "Lunch",
      estimatedCostIdr: 8000,
      nutrition: {
        proteinGrams: 12,
        carbsGrams: 30,
        fatGrams: 8,
        fiberGrams: 2,
      },
      ingredients: [
        { name: spinach.name, amount: "80 g" },
        { name: egg.name, amount: "55 g" },
        { name: rice.name, amount: "100 g" },
      ],
      instructions: [],
    };

    let draft = createIngredientDraftState(baseRecipe);
    draft = updateIngredientGramsInDraft(draft, "row-0", 80);
    draft = setDraftServings(draft, 2);

    // Raw sums:
    // spinach 80g: kcal 18.4, P 2.32, C 2.88, F 0.32, Fib 1.76, cost 1200
    // egg 55g:     kcal 85.25, P 6.93, C 0.605, F 5.83, Fib 0, cost 1760
    // rice 100g:   kcal 130, P 2.7, C 28.2, F 0.3, Fib 0.4, cost 1500
    // total raw:   kcal 233.65, P 11.95, C 31.685, F 6.45, Fib 2.16, cost 4460
    const summary = evaluateCookingNutrition(baseRecipe, draft);
    assert.equal(summary.mode, "live_ingredients");
    assert.equal(summary.completeness, "complete");
    assert.equal(summary.totalMenu.calories, 234);
    assert.equal(summary.totalMenu.proteinGrams, 12);
    assert.equal(summary.totalMenu.carbsGrams, 31.7);
    assert.equal(summary.totalMenu.fatGrams, 6.5);
    assert.equal(summary.totalMenu.fiberGrams, 2.2);
    assert.equal(summary.totalMenu.estimatedCostIdr, 4500);

    // Per serving (2 servings): kcal 116.825 -> 117, cost 2230 -> 2000 (NO Rp 5.000 floor!)
    assert.equal(summary.perServing.calories, 117);
    assert.equal(summary.perServing.proteinGrams, 6);
    assert.equal(summary.perServing.carbsGrams, 15.8);
    assert.equal(summary.perServing.fatGrams, 3.2);
    assert.equal(summary.perServing.fiberGrams, 1.1);
    assert.equal(summary.perServing.estimatedCostIdr, 2000);
    assert.equal(summary.deltaFromOriginalCalories, 117 - 300);

    // Confirm buildJournalMealSnapshot uses perServing & clean per-serving gram amounts
    const snapshot = buildJournalMealSnapshot(baseRecipe, draft, summary);
    assert.equal(snapshot.isModifiedForJournal, true);
    assert.equal(snapshot.meal.title, "Telur Bayam Nasi (disesuaikan)");
    assert.equal(snapshot.meal.calories, 117);
    assert.equal(snapshot.meal.estimatedCostIdr, 2000);
    assert.deepEqual(snapshot.meal.ingredients, [
      { name: spinach.name, amount: "40 g" },
      { name: egg.name, amount: "28 g" },
      { name: rice.name, amount: "50 g" },
    ]);

    // Confirm buildUpdatedCustomRecipe stores clean names (no embedded kcal string)
    const updated = buildUpdatedCustomRecipe(baseRecipe, draft, summary);
    assert.ok(updated);
    assert.equal(updated.calories, 117);
    assert.equal(updated.estimatedCostIdr, 2000);
    for (const ing of updated.ingredients) {
      assert.ok(!ing.name.includes("kcal"), "Must not bake kcal into saved ingredient name");
    }

    const reset = resetIngredientDraft(baseRecipe);
    assert.equal(reset.hasModifications, false);
    assert.equal(reset.servings, 1);
  });

  it("reports partial completeness honestly when some ingredients are unmatched or unparsed", () => {
    const chickenBowl = MOCK_RECIPES.find((r) => r.id === "chicken-bowl")!;
    const turkeySub = requireCatalogItem("ing-paha-ayam");

    let draft = createIngredientDraftState(chickenBowl);
    draft = replaceIngredientInDraft(draft, "row-0", turkeySub, 180);

    const summary = evaluateCookingNutrition(chickenBowl, draft);
    assert.equal(summary.mode, "live_ingredients");
    assert.equal(summary.completeness, "partial");
    assert.equal(summary.matchedCount, 1);
    assert.equal(summary.totalCount, 4);
    assert.equal(summary.missingIngredients.length, 3);
    assert.equal(summary.deltaFromOriginalCalories, null);
    assert.ok(summary.bannerText?.includes("1 dari 4"));

    const snapshot = buildJournalMealSnapshot(chickenBowl, draft, summary);
    assert.equal(snapshot.isModifiedForJournal, true);
    assert.ok(snapshot.meal.title.endsWith("(subtotal bahan)"));
    assert.ok(
      snapshot.nutritionNotice?.includes("Estimasi belum lengkap: 1 dari 4")
    );

    const updated = buildUpdatedCustomRecipe(chickenBowl, draft, summary);
    assert.equal(updated, null);
  });

  it("preserves original recipe calories instead of saving 0 kcal when completeness is unavailable", () => {
    const recipe: FoodItem = {
      id: "unmatched-recipe",
      title: "Sup Jamur Spesial",
      category: "Dinner",
      calories: 320,
      prepTimeMinutes: 20,
      difficulty: "Easy",
      description: "Resep uji tanpa bahan katalog.",
      svgIcon: "Dinner",
      estimatedCostIdr: 20000,
      nutrition: {
        proteinGrams: 10,
        carbsGrams: 28,
        fatGrams: 18,
        fiberGrams: 5,
      },
      ingredients: [
        { name: "Dada Ayam Tanpa Kulit (Mentah)", amount: "100 g" },
        { name: "Organic Lion's Mane Extract Powder", amount: "500 mg" },
      ],
      instructions: [],
    };

    let draft = createIngredientDraftState(recipe);
    draft = removeIngredientFromDraft(draft, "row-0");

    const summary = evaluateCookingNutrition(recipe, draft);
    assert.equal(summary.mode, "live_ingredients");
    assert.equal(summary.completeness, "unavailable");
    assert.equal(summary.matchedCount, 0);
    assert.equal(summary.deltaFromOriginalCalories, null);

    const snapshot = buildJournalMealSnapshot(recipe, draft, summary);
    assert.equal(snapshot.isModifiedForJournal, true);
    assert.equal(snapshot.meal.calories, 320);
    assert.ok(snapshot.meal.title.endsWith("(nilai awal)"));
    assert.equal(snapshot.meal.nutrition.proteinGrams, 10);
    assert.ok(snapshot.nutritionNotice?.includes("angka awal resep"));

    const updated = buildUpdatedCustomRecipe(recipe, draft, summary);
    assert.equal(updated, null);
  });

  it("re-runs allergy and dietary restriction checks immediately after ingredient swaps", () => {
    const smoothie = MOCK_RECIPES.find((r) => r.id === "smoothie-bowl")!;
    const soyMilk = requireCatalogItem("ing-susu-kedelai");
    let smoothieDraft = createIngredientDraftState(smoothie);
    smoothieDraft = replaceIngredientInDraft(
      smoothieDraft,
      "row-2",
      soyMilk,
      150
    );

    const soySafety = evaluateCookingSafety(smoothie, smoothieDraft, {
      allergies: ["Soy"],
    });
    assert.equal(soySafety.allergy.safe, false);
    assert.equal(soySafety.allergy.violatedAllergen, "Soy");

    const tempehBowl = MOCK_RECIPES.find((r) => r.id === "tempeh-tofu-bowl")!;
    const chicken = requireCatalogItem("ing-dada-ayam");
    let tempehDraft = createIngredientDraftState(tempehBowl);
    tempehDraft = replaceIngredientInDraft(
      tempehDraft,
      "row-0",
      chicken,
      120
    );

    const veganSafety = evaluateCookingSafety(tempehBowl, tempehDraft, {
      dietaryRestrictions: ["Vegan"],
    });
    assert.equal(veganSafety.dietary.compliant, false);
    assert.equal(veganSafety.dietary.violatedRestriction, "Vegan");

    const vegetarianSafety = evaluateCookingSafety(tempehBowl, tempehDraft, {
      dietaryRestrictions: ["Vegetarian"],
    });
    assert.equal(vegetarianSafety.dietary.compliant, false);
    assert.equal(vegetarianSafety.dietary.violatedRestriction, "Vegetarian");

    const sourdough = requireCatalogItem("ing-roti-sourdough");
    const glutenDraft = addIngredientToDraft(
      createIngredientDraftState(tempehBowl),
      sourdough,
      80
    );
    const glutenSafety = evaluateCookingSafety(tempehBowl, glutenDraft, {
      dietaryRestrictions: ["Gluten-Free"],
    });
    assert.equal(glutenSafety.dietary.compliant, false);
    assert.equal(glutenSafety.dietary.violatedRestriction, "Gluten-Free");
  });

  it("notes estimated volume conversion (1 ml ≈ 1 g) for liquid ingredients", () => {
    const recipe: RecipeInput = {
      id: "drink-test",
      title: "Minuman Almond",
      category: "Drink",
      calories: 50,
      nutrition: { proteinGrams: 1, carbsGrams: 2, fatGrams: 3, fiberGrams: 0 },
      ingredients: [
        { name: "Unsweetened Almond Milk", amount: "200 ml" },
        { name: "Bubuk Matcha Jepang Murni", amount: "2 g" },
      ],
    };

    const draft = addIngredientToDraft(
      createIngredientDraftState(recipe),
      requireCatalogItem("ing-madu-murni"),
      10
    );
    const summary = evaluateCookingNutrition(recipe, draft);
    assert.equal(summary.completeness, "complete");
    assert.equal(summary.volumeEstimatedCount, 1);
    assert.ok(summary.bannerText?.includes("1 ml ≈ 1 g"));
  });

  it("enforces strict real-photo policy and covers fallback visuals for every category", () => {
    const entries = Object.entries(INGREDIENT_VERIFIED_PHOTOS);
    assert.ok(entries.length > 0);

    for (const [id, entry] of entries) {
      assert.ok(INGREDIENTS_DATABASE.some(ingredient => ingredient.id === id));
      assert.match(entry.sourceUrl, /^https:\/\//);
      assert.ok(entry.sourceName.trim().length > 0);
      assert.ok(entry.license.trim().length > 0);
      assert.ok(entry.alt.trim().length > 0);
    }

    assert.equal(getIngredientPhoto("ing-dada-ayam")?.asset, "chicken");
    assert.equal(getIngredientPhoto("unknown"), null);
    assert.equal(getIngredientPhoto(null), null);

    for (const category of INGREDIENT_CATEGORIES) {
      const visual = getIngredientFallbackVisual(category);
      assert.ok(visual.bg.startsWith("#"));
      assert.ok(visual.fg.startsWith("#"));
      assert.ok(visual.label.trim().length > 0);
      assert.ok(
        ["protein", "leaf", "apple", "droplet", "utensils", "sparkle"].includes(
          visual.icon
        )
      );
    }
  });
});
