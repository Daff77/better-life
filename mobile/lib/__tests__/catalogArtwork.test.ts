import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isCatalogRecipeId,
  isUserUploadedImageUri,
  resolveMealImageKey,
  resolveRecipeDisplayImageUrl,
} from "../catalogImage";
import { MOCK_RECIPES } from "../../data/mockRecipes";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

test("resolveMealImageKey maps EN/ID meal slots, drinks, and smoothies to dashboard-meals keys", () => {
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

test("isCatalogRecipeId recognizes all built-in mock recipes and excludes custom/community IDs", () => {
  assert.equal(MOCK_RECIPES.length, 19);
  for (const recipe of MOCK_RECIPES) {
    assert.equal(isCatalogRecipeId(recipe.id), true, `Expected ${recipe.id} to be catalog`);
  }
  assert.equal(isCatalogRecipeId("custom-recipe-1700000000000"), false);
  assert.equal(isCatalogRecipeId("post-abc123"), false);
  assert.equal(isCatalogRecipeId(null), false);
});

test("isUserUploadedImageUri preserves local device uploads and data image URIs", () => {
  assert.equal(isUserUploadedImageUri("file:///data/user/0/app/cache/meal.jpg"), true);
  assert.equal(isUserUploadedImageUri("content://media/external/images/media/42"), true);
  assert.equal(isUserUploadedImageUri("ph://ABCDEF-1234/L0/001"), true);
  assert.equal(isUserUploadedImageUri("data:image/jpeg;base64,/9j/4AAQSkZJRg=="), true);
  assert.equal(isUserUploadedImageUri("https://images.unsplash.com/photo-123"), false);
  assert.equal(isUserUploadedImageUri("https://cdn.example.com/user.jpg"), false);
});

test("resolveRecipeDisplayImageUrl uses local artwork for catalog recipes while preserving user/community photos", () => {
  const catalogUrl = "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=800&q=80";

  // Catalog recipes drop their remote cover URL so UI falls back to dashboard-meals artwork.
  for (const recipe of MOCK_RECIPES) {
    assert.equal(
      resolveRecipeDisplayImageUrl({ id: recipe.id, imageUrl: recipe.imageUrl }),
      undefined,
      `Catalog recipe ${recipe.id} must resolve to local artwork`
    );
  }

  // Server catalog recipes not present in MOCK_RECIPES also use local artwork when isCustom is false.
  assert.equal(
    resolveRecipeDisplayImageUrl({
      id: "server-only-catalog-recipe",
      imageUrl: catalogUrl,
      isCustom: false,
    }),
    undefined
  );

  // Empty / whitespace imageUrl resolves to undefined.
  assert.equal(resolveRecipeDisplayImageUrl({ id: "custom-recipe-1", imageUrl: "   " }), undefined);

  // Personal recipes (isCustom or custom-recipe-* ID) keep their photo URL.
  assert.equal(
    resolveRecipeDisplayImageUrl({ id: "custom-recipe-1", imageUrl: "https://cdn.example.com/my-dish.jpg" }),
    "https://cdn.example.com/my-dish.jpg"
  );
  assert.equal(
    resolveRecipeDisplayImageUrl({ id: "grilled-salmon", imageUrl: catalogUrl, isCustom: true }),
    catalogUrl
  );

  // Community post entries keep their imageUrl.
  assert.equal(
    resolveRecipeDisplayImageUrl({ id: "post-xyz", imageUrl: "https://cdn.example.com/community.jpg" }),
    "https://cdn.example.com/community.jpg"
  );

  // Direct user upload URIs are always preserved even if paired with a catalog meal ID.
  const dataUri = "data:image/png;base64,iVBORw0KGgo=";
  assert.equal(
    resolveRecipeDisplayImageUrl({ id: "grilled-salmon", imageUrl: dataUri }),
    dataUri
  );
  const localUri = "file:///storage/emulated/0/DCIM/meal.jpg";
  assert.equal(
    resolveRecipeDisplayImageUrl({ id: "chicken-bowl", imageUrl: localUri }),
    localUri
  );

  // Non-catalog URLs (e.g. external favorites) are preserved.
  assert.equal(
    resolveRecipeDisplayImageUrl({ id: "ext-fav-1", imageUrl: "https://cdn.example.com/salad.jpg" }),
    "https://cdn.example.com/salad.jpg"
  );
});

test("Assets.tsx uses dashboard-meals as the single source of truth and all five files exist", () => {
  const assetsSource = fs.readFileSync(path.join(MOBILE_ROOT, "constants/Assets.tsx"), "utf8");
  const expectedFiles = [
    "breakfast.png",
    "lunch.png",
    "dinner.png",
    "snacks.png",
    "drinks.jpg",
  ];

  for (const file of expectedFiles) {
    assert.ok(
      assetsSource.includes(`../assets/images/dashboard-meals/${file}`),
      `Assets.tsx must require dashboard-meals/${file}`
    );
    assert.ok(
      fs.existsSync(path.join(MOBILE_ROOT, "assets/images/dashboard-meals", file)),
      `dashboard-meals/${file} must exist on disk`
    );
  }

  assert.equal(assetsSource.includes("assets/images/meal-photos/"), false);
  assert.equal(assetsSource.includes("assets/images/meals/"), false);
});

test("RecipeCard, recipe-detail, recipes, meals, index, MealLogModal, and meal-planner wire local catalog artwork", () => {
  const files = [
    "components/ui/RecipeCard.tsx",
    "app/(app)/recipe-detail.tsx",
    "app/(app)/(tabs)/recipes.tsx",
    "app/(app)/(tabs)/meals.tsx",
    "app/(app)/(tabs)/index.tsx",
    "components/ui/MealLogModal.tsx",
    "app/(app)/meal-planner.tsx",
  ];

  for (const rel of files) {
    const content = fs.readFileSync(path.join(MOBILE_ROOT, rel), "utf8");
    assert.ok(
      content.includes("resolveRecipeDisplayImageUrl") || content.includes("getMealIllustration"),
      `${rel} must use local catalog artwork resolution`
    );
  }

  const recipeCardSource = fs.readFileSync(
    path.join(MOBILE_ROOT, "components/ui/RecipeCard.tsx"),
    "utf8"
  );
  assert.equal(recipeCardSource.includes("<Mascot"), false);
});
