export const nutrientKeys = ["calories", "proteinGrams", "carbsGrams", "fatGrams"] as const;
type Nutrient = (typeof nutrientKeys)[number];
type Nutrition = Record<Nutrient, number>;

export type PhotoItem = Nutrition & { title: string; portion: string };
export type PhotoEstimate = PhotoItem & {
  calorieMin: number;
  calorieMax: number;
  notes: string;
  items?: PhotoItem[];
};

export type DraftItem = Record<Nutrient, string> & {
  title: string;
  portion: string;
  quantity: string;
};

export function draftItem(item: PhotoItem): DraftItem {
  return {
    title: item.title, portion: item.portion, quantity: "1",
    calories: String(item.calories), proteinGrams: String(item.proteinGrams),
    carbsGrams: String(item.carbsGrams), fatGrams: String(item.fatGrams),
  };
}

export function photoItems(meal: PhotoEstimate): DraftItem[] {
  return (meal.items?.length ? meal.items : [meal]).map(draftItem);
}

function decimal(input: string) {
  const value = input.trim().replace(",", ".");
  return /^\d+(?:\.\d*)?$/.test(value) ? Number(value) : NaN;
}

// The journal stores one entry for the whole plate. Keep serving values separate
// from totals so that future journal quantity edits never multiply them twice.
export function summarizePhoto(items: DraftItem[], servings: string) {
  const quantity = decimal(servings);
  if (!(quantity > 0 && quantity <= 20) || !items.length) return null;
  const totals: Nutrition = { calories: 0, proteinGrams: 0, carbsGrams: 0, fatGrams: 0 };
  for (const item of items) {
    const factor = decimal(item.quantity);
    if (!item.title.trim() || !(factor > 0 && factor <= 20)) return null;
    for (const key of nutrientKeys) {
      const amount = decimal(item[key]);
      if (!(amount >= 0 && amount <= 10000) || (key === "calories" && !amount)) return null;
      totals[key] += amount * factor;
    }
  }
  const grams = (n: number) => Math.round(n * quantity * 10) / 10;
  const calories = Math.round(totals.calories * quantity);
  if (calories < 1 || totals.calories > 10000) return null;
  return {
    baseCalories: totals.calories, quantity, calories,
    proteinGrams: grams(totals.proteinGrams),
    carbsGrams: grams(totals.carbsGrams),
    fatGrams: grams(totals.fatGrams),
  };
}
