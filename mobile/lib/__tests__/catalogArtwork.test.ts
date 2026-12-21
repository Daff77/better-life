import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { resolveMealImageKey } from "../catalogImage";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test("resolveMealImageKey maps EN/ID meal slots, drinks, and smoothies to meal image keys", () => {
  assert.equal(resolveMealImageKey(undefined), "Breakfast");
  assert.equal(resolveMealImageKey(""), "Breakfast");
  assert.equal(resolveMealImageKey("Breakfast"), "Breakfast");
  assert.equal(resolveMealImageKey("Sarapan"), "Breakfast");
  assert.equal(resolveMealImageKey("Lunch"), "Lunch");
  assert.equal(resolveMealImageKey("Makan Siang"), "Lunch");
  assert.equal(resolveMealImageKey("Dinner"), "Dinner");
  assert.equal(resolveMealImageKey("Makan Malam"), "Dinner");
  assert.equal(resolveMealImageKey("Snack"), "Snacks");
  assert.equal(resolveMealImageKey("Snacks"), "Snacks");
  assert.equal(resolveMealImageKey("Camilan"), "Snacks");
  assert.equal(resolveMealImageKey("Drink"), "Drinks");
  assert.equal(resolveMealImageKey("Drinks"), "Drinks");
  assert.equal(resolveMealImageKey("Minuman & Smoothies"), "Drinks");
  assert.equal(resolveMealImageKey("Smoothie Pisang & Berry"), "Drinks");
  assert.equal(resolveMealImageKey("Jus Alpukat"), "Drinks");
  assert.equal(resolveMealImageKey("Hidrasi"), "Drinks");
});

test("Assets.tsx uses meal-photos for fallbacks and reserves dashboard-meals for MealCategoryIllustrations", () => {
  const assetsSource = fs.readFileSync(path.join(MOBILE_ROOT, "constants/Assets.tsx"), "utf8");

  const mealLogMatch = assetsSource.match(/export const MealLogImages = \{[\s\S]*?\} as const;/);
  assert.ok(mealLogMatch, "Assets.tsx must export MealLogImages");
  const expectedPhotos = [
    "breakfast.jpg",
    "lunch.jpg",
    "dinner.jpg",
    "snacks.jpg",
    "drinks.jpg",
  ];
  for (const file of expectedPhotos) {
    assert.ok(
      mealLogMatch[0].includes(`../assets/images/meal-photos/${file}`),
      `MealLogImages must require meal-photos/${file}`
    );
    assert.ok(
      fs.existsSync(path.join(MOBILE_ROOT, "assets/images/meal-photos", file)),
      `meal-photos/${file} must exist on disk`
    );
  }
  assert.equal(mealLogMatch[0].includes("dashboard-meals/"), false);

  const categoryMatch = assetsSource.match(
    /export const MealCategoryIllustrations = \{[\s\S]*?\} as const;/
  );
  assert.ok(categoryMatch, "Assets.tsx must export MealCategoryIllustrations");
  const expectedIllustrations = [
    "breakfast.png",
    "lunch.png",
    "dinner.png",
    "snacks.png",
    "drinks.jpg",
  ];
  for (const file of expectedIllustrations) {
    assert.ok(
      categoryMatch[0].includes(`../assets/images/dashboard-meals/${file}`),
      `MealCategoryIllustrations must require dashboard-meals/${file}`
    );
    assert.ok(
      fs.existsSync(path.join(MOBILE_ROOT, "assets/images/dashboard-meals", file)),
      `dashboard-meals/${file} must exist on disk`
    );
  }

  assert.equal(assetsSource.includes("assets/images/meals/"), false);
});

test("dashboard-meals illustrations are only used in top category navigation on Jurnal, Catat Makan, and Resep", () => {
  const allowedCategoryFiles = new Set([
    path.normalize("app/(app)/(tabs)/index.tsx"),
    path.normalize("app/(app)/(tabs)/meals.tsx"),
    path.normalize("app/(app)/(tabs)/recipes.tsx"),
  ]);

  const files = [
    ...collectSourceFiles(path.join(MOBILE_ROOT, "app")),
    ...collectSourceFiles(path.join(MOBILE_ROOT, "components")),
  ];

  for (const file of files) {
    const rel = path.normalize(path.relative(MOBILE_ROOT, file));
    const source = fs.readFileSync(file, "utf8");
    const usesCategoryArt =
      source.includes("MealCategoryIllustrations") || source.includes("dashboard-meals");

    if (allowedCategoryFiles.has(rel)) {
      assert.equal(
        usesCategoryArt,
        true,
        `${rel} must use MealCategoryIllustrations for top category navigation`
      );
    } else {
      assert.equal(
        usesCategoryArt,
        false,
        `${rel} must not use dashboard-meals illustrations outside top category navigation`
      );
    }

    assert.equal(
      source.includes("resolveRecipeDisplayImageUrl"),
      false,
      `${rel} must not strip catalog recipe photos`
    );
  }
});

test("Recipe catalog card/detail, journal entries, suggestions, modal, and planner preserve real photo URLs", () => {
  const recipeCardSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "components/ui/RecipeCard.tsx"),
    "utf8"
  );
  assert.ok(recipeCardSource.includes('<Mascot pose="bowl" size={72} />'));
  assert.equal(recipeCardSource.includes("getMealIllustration"), false);

  const recipeDetailSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app/(app)/recipe-detail.tsx"),
    "utf8"
  );
  assert.ok(recipeDetailSource.includes('<Mascot pose="bowl" size={92} />'));
  assert.ok(recipeDetailSource.includes("{ uri: recipe.imageUrl }"));
  assert.equal(recipeDetailSource.includes("getMealIllustration"), false);

  const indexSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app/(app)/(tabs)/index.tsx"),
    "utf8"
  );
  assert.ok(indexSource.includes("const photoUrl = (item as any).imageUrl || matchedRecipe?.imageUrl;"));
  assert.ok(indexSource.includes("imageUrl={meal.imageUrl}"));
  assert.ok(indexSource.includes("FoodPostPhoto"));

  const mealsSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app/(app)/(tabs)/meals.tsx"),
    "utf8"
  );
  assert.ok(mealsSource.includes("imageUrl={meal.imageUrl}"));

  const recipesSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app/(app)/(tabs)/recipes.tsx"),
    "utf8"
  );
  assert.ok(recipesSource.includes("imageUrl={recipe.imageUrl}"));

  const plannerSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app/(app)/meal-planner.tsx"),
    "utf8"
  );
  assert.ok(plannerSource.includes("item.recipe.imageUrl"));
  assert.ok(plannerSource.includes("{ uri: item.recipe.imageUrl }"));

  const mealLogModalSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "components/ui/MealLogModal.tsx"),
    "utf8"
  );
  assert.ok(mealLogModalSource.includes("item.imageUrl && !failedUrls[item.imageUrl]"));
  assert.ok(mealLogModalSource.includes("currentMeal.imageUrl && !failedUrls[currentMeal.imageUrl]"));
});

test("opening motion timings remain preserved", () => {
  const launchSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "components/ui/LaunchTransition.tsx"),
    "utf8"
  );
  assert.ok(launchSource.includes("const timelineEnd = 1080;"));
  assert.ok(launchSource.includes("const playbackDurationMs = 1300;"));

  const splashSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "app/index.tsx"),
    "utf8"
  );
  assert.ok(splashSource.includes("withTiming(1, { duration: 380, easing: easeOut })"));
  assert.ok(splashSource.includes("640,"));
  assert.ok(splashSource.includes("withTiming(1, { duration: 340, easing: easeOut })"));
});
