import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sortRecipes, formatRatingAverage } from "../recipeSort";
import { cookingId, cookingEn } from "../i18n/slices/cooking";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

describe("Recipe ratings, sorting & redesigned cards", () => {
  it("sorts highest_rated (unrated last), popular, and newest deterministically", () => {
    const items = [
      { id: "unrated", ratingAverage: null, ratingCount: 0, commentCount: 0, createdAt: "2026-12-05T00:00:00.000Z" },
      { id: "pop", ratingAverage: 3.8, ratingCount: 12, commentCount: 3, createdAt: "2026-12-01T00:00:00.000Z" },
      { id: "top", ratingAverage: 4.9, ratingCount: 2, commentCount: 1, createdAt: "2026-12-03T00:00:00.000Z" },
      { id: "mid", ratingAverage: 4.5, ratingCount: 4, commentCount: 5, createdAt: "2026-12-02T00:00:00.000Z" },
    ];
    assert.deepEqual(
      sortRecipes(items, "highest_rated").map((r) => r.id),
      ["top", "mid", "pop", "unrated"]
    );
    assert.deepEqual(
      sortRecipes(items, "popular").map((r) => r.id),
      ["pop", "mid", "top", "unrated"]
    );
    assert.deepEqual(
      sortRecipes(items, "newest").map((r) => r.id),
      ["unrated", "top", "mid", "pop"]
    );
    assert.equal(formatRatingAverage(4, "en-US"), "4.0");
  });

  it("keeps bilingual id/en parity and exact unrated label", () => {
    assert.equal(cookingId["recipes.unrated"], "Belum dinilai");
    assert.equal(cookingEn["recipes.unrated"], "Not rated yet");
    for (const key of Object.keys(cookingId) as Array<keyof typeof cookingId>) {
      assert.ok(key in cookingEn, `Missing EN key: ${key}`);
      assert.ok(!cookingId[key].includes("\u2014"), `Em dash in ID key: ${key}`);
      assert.ok(!cookingEn[key].includes("\u2014"), `Em dash in EN key: ${key}`);
    }
  });

  it("wires Catat Makan horizontal compact MealCard (~96x96 photo, no divider, heart & plus)", () => {
    const mealCard = fs.readFileSync(path.join(MOBILE_ROOT, "components/ui/MealCard.tsx"), "utf8");
    assert.ok(mealCard.includes("w-24 h-24"), "MealCard row layout must use 96x96 photo");
    assert.equal(mealCard.includes("border-t border-line"), false, "MealCard must not have internal divider");
    assert.ok(mealCard.includes('t("recipes.unrated")'));
    assert.ok(mealCard.includes("FoodPostPhoto"));
    assert.ok(mealCard.includes("favoriteButton"));
    assert.ok(mealCard.includes("logButton"));
  });

  it("wires Resep large photo RecipeCard (heart overlay top right, real-only VerifiedBadge & author)", () => {
    const recipeCard = fs.readFileSync(path.join(MOBILE_ROOT, "components/ui/RecipeCard.tsx"), "utf8");
    assert.ok(recipeCard.includes("h-[188px]"));
    assert.ok(recipeCard.includes("AnimatedHeart"));
    assert.ok(recipeCard.includes("verified && <VerifiedBadge />"));
    assert.equal(recipeCard.includes("isCustom === false"), false, "Must not fake verified badge for unverified catalog recipes");
    assert.ok(recipeCard.includes("hasAuthor &&"));
    assert.ok(recipeCard.includes("FoodPostPhoto"));
    assert.ok(recipeCard.includes('<Mascot pose="bowl" size={72} />'));
  });

  it("wires Recipe Detail reviews, real-only verified badge, and cross-cache invalidation", () => {
    const detail = fs.readFileSync(path.join(MOBILE_ROOT, "app/(app)/recipe-detail.tsx"), "utf8");
    const reviews = fs.readFileSync(path.join(MOBILE_ROOT, "components/RecipeReviewsSection.tsx"), "utf8");
    const commentsSheet = fs.readFileSync(path.join(MOBILE_ROOT, "components/FoodPostCommentsSheet.tsx"), "utf8");
    const feed = fs.readFileSync(path.join(MOBILE_ROOT, "components/FoodPostFeed.tsx"), "utf8");

    assert.ok(detail.includes("RecipeReviewsSection"));
    assert.ok(detail.includes("recipe.verified ?"));
    assert.equal(detail.includes('t("cooking.detail.badgeVerified")'), false);
    assert.ok(reviews.includes("accountRevision()"));
    assert.ok(reviews.includes("recipesApi.rateRecipe"));
    assert.ok(reviews.includes("recipesApi.addRecipeComment"));
    assert.ok(reviews.includes("comment.canDelete"));
    assert.ok(reviews.includes("authorPhotoUrl"));
    assert.ok(commentsSheet.includes('["recipes"]'));
    assert.ok(feed.includes('["recipes"]'));
  });
});
