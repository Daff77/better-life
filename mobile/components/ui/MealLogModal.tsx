import { FoodPostLinks } from "@/components/FoodPostLinks";
import { FoodPostPhoto } from "@/components/FoodPostPhoto";
import { postedMealId } from "@/lib/postedMeal";
import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Image,
  Pressable,
  ScrollView,
  TextInput,
  Platform,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { MotionCurves, MotionDurations } from "@/constants/AnimationTokens";
import { MealCheck, MealPressable } from "./MealFeedback";
import { AnimatedNumber } from "./AnimatedNumber";
import { AppText } from "./AppText";
import { ModalSheet } from "./ModalSheet";
import { PressableScale } from "./PressableScale";
import { LineIcon } from "./LineIcon";
import { RingButton, PillButton, MixBar, StatusPill, SURFACE_SHADOW } from "./Surface";
import { getMealLogImage } from "@/constants/Assets";
import { resolveRecipeDisplayImageUrl } from "@/lib/catalogImage";
import { Colors } from "@/constants/DesignTokens";
import { mealLabel } from "@/constants/MealLabels";
import type { FoodItem } from "@/data/mockRecipes";
import { favoriteToFoodItem, useFavoritesStore } from "@/stores/useFavoritesStore";
import { useRecipes } from "@/hooks/useRecipesQuery";
import { JournalCategory, JournalEntry } from "@/lib/schemas";
import { useJournalStore } from "@/stores/useJournalStore";
import { useActivityIdentity } from "@/hooks/useActivityIdentity";
import { useTranslation, type TranslationKey } from "@/lib/i18n";

export interface MealLogModalProps {
  visible: boolean;
  meal: FoodItem | null;
  nutritionNotice?: string | null;
  isModifiedRecipe?: boolean;
  onClose: () => void;
  onSuccess?: (entry: JournalEntry) => void;
}

const MEAL_TYPE_ROWS: JournalCategory[][] = [
  ["Breakfast", "Lunch"],
  ["Dinner", "Snack"],
];
const MACRO = Colors.macros;
const tnum = { fontVariant: ["tabular-nums" as const] };
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

function buildQuickMenuPresets(t: TranslateFn): Record<string, FoodItem[]> {
  return {
    Breakfast: [
      {
        id: "id-bubur-ayam",
        title: t("mealModal.preset.bubur.title"),
        category: "Breakfast",
        calories: 340,
        prepTimeMinutes: 10,
        difficulty: "Easy",
        description: t("mealModal.preset.bubur.desc"),
        svgIcon: "Breakfast",
        nutrition: { proteinGrams: 22, carbsGrams: 42, fatGrams: 8, fiberGrams: 4 },
        ingredients: [],
        instructions: [],
      },
      {
        id: "id-nasi-uduk-telur",
        title: t("mealModal.preset.uduk.title"),
        category: "Breakfast",
        calories: 410,
        prepTimeMinutes: 10,
        difficulty: "Easy",
        description: t("mealModal.preset.uduk.desc"),
        svgIcon: "Breakfast",
        nutrition: { proteinGrams: 16, carbsGrams: 48, fatGrams: 16, fiberGrams: 5 },
        ingredients: [],
        instructions: [],
      },
    ],
    Lunch: [
      {
        id: "id-nasi-merah-ayam-bakar",
        title: t("mealModal.preset.nasimerah.title"),
        category: "Lunch",
        calories: 520,
        prepTimeMinutes: 20,
        difficulty: "Easy",
        description: t("mealModal.preset.nasimerah.desc"),
        svgIcon: "Lunch",
        nutrition: { proteinGrams: 42, carbsGrams: 54, fatGrams: 14, fiberGrams: 8 },
        ingredients: [],
        instructions: [],
      },
      {
        id: "id-gado-gado-telur",
        title: t("mealModal.preset.gadogado.title"),
        category: "Lunch",
        calories: 480,
        prepTimeMinutes: 15,
        difficulty: "Easy",
        description: t("mealModal.preset.gadogado.desc"),
        svgIcon: "Lunch",
        nutrition: { proteinGrams: 24, carbsGrams: 44, fatGrams: 22, fiberGrams: 11 },
        ingredients: [],
        instructions: [],
      },
    ],
    Dinner: [
      {
        id: "id-capcay-ayam",
        title: t("mealModal.preset.capcay.title"),
        category: "Dinner",
        calories: 430,
        prepTimeMinutes: 15,
        difficulty: "Easy",
        description: t("mealModal.preset.capcay.desc"),
        svgIcon: "Dinner",
        nutrition: { proteinGrams: 30, carbsGrams: 46, fatGrams: 12, fiberGrams: 9 },
        ingredients: [],
        instructions: [],
      },
    ],
    Snack: [
      {
        id: "id-pisang-rebus-keju",
        title: t("mealModal.preset.pisang.title"),
        category: "Snack",
        calories: 175,
        prepTimeMinutes: 5,
        difficulty: "Easy",
        description: t("mealModal.preset.pisang.desc"),
        svgIcon: "Snacks",
        nutrition: { proteinGrams: 4, carbsGrams: 34, fatGrams: 3, fiberGrams: 6 },
        ingredients: [],
        instructions: [],
      },
      {
        id: "id-buah-potong",
        title: t("mealModal.preset.buah.title"),
        category: "Snack",
        calories: 115,
        prepTimeMinutes: 3,
        difficulty: "Easy",
        description: t("mealModal.preset.buah.desc"),
        svgIcon: "Snacks",
        nutrition: { proteinGrams: 2, carbsGrams: 26, fatGrams: 1, fiberGrams: 5 },
        ingredients: [],
        instructions: [],
      },
    ],
    Drink: [
      {
        id: "id-jus-alpukat",
        title: t("mealModal.preset.alpukat.title"),
        category: "Drink",
        calories: 165,
        prepTimeMinutes: 5,
        difficulty: "Easy",
        description: t("mealModal.preset.alpukat.desc"),
        svgIcon: "Drinks",
        nutrition: { proteinGrams: 4, carbsGrams: 14, fatGrams: 11, fiberGrams: 6 },
        ingredients: [],
        instructions: [],
      },
      {
        id: "id-kopi-susu-oat",
        title: t("mealModal.preset.kopi.title"),
        category: "Drink",
        calories: 140,
        prepTimeMinutes: 4,
        difficulty: "Easy",
        description: t("mealModal.preset.kopi.desc"),
        svgIcon: "Drinks",
        nutrition: { proteinGrams: 5, carbsGrams: 21, fatGrams: 4, fiberGrams: 2 },
        ingredients: [],
        instructions: [],
      },
      {
        id: "id-smoothie-pisang-berry",
        title: t("mealModal.preset.smoothie.title"),
        category: "Drink",
        calories: 195,
        prepTimeMinutes: 5,
        difficulty: "Easy",
        description: t("mealModal.preset.smoothie.desc"),
        svgIcon: "Drinks",
        nutrition: { proteinGrams: 8, carbsGrams: 32, fatGrams: 4, fiberGrams: 6 },
        ingredients: [],
        instructions: [],
      },
      {
        id: "id-air-kelapa",
        title: t("mealModal.preset.kelapa.title"),
        category: "Drink",
        calories: 85,
        prepTimeMinutes: 2,
        difficulty: "Easy",
        description: t("mealModal.preset.kelapa.desc"),
        svgIcon: "Drinks",
        nutrition: { proteinGrams: 2, carbsGrams: 18, fatGrams: 1, fiberGrams: 3 },
        ingredients: [],
        instructions: [],
      },
    ],
  };
}

export const MealLogModal: React.FC<MealLogModalProps> = React.memo(({
  visible,
  meal,
  nutritionNotice,
  isModifiedRecipe = false,
  onClose,
  onSuccess,
}) => {
  const { language, t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  const pinFooter = windowHeight >= 620;
  const [quantity, setQuantity] = useState<number>(1);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const favorites = useFavoritesStore(state => state.favorites);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const markImageFailed = (uri: string) => {
    setFailedUrls(prev => prev[uri] ? prev : { ...prev, [uri]: true });
  };
  const reduced = useReducedMotion();
  const quantityOffset = useSharedValue(0);
  const quantityStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: quantityOffset.value }],
  }));
  const [selectedMealType, setSelectedMealType] = useState<JournalCategory | null>(null);
  const [activeMeal, setActiveMeal] = useState<FoodItem | null>(null);
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [customTitle, setCustomTitle] = useState<string>("");
  const [customCaloriesInput, setCustomCaloriesInput] = useState<string>("");

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [confirmation, setConfirmation] = useState<{
    entry: JournalEntry;
    mealType: JournalCategory;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { date: today } = useActivityIdentity();
  const journalDate = useJournalStore((state) => state.activeDate) || today;
  const postId = postedMealId(meal?.id);
  const isSlotTrigger = /^custom-(breakfast|lunch|dinner|snack|drink)$/.test(meal?.id ?? "");
  const isDrinkSlot = meal?.id === "custom-drink" || meal?.category === "Drink" || meal?.svgIcon === "Drinks";

  const quickPresets = useMemo(() => buildQuickMenuPresets(t), [t]);

  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
  }, [visible, meal]);

  useEffect(() => {
    if (!visible) setFailedUrls(prev => Object.keys(prev).length ? {} : prev);
    if (visible && meal) {
      setQuantity(1);
      setIsSubmitting(false);
      setConfirmation(null);
      setErrorMessage(null);
      setIsCustomMode(false);
      setFavoritesOnly(false);

      const initialCategory: JournalCategory =
        meal.category === "Breakfast" ||
        meal.category === "Lunch" ||
        meal.category === "Dinner" ||
        meal.category === "Snack"
          ? meal.category
          : "Snack";

      setSelectedMealType(initialCategory);

      if (isSlotTrigger) {
        const presetKey = meal.id === "custom-drink" ? "Drink" : initialCategory;
        const presets = quickPresets[presetKey] || quickPresets.Breakfast;
        const firstPreset = presets[0] || meal;
        setActiveMeal(firstPreset);
        setCustomTitle(firstPreset.title);
        setCustomCaloriesInput(String(firstPreset.calories));
      } else {
        setActiveMeal(meal);
        setCustomTitle(meal.title);
        setCustomCaloriesInput(String(meal.calories));
      }
    }
  }, [visible, meal, isSlotTrigger, quickPresets]);

  const currentMeal = activeMeal || meal;

  const { data: recipes, customIds } = useRecipes();
  const recipeIdSet = useMemo(() => new Set(recipes.map((r) => r.id)), [recipes]);
  const menuOptions = useMemo(() => {
    if (!meal || postId) return [];
    if (favoritesOnly) return favorites.map(fav =>
      recipes.find(recipe => recipe.id === fav.itemId) ?? favoriteToFoodItem(fav)
    );
    const key = isDrinkSlot ? "Drink" : selectedMealType || "Breakfast";
    const presets = quickPresets[key] ?? [];
    const list = [...presets, ...recipes.filter((recipe) => recipe.category === key)];
    // When opened with a modified cooking snapshot, keep it first and exclude the unmodified copy.
    if (!isSlotTrigger && isModifiedRecipe) {
      return [meal, ...list.filter((item) => item.id !== meal.id)];
    }
    if (!isSlotTrigger && !list.some((item) => item.id === meal.id)) {
      return [meal, ...list];
    }
    return list;
  }, [meal, postId, isDrinkSlot, selectedMealType, isSlotTrigger, isModifiedRecipe, recipes, favoritesOnly, favorites, quickPresets]);

  const menuImageSources = useMemo(
    () =>
      menuOptions.map((item) => {
        const displayUrl = resolveRecipeDisplayImageUrl({
          id: item.id,
          imageUrl: item.imageUrl,
          isCustom: recipeIdSet.has(item.id) ? customIds.has(item.id) : undefined,
        });
        return displayUrl && !failedUrls[displayUrl]
          ? { uri: displayUrl }
          : getMealLogImage(item.svgIcon === "Drinks" ? "Drinks" : item.category);
      }),
    [menuOptions, recipeIdSet, customIds, failedUrls]
  );

  const heroImageUrl = useMemo(
    () =>
      currentMeal
        ? resolveRecipeDisplayImageUrl({
            id: currentMeal.id,
            imageUrl: currentMeal.imageUrl,
            isCustom: recipeIdSet.has(currentMeal.id) ? customIds.has(currentMeal.id) : undefined,
          })
        : undefined,
    [currentMeal?.id, currentMeal?.imageUrl, recipeIdSet, customIds]
  );

  const heroImageSource = useMemo(() => {
    if (!currentMeal) return getMealLogImage("Breakfast");
    if (!isCustomMode && heroImageUrl && !failedUrls[heroImageUrl]) {
      return { uri: heroImageUrl };
    }
    return getMealLogImage(
      isDrinkSlot || currentMeal.svgIcon === "Drinks"
        ? "Drinks"
        : selectedMealType || currentMeal.category
    );
  }, [
    isCustomMode,
    heroImageUrl,
    failedUrls,
    currentMeal?.svgIcon,
    currentMeal?.category,
    isDrinkSlot,
    selectedMealType,
  ]);

  const perServingGrams = useMemo(() => {
    if (isCustomMode || !currentMeal?.ingredients?.length) return null;
    let sum = 0;
    for (const ing of currentMeal.ingredients) {
      const m = /^(\d+(?:[.,]\d+)?)\s*g(?:ram)?$/i.exec((ing.amount || "").trim());
      if (!m) return null;
      const val = Number(m[1].replace(",", "."));
      if (!Number.isFinite(val) || val <= 0) return null;
      sum += val;
    }
    return sum > 0 ? Math.round(sum) : null;
  }, [isCustomMode, currentMeal?.ingredients]);

  if (!meal || !currentMeal) return null;

  const resolvedTitle = isCustomMode
    ? customTitle.trim()
    : currentMeal.title;

  const parsedCustomKcal = parseInt(customCaloriesInput.replace(/[^0-9]/g, ""), 10);
  const baseCalories = isCustomMode
    ? Number.isFinite(parsedCustomKcal) && parsedCustomKcal > 0
      ? parsedCustomKcal
      : 0
    : currentMeal.calories || 0;

  const totalCalories = Math.round(baseCalories * quantity);

  const portionSummaryText = postId
    ? `${quantity} × ${currentMeal.description}`
    : perServingGrams
    ? `${quantity} × ${perServingGrams} g = ${Math.round(perServingGrams * quantity)} g`
    : t("mealModal.portionOneSummary", { qty: quantity });

  const calorieRatio =
    isCustomMode && currentMeal.calories > 0 ? baseCalories / currentMeal.calories : 1;

  const scaledProtein =
    Math.round((currentMeal.nutrition?.proteinGrams ?? 0) * calorieRatio * quantity * 10) / 10;
  const scaledCarbs =
    Math.round((currentMeal.nutrition?.carbsGrams ?? 0) * calorieRatio * quantity * 10) / 10;
  const scaledFat =
    Math.round((currentMeal.nutrition?.fatGrams ?? 0) * calorieRatio * quantity * 10) / 10;
  const scaledFiber =
    Math.round((currentMeal.nutrition?.fiberGrams ?? 0) * calorieRatio * quantity * 10) / 10;

  const macroItems = [
    { key: "p", label: t("macro.protein"), grams: scaledProtein, color: MACRO.protein },
    { key: "c", label: t("macro.carbs"), grams: scaledCarbs, color: MACRO.carbs },
    { key: "f", label: t("macro.fat"), grams: scaledFat, color: MACRO.fat },
    { key: "fb", label: t("macro.fiber"), grams: scaledFiber, color: MACRO.fiber },
  ];

  const isFormValid =
    !!selectedMealType &&
    quantity > 0 &&
    resolvedTitle.trim().length > 0 &&
    baseCalories > 0 &&
    !isSubmitting;

  const handleSelectPreset = (item: FoodItem) => {
    setIsCustomMode(false);
    setActiveMeal(item);
    setCustomTitle(item.title);
    setCustomCaloriesInput(String(item.calories));
  };

  const handleEnableCustomMode = () => {
    if (!isCustomMode) {
      setIsCustomMode(true);
      setCustomTitle(currentMeal.title);
      setCustomCaloriesInput(String(currentMeal.calories));
    } else {
      setIsCustomMode(false);
    }
  };

  const handleMealTimeChange = (type: JournalCategory) => {
    setSelectedMealType(type);
    if (favoritesOnly) return;
    if (
      isSlotTrigger &&
      !isDrinkSlot &&
      !isCustomMode &&
      activeMeal?.id === quickPresets[selectedMealType || "Breakfast"]?.[0]?.id
    ) {
      const nextList = quickPresets[type] || [];
      if (nextList.length > 0) {
        setActiveMeal(nextList[0]);
        setCustomTitle(nextList[0].title);
        setCustomCaloriesInput(String(nextList[0].calories));
      }
    }
  };

  const adjustPortion = (step: 0.5 | -0.5) => {
    setQuantity((q) => Math.max(0.5, Math.min(10, q + step)));
    if (!reduced) {
      quantityOffset.value = step > 0 ? 4 : -4;
      quantityOffset.value = withTiming(0, {
        duration: MotionDurations.micro,
        easing: Easing.bezier(...MotionCurves.out),
      });
    }
  };

  const handleLog = async () => {
    if (!isFormValid || isSubmitting || !selectedMealType) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const baseCostIdr = isCustomMode ? 0 : currentMeal.estimatedCostIdr ?? 0;
      const scaledCostIdr = Math.max(0, Math.round(baseCostIdr * quantity));

      const entry = await useJournalStore.getState().addEntry({
        mealId: isCustomMode ? `custom-${Date.now()}` : currentMeal.id,
        title: resolvedTitle,
        category: selectedMealType,
        calories: totalCalories,
        baseCalories,
        quantity,
        proteinGrams: scaledProtein,
        carbsGrams: scaledCarbs,
        fatGrams: scaledFat,
        fiberGrams: scaledFiber,
        estimatedCostIdr: scaledCostIdr,
      }, journalDate);

      setConfirmation({
        entry,
        mealType: selectedMealType,
      });

      if (onSuccess) {
        onSuccess(entry);
      }

      closeTimer.current = setTimeout(() => {
        setIsSubmitting(false);
        onClose();
      }, 650);
    } catch {
      setIsSubmitting(false);
      setErrorMessage(t("mealModal.saveError"));
    }
  };

  const bottomPadding = Platform.OS === "web" ? 20 : Math.max(insets.bottom, 16);

  const submitButton = (
    <PillButton
      label={isSubmitting ? t("common.saving") : t("common.save")}
      variant="primary"
      disabled={!isFormValid}
      onPress={handleLog}
      className="w-full"
      accessibilityLabel={t("common.save")}
    />
  );

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      accessibilityLabel={t("mealModal.titleToday")}
      contentClassName="w-full max-w-[480px] bg-card rounded-t-[26px] sm:rounded-[26px] border-t sm:border border-line overflow-hidden"
      contentStyle={SURFACE_SHADOW ? ({ boxShadow: SURFACE_SHADOW } as ViewStyle) : undefined}
    >
      <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
        {/* Header */}
        <View className="flex-row justify-between items-center px-5 pt-2 pb-3 border-b border-line flex-shrink-0 gap-2">
          <AppText
            weight="semibold"
            numberOfLines={2}
            className="text-[19px] text-ink flex-1 min-w-0"
            style={{ letterSpacing: -0.3 }}
          >
            {journalDate === today
              ? t("mealModal.titleToday")
              : t("mealModal.titleDate", { date: journalDate })}
          </AppText>
          <RingButton icon="close" accessibilityLabel={t("common.close")} onPress={onClose} />
        </View>

        <ScrollView
          style={{ flexShrink: 1, minHeight: 0 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 14,
            paddingBottom: pinFooter && !confirmation ? 16 : bottomPadding,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
              {confirmation ? (
                <View accessibilityLiveRegion="polite" className="my-5 p-6 rounded-[20px] bg-primary-light items-center justify-center">
                  <View className="w-12 h-12 rounded-full bg-primary items-center justify-center mb-3">
                    <MealCheck size={22} color="#ffffff" strokeWidth={2.4} />
                  </View>
                  <AppText weight="bold" className="text-[17px] text-primary-text">
                    {t("mealModal.loggedIn", {
                      slot: mealLabel(confirmation.mealType, language),
                    })}
                  </AppText>
                  <AppText weight="semibold" className="text-[13px] text-ink mt-1 text-center" style={tnum}>
                    {confirmation.entry.title} · +{confirmation.entry.calories} kcal
                  </AppText>
                </View>
              ) : (
                <View className="gap-3.5">
                  {errorMessage && (
                    <View className="p-3 bg-bad-soft rounded-2xl">
                      <AppText weight="semibold" className="text-xs text-bad text-center">
                        {errorMessage}
                      </AppText>
                    </View>
                  )}

                  {Boolean(nutritionNotice) && !isCustomMode && (!activeMeal || activeMeal.id === meal.id) && (
                    <View
                      accessibilityRole="alert"
                      className="p-3 bg-warn-soft border border-warn/20 rounded-2xl flex-row items-start gap-2"
                    >
                      <LineIcon name="alert" size={15} color="#8f4e00" />
                      <AppText weight="medium" className="text-xs text-warn flex-1 leading-relaxed">
                        {nutritionNotice}
                      </AppText>
                    </View>
                  )}

                  {isSlotTrigger && (
                    <FoodPostLinks mealTime={selectedMealType ?? undefined} onNavigate={onClose} />
                  )}
                  {isSlotTrigger && (
                    <View className="flex-row flex-wrap gap-2">
                      <PillButton
                        label={t("mealModal.search")}
                        icon="search"
                        accessibilityLabel={t("mealModal.searchA11y")}
                        onPress={() => {
                          onClose();
                          router.push("/(app)/(tabs)/meals");
                        }}
                      />
                      <PillButton
                        label={t("mealModal.favorite")}
                        variant={favoritesOnly ? "soft" : "plain"}
                        accessibilityLabel={t("mealModal.favorite")}
                        onPress={() => setFavoritesOnly(prev => !prev)}
                      />
                      <PillButton
                        label={t("mealModal.photo")}
                        icon="camera"
                        accessibilityLabel={t("mealModal.photoA11y")}
                        onPress={() => {
                          onClose();
                          router.push({ pathname: "/(app)/assistant", params: {
                            mode: "photo", mealTime: selectedMealType ?? "Lunch", date: journalDate,
                          } });
                        }}
                      />
                    </View>
                  )}
                  {!postId && <View>
                    <View className="flex-row items-center justify-between gap-1 mb-2">
                      <AppText weight="semibold" className="flex-1 min-w-0 text-[13px] text-ink">
                        {favoritesOnly
                          ? t("mealModal.favTitle")
                          : isDrinkSlot
                          ? t("mealModal.pickDrinkTitle")
                          : t("mealModal.slotMenuTitle", {
                              slot: mealLabel(selectedMealType || "Breakfast", language).toLowerCase(),
                            })}
                      </AppText>
                      <Pressable
                        onPress={handleEnableCustomMode}
                        className="min-h-[44px] px-2 flex-row items-center justify-center gap-1"
                        accessibilityRole="button"
                        accessibilityLabel={
                          isCustomMode
                            ? t("mealModal.pickFromListA11y")
                            : t("mealModal.typeCustomA11y")
                        }
                      >
                        <LineIcon name="edit" size={12} color="#0e7a52" strokeWidth={2} />
                        <AppText weight="semibold" className="text-[12px] text-primary-text">
                          {isCustomMode
                            ? t("mealModal.pickFromList")
                            : t("mealModal.typeCustom")}
                        </AppText>
                      </Pressable>
                    </View>
                    {favoritesOnly && !menuOptions.length && (
                      <AppText className="text-muted text-sm">
                        {t("mealModal.emptyFavorites")}
                      </AppText>
                    )}

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8, paddingRight: 4 }}
                    >
                      {menuOptions.map((item, idx) => {
                        const isSelected = !isCustomMode && currentMeal.id === item.id;
                        return (
                          <PressableScale
                            key={item.id}
                            onPress={() => handleSelectPreset(item)}
                            pressedScale={0.96}
                            className={`px-3 py-2 rounded-[14px] flex-row items-center gap-2 border ${
                              isSelected
                                ? "bg-primary-light border-primary"
                                : "bg-card border-line"
                            }`}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            accessibilityLabel={t("mealModal.selectOptionA11y", {
                              title: item.title,
                              calories: item.calories,
                            })}
                          >
                            <View className="w-6 h-6 rounded-[7px] overflow-hidden bg-card-2 flex-shrink-0 border border-line">
                              <Image
                                source={menuImageSources[idx]}
                                style={FULL_IMAGE_STYLE}
                                resizeMode="cover"
                                fadeDuration={ANDROID_ZERO_FADE}
                                onError={() => {
                                  if (item.imageUrl) {
                                    markImageFailed(item.imageUrl);
                                  }
                                }}
                              />
                            </View>
                            <View>
                              <AppText
                                weight="semibold"
                                numberOfLines={1}
                                className={`text-[12.5px] ${
                                  isSelected ? "text-primary-text" : "text-ink"
                                }`}
                                style={{ maxWidth: 145 }}
                              >
                                {item.title}
                              </AppText>
                              <AppText
                                weight="medium"
                                className="text-[10.5px] text-muted"
                                style={tnum}
                              >
                                {item.calories} kcal
                              </AppText>
                            </View>
                          </PressableScale>
                        );
                      })}
                    </ScrollView>
                  </View>}

                  {/* Selected food and nutrition for the chosen quantity. */}
                  <View className="rounded-[18px] bg-card-2 border border-line p-3.5">
                    <View className="flex-row items-center">
                      <View className="w-14 h-14 rounded-[14px] bg-card items-center justify-center mr-3 overflow-hidden flex-shrink-0 border border-line">
                        {postId ? <FoodPostPhoto id={postId} title={currentMeal.title} /> : <Image
                          source={heroImageSource}
                          style={FULL_IMAGE_STYLE}
                          resizeMode="cover"
                          fadeDuration={ANDROID_ZERO_FADE}
                          onError={() => {
                            if (!isCustomMode && currentMeal.imageUrl) {
                              markImageFailed(currentMeal.imageUrl);
                            }
                          }}
                        />}
                      </View>

                      <View className="flex-1 min-w-0 mr-2.5">
                        <StatusPill
                          label={
                            isDrinkSlot
                              ? mealLabel("Drink", language)
                              : mealLabel(selectedMealType || currentMeal.category, language)
                          }
                          tone="accent"
                          dot={false}
                        />
                        <AppText
                          weight="semibold"
                          className="text-[15.5px] text-ink leading-5 mt-1"
                        >
                          {resolvedTitle}
                        </AppText>
                      </View>

                      <View className="items-end flex-shrink-0">
                        <AnimatedNumber
                          value={totalCalories}
                          animateOnMount={false}
                          duration={200}
                          weight="bold"
                          className="text-[24px] text-primary-text"
                          style={[tnum, { letterSpacing: -0.5, lineHeight: 26 }]}
                        />
                        <AppText weight="semibold" className="text-[11.5px] text-muted">
                          kcal
                        </AppText>
                      </View>
                    </View>

                    {/* Optional Inline Custom Food Name & Calorie Editor */}
                    {isCustomMode && (
                      <View className="mt-3 pt-3 border-t border-line gap-2">
                        <View className="flex-row gap-2">
                          <View className="flex-[2]">
                            <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                              {t("mealModal.customNameLabel")}
                            </AppText>
                            <TextInput
                              value={customTitle}
                              onChangeText={setCustomTitle}
                              placeholder={t("mealModal.customNamePlaceholder")}
                              placeholderTextColor="#8c9690"
                              className="h-11 px-3 rounded-[12px] bg-card border border-line text-[16px] text-ink"
                              style={{ fontFamily: "Urbanist-SemiBold" }}
                            />
                          </View>
                          <View className="flex-1">
                            <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                              {t("mealModal.customKcalLabel")}
                            </AppText>
                            <TextInput
                              value={customCaloriesInput}
                              onChangeText={setCustomCaloriesInput}
                              keyboardType="numeric"
                              placeholder="250"
                              placeholderTextColor="#8c9690"
                              className="h-11 px-3 rounded-[12px] bg-card border border-line text-[16px] text-ink"
                              style={[{ fontFamily: "Urbanist-Bold" }, tnum]}
                            />
                          </View>
                        </View>
                      </View>
                    )}

                    {/* Accurate 4-Nutrient Bar Chart + Matching 4-Item Legend */}
                    <View className="mt-3 pt-2.5 border-t border-line">
                      <MixBar
                        height={8}
                        minSegmentWidth={6}
                        accessibilityLabel={t("mealModal.mixBarA11y", {
                          p: scaledProtein,
                          c: scaledCarbs,
                          f: scaledFat,
                          fb: scaledFiber,
                        })}
                        segments={macroItems.map((m) => ({
                          key: m.key,
                          label: m.label,
                          value: m.grams,
                          color: m.color,
                        }))}
                      />
                      <View className="flex-row items-center justify-between flex-wrap gap-y-1 mt-2">
                        {macroItems.map((m) => (
                          <View key={m.key} className="flex-row items-center gap-1.5">
                            <View className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
                            <AppText weight="medium" className="text-[11.5px] text-muted">
                              {m.label}
                            </AppText>
                            <AppText weight="bold" className="text-[12px] text-ink" style={tnum}>
                              {m.grams}g
                            </AppText>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>

                  {/* 2. Single Unified Portion Control */}
                  <View className="rounded-[18px] bg-card border border-line px-3.5 py-2.5 gap-2">
                    <View className="flex-row justify-between items-center gap-2">
                      <View className="flex-1 min-w-0">
                        <AppText weight="semibold" className="text-[14.5px] text-ink">
                          {t("mealModal.portionTitle")}
                        </AppText>
                        <AppText weight="medium" className="text-[11.5px] text-muted mt-0.5" style={tnum}>
                          {portionSummaryText}
                        </AppText>
                      </View>

                      <View className="flex-row items-center bg-card-2 border border-line rounded-full p-1 gap-1 flex-shrink-0">
                        <MealPressable
                          onPress={() => adjustPortion(-0.5)}
                          pressedScale={0.93}
                          disabled={quantity <= 0.5 || isSubmitting}
                          className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                          accessibilityRole="button"
                          accessibilityLabel={t("mealModal.decreasePortionA11y")}
                        >
                          <LineIcon
                            name="minus"
                            size={15}
                            color={quantity <= 0.5 ? "#9aa39e" : "#121a16"}
                            strokeWidth={2.2}
                          />
                        </MealPressable>

                        <View className="w-14 items-center justify-center px-1">
                          <Animated.View style={quantityStyle}>
                            <AppText weight="bold" className="text-[15px] text-ink" style={tnum} accessibilityLiveRegion="polite">
                              {quantity}x
                            </AppText>
                          </Animated.View>
                          <AppText weight="medium" className="text-[10px] text-muted -mt-0.5">
                            {t("mealModal.portionUnit")}
                          </AppText>
                        </View>

                        <MealPressable
                          onPress={() => adjustPortion(0.5)}
                          pressedScale={0.93}
                          disabled={quantity >= 10 || isSubmitting}
                          className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                          accessibilityRole="button"
                          accessibilityLabel={t("mealModal.increasePortionA11y")}
                        >
                          <LineIcon
                            name="plus"
                            size={15}
                            color={quantity >= 10 ? "#9aa39e" : "#121a16"}
                            strokeWidth={2.2}
                          />
                        </MealPressable>
                      </View>
                    </View>
                  </View>

                  {/* 3. Meal Time Selection: Clean 2x2 Grid */}
                  <View>
                    <AppText weight="semibold" className="text-[13.5px] text-ink mb-2">
                      {t("mealModal.mealTimeTitle")}
                    </AppText>

                    <View className="gap-2">
                      {MEAL_TYPE_ROWS.map((row, rowIdx) => (
                        <View key={rowIdx} className="flex-row gap-2">
                          {row.map((type) => {
                            const isSelected = selectedMealType === type;
                            const label = mealLabel(type, language);
                            return (
                              <MealPressable
                                key={type}
                                onPress={() => handleMealTimeChange(type)}
                                disabled={isSubmitting}
                                pressedScale={0.97}
                                className={`flex-1 min-h-[46px] px-2.5 py-1.5 rounded-[14px] flex-row items-center gap-2 border ${
                                  isSelected ? "bg-selected border-selected-line" : "bg-card border-line-2"
                                }`}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isSelected }}
                                accessibilityLabel={t("mealModal.logAsA11y", { slot: label })}
                              >
                                {!postId && <View className="w-7 h-7 rounded-[8px] overflow-hidden bg-card-2 flex-shrink-0 border border-line">
                                  <Image
                                    source={getMealLogImage(type)}
                                    style={FULL_IMAGE_STYLE}
                                    resizeMode="cover"
                                    fadeDuration={ANDROID_ZERO_FADE}
                                  />
                                </View>}
                                <AppText
                                  weight="semibold"
                                  numberOfLines={2}
                                  className={`text-[13px] flex-1 ${isSelected ? "text-primary-dark" : "text-ink"}`}
                                >
                                  {label}
                                </AppText>
                                {isSelected && (
                                  <MealCheck size={14} color={Colors.primary.dark} strokeWidth={2.3} />
                                )}
                              </MealPressable>
                            );
                          })}
                        </View>
                      ))}
                    </View>
                  </View>

                  {!pinFooter && <View className="pt-1">{submitButton}</View>}
                </View>
              )}
        </ScrollView>

        {pinFooter && !confirmation && (
          <View
            style={{ paddingBottom: bottomPadding }}
            className="px-5 pt-3 border-t border-line bg-card flex-shrink-0"
          >
            {submitButton}
          </View>
        )}
      </View>
    </ModalSheet>
  );
});

MealLogModal.displayName = "MealLogModal";
