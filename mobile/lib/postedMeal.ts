import type { FoodPost } from "@better-life/shared";
import type { FoodItem } from "@/data/mockRecipes";
import type { JournalCategory } from "./schemas";

export function postedMeal(post: FoodPost, category: JournalCategory): FoodItem {
  return {
    id: "post-" + post.id,
    title: post.title,
    calories: post.calories,
    nutrition: post.nutrition,
    category,
    description: post.serving,
    svgIcon: category === "Snack" ? "Snacks" : category,
    prepTimeMinutes: 0,
    difficulty: "Easy",
    ingredients: [],
    instructions: [],
  };
}

export function postedMealId(mealId?: string) {
  return mealId?.startsWith("post-") ? mealId.slice(5) : undefined;
}
