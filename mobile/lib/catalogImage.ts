export type MealImageKey = "Breakfast" | "Lunch" | "Dinner" | "Snacks" | "Drinks";

export function resolveMealImageKey(slotOrCategory?: string): MealImageKey {
  if (!slotOrCategory) return "Breakfast";
  const normalized = slotOrCategory.trim().toLowerCase();
  if (normalized.includes("breakfast") || normalized.includes("sarapan")) {
    return "Breakfast";
  }
  if (normalized.includes("lunch") || normalized.includes("siang")) {
    return "Lunch";
  }
  if (normalized.includes("dinner") || normalized.includes("malam")) {
    return "Dinner";
  }
  if (
    normalized.includes("drink") ||
    normalized.includes("minum") ||
    normalized.includes("hidrasi") ||
    normalized.includes("smoothie") ||
    normalized.includes("juice") ||
    normalized.includes("jus")
  ) {
    return "Drinks";
  }
  if (normalized.includes("snack") || normalized.includes("camilan")) {
    return "Snacks";
  }
  return "Lunch";
}
