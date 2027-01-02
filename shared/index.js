"use strict";

/**
 * Shared single source of truth for Better Life:
 * 1. Local calendar date utilities (consistent across midnight in UTC+7 / any timezone)
 * 2. Allergy & dietary restriction rules (never relaxed when no safe candidate exists)
 * 3. Transparent menu selection explanations & ingredient verification warnings
 */

function formatLocalDateKey(date) {
  const d = date instanceof Date ? date : date ? new Date(date) : new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function shiftCalendarDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const utcNoon = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const ry = utcNoon.getUTCFullYear();
  const rm = String(utcNoon.getUTCMonth() + 1).padStart(2, "0");
  const rd = String(utcNoon.getUTCDate()).padStart(2, "0");
  return `${String(ry).padStart(4, "0")}-${rm}-${rd}`;
}

const MAX_ANALYTICS_DAYS = 731;

function isSupportedAnalyticsWindow(start, end) {
  return isValidDateKey(start) && isValidDateKey(end) && start <= end &&
    new Date(`${end}T12:00:00Z`).getTime() - new Date(`${start}T12:00:00Z`).getTime() <
      MAX_ANALYTICS_DAYS * 86_400_000;
}

const monthNames = [
  ["january", "januari", "jan"], ["february", "februari", "feb"], ["march", "maret", "mar"],
  ["april", "apr"], ["may", "mei"], ["june", "juni", "jun"], ["july", "juli", "jul"],
  ["august", "agustus", "aug", "agu"], ["september", "sep"], ["october", "oktober", "oct", "okt"],
  ["november", "nov"], ["december", "desember", "dec", "des"],
];

function birthDateKey(birthDate) {
  if (!birthDate || !Number.isInteger(birthDate.year) || !Number.isInteger(birthDate.day)) return null;
  const value = String(birthDate.month).trim().toLowerCase();
  const month = /^\d{1,2}$/.test(value) ? Number(value) : monthNames.findIndex((names) => names.includes(value)) + 1;
  if (month < 1 || month > 12) return null;
  const key = `${birthDate.year}-${String(month).padStart(2, "0")}-${String(birthDate.day).padStart(2, "0")}`;
  return isValidDateKey(key) ? key : null;
}

function ageOn(birthDate, date = new Date()) {
  const birthday = birthDateKey(birthDate);
  const today = formatLocalDateKey(date);
  if (!birthday || birthday > today) return null;
  return date.getFullYear() - birthDate.year - Number(today.slice(5) < birthday.slice(5));
}

function buildLocalDateWindow(range, customStart, customEnd, referenceDate, lang = "id") {
  const isEn = lang === "en";
  if (range === "custom") {
    if (!isValidDateKey(customStart) || !isValidDateKey(customEnd)) {
      throw new Error(
        isEn
          ? "Custom date range requires valid start and end dates (YYYY-MM-DD)."
          : "Rentang tanggal khusus memerlukan tanggal mulai dan selesai yang valid (YYYY-MM-DD)."
      );
    }
    if (customStart > customEnd) {
      throw new Error(
        isEn
          ? "Start date cannot be later than end date."
          : "Tanggal mulai tidak boleh melebihi tanggal selesai."
      );
    }
    if (!isSupportedAnalyticsWindow(customStart, customEnd)) {
      throw new Error(
        isEn
          ? `Maximum date range is ${MAX_ANALYTICS_DAYS} days.`
          : `Rentang tanggal maksimal ${MAX_ANALYTICS_DAYS} hari.`
      );
    }
    const keys = [];
    let cursor = customStart;
    while (cursor <= customEnd) {
      keys.push(cursor);
      if (cursor === customEnd) break;
      cursor = shiftCalendarDateKey(cursor, 1);
    }
    return keys;
  }

  const daysCount = range === "30d" ? 30 : 7;
  const endKey = isValidDateKey(referenceDate)
    ? referenceDate
    : formatLocalDateKey(referenceDate || new Date());

  const keys = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    keys.push(shiftCalendarDateKey(endKey, -i));
  }
  return keys;
}

// Comprehensive bilingual (English + Indonesian) allergen keyword map
const ALLERGEN_KEYWORD_MAP = {
  lactose: [
    "milk",
    "susu",
    "cheese",
    "keju",
    "yogurt",
    "yoghurt",
    "butter",
    "mentega",
    "cream",
    "krim",
    "dairy",
    "lactose",
    "laktosa",
    "whey",
    "mozzarella",
    "parmesan",
    "feta",
  ],
  dairy: [
    "dairy",
    "lactose",
    "laktosa",
    "milk",
    "susu",
    "yogurt",
    "yoghurt",
    "cheese",
    "keju",
    "butter",
    "mentega",
    "cream",
    "krim",
    "whey",
    "mozzarella",
    "parmesan",
    "feta",
  ],
  nuts: [
    "almond",
    "walnut",
    "cashew",
    "mede",
    "mete",
    "pecan",
    "pistachio",
    "hazelnut",
    "macadamia",
    "peanut",
    "peanuts",
    "kacang tanah",
    "selai kacang",
    "nuts",
    "tree nuts",
  ],
  "tree nuts": [
    "tree nuts",
    "almond",
    "walnut",
    "cashew",
    "mede",
    "mete",
    "pecan",
    "pistachio",
    "hazelnut",
    "macadamia",
  ],
  peanuts: ["peanut", "peanuts", "kacang tanah", "selai kacang"],
  seafood: [
    "fish",
    "ikan",
    "salmon",
    "tuna",
    "cod",
    "dori",
    "kakap",
    "snapper",
    "sea bass",
    "tongkol",
    "cakalang",
    "shrimp",
    "prawn",
    "udang",
    "crab",
    "kepiting",
    "lobster",
    "shellfish",
    "kerang",
    "squid",
    "cumi",
    "seafood",
  ],
  fish: [
    "fish",
    "ikan",
    "salmon",
    "cod",
    "tuna",
    "snapper",
    "sea bass",
    "dori",
    "kakap",
    "tongkol",
    "cakalang",
  ],
  shellfish: [
    "shellfish",
    "shrimp",
    "prawn",
    "udang",
    "crab",
    "kepiting",
    "lobster",
    "kerang",
    "cumi",
    "squid",
  ],
  eggs: ["egg", "eggs", "telur", "mayonnaise", "mayones"],
  egg: ["egg", "eggs", "telur", "mayonnaise", "mayones"],
  "wheat/gluten": [
    "wheat",
    "gandum",
    "gluten",
    "sourdough",
    "bread",
    "roti",
    "flour",
    "terigu",
    "pasta",
    "noodle",
    "mie",
    "couscous",
    "barley",
  ],
  gluten: [
    "wheat",
    "gandum",
    "gluten",
    "sourdough",
    "bread",
    "roti",
    "flour",
    "terigu",
    "pasta",
    "noodle",
    "mie",
    "couscous",
    "barley",
  ],
  soy: [
    "soy",
    "kedelai",
    "tempeh",
    "tempe",
    "tofu",
    "tahu",
    "edamame",
    "tamari",
    "soy sauce",
    "kecap",
    "miso",
  ],
};

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsKeyword(haystack, keyword) {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return false;
  // Avoid matching plant milks ("almond milk", "oat milk", "coconut milk", "santan") as cow dairy milk
  if (kw === "milk" || kw === "susu") {
    const scrubbed = haystack.replace(
      /\b(almond|oat|soy|coconut|cashew|rice)\s+(milk|susu)\b|\b(susu)\s+(almond|oat|kedelai)\b/gi,
      ""
    );
    return new RegExp(`\\b${escapeRegExp(kw)}\\b`, "i").test(scrubbed);
  }
  if (kw === "butter" || kw === "mentega") {
    const scrubbed = haystack.replace(/\b(peanut|almond|cashew)\s+butter\b/gi, "");
    return new RegExp(`\\b${escapeRegExp(kw)}\\b`, "i").test(scrubbed);
  }
  return new RegExp(`\\b${escapeRegExp(kw)}(s|es)?\\b`, "i").test(haystack);
}

function checkRecipeAllergies(recipe, allergies) {
  if (!Array.isArray(allergies) || allergies.length === 0) {
    return { safe: true };
  }

  const normAllergies = allergies
    .map((a) => String(a || "").toLowerCase().trim())
    .filter(Boolean);
  if (normAllergies.length === 0) return { safe: true };

  const recipeTags = Array.isArray(recipe.allergens) ? recipe.allergens : [];
  for (const ra of recipeTags) {
    const normRa = String(ra).toLowerCase().trim();
    for (const ua of normAllergies) {
      const mappedForUser = ALLERGEN_KEYWORD_MAP[ua] || [ua];
      if (
        normRa === ua ||
        normRa.includes(ua) ||
        ua.includes(normRa) ||
        mappedForUser.some((k) => normRa.includes(k))
      ) {
        return { safe: false, violatedAllergen: ra };
      }
    }
  }

  const ingredientsText = (Array.isArray(recipe.ingredients) ? recipe.ingredients : [])
    .map((i) => String(i.name || "").toLowerCase())
    .join(" | ");
  const fullText = `${String(recipe.title || "").toLowerCase()} | ${ingredientsText}`;

  for (const ua of normAllergies) {
    const keywords = ALLERGEN_KEYWORD_MAP[ua] || [ua];
    for (const kw of keywords) {
      if (containsKeyword(fullText, kw)) {
        return { safe: false, violatedAllergen: ua };
      }
    }
    // Direct substring check for custom multi-word ingredient names passed as exclusions
    if (ua.length >= 3 && ingredientsText.includes(ua)) {
      return { safe: false, violatedAllergen: ua };
    }
  }

  return { safe: true };
}

function checkRecipeDietaryRestrictions(recipe, restrictions) {
  if (!Array.isArray(restrictions) || restrictions.length === 0) {
    return { compliant: true };
  }

  const normRestrictions = restrictions
    .map((r) => String(r || "").toLowerCase().trim())
    .filter(Boolean);
  if (normRestrictions.length === 0) return { compliant: true };

  const tags = (Array.isArray(recipe.dietaryTags) ? recipe.dietaryTags : []).map((t) =>
    String(t).toLowerCase()
  );
  const ingredientsText = (Array.isArray(recipe.ingredients) ? recipe.ingredients : [])
    .map((i) => String(i.name || "").toLowerCase())
    .join(" | ");
  const combined = `${String(recipe.title || "").toLowerCase()} | ${ingredientsText}`;

  for (const r of normRestrictions) {
    if (r === "vegetarian") {
      const hasMeatOrFish =
        /\b(chicken|ayam|beef|sapi|steak|sirloin|tenderloin|wagyu|salmon|fish|ikan|cod|tuna|dori|pork|babi|lamb|kambing|shrimp|prawn|udang|crab|kepiting)\b/i.test(
          combined
        );
      if (hasMeatOrFish) {
        return { compliant: false, violatedRestriction: "Vegetarian" };
      }
    }

    if (r === "vegan") {
      const hasAnimalProduct =
        /\b(chicken|ayam|beef|sapi|steak|sirloin|tenderloin|wagyu|salmon|fish|ikan|cod|tuna|dori|pork|babi|lamb|kambing|shrimp|prawn|udang|egg|eggs|telur|yogurt|yoghurt|cheese|keju|honey|madu|whey)\b/i.test(
          combined
        ) ||
        containsKeyword(combined, "milk") ||
        containsKeyword(combined, "susu") ||
        containsKeyword(combined, "butter") ||
        containsKeyword(combined, "mentega");
      if (hasAnimalProduct) {
        return { compliant: false, violatedRestriction: "Vegan" };
      }
    }

    if (r === "pescatarian") {
      const hasLandMeat =
        /\b(chicken|ayam|beef|sapi|steak|sirloin|tenderloin|wagyu|pork|babi|lamb|kambing|bebek|duck)\b/i.test(
          combined
        );
      if (hasLandMeat) {
        return { compliant: false, violatedRestriction: "Pescatarian" };
      }
    }

    if (r === "halal") {
      const hasNonHalal =
        /\b(pork|babi|bacon|ham|lard|mirin|sake|wine|alcohol|rum|beer)\b/i.test(combined);
      if (hasNonHalal) {
        return { compliant: false, violatedRestriction: "Halal" };
      }
    }

    if (r === "gluten-free") {
      const checkGluten = checkRecipeAllergies(recipe, ["wheat/gluten"]);
      const declaredGluten = checkRecipeAllergies({ allergens: recipe.allergens }, ["wheat/gluten"]);
      if (!declaredGluten.safe || (!checkGluten.safe && !tags.includes("gluten-free"))) {
        return { compliant: false, violatedRestriction: "Gluten-Free" };
      }
    }

    if (r === "dairy-free") {
      const checkDairy = checkRecipeAllergies(recipe, ["dairy"]);
      const declaredDairy = checkRecipeAllergies({ allergens: recipe.allergens }, ["dairy"]);
      if (!declaredDairy.safe || (!checkDairy.safe && !tags.includes("dairy-free"))) {
        return { compliant: false, violatedRestriction: "Dairy-Free" };
      }
    }

    if (r === "keto") {
      const carbs = Number(recipe.nutrition?.carbsGrams ?? 0);
      if (carbs > 25) {
        return { compliant: false, violatedRestriction: "Keto" };
      }
    }
  }

  return { compliant: true };
}

function isRecipeEligible(recipe, preferences) {
  const allergies = preferences?.allergies || [];
  const restrictions = preferences?.dietaryRestrictions || [];

  const allergyRes = checkRecipeAllergies(recipe, allergies);
  if (!allergyRes.safe) return false;

  const dietRes = checkRecipeDietaryRestrictions(recipe, restrictions);
  if (!dietRes.compliant) return false;

  return true;
}

function filterEligibleRecipes(recipes, preferences) {
  return (Array.isArray(recipes) ? recipes : []).filter((r) =>
    isRecipeEligible(r, preferences)
  );
}

/**
 * Inspects recipe ingredients and highlights items whose packaging/preparation
 * should be double-checked by the user (e.g. sauces, condiments, cross-contact items).
 */
function inspectIngredientsToVerify(recipe, userAllergies, lang = "id") {
  const isEn = lang === "en";
  const cautions = [];
  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  const normUserAllergies = (Array.isArray(userAllergies) ? userAllergies : []).map((a) =>
    String(a).toLowerCase().trim()
  );

  const packagedRules = [
    {
      pattern: /\b(soy sauce|kecap|teriyaki|tamari|miso|oyster sauce|saus tiram)\b/i,
      reason: isEn
        ? "Fermented or packaged sauce: check label for soy, wheat (gluten), and sodium levels."
        : "Saus fermentasi/kemasan: periksa kandungan kedelai, gandum (gluten), dan kadar natrium pada label.",
    },
    {
      pattern: /\b(bread|roti|sourdough|tortilla|wrap|pasta|oats|oatmeal)\b/i,
      reason: isEn
        ? "Grain or bakery product: check label for gluten-free or dairy-free suitability if sensitive."
        : "Produk serealia/roti: pastikan label bebas gluten atau susu bila Anda sensitif.",
    },
    {
      pattern: /\b(yogurt|yoghurt|cheese|keju|milk|susu)\b/i,
      reason: isEn
        ? "Dairy product: choose unsweetened options and check lactose tolerance."
        : "Produk olahan susu: pilih varian tanpa gula tambahan dan periksa toleransi laktosa.",
    },
    {
      pattern: /\b(broth|kaldu|stock|dressing|mayo|mayonnaise|saus)\b/i,
      reason: isEn
        ? "Pre-made broth or dressing: check label for hidden allergens (egg, dairy, MSG, or preservatives)."
        : "Bumbu/kaldu siap pakai: periksa komposisi alergen tersembunyi (telur, susu, MSG, atau pengawet).",
    },
    {
      pattern: /\b(chia|sesame|wijen|peanut|almond|walnut|cashew|kacang)\b/i,
      reason: isEn
        ? "Seeds or nuts: check packaging for possible tree-nut cross-contact."
        : "Biji-bijian/kacang: periksa potensi kontaminasi silang kacang pohon pada fasilitas produksi.",
    },
  ];

  for (const ing of ingredients) {
    const name = String(ing.name || "").trim();
    if (!name) continue;
    for (const rule of packagedRules) {
      if (rule.pattern.test(name)) {
        cautions.push({
          ingredient: name,
          amount: ing.amount || "",
          note: rule.reason,
        });
        break;
      }
    }
  }

  if (normUserAllergies.length > 0 && cautions.length === 0 && ingredients.length > 0) {
    cautions.push({
      ingredient: ingredients[0].name,
      amount: ingredients[0].amount || "",
      note: isEn
        ? `Check that all fresh ingredients stay free from cross-contact with your allergens (${userAllergies.join(", ")}).`
        : `Pastikan seluruh bahan segar bebas kontaminasi silang terhadap alergi Anda (${userAllergies.join(", ")}).`,
    });
  }

  return cautions;
}

/**
 * Generates concise, factual reasons why a recipe fits the user's slot & profile.
 */
function explainRecipeSelection(recipe, context, lang = "id") {
  const isEn = lang === "en";
  const reasons = [];
  const kcal = Number(recipe.calories || 0);
  const slotTarget = Number(context?.slotCalorieTarget || 0);
  const protein = Number(recipe.nutrition?.proteinGrams || 0);
  const fiber = Number(recipe.nutrition?.fiberGrams || 0);
  const cost = Number(recipe.estimatedCostIdr || 0);
  const dailyBudget = Number(context?.dailyBudgetIdr || 0);
  const allergies = Array.isArray(context?.allergies) ? context.allergies : [];
  const restrictions = Array.isArray(context?.dietaryRestrictions)
    ? context.dietaryRestrictions
    : [];

  if (slotTarget > 0) {
    const diff = Math.abs(kcal - slotTarget);
    if (diff <= 120) {
      reasons.push(
        isEn
          ? `Matches meal calorie target (${kcal} of ~${slotTarget} kcal)`
          : `Kalori pas dengan target waktu makan (${kcal} dari ~${slotTarget} kcal)`
      );
    } else {
      reasons.push(
        isEn
          ? `Provides a measured ${kcal} kcal toward daily balance`
          : `Menyumbang ${kcal} kcal terukur untuk keseimbangan harian`
      );
    }
  } else {
    reasons.push(
      isEn
        ? `${kcal} kcal measured per serving`
        : `${kcal} kcal per porsi terukur`
    );
  }

  if (protein >= 20) {
    reasons.push(
      isEn
        ? `High protein (${protein}g) to support fullness & muscle`
        : `Tinggi protein (${protein}g) untuk menjaga rasa kenyang & otot`
    );
  } else if (fiber >= 6) {
    reasons.push(
      isEn
        ? `High fiber (${fiber}g) for steady digestion`
        : `Kaya serat pangan (${fiber}g) untuk pencernaan stabil`
    );
  }

  if (cost > 0) {
    const formattedCost = cost.toLocaleString(isEn ? "en-US" : "id-ID");
    if (dailyBudget > 0 && cost <= Math.round(dailyBudget * 0.4)) {
      reasons.push(
        isEn
          ? `Est. Rp ${formattedCost} fits your daily budget`
          : `Estimasi Rp ${formattedCost} sesuai anggaran harian`
      );
    } else {
      reasons.push(
        isEn
          ? `Est. ingredient cost Rp ${formattedCost}`
          : `Estimasi biaya bahan Rp ${formattedCost}`
      );
    }
  }

  if (allergies.length > 0 || restrictions.length > 0) {
    const labels = [
      ...restrictions,
      ...allergies.map((a) => (isEn ? `${a}-free` : `bebas ${a}`)),
    ];
    reasons.push(
      isEn
        ? `Matches filters: ${labels.slice(0, 3).join(", ")}`
        : `Memenuhi filter ${labels.slice(0, 3).join(", ")}`
    );
  }

  return reasons;
}

const CONTROL_OR_WHITESPACE_RE = /[\x00-\x1f\x7f\s]/;
const LOCAL_UPLOADED_URI_RE = /^(file|content|ph|assets-library):\/\/.+$/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i;

function isLocalUploadedUri(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (CONTROL_OR_WHITESPACE_RE.test(trimmed)) return false;
  return LOCAL_UPLOADED_URI_RE.test(trimmed);
}

function isSafeImageUrl(value, options = {}) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (CONTROL_OR_WHITESPACE_RE.test(trimmed)) return false;

  const allowDataImage = options?.allowDataImage !== false;
  const allowHttpLocalhost = options?.allowHttpLocalhost === true;
  const hasExplicitMax =
    typeof options?.maxLength === "number" &&
    Number.isFinite(options.maxLength) &&
    options.maxLength > 0;

  if (/^data:/i.test(trimmed)) {
    if (!allowDataImage) return false;
    const maxDataLen = hasExplicitMax ? options.maxLength : 2000000;
    if (trimmed.length > maxDataLen) return false;
    const match = SAFE_DATA_IMAGE_RE.exec(trimmed);
    if (!match) return false;
    const base64Body = match[2];
    if (base64Body.length % 4 === 1) return false;
    return base64Body.replace(/=/g, "").length >= 2;
  }

  const maxUrlLen = hasExplicitMax ? options.maxLength : 2048;
  if (trimmed.length > maxUrlLen) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) return false;

  if (parsed.protocol === "https:") {
    return Boolean(parsed.hostname);
  }

  if (parsed.protocol === "http:") {
    if (!allowHttpLocalhost) return false;
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  }

  return false;
}

const STREAK_FREEZE_EARN_INTERVAL = 7;
const STREAK_FREEZE_CAP = 2;

const STREAK_MILESTONES = Object.freeze([
  Object.freeze({ days: 3, key: "steps_3", pose: "wave", titleId: "Langkah Awal", titleEn: "First Steps" }),
  Object.freeze({ days: 7, key: "consistent_7", pose: "reach", titleId: "Mulai Konsisten", titleEn: "Getting Consistent" }),
  Object.freeze({ days: 14, key: "grow_14", pose: "waterSprout", titleId: "Tumbuh Bersama", titleEn: "Growing Together" }),
  Object.freeze({ days: 30, key: "habit_30", pose: "celebrate", titleId: "Kebiasaan Baru", titleEn: "New Habit" }),
  Object.freeze({ days: 60, key: "evolve_60", pose: "runner", titleId: "Terus Berkembang", titleEn: "Keep Growing" }),
  Object.freeze({ days: 100, key: "amazing_100", pose: "celebrate", titleId: "Luar Biasa", titleEn: "Amazing" }),
  Object.freeze({ days: 365, key: "legend_365", pose: "heart", titleId: "Legenda Better Life", titleEn: "Better Life Legend" }),
]);

function normalizeNonNegativeInt(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num);
}

function normalizePositiveGoal(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.round(num);
}

function evaluateStreakDayFlags(day) {
  const mealCount = normalizeNonNegativeInt(day?.mealCount, 0);
  const waterGlasses = normalizeNonNegativeInt(day?.waterGlasses, 0);
  const waterGoal = normalizePositiveGoal(day?.waterGoal, 8);
  const steps = normalizeNonNegativeInt(day?.steps, 0);
  const stepGoal = normalizePositiveGoal(day?.stepGoal, 6000);
  const foodLogged = mealCount >= 1;
  const waterMet = waterGoal > 0 && waterGlasses >= waterGoal;
  const stepsMet = stepGoal > 0 && steps >= stepGoal;
  return {
    mealCount,
    waterGlasses,
    waterGoal,
    steps,
    stepGoal,
    foodLogged,
    waterMet,
    stepsMet,
    active: foodLogged || waterMet || stepsMet,
  };
}

function isStreakDayActive(input) {
  if (!input || !isValidDateKey(input.date)) return false;
  return evaluateStreakDayFlags(input).active;
}

function mergeStreakDayInputs(days) {
  const byDate = new Map();
  const list = Array.isArray(days) ? days : [];

  for (const raw of list) {
    if (!raw || !isValidDateKey(raw.date)) continue;
    const prev = byDate.get(raw.date);
    const mealCount = normalizeNonNegativeInt(raw.mealCount, 0);
    const waterGlasses = normalizeNonNegativeInt(raw.waterGlasses, 0);
    const steps = normalizeNonNegativeInt(raw.steps, 0);
    const rawWaterGoal = Number(raw.waterGoal);
    const rawStepGoal = Number(raw.stepGoal);
    const hasWaterGoal = Number.isFinite(rawWaterGoal) && rawWaterGoal > 0;
    const hasStepGoal = Number.isFinite(rawStepGoal) && rawStepGoal > 0;

    if (!prev) {
      byDate.set(raw.date, {
        date: raw.date,
        mealCount,
        waterGlasses,
        waterGoal: hasWaterGoal ? Math.round(rawWaterGoal) : 8,
        steps,
        stepGoal: hasStepGoal ? Math.round(rawStepGoal) : 6000,
        _hasExplicitWaterGoal: hasWaterGoal,
        _hasExplicitStepGoal: hasStepGoal,
      });
    } else {
      prev.mealCount = Math.max(prev.mealCount, mealCount);
      prev.waterGlasses = Math.max(prev.waterGlasses, waterGlasses);
      prev.steps = Math.max(prev.steps, steps);
      if (hasWaterGoal) {
        prev.waterGoal = prev._hasExplicitWaterGoal
          ? Math.min(prev.waterGoal, Math.round(rawWaterGoal))
          : Math.round(rawWaterGoal);
        prev._hasExplicitWaterGoal = true;
      }
      if (hasStepGoal) {
        prev.stepGoal = prev._hasExplicitStepGoal
          ? Math.min(prev.stepGoal, Math.round(rawStepGoal))
          : Math.round(rawStepGoal);
        prev._hasExplicitStepGoal = true;
      }
    }
  }

  return Array.from(byDate.values())
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((entry) => {
      const flags = evaluateStreakDayFlags(entry);
      return {
        date: entry.date,
        status: flags.active ? "active" : "missed",
        foodLogged: flags.foodLogged,
        waterMet: flags.waterMet,
        stepsMet: flags.stepsMet,
        mealCount: flags.mealCount,
        waterGlasses: flags.waterGlasses,
        waterGoal: flags.waterGoal,
        steps: flags.steps,
        stepGoal: flags.stepGoal,
      };
    });
}

function computeStreakSummary(input) {
  const today = isValidDateKey(input?.today)
    ? input.today
    : formatLocalDateKey(new Date());

  const mergedAll = mergeStreakDayInputs(input?.days || []).filter(
    (d) => d.date <= today
  );
  const byDate = new Map();
  const activeDates = [];
  for (const record of mergedAll) {
    byDate.set(record.date, record);
    if (record.status === "active") {
      activeDates.push(record.date);
    }
  }

  const persistedMap = new Map();
  for (const p of Array.isArray(input?.persistedMilestones) ? input.persistedMilestones : []) {
    if (p && Number.isFinite(p.milestoneDays)) {
      persistedMap.set(Number(p.milestoneDays), p);
    }
  }

  const rawToday = byDate.get(today);
  const todayDetail = rawToday
    ? {
        ...rawToday,
        status: rawToday.status === "active" ? "active" : "pending",
      }
    : {
        date: today,
        status: "pending",
        foodLogged: false,
        waterMet: false,
        stepsMet: false,
        mealCount: 0,
        waterGlasses: 0,
        waterGoal: 8,
        steps: 0,
        stepGoal: 6000,
      };

  if (activeDates.length === 0) {
    const emptyMilestones = STREAK_MILESTONES.map((def) => ({
      days: def.days,
      key: def.key,
      pose: def.pose,
      titleId: def.titleId,
      titleEn: def.titleEn,
      unlocked: false,
      unlockedAt: null,
      acknowledgedAt: null,
    }));

    return {
      today,
      todayStatus: "pending",
      currentStreak: 0,
      longestStreak: 0,
      totalActiveDays: 0,
      freezesAvailable: 0,
      freezeCap: STREAK_FREEZE_CAP,
      freezeEarnInterval: STREAK_FREEZE_EARN_INTERVAL,
      freezeProgressDays: 0,
      lastActiveDate: null,
      earliestActiveDate: null,
      activeDates: [],
      frozenDates: [],
      dayStatuses: { [today]: "pending" },
      days: [todayDetail],
      todayDetail,
      milestones: emptyMilestones,
      pendingCelebrations: [],
    };
  }

  const activeSet = new Set(activeDates);
  const earliestActiveDate = activeDates[0];
  const lastActiveDate = activeDates[activeDates.length - 1];
  const totalActiveDays = activeDates.length;

  let freezes = 0;
  let runningStreak = 0;
  let longestStreak = 0;
  let consecutiveActiveForFreeze = 0;
  const frozenDates = [];
  const dayStatuses = {};
  const recordedDays = [];

  let activeIdx = 0;
  let cursor = earliestActiveDate;

  while (cursor <= today) {
    if (activeSet.has(cursor)) {
      runningStreak += 1;
      consecutiveActiveForFreeze += 1;
      if (consecutiveActiveForFreeze >= STREAK_FREEZE_EARN_INTERVAL) {
        consecutiveActiveForFreeze = 0;
        if (freezes < STREAK_FREEZE_CAP) {
          freezes += 1;
        }
      }
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
      }
      dayStatuses[cursor] = "active";
      const rec = byDate.get(cursor);
      recordedDays.push({
        ...rec,
        status: "active",
      });
      while (activeIdx < activeDates.length && activeDates[activeIdx] <= cursor) {
        activeIdx += 1;
      }
      if (cursor === today) break;
      cursor = shiftCalendarDateKey(cursor, 1);
    } else if (cursor === today) {
      // Today is still pending: retain yesterday's streak and never consume a freeze.
      dayStatuses[cursor] = "pending";
      recordedDays.push(todayDetail);
      break;
    } else if (runningStreak > 0 && freezes > 0) {
      // Missed completed day with a freeze available: preserve streak without incrementing.
      freezes -= 1;
      consecutiveActiveForFreeze = 0;
      frozenDates.push(cursor);
      dayStatuses[cursor] = "frozen";
      const existing = byDate.get(cursor);
      recordedDays.push(
        existing
          ? { ...existing, status: "frozen" }
          : {
              date: cursor,
              status: "frozen",
              foodLogged: false,
              waterMet: false,
              stepsMet: false,
              mealCount: 0,
              waterGlasses: 0,
              waterGoal: 8,
              steps: 0,
              stepGoal: 6000,
            }
      );
      cursor = shiftCalendarDateKey(cursor, 1);
    } else {
      // Streak is broken and no freeze remains; jump directly to the next active date or today.
      runningStreak = 0;
      consecutiveActiveForFreeze = 0;
      const nextActive = activeIdx < activeDates.length ? activeDates[activeIdx] : null;
      if (!nextActive || nextActive > today) {
        dayStatuses[today] = activeSet.has(today) ? "active" : "pending";
        recordedDays.push(todayDetail);
        break;
      }
      cursor = nextActive;
    }
  }

  const milestones = STREAK_MILESTONES.map((def) => {
    const unlocked = longestStreak >= def.days;
    const persisted = persistedMap.get(def.days);
    return {
      days: def.days,
      key: def.key,
      pose: def.pose,
      titleId: def.titleId,
      titleEn: def.titleEn,
      unlocked,
      unlockedAt: unlocked ? (persisted?.unlockedAt ?? null) : null,
      acknowledgedAt: unlocked ? (persisted?.acknowledgedAt ?? null) : null,
    };
  });

  const pendingCelebrations = milestones.filter(
    (m) => m.unlocked && !m.acknowledgedAt
  );

  return {
    today,
    todayStatus: activeSet.has(today) ? "active" : "pending",
    currentStreak: runningStreak,
    longestStreak,
    totalActiveDays,
    freezesAvailable: freezes,
    freezeCap: STREAK_FREEZE_CAP,
    freezeEarnInterval: STREAK_FREEZE_EARN_INTERVAL,
    freezeProgressDays: consecutiveActiveForFreeze,
    lastActiveDate,
    earliestActiveDate,
    activeDates,
    frozenDates,
    dayStatuses,
    days: recordedDays,
    todayDetail,
    milestones,
    pendingCelebrations,
  };
}

module.exports = {
  ALLERGEN_KEYWORD_MAP,
  formatLocalDateKey,
  isValidDateKey,
  shiftCalendarDateKey,
  buildLocalDateWindow,
  MAX_ANALYTICS_DAYS,
  isSupportedAnalyticsWindow,
  birthDateKey,
  ageOn,
  checkRecipeAllergies,
  checkRecipeDietaryRestrictions,
  isRecipeEligible,
  filterEligibleRecipes,
  inspectIngredientsToVerify,
  explainRecipeSelection,
  isLocalUploadedUri,
  isSafeImageUrl,
  STREAK_FREEZE_EARN_INTERVAL,
  STREAK_FREEZE_CAP,
  STREAK_MILESTONES,
  isStreakDayActive,
  mergeStreakDayInputs,
  computeStreakSummary,
};
