import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import {
  explainRecipeSelection,
  inspectIngredientsToVerify,
} from "@better-life/shared";
import { TRANSLATIONS, translate } from "../i18n";
import {
  formatIngredientPhotoLabel,
  getIngredientFallbackVisual,
  getIngredientPhoto,
} from "../ingredientPhotos";
import { getAdherenceBadge, buildAccessibleDayDescription } from "../analyticsDomain";
import { getStatusDisplayLabel } from "../subscriptionDomain";

import { buildNotificationSpecs } from "../notificationScheduler";
import { computeAdaptiveReminderInsight } from "../adaptiveReminderDomain";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function extractPlaceholders(value: string): string[] {
  return Array.from(value.matchAll(/\{\{(\w+)\}\}/g), (m) => m[1]).sort();
}

describe("App-wide i18n parity, persistence & feed pull-to-refresh coverage", () => {
  it("keeps id and en translation dictionaries 100% aligned with matching interpolation placeholders", () => {
    const idKeys = Object.keys(TRANSLATIONS.id).sort();
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    assert.deepEqual(enKeys, idKeys);

    for (const key of idKeys as Array<keyof typeof TRANSLATIONS.id>) {
      const idVal = TRANSLATIONS.id[key];
      const enVal = TRANSLATIONS.en[key];
      assert.ok(typeof idVal === "string" && idVal.trim().length > 0, `Empty id translation for ${key}`);
      assert.ok(typeof enVal === "string" && enVal.trim().length > 0, `Empty en translation for ${key}`);
      assert.deepEqual(
        extractPlaceholders(enVal),
        extractPlaceholders(idVal),
        `Placeholder mismatch for translation key: ${key}`
      );
      assert.equal(idVal.includes("\u2014"), false, `Em-dash found in id key ${key}`);
      assert.equal(enVal.includes("\u2014"), false, `Em-dash found in en key ${key}`);
    }
  });

  it("localizes shared recipe explanations, ingredient photos, notifications, and domain helpers", () => {
    assert.equal(translate("id", "settings.language"), "Bahasa");
    assert.equal(translate("en", "settings.language"), "Language");

    const sampleRecipe = {
      id: "r1",
      title: "Tuna Salad",
      category: "Lunch",
      calories: 480,
      estimatedCostIdr: 22000,
      nutrition: { proteinGrams: 32, carbsGrams: 30, fatGrams: 18, fiberGrams: 7 },
      ingredients: [{ name: "Soy sauce / kecap asin", amount: "1 sdm" }],
    };

    const idReasons = explainRecipeSelection(sampleRecipe, { slotCalorieTarget: 500 }, "id");
    const enReasons = explainRecipeSelection(sampleRecipe, { slotCalorieTarget: 500 }, "en");
    assert.ok(idReasons.some((line) => line.includes("Tinggi protein")));
    assert.ok(enReasons.some((line) => line.includes("High protein")));

    const idVerify = inspectIngredientsToVerify(sampleRecipe, ["Gluten"], "id");
    const enVerify = inspectIngredientsToVerify(sampleRecipe, ["Gluten"], "en");
    assert.ok(idVerify[0]?.note.includes("Saus fermentasi"));
    assert.ok(enVerify[0]?.note.includes("Fermented or packaged sauce"));

    const photo = getIngredientPhoto("ing-dada-ayam");
    assert.ok(photo);
    assert.match(formatIngredientPhotoLabel("Dada ayam", photo, "id"), /Foto:/);
    assert.match(formatIngredientPhotoLabel("Chicken breast", photo, "en"), /Photo:/);
    assert.equal(getIngredientFallbackVisual("Sayuran", "id").label, "Sayuran");
    assert.equal(getIngredientFallbackVisual("Sayuran", "en").label, "Vegetables");

    assert.equal(getAdherenceBadge("on_target", "en").label, "On Target");
    assert.equal(getAdherenceBadge("on_target", "id").label, "Sesuai target");
    assert.match(
      buildAccessibleDayDescription(
        {
          date: "2026-12-20",
          dayLabel: "Min 20",
          hasData: false,
          calories: 0,
          proteinGrams: 0,
          carbsGrams: 0,
          fatGrams: 0,
          fiberGrams: 0,
          estimatedCostIdr: 0,
          targetCalories: 2000,
          calorieDelta: -2000,
          adherenceStatus: "no_data",
          mealCount: 0,
          meals: [],
        },
        "id"
      ),
      /Belum ada catatan/
    );

    assert.equal(getStatusDisplayLabel("premium_active", false, "id").label, "Premium aktif");
    assert.equal(getStatusDisplayLabel("premium_active", false, "en").label, "Premium active");


    const idSpecs = buildNotificationSpecs(
      {
        masterEnabled: true,
        waterReminderEnabled: false,
        morningWaterEnabled: true,
        morningWaterTime: "07:00",
        waterIntervalHours: 2,
        waterStartHour: "08:00",
        waterEndHour: "20:00",
        mealSlots: [],
        eveningJournalEnabled: false,
        eveningJournalTime: "21:00",
        weeklyWeightEnabled: false,
        weeklyWeightTime: "07:00",
      },
      "id"
    );
    const enSpecs = buildNotificationSpecs(
      {
        masterEnabled: true,
        waterReminderEnabled: false,
        morningWaterEnabled: true,
        morningWaterTime: "07:00",
        waterIntervalHours: 2,
        waterStartHour: "08:00",
        waterEndHour: "20:00",
        mealSlots: [],
        eveningJournalEnabled: false,
        eveningJournalTime: "21:00",
        weeklyWeightEnabled: false,
        weeklyWeightTime: "07:00",
      },
      "en"
    );
    assert.equal(idSpecs[0]?.title, "Waktunya minum air pagi");
    assert.equal(enSpecs[0]?.title, "Time for morning water");

    const enInsight = computeAdaptiveReminderInsight({
      journals: {},
      mealSlots: [
        { id: "lunch", label: "Makan Siang", subtitle: "", time: "12:00", enabled: true },
      ],
      masterEnabled: true,
      now: new Date(2026, 11, 20, 12, 30, 0),
      language: "en",
    });
    assert.equal(enInsight?.kind, "due_slot");
    assert.ok(enInsight?.title.includes("Lunch"));
  });

  it("persists language preference across reloads via usePreferencesStore", async () => {
    const store = new Map<string, string>();
    const originalWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "expo-constants") return { __esModule: true, default: {} };
        if (name === "react-native") {
          return { Platform: { OS: "web" } };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      const { getAccountDeletionPolicyFallback } = await import("../accountDeletion");
      assert.ok(getAccountDeletionPolicyFallback("id").timeframe.includes("Segera"));
      assert.ok(getAccountDeletionPolicyFallback("en").timeframe.includes("Immediate"));
      const { usePreferencesStore } = await import("../../stores/usePreferencesStore");
      await usePreferencesStore.getState().setLanguage("en");
      assert.equal(usePreferencesStore.getState().preferences.language, "en");
      assert.ok(store.get("betterlife_preferences_v1")?.includes('"en"'));

      usePreferencesStore.setState({ preferences: { ...usePreferencesStore.getState().preferences, language: "id" }, isHydrated: false });
      await usePreferencesStore.getState().hydratePreferences();
      assert.equal(usePreferencesStore.getState().preferences.language, "en");

      await usePreferencesStore.getState().setLanguage("id");
      assert.equal(usePreferencesStore.getState().preferences.language, "id");
    } finally {
      moduleMock.mock.restore();
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it("ensures RefreshControl pull-to-refresh on feeds, global timer auto-hydrate, and locked CTA gating", () => {
    const refreshTargets = [
      "app/(app)/(tabs)/index.tsx",
      "app/(app)/(tabs)/meals.tsx",
      "app/(app)/(tabs)/recipes.tsx",
      "app/(app)/analytics.tsx",
      "app/(app)/meal-planner.tsx",
      "app/(app)/upgrade.tsx",
      "components/FoodPostFeed.tsx",
    ];
    for (const relPath of refreshTargets) {
      const src = fs.readFileSync(path.join(MOBILE_ROOT, relPath), "utf8");
      assert.ok(src.includes("<RefreshControl"), `Missing RefreshControl in ${relPath}`);
    }

    const effectsSrc = fs.readFileSync(path.join(MOBILE_ROOT, "components/CookingTimerEffects.tsx"), "utf8");
    assert.ok(effectsSrc.includes("isAuthenticated && !isHydrated") && effectsSrc.includes(".hydrate()"));

    const detailSrc = fs.readFileSync(path.join(MOBILE_ROOT, "app/(app)/recipe-detail.tsx"), "utf8");
    assert.ok(detailSrc.includes('router.push("/(app)/upgrade")'));
    assert.ok(detailSrc.includes("cooking.detail.connectionLockedBtn"));
    assert.ok(detailSrc.includes('effectiveDraft.servings > 1 && nutritionSummary.mode === "saved_recipe"'));
  });

  it("keeps translated reminder and session states, and starts recipes without example steps or ingredients", () => {
    const homeSrc = fs.readFileSync(path.join(MOBILE_ROOT, "app/(app)/(tabs)/index.tsx"), "utf8");
    assert.match(homeSrc, /computeAdaptiveReminderInsight\(\{[\s\S]*?language[\s\S]*?\}\)/);
    assert.ok(homeSrc.includes("[journals, mealSlots, masterEnabled, language]"));

    const onboardingSrc = fs.readFileSync(path.join(MOBILE_ROOT, "stores/useOnboardingStore.ts"), "utf8");
    assert.ok(onboardingSrc.includes('t("auth.err.sessionExpired")'));
    assert.ok(!onboardingSrc.includes("Sesi berakhir. Silakan masuk kembali."));

    const createRecipeSrc = fs.readFileSync(path.join(MOBILE_ROOT, "components/ui/CreateRecipeModal.tsx"), "utf8");
    assert.doesNotMatch(createRecipeSrc, /defaultStep1|fallbackStep|setSelectedIngredients\(starter\)/);
    assert.match(createRecipeSrc, /matchIngredientToCatalog\(ingNameInput\)/);

    const upgradeSrc = fs.readFileSync(path.join(MOBILE_ROOT, "app/(app)/upgrade.tsx"), "utf8");
    assert.ok(upgradeSrc.includes('t("upgrade.checkoutA11y"'));
    assert.ok(!upgradeSrc.includes("`Checkout ${selectedPlanName}`"));
  });
});
