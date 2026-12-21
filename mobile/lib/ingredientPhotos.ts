import type { IngredientCategory } from "../data/ingredientsDatabase";

export interface IngredientPhotoEntry {
  asset: "chicken" | "carrot" | "spinach" | "rice" | "tofu" | "oats" | "apple" | "avocado" | "banana" | "broccoli" | "egg" | "salmon" | "tomato";
  sourceName: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  alt: string;
}

// These photographs are bundled locally. Unmatched ingredients use the category icon.
export const INGREDIENT_VERIFIED_PHOTOS: Readonly<Record<string, IngredientPhotoEntry>> = {
  "ing-dada-ayam": {
    asset: "chicken",
    alt: "Dada ayam",
    attribution: "alleksana",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/6107733/",
    license: "Pexels License",
  },
  "ing-wortel": {
    asset: "carrot",
    alt: "Wortel",
    attribution: "Christopher Moon",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/12734292/",
    license: "Pexels License",
  },
  "ing-bayam": {
    asset: "spinach",
    alt: "Bayam",
    attribution: "Jacqueline Howell",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/2325843/",
    license: "Pexels License",
  },
  "ing-nasi-putih": {
    asset: "rice",
    alt: "Nasi putih",
    attribution: "Robert Moutongoh",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/8923092/",
    license: "Pexels License",
  },
  "ing-tahu-putih": {
    asset: "tofu",
    alt: "Tahu putih",
    attribution: "Polina Tankilevitch",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/4518583/",
    license: "Pexels License",
  },
  "ing-rolled-oats": {
    asset: "oats",
    alt: "Rolled oats",
    attribution: "maria cerda",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/10883628/",
    license: "Pexels License",
  },
  "ing-apel": {
    asset: "apple",
    alt: "Apel merah",
    attribution: "mali maeder",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Apple15112024.jpg",
    license: "CC0 1.0",
  },
  "ing-alpukat": {
    asset: "avocado",
    alt: "Alpukat yang dibelah",
    attribution: "Ellie Burgin",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/19653606/",
    license: "Pexels License",
  },
  "ing-pisang": {
    asset: "banana",
    alt: "Pisang matang",
    attribution: "Daniel Dan",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/7543209/",
    license: "Pexels License",
  },
  "ing-brokoli": {
    asset: "broccoli",
    alt: "Brokoli segar",
    attribution: "Bruce Dupree / Alabama Extension",
    sourceName: "Wikimedia Commons",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Broccoli_close_up_(49200262862).jpg",
    license: "CC0 1.0",
  },
  "ing-telur-ayam": {
    asset: "egg",
    alt: "Telur ayam",
    attribution: "Christopher Welsch Leveroni",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/31424889/",
    license: "Pexels License",
  },
  "ing-ikan-salmon": {
    asset: "salmon",
    alt: "Fillet salmon mentah",
    attribution: "Deane Bayas",
    sourceName: "Pexels",
    sourceUrl: "https://www.pexels.com/photo/14062142/",
    license: "Pexels License",
  },
  "ing-tomat": {
    asset: "tomato",
    alt: "Tomat merah",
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
  photo: IngredientPhotoEntry | null
): string {
  if (!photo) return name;
  const alt = photo.alt.trim() || name;
  const parts = [alt];
  if (photo.attribution.trim()) {
    parts.push(`Foto: ${photo.attribution.trim()}`);
  } else if (photo.sourceName.trim()) {
    parts.push(`Sumber: ${photo.sourceName.trim()}`);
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

export function getIngredientFallbackVisual(
  category?: IngredientCategory | null
): IngredientFallbackVisual {
  if (!category) return DEFAULT_FALLBACK;
  return FALLBACK_BY_CATEGORY[category] ?? DEFAULT_FALLBACK;
}
