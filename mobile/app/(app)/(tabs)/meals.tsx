import type { RecipeSortOption } from "@better-life/shared";
import { FoodPostLinks } from "@/components/FoodPostLinks";
import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { View, ScrollView, FlatList, Image, Platform, RefreshControl, useWindowDimensions } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { MotionDurations } from "@/constants/AnimationTokens";
import { MealCheck, MealPressable } from "@/components/ui/MealFeedback";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { useTheme } from "@/components/ThemeProvider";
import {
  AppText,
  MealCard,
  MealLogModal,
  CreateRecipeModal,
  FilterChip,
  SearchField,
  PageHead,
  Surface,
  ListRow,
  RowIcon,
  StatusPill,
  PillButton,
  LineIcon,
  PressableScale,
  SkeletonPulse,
} from "@/components/ui";
import { useRecipes } from "@/hooks/useRecipesQuery";
import {
  useJournalStore,
  computeJournalAggregates,
} from "@/stores/useJournalStore";
import { useActivityIdentity } from "@/hooks/useActivityIdentity";
import { useFavoritesStore, favoriteToFoodItem } from "@/stores/useFavoritesStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { NAV_DESKTOP_BREAKPOINT } from "@/components/layout/ResponsiveTabBar";
import { mealLabel } from "@/constants/MealLabels";
import { MealCategoryIllustrations } from "@/constants/Assets";
import { Mascot } from "@/components/ui/Mascot";
import { horizontalScrollTouchProps } from "@/lib/tabSwipeGuard";
import { sortRecipes } from "@/lib/recipeSort";
import type { FoodItem } from "@/lib/schemas";
import { INGREDIENTS_DATABASE, calculateIngredientNutrition } from "@/data/ingredientsDatabase";
import { formatNumber, useTranslation } from "@/lib/i18n";

const BUDGET_MAX = {
  all: Infinity,
  "20": 20000,
  "35": 35000,
} as const;

const tnum = { fontVariant: ["tabular-nums" as const] };
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;
const GRID_COLUMN_WRAPPER_STYLE = { marginHorizontal: -8, alignItems: "stretch" } as const;
const mealKeyExtractor = (item: FoodItem) => item.id;

const MealListItem: React.FC<{
  meal: FoodItem;
  useRowCards: boolean;
  numColumns: number;
  isFavorite: boolean;
  onToggleFavorite: (meal: FoodItem) => void;
  onOpenLogModal: (meal: FoodItem) => void;
  onOpenDetail: (id: string) => void;
}> = React.memo(
  ({
    meal,
    useRowCards,
    numColumns,
    isFavorite,
    onToggleFavorite,
    onOpenLogModal,
    onOpenDetail,
  }) => {
    const handleToggle = useCallback(() => onToggleFavorite(meal), [onToggleFavorite, meal]);
    const handleLog = useCallback(() => onOpenLogModal(meal), [onOpenLogModal, meal]);
    const handlePress = useCallback(() => onOpenDetail(meal.id), [onOpenDetail, meal.id]);

    if (useRowCards) {
      return (
        <View className="mb-2.5">
          <MealCard
            layout="row"
            title={meal.title}
            mealType={meal.category}
            calories={meal.calories}
            description={meal.description}
            prepTimeMinutes={meal.prepTimeMinutes}
            estimatedCostIdr={meal.estimatedCostIdr}
            ratingAverage={meal.ratingAverage}
            ratingCount={meal.ratingCount}
            communityPostId={meal.communityPostId}
            imageUrl={meal.imageUrl}
            isFavorite={isFavorite}
            onToggleFavorite={handleToggle}
            showLogButton
            onLogMeal={handleLog}
            onPress={handlePress}
          />
        </View>
      );
    }

    return (
      <View style={{ flex: 1 / numColumns, alignSelf: "stretch" }} className="mb-4 px-2">
        <MealCard
          layout="stack"
          title={meal.title}
          mealType={meal.category}
          calories={meal.calories}
          description={meal.description}
          prepTimeMinutes={meal.prepTimeMinutes}
          estimatedCostIdr={meal.estimatedCostIdr}
          ratingAverage={meal.ratingAverage}
          ratingCount={meal.ratingCount}
          communityPostId={meal.communityPostId}
          imageUrl={meal.imageUrl}
          isFavorite={isFavorite}
          onToggleFavorite={handleToggle}
          showLogButton
          onLogMeal={handleLog}
          onPress={handlePress}
        />
      </View>
    );
  }
);

MealListItem.displayName = "MealListItem";

export default function MealsScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { language, t } = useTranslation();
  const { width } = useWindowDimensions();
  const hasDesktopNav = width >= NAV_DESKTOP_BREAKPOINT;
  const useRowCards = width < 640;
  const numColumns = useRowCards ? 1 : width >= 1280 ? 4 : width >= 1024 ? 3 : 2;
  const isPremium = useSubscriptionStore((state) => state.isPremium);
  const [sortBy, setSortBy] = useState<RecipeSortOption>("newest");
  const { data: recipes = [], isLoading, isRefetching, isError, refetch } = useRecipes(sortBy);
  const { slot: slotParam } = useLocalSearchParams<{ slot?: string }>();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<string>("Semua");

  useEffect(() => {
    if (
      slotParam === "Breakfast" ||
      slotParam === "Lunch" ||
      slotParam === "Snack" ||
      slotParam === "Dinner" ||
      slotParam === "Drink"
    ) {
      setSelectedSlot(slotParam);
    }
  }, [slotParam]);
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [budgetId, setBudgetId] = useState<keyof typeof BUDGET_MAX>("all");
  const reduced = useReducedMotion();
  const [quickNotice, setQuickNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const [selectedMealForLog, setSelectedMealForLog] = useState<FoodItem | null>(null);
  const [isLogModalVisible, setIsLogModalVisible] = useState(false);
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const quickNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (quickNoticeTimerRef.current) clearTimeout(quickNoticeTimerRef.current);
    };
  }, []);

  const { date: todayDate } = useActivityIdentity();
  const journalDate = useJournalStore((state) => state.activeDate) || todayDate;
  const journals = useJournalStore((state) => state.journals);
  const recentConsumedHistory = useJournalStore((state) => state.recentConsumedHistory);
  const getRecentLoggedMeals = useJournalStore((state) => state.getRecentLoggedMeals);
  const addJournalEntry = useJournalStore((state) => state.addEntry);
  const selectedJournal = journals[journalDate];
  const aggregates = useMemo(() => computeJournalAggregates(selectedJournal), [selectedJournal]);
  const target = aggregates.targetCalories || 2253;

  const favorites = useFavoritesStore((state) => state.favorites);
  const toggleFavorite = useFavoritesStore((state) => state.toggleFavorite);
  const favoriteIdSet = useMemo(() => new Set(favorites.map((f) => f.itemId)), [favorites]);

  const recentLoggedMeals = useMemo(
    () => getRecentLoggedMeals(6),
    [journals, recentConsumedHistory, getRecentLoggedMeals]
  );

  const illustratedSlots = useMemo(
    () => [
      { id: "Breakfast", label: mealLabel("Breakfast", language), subtitle: t("meals.catSub.breakfast"), image: MealCategoryIllustrations.Breakfast },
      { id: "Lunch", label: mealLabel("Lunch", language), subtitle: t("meals.catSub.lunch"), image: MealCategoryIllustrations.Lunch },
      { id: "Dinner", label: mealLabel("Dinner", language), subtitle: t("meals.catSub.dinner"), image: MealCategoryIllustrations.Dinner },
      { id: "Snack", label: mealLabel("Snack", language), subtitle: t("meals.catSub.snack"), image: MealCategoryIllustrations.Snacks },
      { id: "Drink", label: mealLabel("Drink", language), subtitle: t("meals.catSub.drink"), image: MealCategoryIllustrations.Drinks },
    ],
    [language, t]
  );

  const sortOptions = useMemo(
    () => [
      { id: "newest" as const, label: t("recipes.sort.newest") },
      { id: "highest_rated" as const, label: t("recipes.sort.highestRated") },
      { id: "popular" as const, label: t("recipes.sort.popular") },
    ],
    [t]
  );

  const budgets = useMemo(
    () => [
      { id: "all" as const, label: t("meals.budgetAll"), max: BUDGET_MAX.all },
      { id: "20" as const, label: t("meals.budget20"), max: BUDGET_MAX["20"] },
      { id: "35" as const, label: t("meals.budget35"), max: BUDGET_MAX["35"] },
    ],
    [t]
  );

  const ingredientAsMeals = useMemo<FoodItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const pShort = t("macro.pShort");
    const cShort = t("macro.cShort");
    const fShort = t("macro.fShort");
    return INGREDIENTS_DATABASE.filter(
      (ing) => ing.name.toLowerCase().includes(q) || ing.category.toLowerCase().includes(q)
    )
      .slice(0, 12)
      .map((ing) => {
        const calc = calculateIngredientNutrition(ing, ing.defaultServingGrams);
        return {
          id: `ing-meal-${ing.id}`,
          title: `${ing.name} (${ing.defaultServingGrams}g)`,
          category: ing.category === "Minuman" ? "Drink" : ing.category === "Buah" ? "Snack" : "Lunch",
          calories: calc.calories,
          prepTimeMinutes: 5,
          difficulty: "Easy",
          description: `${ing.servingLabel} · ${pShort} ${calc.proteinGrams}g · ${cShort} ${calc.carbsGrams}g · ${fShort} ${calc.fatGrams}g`,
          svgIcon: ing.category === "Minuman" ? "Drinks" : ing.category === "Buah" ? "Snacks" : "Lunch",
          estimatedCostIdr: calc.estimatedCostIdr,
          nutrition: {
            proteinGrams: Math.round(calc.proteinGrams),
            carbsGrams: Math.round(calc.carbsGrams),
            fatGrams: Math.round(calc.fatGrams),
            fiberGrams: Math.round(calc.fiberGrams),
          },
          ingredients: [{ name: ing.name, amount: `${ing.defaultServingGrams} g` }],
          instructions: [{ step: 1, text: t("meals.ingredientInstruction") }],
        };
      });
  }, [searchQuery, t]);

  const recipeIds = useMemo(() => new Set(recipes.map((r) => r.id)), [recipes]);
  const filteredMeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const maxBudget = BUDGET_MAX[budgetId];

    const ingredientIds = new Set(ingredientAsMeals.map((meal) => meal.id));
    const extraFavorites = favorites
      .filter((f) => !recipeIds.has(f.itemId) && !ingredientIds.has(f.itemId))
      .map((f) => favoriteToFoodItem(f));
    const combinedCatalog = [...extraFavorites, ...recipes];

    const matchesFilters = (m: FoodItem) => {
      if (favoritesOnly && !favoriteIdSet.has(m.id)) return false;
      if (selectedSlot !== "Semua" && (m.communityPostId || m.category !== selectedSlot)) return false;
      return (m.estimatedCostIdr ?? 0) <= maxBudget;
    };
    const baseMatches = combinedCatalog.filter((m) => {
      const matchSearch =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        mealLabel(m.category, language).toLowerCase().includes(q);
      return matchSearch && matchesFilters(m);
    });

    const filteredIngredients = ingredientAsMeals.filter(matchesFilters);

    const combined = [...baseMatches, ...filteredIngredients];
    return sortBy === "newest" ? combined : sortRecipes(combined, sortBy);
  }, [
    recipes,
    recipeIds,
    favorites,
    favoriteIdSet,
    favoritesOnly,
    searchQuery,
    selectedSlot,
    budgetId,
    ingredientAsMeals,
    language,
    sortBy,
  ]);

  const resetFilters = useCallback(() => {
    setSearchQuery("");
    setSelectedSlot("Semua");
    setFavoritesOnly(false);
    setBudgetId("all");
  }, []);

  const handleOpenLogModal = useCallback((meal: FoodItem) => {
    setSelectedMealForLog(meal);
    setIsLogModalVisible(true);
  }, []);

  const handleOpenDetail = useCallback(
    (id: string) => {
      router.push({ pathname: "/(app)/recipe-detail", params: { id } });
    },
    [router]
  );

  const handleToggleFavorite = useCallback(
    (meal: FoodItem) => {
      void toggleFavorite(meal);
    },
    [toggleFavorite]
  );

  const handleQuickRelog = useCallback(
    async (recent: (typeof recentLoggedMeals)[number]) => {
      try {
        const entry = await addJournalEntry({
          mealId: recent.mealId,
          title: recent.title,
          category: recent.category,
          calories: recent.calories,
          baseCalories: recent.baseCalories,
          quantity: recent.quantity || 1,
          proteinGrams: recent.proteinGrams,
          carbsGrams: recent.carbsGrams,
          fatGrams: recent.fatGrams,
          fiberGrams: recent.fiberGrams,
          estimatedCostIdr: recent.estimatedCostIdr ?? 0,
        }, journalDate);
        const dateLabel = journalDate === todayDate ? t("meals.relogTodayLabel") : journalDate;
        setQuickNotice({
          ok: true,
          message: t("meals.relogSuccess", {
            title: entry.title,
            calories: entry.calories,
            date: dateLabel,
          }),
        });
      } catch {
        setQuickNotice({ ok: false, message: t("meals.relogError") });
      }
      if (quickNoticeTimerRef.current) clearTimeout(quickNoticeTimerRef.current);
      quickNoticeTimerRef.current = setTimeout(() => {
        setQuickNotice(null);
        quickNoticeTimerRef.current = null;
      }, 3500);
    },
    [addJournalEntry, journalDate, todayDate, t]
  );

  const renderMealItem = useCallback(
    ({ item: meal }: { item: FoodItem }) => (
      <MealListItem
        meal={meal}
        useRowCards={useRowCards}
        numColumns={numColumns}
        isFavorite={favoriteIdSet.has(meal.id)}
        onToggleFavorite={handleToggleFavorite}
        onOpenLogModal={handleOpenLogModal}
        onOpenDetail={recipeIds.has(meal.id) ? handleOpenDetail : () => handleOpenLogModal(meal)}
      />
    ),
    [useRowCards, numColumns, favoriteIdSet, handleToggleFavorite, handleOpenLogModal, handleOpenDetail, recipeIds]
  );

  const listHeader = useMemo(() => (
    <View>
      <PageHead
        title={t("meals.title")}
        subtitle={
          journalDate === todayDate ? undefined : t("meals.journalDate", { date: journalDate })
        }
        right={
          <View className="flex-row items-center gap-2 flex-wrap justify-end">
            <View>
              <StatusPill
                label={
                  aggregates.remainingCalories < 0
                    ? t("meals.overKcal", {
                        kcal: formatNumber(Math.abs(aggregates.remainingCalories), language),
                      })
                    : `${formatNumber(Math.max(0, target - aggregates.totalConsumed), language)} kcal`
                }
                tone={aggregates.remainingCalories < 0 ? "warn" : "accent"}
              />
            </View>
            <PressableScale
              onPress={() => setIsCreateModalVisible(true)}
              pressedScale={0.93}
              className="w-11 h-11 rounded-full bg-primary items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("meals.addRecipeA11y")}
            >
              <LineIcon name="plus" size={18} color={colors.onPrimary} strokeWidth={2.3} />
            </PressableScale>
          </View>
        }
      />

      {quickNotice && (
        <Animated.View entering={reduced ? undefined : FadeIn.duration(MotionDurations.micro)}>
          <Surface
            className={`mb-3 py-3 px-4 ${quickNotice.ok ? "bg-primary-light" : "bg-bad-soft"}`}
            style={{
              borderColor: quickNotice.ok
                ? isDark
                  ? colors.selectedLine
                  : "#bfe0d2"
                : isDark
                  ? colors.bad
                  : "#f5c2be",
            }}
          >
            <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite">
              {quickNotice.ok ? (
                <MealCheck size={15} color={colors.primary} />
              ) : (
                <LineIcon name="alert" size={15} color={colors.bad} />
              )}
              <AppText weight="semibold" className={`text-xs flex-1 ${quickNotice.ok ? "text-primary-text" : "text-bad"}`}>
                {quickNotice.message}
              </AppText>
            </View>
          </Surface>
        </Animated.View>
      )}

      <View className="mb-3"><FoodPostLinks /></View>
      <SearchField
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={t("meals.searchPlaceholder")}
        accessibilityLabel={t("meals.searchA11y")}
      />

      <View className="mt-3.5 w-full overflow-hidden">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingRight: 16 }}
          {...horizontalScrollTouchProps}
        >
          {illustratedSlots.map((slot) => {
            const isSelected = selectedSlot === slot.id;
            return (
              <MealPressable
                key={slot.id}
                onPress={() => setSelectedSlot(isSelected ? "Semua" : slot.id)}
                pressedScale={0.97}
                className={`w-[118px] rounded-[18px] overflow-hidden border ${
                  isSelected ? "bg-selected border-selected-line" : "bg-card border-line"
                }`}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={t("meals.filterCategoryA11y", { label: slot.label })}
              >
                <View className="w-full h-[68px] bg-card-2 overflow-hidden">
                  <Image
                    source={slot.image}
                    style={FULL_IMAGE_STYLE}
                    resizeMode="cover"
                    fadeDuration={ANDROID_ZERO_FADE}
                  />
                </View>
                <View className="px-2.5 py-2">
                  <AppText
                    weight="semibold"
                    numberOfLines={1}
                    className={`text-[13px] ${isSelected ? "text-primary-dark" : "text-ink"}`}
                  >
                    {slot.label}
                  </AppText>
                  <AppText
                    weight="medium"
                    numberOfLines={1}
                    className={`text-[10.5px] mt-0.5 ${
                      isSelected ? "text-primary-text" : "text-muted"
                    }`}
                  >
                    {slot.subtitle}
                  </AppText>
                </View>
              </MealPressable>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingRight: 16, alignItems: "center", marginTop: 10 }}
          {...horizontalScrollTouchProps}
        >
          <FilterChip
            label={t("meals.allTime")}
            selected={selectedSlot === "Semua" && !favoritesOnly}
            onPress={() => {
              setSelectedSlot("Semua");
              setFavoritesOnly(false);
            }}
          />
          <FilterChip
            label={
              favorites.length > 0
                ? t("meals.favoritesCount", { count: favorites.length })
                : t("meals.favorites")
            }
            selected={favoritesOnly}
            onPress={() => setFavoritesOnly((prev) => !prev)}
          />
          <FilterChip
            label={t("meals.foodPhoto")}
            selected={false}
            onPress={() => router.push({ pathname: "/(app)/assistant", params: { mode: "photo", mealTime: selectedSlot } })}
          />
          <View className="w-px h-5 bg-line-2 mx-1" />
          {budgets.map((b) => (
            <FilterChip key={b.id} label={b.label} selected={budgetId === b.id} onPress={() => setBudgetId(b.id)} />
          ))}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingRight: 16, alignItems: "center", marginTop: 8 }}
          accessibilityLabel={t("recipes.sort.groupA11y")}
          {...horizontalScrollTouchProps}
        >
          {sortOptions.map((opt) => (
            <FilterChip
              key={opt.id}
              label={opt.label}
              selected={sortBy === opt.id}
              onPress={() => setSortBy(opt.id)}
            />
          ))}
        </ScrollView>
      </View>

      {!searchQuery && recentLoggedMeals.length > 0 && (
        <View className="mt-4 w-full overflow-hidden">
          <View className="flex-row items-center justify-between mb-2 px-0.5">
            <AppText weight="semibold" className="text-[15px] text-ink">
              {t("meals.recentTitle")}
            </AppText>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingRight: 12 }}
            {...horizontalScrollTouchProps}
          >
            {recentLoggedMeals.map((rec) => (
              <View
                key={`${rec.mealId}-${rec.title}`}
                className="w-[216px] bg-card border border-line rounded-[18px] p-3 justify-between"
              >
                <View>
                  <AppText weight="medium" className="text-[11px] text-muted">
                    {mealLabel(rec.category, language)} ·{" "}
                    {rec.quantity > 1 ? `${rec.quantity}x ` : "1x "}
                    {t("meals.servingUnit")}
                  </AppText>
                  <AppText weight="semibold" numberOfLines={2} className="text-[14px] text-ink mt-0.5">
                    {rec.title}
                  </AppText>
                  <AppText weight="bold" className="text-[12.5px] text-primary-text mt-1" style={tnum}>
                    {`${rec.calories} kcal · ${t("macro.pShort")} ${Math.round(rec.proteinGrams)}g`}
                  </AppText>
                </View>
                <View className="flex-row items-center justify-between gap-2 mt-2.5 pt-2 border-t border-line">
                  <MealPressable
                    onPress={() => void handleQuickRelog(rec)}
                    className="flex-1 min-h-[44px] h-11 rounded-full bg-primary-light items-center justify-center flex-row gap-1.5"
                    accessibilityRole="button"
                    accessibilityLabel={t("meals.relogA11y", { title: rec.title })}
                  >
                    <LineIcon name="refresh" size={12} color={colors.primary} />
                    <AppText weight="bold" className="text-[11.5px] text-primary-text">
                      {t("meals.relog")}
                    </AppText>
                  </MealPressable>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      <View className="mt-4">
        <Surface dense>
          <ListRow
            last
            onPress={() => router.push("/(app)/meal-planner")}
            accessibilityLabel={t("meals.openPlannerA11y")}
            leading={<RowIcon icon="calendar" tone="accent" />}
            title={t("meals.plannerTitle")}
            caption={t("meals.plannerCaption")}
            trailing={
              <View className="flex-row items-center gap-2">
                {!isPremium && <StatusPill label="Premium" tone="warn" dot={false} />}
                <LineIcon name="chevronRight" size={18} color={colors.iconMuted} />
              </View>
            }
          />
        </Surface>
      </View>

      <View className="flex-row items-center justify-between mt-5 mb-3 px-0.5">
        <AppText weight="semibold" className="text-[17px] text-ink" style={{ letterSpacing: -0.2 }}>
          {favoritesOnly
            ? t("meals.favoriteMeals")
            : selectedSlot === "Semua"
            ? t("meals.allMeals")
            : mealLabel(selectedSlot, language)}
        </AppText>
        {!isLoading && !isError && (
          <AppText weight="semibold" className="text-[12.5px] text-muted" style={tnum}>
            {t("meals.count", { count: filteredMeals.length })}
          </AppText>
        )}
      </View>
    </View>
  ), [
    aggregates.remainingCalories,
    journalDate,
    todayDate,
    aggregates.totalConsumed,
    target,
    reduced,
    quickNotice,
    searchQuery,
    illustratedSlots,
    budgets,
    sortOptions,
    sortBy,
    selectedSlot,
    favoritesOnly,
    favorites.length,
    budgetId,
    recentLoggedMeals,
    handleQuickRelog,
    router,
    isPremium,
    isLoading,
    isError,
    filteredMeals.length,
    language,
    t,
    colors,
    isDark,
  ]);

  const listEmpty = useMemo(() => (isLoading ? (
    <View className="gap-2">
      <AppText accessibilityLiveRegion="polite" className="text-muted text-[13px]">
        {t("common.loading")}
      </AppText>
    {useRowCards ? (
      <View className="gap-2.5">
        {[0, 1, 2, 3].map((idx) => (
          <Surface key={idx} dense className="flex-row items-center gap-3 p-2.5">
            <SkeletonPulse width={96} height={96} borderRadius={14} />
            <View className="flex-1 gap-2">
              <SkeletonPulse width="76%" height={15} borderRadius={7} />
              <SkeletonPulse width="42%" height={12} borderRadius={6} />
              <SkeletonPulse width="52%" height={12} borderRadius={6} />
              <SkeletonPulse width="48%" height={13} borderRadius={6} />
            </View>
          </Surface>
        ))}
      </View>
    ) : (
      <View className="flex-row flex-wrap -mx-2">
        {[0, 1, 2, 3].map((idx) => (
          <View key={idx} className="mb-4 px-2 w-1/2 md:w-1/2 lg:w-1/3 xl:w-1/4">
            <Surface noPadding className="overflow-hidden">
              <SkeletonPulse height={104} borderRadius={0} />
              <View className="p-3 gap-2">
                <SkeletonPulse width="45%" height={11} borderRadius={6} />
                <SkeletonPulse width="80%" height={15} borderRadius={7} />
                <SkeletonPulse width="55%" height={12} borderRadius={6} />
              </View>
            </Surface>
          </View>
        ))}
      </View>
    )}
    </View>
  ) : isError ? (
    <Surface className="items-center py-10">
      <AppText weight="semibold" className="text-base text-ink">
        {t("meals.errorTitle")}
      </AppText>
      <AppText weight="medium" className="text-[13px] text-muted mt-1 mb-4 text-center">
        {t("meals.errorBody")}
      </AppText>
      <PillButton
        label={t("common.reload")}
        variant="primary"
        onPress={() => refetch()}
      />
    </Surface>
  ) : (
    <Surface className="items-center py-10 px-6">
      <Mascot
        pose={searchQuery.trim() ? "focus" : budgetId !== "all" ? "shop" : "bowl"}
        size={84}
        marginBottom={12}
        motion="empty"
        bubbleText={
          budgetId !== "all" && !searchQuery.trim()
            ? t("tunas.bubble.mealsBudget")
            : t("tunas.bubble.mealsEmpty")
        }
        touchFeedback
      />
      <AppText weight="semibold" className="text-base text-ink text-center">
        {favoritesOnly ? t("meals.emptyFavTitle") : t("meals.emptyTitle")}
      </AppText>
      <AppText weight="medium" className="text-[13px] text-muted text-center mt-1 mb-4 max-w-xs">
        {favoritesOnly ? t("meals.emptyFavBody") : t("meals.emptyBody")}
      </AppText>
      <PillButton label={t("meals.resetFilter")} size="sm" onPress={resetFilters} />
    </Surface>
  )), [isLoading, useRowCards, isError, favoritesOnly, searchQuery, budgetId, refetch, resetFilters, t]);

  const contentContainerStyle = useMemo(
    () => ({
      paddingTop: hasDesktopNav ? 8 : 16,
      paddingBottom: hasDesktopNav ? 56 : 120,
    }),
    [hasDesktopNav]
  );

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-canvas">
      <FlatList
        key={`meals-cols-${numColumns}`}
        data={isLoading || isError ? [] : filteredMeals}
        keyExtractor={mealKeyExtractor}
        numColumns={numColumns}
        columnWrapperStyle={numColumns > 1 ? GRID_COLUMN_WRAPPER_STYLE : undefined}
        renderItem={renderMealItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        contentContainerStyle={contentContainerStyle}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching && !isLoading}
            onRefresh={() => void refetch()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={50}
        windowSize={5}
        removeClippedSubviews={Platform.OS === "android"}
      />

      <MealLogModal visible={isLogModalVisible} meal={selectedMealForLog} onClose={() => setIsLogModalVisible(false)} />
      <CreateRecipeModal
        visible={isCreateModalVisible}
        onClose={() => setIsCreateModalVisible(false)}
        onRecipeCreated={(newRecipe) => {
          setSelectedMealForLog(newRecipe);
          setIsLogModalVisible(true);
        }}
      />
    </ScreenWrapper>
  );
}
