import { getCurrentLanguage, translate, type AppLanguage } from "@/lib/i18n";

/** Localized display labels for meal categories stored in English in data and API. */
export const MEAL_CATEGORY_LABELS: Record<string, string> = {
  Semua: "Semua",
  Breakfast: "Sarapan",
  Lunch: "Makan siang",
  Dinner: "Makan malam",
  Snack: "Camilan",
  Snacks: "Camilan",
  Drink: "Minuman",
  Drinks: "Minuman",
};

export const DIFFICULTY_LABELS: Record<string, string> = {
  Easy: "Mudah",
  Medium: "Sedang",
  Hard: "Sulit",
};

export const mealLabel = (
  category: string,
  lang: AppLanguage = getCurrentLanguage()
): string => {
  const key = category.trim().toLowerCase();
  if (key === "semua" || key === "all") return translate(lang, "meal.all");
  if (key === "breakfast") return translate(lang, "meal.breakfast");
  if (key === "lunch") return translate(lang, "meal.lunch");
  if (key === "dinner") return translate(lang, "meal.dinner");
  if (key === "snack" || key === "snacks") return translate(lang, "meal.snack");
  if (key === "drink" || key === "drinks") return translate(lang, "meal.drink");
  return MEAL_CATEGORY_LABELS[category] ?? category;
};

export const difficultyLabel = (
  difficulty: string,
  lang: AppLanguage = getCurrentLanguage()
): string => {
  const key = difficulty.trim().toLowerCase();
  if (key === "easy") return translate(lang, "difficulty.easy");
  if (key === "medium") return translate(lang, "difficulty.medium");
  if (key === "hard") return translate(lang, "difficulty.hard");
  return DIFFICULTY_LABELS[difficulty] ?? difficulty;
};
