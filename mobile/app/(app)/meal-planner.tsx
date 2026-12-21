import { Colors } from "@/constants/DesignTokens";
import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Image,
  Platform,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  FadeInView,
  Header,
  ModalSheet,
  PressableScale,
  Surface,
  CardHead,
  StatusPill,
  MixBar,
  ColorBlock,
  ListRow,
  RowIcon,
  Segmented,
  PillButton,
  RingButton,
  LineIcon,
  SURFACE_SHADOW,
} from "@/components/ui";
import { useMealPlannerStore } from "@/stores/useMealPlannerStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { getMealIllustration } from "@/constants/Assets";
import { Mascot } from "@/components/ui/Mascot";
import { Illustration } from "@/components/ui/Illustration";
import {
  DIETARY_RESTRICTION_OPTIONS,
  COMMON_ALLERGENS,
  DEFAULT_MEAL_SLOTS,
  formatIdr,
} from "@/lib/mealPlannerDomain";
import {
  explainRecipeSelection,
  inspectIngredientsToVerify,
} from "@better-life/shared";
import { mealLabel } from "@/constants/MealLabels";
import { useTranslation, type AppLanguage, type TranslationKey } from "@/lib/i18n";

const DAY_NAME_KEYS: Record<string, TranslationKey> = {
  Monday: "mealPlanner.day.Monday",
  Tuesday: "mealPlanner.day.Tuesday",
  Wednesday: "mealPlanner.day.Wednesday",
  Thursday: "mealPlanner.day.Thursday",
  Friday: "mealPlanner.day.Friday",
  Saturday: "mealPlanner.day.Saturday",
  Sunday: "mealPlanner.day.Sunday",
};

const ALLERGEN_DISPLAY_ID: Record<string, string> = {
  Dairy: "Susu",
  Eggs: "Telur",
  Seafood: "Makanan laut",
  Fish: "Ikan",
  Shellfish: "Kerang",
  "Tree Nuts": "Kacang pohon",
  Peanuts: "Kacang tanah",
  "Wheat/Gluten": "Gandum/Gluten",
  Soy: "Kedelai",
  Lactose: "Laktosa",
  Gluten: "Gluten",
  Nuts: "Kacang",
};

const DIET_DISPLAY_ID: Record<string, string> = {
  Vegetarian: "Vegetarian",
  Vegan: "Vegan",
  Pescatarian: "Pescatarian",
  Halal: "Halal",
  Keto: "Keto",
  "Gluten-Free": "Bebas Gluten",
  "Dairy-Free": "Bebas Susu",
};

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;

function formatDayName(day: string, t: (key: TranslationKey) => string): string {
  const key = DAY_NAME_KEYS[day];
  return key ? t(key) : day;
}

function formatDietOption(opt: string, lang: AppLanguage): string {
  return lang === "id" ? (DIET_DISPLAY_ID[opt] || opt) : opt;
}

function formatAllergenOption(allergen: string, lang: AppLanguage): string {
  return lang === "id" ? (ALLERGEN_DISPLAY_ID[allergen] || allergen) : allergen;
}

export default function MealPlannerScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const isPremium = useSubscriptionStore((state) => state.isPremium);

  const {
    activePlan,
    selectedDayIndex,
    preferences,
    isLoading,
    isGenerating,
    isSaving,
    hasUnsavedChanges,
    checkedShoppingItemIds,
    preferenceModalOpen,
    substitutionModal,
    setSelectedDayIndex,
    setPreferenceModalOpen,
    loadSavedPlan,
    generatePlan,
    savePlan,
    openSubstitutionModal,
    closeSubstitutionModal,
    replaceMeal,
    toggleShoppingItem,
    clearCheckedShoppingItems,
  } = useMealPlannerStore();

  const [activeTab, setActiveTab] = useState<"schedule" | "shopping">("schedule");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await loadSavedPlan();
    } finally {
      setIsRefreshing(false);
    }
  };

  // Local preferences form state
  const [calorieInput, setCalorieInput] = useState<string>(
    String(preferences.dailyCalorieTarget || 2000)
  );
  const [budgetInput, setBudgetInput] = useState<string>(
    String(preferences.dailyBudgetIdr ?? 50000)
  );
  const [selectedRestrictions, setSelectedRestrictions] = useState<string[]>(
    preferences.dietaryRestrictions || []
  );
  const [selectedAllergies, setSelectedAllergies] = useState<string[]>(
    preferences.allergies || []
  );
  const selectedSlots = preferences.preferredMealSlots?.length
    ? preferences.preferredMealSlots
    : DEFAULT_MEAL_SLOTS;
  const [pantryInput, setPantryInput] = useState<string>(
    (preferences.availableIngredients || []).join(", ")
  );
  const [plannerNotice, setPlannerNotice] = useState<{
    tone: "ok" | "bad";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isPremium) {
      loadSavedPlan();
    }
  }, [isPremium, loadSavedPlan]);

  useEffect(() => {
    setCalorieInput(String(preferences.dailyCalorieTarget || 2000));
    setBudgetInput(String(preferences.dailyBudgetIdr ?? 50000));
    setSelectedRestrictions(preferences.dietaryRestrictions || []);
    setSelectedAllergies(preferences.allergies || []);
    setPantryInput((preferences.availableIngredients || []).join(", "));
  }, [preferences, preferenceModalOpen]);

  const showPlannerFeedback = (tone: "ok" | "bad", text: string) => {
    setPlannerNotice({ tone, text });
    setTimeout(() => setPlannerNotice((curr) => (curr?.text === text ? null : curr)), 4500);
  };

  const handleGenerateSubmit = async () => {
    const cals = Number(calorieInput.trim());
    const budget = Number(budgetInput.trim());
    if (!Number.isInteger(cals) || cals < 800 || cals > 6000) {
      showPlannerFeedback("bad", t("mealPlanner.errCalorieRange"));
      return;
    }
    if (!budgetInput.trim() || !Number.isSafeInteger(budget) || budget < 0) {
      showPlannerFeedback("bad", t("mealPlanner.errBudgetInt"));
      return;
    }
    const pantry = pantryInput
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const draft = {
      ...preferences,
      dailyCalorieTarget: cals,
      dailyBudgetIdr: budget,
      dietaryRestrictions: selectedRestrictions,
      allergies: selectedAllergies,
      preferredMealSlots: selectedSlots,
      availableIngredients: pantry,
      mealsPerDay: selectedSlots.length,
    };

    try {
      await generatePlan(draft);
      showPlannerFeedback(
        "ok",
        useMealPlannerStore.getState().hasUnsavedChanges
          ? t("mealPlanner.draftReady")
          : t("mealPlanner.savedToAccount")
      );
    } catch (err: any) {
      showPlannerFeedback("bad", err.message || t("mealPlanner.errGenerate"));
    }
  };

  const handleSavePlan = async () => {
    try {
      await savePlan();
      showPlannerFeedback("ok", t("mealPlanner.savedToast"));
    } catch (err: any) {
      showPlannerFeedback("bad", err.message || t("mealPlanner.errSave"));
    }
  };

  const currentDay = activePlan?.days?.[selectedDayIndex] || null;
  const dayMealImageSources = useMemo(
    () =>
      (currentDay?.meals ?? []).map((item) =>
        item.recipe.imageUrl
          ? { uri: item.recipe.imageUrl }
          : getMealIllustration(item.slot)
      ),
    [currentDay]
  );

  if (!isPremium) {
    return (
      <ScreenWrapper maxWidth="wide" className="flex-1 bg-[#edf1ee]">
        <Header
          onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)")}
          title={t("mealPlanner.title")}
          subtitle={t("mealPlanner.subtitle")}
          rightComponent={<StatusPill tone="warn" label={t("common.premium")} />}
        />

        <ScrollView
          className="flex-1 pt-2"
          contentContainerStyle={{ paddingBottom: 96 }}
          showsVerticalScrollIndicator={false}
        >
          <View className="max-w-3xl mx-auto w-full gap-4">
            <ColorBlock tone="amber">
              <View className="flex-row items-center gap-2 mb-2">
                <View className="w-9 h-9 rounded-full bg-[#1b1406]/10 items-center justify-center">
                  <LineIcon name="crown" size={18} color="#1b1406" />
                </View>
                <AppText weight="bold" className="text-xs uppercase tracking-wider text-[#1b1406]/75">
                  {t("mealPlanner.premiumEyebrow")}
                </AppText>
              </View>
              <AppText
                weight="semibold"
                className="text-2xl text-[#1b1406] mb-1.5"
                style={{ letterSpacing: -0.5 }}
              >
                {t("mealPlanner.premiumHeadline")}
              </AppText>
              <AppText weight="regular" className="text-xs text-[#1b1406]/80 leading-relaxed mb-4">
                {t("mealPlanner.premiumDesc")}
              </AppText>
              <View className="self-start">
                <PillButton
                  label={t("mealPlanner.upgradeBtn")}
                  variant="primary"
                  icon={<LineIcon name="arrow-up-right" size={14} color="#ffffff" />}
                  onPress={() => router.push("/(app)/upgrade")}
                  accessibilityLabel={t("mealPlanner.upgradeA11y")}
                />
              </View>
            </ColorBlock>

            {/* Capabilities checklist */}
            <Surface>
              <CardHead
                title={t("mealPlanner.featuresTitle")}
                right={<Mascot pose="chef" size={64} />}
              />
              {[
                t("mealPlanner.feat1"),
                t("mealPlanner.feat2"),
                t("mealPlanner.feat3"),
              ].map((item, idx) => (
                <ListRow
                  key={idx}
                  first={idx === 0}
                  last={idx === 2}
                  left={
                    <RowIcon tone="soft">
                      <LineIcon name="check" size={15} color="#0e7a52" />
                    </RowIcon>
                  }
                  title={item}
                />
              ))}
            </Surface>
          </View>
        </ScrollView>
      </ScreenWrapper>
    );
  }

  // Premium Full Interactive Experience
  const totalShoppingItems = activePlan
    ? activePlan.shoppingList.reduce((sum, c) => sum + c.items.length, 0)
    : 0;

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-[#edf1ee]">
      <Header
        onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)")}
        title={t("mealPlanner.title")}
        rightComponent={
          <PillButton
            label={t("mealPlanner.prefsBtn")}
            size="sm"
            variant="ghost"
            icon={<LineIcon name="sliders" size={14} color="#121a16" />}
            onPress={() => setPreferenceModalOpen(true)}
            disabled={isLoading || isGenerating}
            accessibilityLabel={t("mealPlanner.prefsA11y")}
          />
        }
      />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor="#0e7a52"
            colors={["#0e7a52"]}
          />
        }
      >
        {plannerNotice && (
          <View
            accessibilityLiveRegion="polite"
            className={`mb-3 px-4 py-3 rounded-[16px] border flex-row items-center gap-2.5 ${
              plannerNotice.tone === "ok"
                ? "bg-good-soft border-good/25"
                : "bg-bad-soft border-bad/25"
            }`}
          >
            <LineIcon
              name={plannerNotice.tone === "ok" ? "check" : "close"}
              size={16}
              color={plannerNotice.tone === "ok" ? "#12714f" : "#b3301b"}
            />
            <AppText
              weight="semibold"
              className={`text-xs flex-1 ${
                plannerNotice.tone === "ok" ? "text-good" : "text-bad"
              }`}
            >
              {plannerNotice.text}
            </AppText>
          </View>
        )}

        {/* If no plan generated yet, show prompt to generate */}
        {!activePlan && !isLoading && (
          <Surface className="my-4 py-6 items-center">
            <View className="w-full mb-4">
              <Illustration
                source={require("../../assets/images/features/feature-weekly-planner.png")}
                maxWidth={252}
              />
            </View>
            <AppText
              weight="semibold"
              className="text-xl text-[#121a16] text-center mb-1"
              style={{ letterSpacing: -0.4 }}
            >
              {t("mealPlanner.emptyHeadline")}
            </AppText>
            <AppText
              weight="regular"
              className="text-xs text-[#56605a] text-center max-w-md mb-5 leading-relaxed"
            >
              {t("mealPlanner.emptySubtitle", { target: preferences.dailyCalorieTarget })}
            </AppText>
            <PillButton
              label={isGenerating ? t("mealPlanner.generatingBtn") : t("mealPlanner.generateBtn")}
              variant="primary"
              icon={<LineIcon name="sparkle" size={15} color="#ffffff" />}
              onPress={handleGenerateSubmit}
              disabled={isGenerating}
            />
          </Surface>
        )}

        {isLoading && !activePlan && (
          <Surface className="py-16 items-center justify-center">
            <ActivityIndicator size="large" color="#0e7a52" />
            <AppText weight="medium" className="text-xs text-[#56605a] mt-3">
              {t("mealPlanner.loadingPlan")}
            </AppText>
          </Surface>
        )}

        {activePlan && (
          <View className="gap-4">
            {/* Top Bar: Segmented Schedule vs Shopping List + Save Action */}
            <View className="flex-row items-center justify-between flex-wrap gap-2.5">
              <Segmented
                value={activeTab}
                onChange={setActiveTab}
                options={[
                  { value: "schedule", label: t("mealPlanner.tabSchedule") },
                  { value: "shopping", label: t("mealPlanner.tabShopping", { count: totalShoppingItems }) },
                ]}
              />
              {hasUnsavedChanges ? <PillButton
                label={isSaving ? t("mealPlanner.savingBtn") : t("mealPlanner.saveChangesBtn")}
                size="sm"
                variant="primary"
                icon={<LineIcon name="check" size={14} color="#ffffff" />}
                onPress={handleSavePlan}
                disabled={isSaving}
                accessibilityLabel={t("mealPlanner.savePlanA11y")}
              /> : <StatusPill tone="ok" label={t("mealPlanner.savedBadge")} />}
            </View>

            {activeTab === "schedule" ? (
              <>
                {/* Horizontal 7-Day Selector Strip */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                >
                  <View className="flex-row gap-2.5 pr-4">
                    {activePlan.days.map((day, idx) => {
                      const isSelected = selectedDayIndex === idx;
                      const dayDisplay = formatDayName(day.day, t);
                      return (
                        <PressableScale
                          key={idx}
                          onPress={() => setSelectedDayIndex(idx)}
                          pressedScale={0.97}
                          className={`px-4 py-3 rounded-[18px] border min-w-[104px] ${
                            isSelected
                              ? "bg-selected border-selected-line"
                              : "bg-[#fbfdfc] border-[#e6eae7]"
                          }`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          accessibilityLabel={t("mealPlanner.selectDayA11y", { day: dayDisplay })}
                        >
                          <AppText
                            weight="bold"
                            className={`text-xs ${isSelected ? "text-primary-dark" : "text-ink"}`}
                          >
                            {dayDisplay}
                          </AppText>
                          <AppText
                            weight="semibold"
                            className={`text-xs mt-1 ${
                              isSelected ? "text-primary-text" : "text-[#56605a]"
                            }`}
                            style={{ fontVariant: ["tabular-nums"] }}
                          >
                            {day.totals.calories} kcal
                          </AppText>
                          <AppText
                            weight="regular"
                            className={`text-[11px] mt-0.5 ${
                              isSelected ? "text-primary-text" : "text-[#0e7a52]"
                            }`}
                            style={{ fontVariant: ["tabular-nums"] }}
                          >
                            {formatIdr(day.totals.estimatedCostIdr)}
                          </AppText>
                        </PressableScale>
                      );
                    })}
                  </View>
                </ScrollView>

                {/* Day Nutrition & Budget Summary Card */}
                {currentDay && (
                  <FadeInView key={`day-summary-${selectedDayIndex}`} index={0}>
                    <Surface>
                      <CardHead
                        title={t("mealPlanner.daySummaryTitle", { day: formatDayName(currentDay.day, t) })}
                        subtitle={t("mealPlanner.dayTargetBudgetSub", {
                          calories: preferences.dailyCalorieTarget,
                          budget: formatIdr(preferences.dailyBudgetIdr),
                        })}
                        right={
                          <View className="items-end">
                            <AppText
                              weight="bold"
                              className="text-base text-[#0e7a52]"
                              style={{ fontVariant: ["tabular-nums"] }}
                            >
                              {currentDay.totals.calories} kcal
                            </AppText>
                            <AppText
                              weight="medium"
                              className="text-xs text-[#56605a]"
                              style={{ fontVariant: ["tabular-nums"] }}
                            >
                              {formatIdr(currentDay.totals.estimatedCostIdr)}
                            </AppText>
                          </View>
                        }
                      />

                      <MixBar
                        height={10}
                        segments={[
                          { value: currentDay.totals.proteinGrams * 4, color: "#0e7a52" },
                          { value: currentDay.totals.carbsGrams * 4, color: "#f3b23c" },
                          { value: currentDay.totals.fatGrams * 9, color: Colors.macros.fat },
                        ]}
                      />

                      {/* 2x2 macro grid on mobile */}
                      <View className="gap-2.5 mt-3.5">
                        {[
                          [
                            { label: t("macro.protein"), val: `${currentDay.totals.proteinGrams}g`, color: "#0e7a52" },
                            { label: t("macro.carbsFull"), val: `${currentDay.totals.carbsGrams}g`, color: "#f3b23c" },
                          ],
                          [
                            { label: t("macro.fatHealthy"), val: `${currentDay.totals.fatGrams}g`, color: Colors.macros.fat },
                            { label: t("macro.fiberFull"), val: `${currentDay.totals.fiberGrams}g`, color: "#285c9c" },
                          ],
                        ].map((row, rowIdx) => (
                          <View key={rowIdx} className="flex-row gap-2.5">
                            {row.map((m) => (
                              <View
                                key={m.label}
                                className="flex-1 min-w-0 p-3 rounded-[14px] bg-[#f0f4f1] border border-[#e6eae7]"
                              >
                                <View className="flex-row items-center gap-1.5 mb-0.5">
                                  <View
                                    style={{ backgroundColor: m.color }}
                                    className="w-2 h-2 rounded-[2px]"
                                  />
                                  <AppText weight="medium" className="text-[11px] text-[#56605a]">
                                    {m.label}
                                  </AppText>
                                </View>
                                <AppText
                                  weight="semibold"
                                  className="text-sm text-[#121a16]"
                                  style={{ fontVariant: ["tabular-nums"] }}
                                >
                                  {m.val}
                                </AppText>
                              </View>
                            ))}
                          </View>
                        ))}
                      </View>
                    </Surface>
                  </FadeInView>
                )}

                {/* Meal Slots for Active Day */}
                {currentDay && (
                  <FadeInView key={`day-meals-${selectedDayIndex}`} index={1}>
                    <Surface>
                      <CardHead
                        title={t("mealPlanner.dayMenuTitle", { day: formatDayName(currentDay.day, t) })}
                        subtitle={t("mealPlanner.dayMenuSubtitle")}
                      />

                      <View>
                        {currentDay.meals.map((item, idx) => {
                          const slotDisplay = mealLabel(item.slot, language);
                          const reasons =
                            item.selectionReasons && item.selectionReasons.length > 0
                              ? item.selectionReasons
                              : explainRecipeSelection(
                                  item.recipe,
                                  {
                                    slotCalorieTarget: Math.round(
                                      (activePlan.preferences.dailyCalorieTarget || 2000) /
                                        Math.max(1, activePlan.preferences.preferredMealSlots.length)
                                    ),
                                    dailyBudgetIdr: activePlan.preferences.dailyBudgetIdr,
                                    allergies: activePlan.preferences.allergies,
                                    dietaryRestrictions: activePlan.preferences.dietaryRestrictions,
                                  },
                                  language
                                );
                          const verifyNotes =
                            item.ingredientsToVerify && item.ingredientsToVerify.length > 0
                              ? item.ingredientsToVerify
                              : inspectIngredientsToVerify(
                                  item.recipe,
                                  activePlan.preferences.allergies,
                                  language
                                );

                          return (
                            <View
                              key={idx}
                              className={`py-3.5 gap-2.5 ${idx > 0 ? "border-t border-[#e6eae7]" : ""}`}
                            >
                              <View className="flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <PressableScale
                                  onPress={() =>
                                    router.push({
                                      pathname: "/(app)/recipe-detail",
                                      params: { id: item.recipe.id },
                                    })
                                  }
                                  pressedScale={0.99}
                                  className="flex-row items-center gap-3.5 flex-1 min-w-0"
                                  accessibilityRole="button"
                                  accessibilityLabel={t("mealPlanner.viewRecipeA11y", { title: item.recipe.title })}
                                >
                                  <Image
                                    source={dayMealImageSources[idx]}
                                    className="w-16 h-16 rounded-[14px] bg-[#dfe6e1] flex-shrink-0"
                                    resizeMode="cover"
                                    fadeDuration={ANDROID_ZERO_FADE}
                                  />

                                  <View className="flex-1 min-w-0">
                                    <View className="flex-row items-center gap-2 flex-wrap">
                                      <AppText weight="semibold" className="text-[11.5px] text-[#56605a]">
                                        {slotDisplay}
                                      </AppText>
                                      {item.recipe.isPremium && (
                                        <StatusPill tone="warn" label={t("common.premium")} />
                                      )}
                                    </View>
                                    <AppText
                                      weight="semibold"
                                      className="text-[14px] text-[#121a16] mt-0.5"
                                      numberOfLines={1}
                                    >
                                      {item.recipe.title}
                                    </AppText>
                                    <AppText
                                      weight="regular"
                                      className="text-xs text-[#56605a] mt-0.5"
                                      style={{ fontVariant: ["tabular-nums"] }}
                                    >
                                      {item.recipe.calories} kcal · {t("common.minShort", { count: item.recipe.prepTimeMinutes })} ·{" "}
                                      {formatIdr(item.recipe.estimatedCostIdr || 0)}
                                    </AppText>
                                  </View>
                                </PressableScale>

                                <View className="self-end sm:self-center">
                                  <PillButton
                                    label={t("mealPlanner.swapMenuBtn")}
                                    size="sm"
                                    variant="ghost"
                                    icon={<LineIcon name="swap" size={13} color="#121a16" />}
                                    onPress={() =>
                                      openSubstitutionModal(
                                        selectedDayIndex,
                                        item.slot,
                                        item.recipe.id
                                      )
                                    }
                                    accessibilityLabel={t("mealPlanner.swapMenuA11y", { slot: slotDisplay })}
                                  />
                                </View>
                              </View>

                              {/* Selection Reasons & Ingredients to Verify */}
                              {(reasons.length > 0 || verifyNotes.length > 0) && (
                                <View className="pt-2 border-t border-line/60 gap-1.5">
                                  {reasons.length > 0 && (
                                    <View className="flex-row items-start gap-1.5">
                                      <LineIcon name="check" size={13} color="#0e7a52" />
                                      <AppText
                                        weight="medium"
                                        className="text-[11.5px] text-[#121a16] flex-1 leading-4"
                                      >
                                        {reasons.join(" · ")}
                                      </AppText>
                                    </View>
                                  )}
                                  {verifyNotes.map((vn, vIdx) => (
                                    <View key={vIdx} className="flex-row items-start gap-1.5">
                                      <LineIcon name="alert" size={13} color="#946000" />
                                      <AppText
                                        weight="medium"
                                        className="text-[11.5px] text-[#946000] flex-1 leading-4"
                                      >
                                        {t("mealPlanner.verifyPrefix", { ingredient: vn.ingredient, note: vn.note })}
                                      </AppText>
                                    </View>
                                  ))}
                                </View>
                              )}
                            </View>
                          );
                        })}
                      </View>
                    </Surface>
                  </FadeInView>
                )}

                {/* Solver Notes & Wellness Disclaimer */}
                <Surface>
                  <CardHead
                    title={t("mealPlanner.calibrationNotesTitle")}
                  />
                  {activePlan.summary.tradeOffNotes.map((note, idx) => (
                    <ListRow
                      key={idx}
                      first={idx === 0}
                      last={idx === activePlan.summary.tradeOffNotes.length - 1}
                      left={
                        <RowIcon tone="soft">
                          <LineIcon name="sparkle" size={14} color="#0e7a52" />
                        </RowIcon>
                      }
                      title={note}
                    />
                  ))}
                  <View className="mt-3 pt-3 border-t border-[#e6eae7]">
                    <AppText weight="regular" className="text-[11px] text-[#56605a] leading-relaxed">
                      {t("mealPlanner.disclaimer")}
                    </AppText>
                  </View>
                </Surface>
              </>
            ) : (
              /* Shopping List Mode */
              <Surface>
                <CardHead
                  title={t("mealPlanner.shoppingTitle")}
                  subtitle={t("mealPlanner.shoppingSubtitle")}
                  right={
                    checkedShoppingItemIds.length > 0 ? (
                      <PillButton
                        label={t("mealPlanner.clearCheckedBtn", { count: checkedShoppingItemIds.length })}
                        size="sm"
                        variant="soft"
                        onPress={clearCheckedShoppingItems}
                      />
                      ) : <Mascot pose="shop" size={60} />
                  }
                />

                <View className="gap-5">
                  {activePlan.shoppingList.map((cat, catIdx) => (
                    <View key={catIdx}>
                      <View className="flex-row items-center justify-between mb-2">
                        <AppText
                          weight="bold"
                          className="text-xs text-[#0e7a52] uppercase tracking-wider"
                        >
                          {cat.category}
                        </AppText>
                        <AppText
                          weight="regular"
                          className="text-[11px] text-[#56605a]"
                          style={{ fontVariant: ["tabular-nums"] }}
                        >
                          {t("mealPlanner.itemsCount", { count: cat.items.length })}
                        </AppText>
                      </View>
                      <View className="rounded-[18px] bg-[#f0f4f1] border border-[#e6eae7] px-3.5">
                        {cat.items.map((item, itemIdx) => {
                          const isChecked = checkedShoppingItemIds.includes(item.id);
                          return (
                            <PressableScale
                              key={item.id}
                              onPress={() => toggleShoppingItem(item.id)}
                              pressedScale={0.99}
                              className={`min-h-[44px] py-3 flex-row items-center justify-between ${
                                itemIdx > 0 ? "border-t border-[#e6eae7]" : ""
                              }`}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: isChecked }}
                            >
                              <View className="flex-row items-center gap-3 flex-1 pr-2 min-w-0">
                                <View
                                  className={`w-5 h-5 rounded-[6px] border items-center justify-center flex-shrink-0 ${
                                    isChecked
                                      ? "bg-[#0e7a52] border-[#0e7a52]"
                                      : "bg-[#fbfdfc] border-[#d5dbd7]"
                                  }`}
                                >
                                  {isChecked && <LineIcon name="check" size={12} color="#ffffff" />}
                                </View>
                                <AppText
                                  weight={isChecked ? "regular" : "medium"}
                                  className={`text-[13px] flex-1 ${
                                    isChecked
                                      ? "text-[#56605a] line-through"
                                      : "text-[#121a16]"
                                  }`}
                                >
                                  {item.name}
                                </AppText>
                              </View>
                              <AppText
                                weight="semibold"
                                className={`text-xs flex-shrink-0 ${
                                  isChecked ? "text-[#56605a]" : "text-[#0e7a52]"
                                }`}
                                style={{ fontVariant: ["tabular-nums"] }}
                              >
                                {item.amount}
                              </AppText>
                            </PressableScale>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              </Surface>
            )}
          </View>
        )}
      </ScrollView>

      {/* Preferences Configuration Modal */}
      <ModalSheet
        visible={preferenceModalOpen}
        onClose={() => setPreferenceModalOpen(false)}
        variant="dialog"
        showHandle={false}
        accessibilityLabel={t("mealPlanner.prefsModalTitle")}
        contentClassName="w-full max-w-[500px] bg-[#fbfdfc] rounded-[24px] border border-[#e6eae7] p-5 flex-col"
        contentStyle={{ boxShadow: SURFACE_SHADOW } as any}
      >
            <View className="flex-row justify-between items-center mb-4 pb-3 border-b border-[#e6eae7] gap-2 flex-shrink-0">
              <View className="flex-1 min-w-0">
                <AppText weight="semibold" className="text-lg text-[#121a16]">
                  {t("mealPlanner.prefsModalTitle")}
                </AppText>
                <AppText weight="regular" className="text-xs text-[#56605a]">
                  {t("mealPlanner.prefsModalSub")}
                </AppText>
              </View>
              <RingButton
                onPress={() => setPreferenceModalOpen(false)}
                accessibilityLabel={t("mealPlanner.closePrefsA11y")}
              >
                <LineIcon name="close" size={16} color="#121a16" />
              </RingButton>
            </View>

            {plannerNotice?.tone === "bad" && (
              <AppText accessibilityRole="alert" className="text-bad mb-2">{plannerNotice.text}</AppText>
            )}
            <ScrollView showsVerticalScrollIndicator={false} style={{ flexShrink: 1, minHeight: 0 }} className="pr-1">
              {/* Daily Calorie Target */}
              <View className="mb-4">
                <AppText weight="semibold" className="text-xs text-[#121a16] mb-1.5">
                  {t("mealPlanner.calInputLabel")}
                </AppText>
                <TextInput
                  value={calorieInput}
                  onChangeText={setCalorieInput}
                  keyboardType="numeric"
                  style={{ fontSize: 16 }}
                  className="w-full h-11 px-3.5 bg-[#f0f4f1] border border-[#e6eae7] rounded-[14px] text-[#121a16]"
                  placeholder="2000"
                  placeholderTextColor="#7a847e"
                />
              </View>

              {/* Daily Budget Target */}
              <View className="mb-4">
                <AppText weight="semibold" className="text-xs text-[#121a16] mb-1.5">
                  {t("mealPlanner.budgetInputLabel")}
                </AppText>
                <TextInput
                  value={budgetInput}
                  onChangeText={setBudgetInput}
                  keyboardType="numeric"
                  style={{ fontSize: 16 }}
                  className="w-full h-11 px-3.5 bg-[#f0f4f1] border border-[#e6eae7] rounded-[14px] text-[#121a16]"
                  placeholder="50000"
                  placeholderTextColor="#7a847e"
                />
              </View>

              {/* Dietary Restrictions */}
              <View className="mb-4">
                <AppText weight="semibold" className="text-xs text-[#121a16] mb-2">
                  {t("mealPlanner.dietLabel")}
                </AppText>
                <View className="flex-row flex-wrap gap-1.5">
                  {DIETARY_RESTRICTION_OPTIONS.map((opt) => {
                    const isSelected = selectedRestrictions.includes(opt);
                    return (
                      <PressableScale
                        key={opt}
                        onPress={() => {
                          if (isSelected) {
                            setSelectedRestrictions(selectedRestrictions.filter((r) => r !== opt));
                          } else {
                            setSelectedRestrictions([...selectedRestrictions, opt]);
                          }
                        }}
                        className={`min-h-[44px] px-3.5 py-2 rounded-full border justify-center ${
                          isSelected
                            ? "bg-selected border-selected-line"
                            : "bg-[#f0f4f1] border-[#e6eae7]"
                        }`}
                      >
                        <AppText
                          weight="semibold"
                          className={`text-xs ${isSelected ? "text-primary-dark" : "text-ink"}`}
                        >
                          {formatDietOption(opt, language)}
                        </AppText>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>

              {/* Allergens */}
              <View className="mb-4">
                <AppText weight="semibold" className="text-xs text-[#121a16] mb-2">
                  {t("mealPlanner.allergyLabel")}
                </AppText>
                <View className="flex-row flex-wrap gap-1.5">
                  {Array.from(new Set([...COMMON_ALLERGENS, ...selectedAllergies])).map((allergen) => {
                    const isSelected = selectedAllergies.includes(allergen);
                    return (
                      <PressableScale
                        key={allergen}
                        onPress={() => {
                          if (isSelected) {
                            setSelectedAllergies(selectedAllergies.filter((a) => a !== allergen));
                          } else {
                            setSelectedAllergies([...selectedAllergies, allergen]);
                          }
                        }}
                        className={`min-h-[44px] px-3.5 py-2 rounded-full border justify-center ${
                          isSelected
                            ? "bg-[#f3b23c] border-[#f3b23c]"
                            : "bg-[#f0f4f1] border-[#e6eae7]"
                        }`}
                      >
                        <AppText
                          weight="semibold"
                          className={`text-xs ${isSelected ? "text-[#1b1406]" : "text-[#121a16]"}`}
                        >
                          {formatAllergenOption(allergen, language)}
                        </AppText>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>

              {/* Available Pantry Ingredients */}
              <View className="mb-5">
                <AppText weight="semibold" className="text-xs text-[#121a16] mb-1.5">
                  {t("mealPlanner.pantryLabel")}
                </AppText>
                <TextInput
                  value={pantryInput}
                  onChangeText={setPantryInput}
                  style={{ fontSize: 16 }}
                  className="w-full h-11 px-3.5 bg-[#f0f4f1] border border-[#e6eae7] rounded-[14px] text-[#121a16]"
                  placeholder={t("mealPlanner.pantryPlaceholder")}
                  placeholderTextColor="#7a847e"
                />
              </View>
            </ScrollView>

            <View className="pt-4 border-t border-[#e6eae7] flex-row justify-end flex-wrap gap-2.5 flex-shrink-0">
              <PillButton
                label={t("mealPlanner.cancelBtn")}
                variant="soft"
                onPress={() => setPreferenceModalOpen(false)}
              />
              <PillButton
                label={isGenerating ? t("mealPlanner.generatingShortBtn") : t("mealPlanner.generateNewBtn")}
                variant="primary"
                icon={<LineIcon name="sparkle" size={14} color="#ffffff" />}
                onPress={handleGenerateSubmit}
                disabled={isGenerating}
              />
            </View>
      </ModalSheet>

      {/* Substitution Modal */}
      <ModalSheet
        visible={substitutionModal.isOpen}
        onClose={closeSubstitutionModal}
        variant="dialog"
        showHandle={false}
        accessibilityLabel={t("mealPlanner.subModalTitle", { slot: mealLabel(substitutionModal.slot || "", language) })}
        contentClassName="w-full max-w-[480px] bg-[#fbfdfc] rounded-[24px] border border-[#e6eae7] p-5 flex-col"
        contentStyle={{ boxShadow: SURFACE_SHADOW } as any}
      >
            <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-[#e6eae7] gap-2 flex-shrink-0">
              <View className="flex-1 min-w-0">
                <AppText weight="semibold" className="text-base text-[#121a16]">
                  {t("mealPlanner.subModalTitle", { slot: mealLabel(substitutionModal.slot || "", language) })}
                </AppText>
                <AppText weight="regular" className="text-xs text-[#56605a]">
                  {t("mealPlanner.subModalSub")}
                </AppText>
              </View>
              <RingButton
                onPress={closeSubstitutionModal}
                accessibilityLabel={t("mealPlanner.closeSubA11y")}
              >
                <LineIcon name="close" size={16} color="#121a16" />
              </RingButton>
            </View>

            {plannerNotice?.tone === "bad" && (
              <AppText accessibilityRole="alert" className="text-bad mb-2">{plannerNotice.text}</AppText>
            )}
            {substitutionModal.isLoading ? (
              <View className="py-12 items-center justify-center">
                <ActivityIndicator size="large" color="#0e7a52" />
                <AppText weight="medium" className="text-xs text-[#56605a] mt-2">
                  {t("mealPlanner.searchingAlts")}
                </AppText>
              </View>
            ) : substitutionModal.candidates.length === 0 ? (
              <View className="py-10 items-center">
                <AppText weight="regular" className="text-xs text-[#56605a] text-center">
                  {t("mealPlanner.noAltsFound")}
                </AppText>
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} style={{ flexShrink: 1, minHeight: 0 }}>
                {substitutionModal.candidates.map((cand, idx) => (
                  <ListRow
                    key={idx}
                    first={idx === 0}
                    last={idx === substitutionModal.candidates.length - 1}
                    title={cand.recipe.title}
                    subtitle={`${cand.recipe.calories} kcal · ${formatIdr(cand.recipe.estimatedCostIdr || 0)} (${cand.calorieDiff > 0 ? `+${cand.calorieDiff}` : cand.calorieDiff} kcal)`}
                    right={
                      <PillButton
                        label={t("mealPlanner.chooseBtn")}
                        size="sm"
                        variant="primary"
                        disabled={isLoading}
                        onPress={() => void replaceMeal(cand.recipe.id).catch((error) => {
                          showPlannerFeedback("bad", error.message || t("mealPlanner.errReplace"));
                        })}
                      />
                    }
                  />
                ))}
              </ScrollView>
            )}
      </ModalSheet>
    </ScreenWrapper>
  );
}
