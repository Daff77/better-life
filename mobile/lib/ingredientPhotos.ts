import type { IngredientCategory } from "../data/ingredientsDatabase";
import type { AppLanguage } from "./i18n";

export interface IngredientPhotoEntry {
  asset: "chicken" | "carrot" | "spinach" | "rice" | "tofu" | "oats" | "apple" | "avocado" | "banana" | "broccoli" | "egg" | "salmon" | "tomato";
  sourceName: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  alt: string;
  altEn?: string;
}

// These photographs are bundled locally. Unmatched ingredients use the category icon.
export const INGREDIENT_VERIFIED_PHOTOS: Readonly<Record<string, IngredientPhotoEntry>> = {
  "ing-dada-ayam": {
    asset: "chicken",
    alt: "Dada ayam",
    altEn: "Chicken breast",
    attribution: "alleksana",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/6107733/",
    license: "Pexels License",
  },
  "ing-wortel": {
    asset: "carrot",
    alt: "Wortel",
    altEn: "Carrot",
    attribution: "Christopher Moon",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/12734292/",
    license: "Pexels License",
  },
  "ing-bayam": {
    asset: "spinach",
    alt: "Bayam",
    altEn: "Spinach",
    attribution: "Jacqueline Howell",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/2325843/",
    license: "Pexels License",
  },
  "ing-nasi-putih": {
    asset: "rice",
    alt: "Nasi putih",
    altEn: "White rice",
    attribution: "Robert Moutongoh",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/8923092/",
    license: "Pexels License",
  },
  "ing-tahu-putih": {
    asset: "tofu",
    alt: "Tahu putih",
    altEn: "White tofu",
    attribution: "Polina Tankilevitch",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/4518583/",
    license: "Pexels License",
  },
  "ing-rolled-oats": {
    asset: "oats",
    alt: "Rolled oats",
    altEn: "Rolled oats",
    attribution: "maria cerda",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/10883628/",
    license: "Pexels License",
  },
  "ing-apel": {
    asset: "apple",
    alt: "Apel merah",
    altEn: "Red apple",
    attribution: "mali maeder",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Apple15112024.jpg",
    license: "CC0 1.0",
  },
  "ing-alpukat": {
    asset: "avocado",
    alt: "Alpukat yang dibelah",
    altEn: "Halved avocado",
    attribution: "Ellie Burgin",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/19653606/",
    license: "Pexels License",
  },
  "ing-pisang": {
    asset: "banana",
    alt: "Pisang matang",
    altEn: "Ripe banana",
    attribution: "Daniel Dan",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/7543209/",
    license: "Pexels License",
  },
  "ing-brokoli": {
    asset: "broccoli",
    alt: "Brokoli segar",
    altEn: "Fresh broccoli",
    attribution: "Bruce Dupree / Alabama Extension",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Broccoli_close_up_(49200262862).jpg",
    license: "CC0 1.0",
  },
  "ing-telur-ayam": {
    asset: "egg",
    alt: "Telur ayam",
    altEn: "Chicken egg",
    attribution: "Christopher Welsch Leveroni",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/31424889/",
    license: "Pexels License",
  },
  "ing-ikan-salmon": {
    asset: "salmon",
    alt: "Fillet salmon mentah",
    altEn: "Raw salmon fillet",
    attribution: "Deane Bayas",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/14062142/",
    license: "Pexels License",
  },
  "ing-tomat": {
    asset: "tomato",
    alt: "Tomat merah",
    altEn: "Red tomato",
    attribution: "Bruce Dupree / Alabama Extension",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Red_Tomatoes_at_a_Farmers_Market.jpg",
    license: "CC0 1.0",
  },
};

export function getIngredientPhoto(catalogId?: string | null): IngredientPhotoEntry | null {
  if (!catalogId || !Object.hasOwn(INGREDIENT_VERIFIED_PHOTOS, catalogId)) return null;
  return INGREDIENT_VERIFIED_PHOTOS[catalogId];
}

export function formatIngredientPhotoLabel(
  name: string,
  photo: IngredientPhotoEntry | null,
  lang: AppLanguage = "id"
): string {
  if (!photo) return name;
  const isEn = lang === "en";
  const alt = (isEn ? photo.altEn?.trim() : undefined) || photo.alt.trim() || name;
  const parts = [alt];
  if (photo.attribution.trim()) {
    parts.push(`${isEn ? "Photo" : "Foto"}: ${photo.attribution.trim()}`);
  } else if (photo.sourceName.trim()) {
    parts.push(`${isEn ? "Source" : "Sumber"}: ${photo.sourceName.trim()}`);
  }
  return parts.join(". ");
}

export type IngredientFallbackIcon =
  | "protein"
  | "leaf"
  | "apple"
  | "droplet"
  | "utensils"
  | "sparkle";

export interface IngredientFallbackVisual {
  icon: IngredientFallbackIcon;
  bg: string;
  fg: string;
  label: string;
}

const FALLBACK_BY_CATEGORY: Record<
  IngredientCategory,
  IngredientFallbackVisual
> = {
  "Protein Hewani": {
    icon: "protein",
    bg: "#f6e0db",
    fg: "#992b18",
    label: "Protein hewani",
  },
  "Protein Nabati": {
    icon: "leaf",
    bg: "#e0ede6",
    fg: "#0a6544",
    label: "Protein nabati",
  },
  Karbohidrat: {
    icon: "utensils",
    bg: "#fbebd0",
    fg: "#7a4a00",
    label: "Karbohidrat",
  },
  Sayuran: {
    icon: "leaf",
    bg: "#d9f2e6",
    fg: "#0b6b47",
    label: "Sayuran",
  },
  Buah: {
    icon: "apple",
    bg: "#f6e4dc",
    fg: "#8e3a1c",
    label: "Buah",
  },
  "Susu & Telur": {
    icon: "droplet",
    bg: "#e0e8f3",
    fg: "#285c9c",
    label: "Susu dan telur",
  },
  "Lemak & Bumbu": {
    icon: "sparkle",
    bg: "#f2ece1",
    fg: "#6b4b12",
    label: "Lemak dan bumbu",
  },
  Minuman: {
    icon: "droplet",
    bg: "#deedf0",
    fg: "#1f5a67",
    label: "Minuman",
  },
};

const DEFAULT_FALLBACK: IngredientFallbackVisual = {
  icon: "utensils",
  bg: "#dfe6e1",
  fg: "#354e42",
  label: "Bahan makanan",
};

const FALLBACK_LABELS_EN: Record<IngredientCategory, string> = {
  "Protein Hewani": "Animal protein",
  "Protein Nabati": "Plant protein",
  Karbohidrat: "Carbohydrate",
  Sayuran: "Vegetables",
  Buah: "Fruit",
  "Susu & Telur": "Dairy and eggs",
  "Lemak & Bumbu": "Fats and seasonings",
  Minuman: "Beverages",
};

export function getIngredientFallbackVisual(
  category?: IngredientCategory | null,
  lang: AppLanguage = "id"
): IngredientFallbackVisual {
  const base = category ? FALLBACK_BY_CATEGORY[category] ?? DEFAULT_FALLBACK : DEFAULT_FALLBACK;
  if (lang !== "en") return base;
  return {
    ...base,
    label: (category ? FALLBACK_LABELS_EN[category] : undefined) ?? "Food ingredient",
  };
}
