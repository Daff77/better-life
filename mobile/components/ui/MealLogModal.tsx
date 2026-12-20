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
import { Colors } from "@/constants/DesignTokens";
import { mealLabel } from "@/constants/MealLabels";
import type { FoodItem } from "@/data/mockRecipes";
import { favoriteToFoodItem, useFavoritesStore } from "@/stores/useFavoritesStore";
import { useRecipes } from "@/hooks/useRecipesQuery";
import { JournalCategory, JournalEntry } from "@/lib/schemas";
import { useJournalStore } from "@/stores/useJournalStore";
import { useActivityIdentity } from "@/hooks/useActivityIdentity";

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

/**
 * Curated everyday Indonesian & healthy presets per category so that when a user
 * taps "Catat" on a meal slot (Sarapan, Makan siang, Makan malam, Camilan, Minuman),
 * they immediately see real, recognizable food/drink names and can switch or type their own.
 */
const QUICK_MENU_PRESETS: Record<string, FoodItem[]> = {
  Breakfast: [
    {
      id: "id-bubur-ayam",
      title: "Bubur Ayam Kampung",
      category: "Breakfast",
      calories: 340,
      prepTimeMinutes: 10,
      difficulty: "Easy",
      description: "Bubur beras hangat dengan suwiran ayam kampung, telur rebus, dan daun bawang.",
      svgIcon: "Breakfast",
      nutrition: { proteinGrams: 22, carbsGrams: 42, fatGrams: 8, fiberGrams: 4 },
      ingredients: [],
      instructions: [],
    },
    {
      id: "id-nasi-uduk-telur",
      title: "Nasi Uduk & Telur Dadar",
      category: "Breakfast",
      calories: 410,
      prepTimeMinutes: 10,
      difficulty: "Easy",
      description: "Nasi uduk porsi terukur dengan telur dadar, tempe orek, dan irisan timun.",
      svgIcon: "Breakfast",
      nutrition: { proteinGrams: 16, carbsGrams: 48, fatGrams: 16, fiberGrams: 5 },
      ingredients: [],
      instructions: [],
    },
  ],
  Lunch: [
    {
      id: "id-nasi-merah-ayam-bakar",
      title: "Nasi Merah & Ayam Bakar",
      category: "Lunch",
      calories: 520,
      prepTimeMinutes: 20,
      difficulty: "Easy",
      description: "Nasi merah hangat dengan dada ayam bakar madu, lalapan segar, dan tahu kukus.",
      svgIcon: "Lunch",
      nutrition: { proteinGrams: 42, carbsGrams: 54, fatGrams: 14, fiberGrams: 8 },
      ingredients: [],
      instructions: [],
    },
    {
      id: "id-gado-gado-telur",
      title: "Gado-Gado Siram & Telur",
      category: "Lunch",
      calories: 480,
      prepTimeMinutes: 15,
      difficulty: "Easy",
      description: "Sayuran rebus lengkap, tahu, tempe, telur rebus, dan saus kacang sangrai.",
      svgIcon: "Lunch",
      nutrition: { proteinGrams: 24, carbsGrams: 44, fatGrams: 22, fiberGrams: 11 },
      ingredients: [],
      instructions: [],
    },
  ],
  Dinner: [
    {
      id: "id-capcay-ayam",
      title: "Capcay Kuah Ayam & Nasi",
      category: "Dinner",
      calories: 430,
      prepTimeMinutes: 15,
      difficulty: "Easy",
      description: "Tumis sayur brokoli, wortel, sawi, dan dada ayam kuah bening dengan nasi hangat.",
      svgIcon: "Dinner",
      nutrition: { proteinGrams: 30, carbsGrams: 46, fatGrams: 12, fiberGrams: 9 },
      ingredients: [],
      instructions: [],
    },
  ],
  Snack: [
    {
      id: "id-pisang-rebus-keju",
      title: "Pisang Kukus & Chia",
      category: "Snack",
      calories: 175,
      prepTimeMinutes: 5,
      difficulty: "Easy",
      description: "Pisang kepok kukus hangat dengan taburan biji chia dan kayu manis.",
      svgIcon: "Snacks",
      nutrition: { proteinGrams: 4, carbsGrams: 34, fatGrams: 3, fiberGrams: 6 },
      ingredients: [],
      instructions: [],
    },
    {
      id: "id-buah-potong",
      title: "Pepaya & Melon Segar",
      category: "Snack",
      calories: 115,
      prepTimeMinutes: 3,
      difficulty: "Easy",
      description: "Potongan buah pepaya dan melon dingin kaya serat dan air.",
      svgIcon: "Snacks",
      nutrition: { proteinGrams: 2, carbsGrams: 26, fatGrams: 1, fiberGrams: 5 },
      ingredients: [],
      instructions: [],
    },
  ],
  Drink: [
    {
      id: "id-jus-alpukat",
      title: "Jus Alpukat Murni",
      category: "Drink",
      calories: 165,
      prepTimeMinutes: 5,
      difficulty: "Easy",
      description: "Alpukat mentega blender halus dengan sedikit susu oat tanpa tambahan gula.",
      svgIcon: "Drinks",
      nutrition: { proteinGrams: 4, carbsGrams: 14, fatGrams: 11, fiberGrams: 6 },
      ingredients: [],
      instructions: [],
    },
    {
      id: "id-kopi-susu-oat",
      title: "Es Kopi Susu Gula Aren",
      category: "Drink",
      calories: 140,
      prepTimeMinutes: 4,
      difficulty: "Easy",
      description: "Espresso arabika dengan susu segar dan sedikit gula aren asli.",
      svgIcon: "Drinks",
      nutrition: { proteinGrams: 5, carbsGrams: 21, fatGrams: 4, fiberGrams: 2 },
      ingredients: [],
      instructions: [],
    },
    {
      id: "id-smoothie-pisang-berry",
      title: "Smoothie Pisang & Berry",
      category: "Drink",
      calories: 195,
      prepTimeMinutes: 5,
      difficulty: "Easy",
      description: "Campuran pisang, stroberi, yogurt, dan biji chia kaya antioksidan.",
      svgIcon: "Drinks",
      nutrition: { proteinGrams: 8, carbsGrams: 32, fatGrams: 4, fiberGrams: 6 },
      ingredients: [],
      instructions: [],
    },
    {
      id: "id-air-kelapa",
      title: "Air Kelapa Muda Segar",
      category: "Drink",
      calories: 85,
      prepTimeMinutes: 2,
      difficulty: "Easy",
      description: "Air kelapa muda murni dengan daging kelapa lembut penambah elektrolit.",
      svgIcon: "Drinks",
      nutrition: { proteinGrams: 2, carbsGrams: 18, fatGrams: 1, fiberGrams: 3 },
      ingredients: [],
      instructions: [],
    },
  ],
};

export const MealLogModal: React.FC<MealLogModalProps> = React.memo(({
  visible,
  meal,
  nutritionNotice,
  isModifiedRecipe = false,
  onClose,
  onSuccess,
}) => {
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

      // Only generic dashboard shortcuts should select a preset. Saved custom recipes have their own nutrition.
      if (isSlotTrigger) {
        const presetKey = meal.id === "custom-drink" ? "Drink" : initialCategory;
        const presets = QUICK_MENU_PRESETS[presetKey] || QUICK_MENU_PRESETS.Breakfast;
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
  }, [visible, meal, isSlotTrigger]);

  const currentMeal = activeMeal || meal;

  const { data: recipes } = useRecipes();
  const menuOptions = useMemo(() => {
    if (!meal || postId) return [];
    if (favoritesOnly) return favorites.map(fav =>
      recipes.find(recipe => recipe.id === fav.itemId) ?? favoriteToFoodItem(fav)
    );
    const key = isDrinkSlot ? "Drink" : selectedMealType || "Breakfast";
    const presets = QUICK_MENU_PRESETS[key] ?? [];
    const list = [...presets, ...recipes.filter((recipe) => recipe.category === key)];
    // When opened with a modified cooking snapshot, keep it first and exclude the unmodified copy.
    if (!isSlotTrigger && isModifiedRecipe) {
      return [meal, ...list.filter((item) => item.id !== meal.id)];
    }
    // If opened from a specific recipe not in the top presets, put it first
    if (!isSlotTrigger && !list.some((item) => item.id === meal.id)) {
      return [meal, ...list];
    }
    return list;
  }, [meal, postId, isDrinkSlot, selectedMealType, isSlotTrigger, isModifiedRecipe, recipes, favoritesOnly, favorites]);

  const menuImageSources = useMemo(
    () =>
      menuOptions.map((item) =>
        item.imageUrl && !failedUrls[item.imageUrl]
          ? { uri: item.imageUrl }
          : getMealLogImage(item.svgIcon === "Drinks" ? "Drinks" : item.category)
      ),
    [menuOptions, failedUrls]
  );

  const heroImageSource = useMemo(() => {
    if (!currentMeal) return getMealLogImage("Breakfast");
    if (!isCustomMode && currentMeal.imageUrl && !failedUrls[currentMeal.imageUrl]) {
      return { uri: currentMeal.imageUrl };
    }
    return getMealLogImage(
      isDrinkSlot || currentMeal.svgIcon === "Drinks"
        ? "Drinks"
        : selectedMealType || currentMeal.category
    );
  }, [
    isCustomMode,
    failedUrls,
    currentMeal?.imageUrl,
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
    : `${quantity} × 1 porsi`;

  // Scale macros proportionally when custom calories are edited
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

  // Bar chart segments directly reflect the 4 gram values shown in the legend below it
  const macroItems = [
    { key: "p", label: "Protein", grams: scaledProtein, color: MACRO.protein },
    { key: "c", label: "Karbo", grams: scaledCarbs, color: MACRO.carbs },
    { key: "f", label: "Lemak", grams: scaledFat, color: MACRO.fat },
    { key: "fb", label: "Serat", grams: scaledFiber, color: MACRO.fiber },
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
    // If opened from a Home slot card and not in custom mode, update preset to match the chosen meal time
    if (isSlotTrigger && !isDrinkSlot && !isCustomMode && activeMeal === QUICK_MENU_PRESETS[selectedMealType || "Breakfast"]?.[0]) {
      const nextList = QUICK_MENU_PRESETS[type] || [];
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
      setErrorMessage("Belum bisa menyimpan ke jurnal. Silakan coba lagi.");
    }
  };

  const bottomPadding = Platform.OS === "web" ? 20 : Math.max(insets.bottom, 16);

  const submitButton = (
    <PillButton
      label={isSubmitting ? "Menyimpan..." : "Simpan"}
      variant="primary"
      icon="check"
      disabled={!isFormValid}
      onPress={handleLog}
      className="w-full"
      accessibilityLabel="Simpan"
    />
  );

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      accessibilityLabel="Catat makan"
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
            {journalDate === today ? "Catat makan" : `Catat makan · ${journalDate}`}
          </AppText>
          <RingButton icon="close" accessibilityLabel="Tutup" onPress={onClose} />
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
                    Tercatat di {mealLabel(confirmation.mealType)}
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
                      <PillButton label="Cari" icon="search" accessibilityLabel="Cari makanan lain"
                        onPress={() => {
                          onClose();
                          router.push("/(app)/(tabs)/meals");
                        }} />
                      <PillButton label="Favorit" variant={favoritesOnly ? "soft" : "plain"}
                        accessibilityLabel="Favorit" onPress={() => setFavoritesOnly(prev => !prev)} />
                      <PillButton label="Foto" icon="camera" accessibilityLabel="Estimasi dari foto makanan"
                        onPress={() => {
                          onClose();
                          router.push({ pathname: "/(app)/assistant", params: {
                            mode: "photo", mealTime: selectedMealType ?? "Lunch", date: journalDate,
                          } });
                        }} />
                    </View>
                  )}
                  {!postId && <View>
                    <View className="flex-row items-center justify-between gap-1 mb-2">
                      <AppText weight="semibold" className="flex-1 min-w-0 text-[13px] text-ink">
                        {favoritesOnly ? "Menu favorit" : isDrinkSlot ? "Pilih minuman" : `Menu ${mealLabel(selectedMealType || "Breakfast").toLowerCase()}`}
                      </AppText>
                      <Pressable
                        onPress={handleEnableCustomMode}
                        className="min-h-[44px] px-2 flex-row items-center justify-center gap-1"
                        accessibilityRole="button"
                        accessibilityLabel={isCustomMode ? "Pilih dari daftar" : "Ketik nama makanan sendiri"}
                      >
                        <LineIcon name="edit" size={12} color="#0e7a52" strokeWidth={2} />
                        <AppText weight="semibold" className="text-[12px] text-primary-text">
                          {isCustomMode ? "Pilih dari daftar" : "Ketik sendiri"}
                        </AppText>
                      </Pressable>
                    </View>
                    {favoritesOnly && !menuOptions.length && (
                      <AppText className="text-muted text-sm">Belum ada favorit. Ketuk hati pada menu untuk menyimpannya.</AppText>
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
                            accessibilityLabel={`Pilih ${item.title}, ${item.calories} kalori`}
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
                          label={isDrinkSlot ? "Minuman" : mealLabel(selectedMealType || currentMeal.category)}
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
                              Nama makanan / minuman
                            </AppText>
                            <TextInput
                              value={customTitle}
                              onChangeText={setCustomTitle}
                              placeholder="Contoh: Nasi Ayam Bakar"
                              placeholderTextColor="#8c9690"
                              className="h-11 px-3 rounded-[12px] bg-card border border-line text-[16px] text-ink"
                              style={{ fontFamily: "Urbanist-SemiBold" }}
                            />
                          </View>
                          <View className="flex-1">
                            <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                              Kalori / porsi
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
                        accessibilityLabel={`Komposisi nutrisi: Protein ${scaledProtein}g, Karbo ${scaledCarbs}g, Lemak ${scaledFat}g, Serat ${scaledFiber}g`}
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
                          Porsi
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
                          accessibilityLabel="Kurangi porsi"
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
                            porsi
                          </AppText>
                        </View>

                        <MealPressable
                          onPress={() => adjustPortion(0.5)}
                          pressedScale={0.93}
                          disabled={quantity >= 10 || isSubmitting}
                          className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                          accessibilityRole="button"
                          accessibilityLabel="Tambah porsi"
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
                      Waktu makan
                    </AppText>

                    <View className="gap-2">
                      {MEAL_TYPE_ROWS.map((row, rowIdx) => (
                        <View key={rowIdx} className="flex-row gap-2">
                          {row.map((type) => {
                            const isSelected = selectedMealType === type;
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
                                accessibilityLabel={`Catat sebagai ${mealLabel(type)}`}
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
                                  {mealLabel(type)}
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
