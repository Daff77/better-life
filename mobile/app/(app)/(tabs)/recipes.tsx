import type { RecipeSortOption } from "@better-life/shared";
import { FoodPostLinks } from "@/components/FoodPostLinks";
import React, { useState, useMemo, useCallback, useEffect } from "react";
import { View, ScrollView, FlatList, Image, Platform, RefreshControl, useWindowDimensions } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { useTheme } from "@/components/ThemeProvider";
import {
  AppText,
  RecipeCard,
  FilterChip,
  SearchField,
  PageHead,
  Surface,
  PillButton,
  PressableScale,
  CreateRecipeModal,
  SkeletonPulse,
} from "@/components/ui";
import { isRecipeEligible } from "@better-life/shared";
import { useRecipes } from "@/hooks/useRecipesQuery";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import { useFavoritesStore } from "@/stores/useFavoritesStore";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { Entitlement, isEntitled } from "@/lib/subscriptionDomain";
import { NAV_DESKTOP_BREAKPOINT } from "@/components/layout/ResponsiveTabBar";
import { mealLabel } from "@/constants/MealLabels";
import { MealCategoryIllustrations } from "@/constants/Assets";
import { Mascot } from "@/components/ui/Mascot";
import { horizontalScrollTouchProps } from "@/lib/tabSwipeGuard";
import { sortRecipes } from "@/lib/recipeSort";
import type { FoodItem } from "@/lib/schemas";
import { confirmDestructive, showAlert, showConfirm } from "@/lib/confirm";
import { useTranslation } from "@/lib/i18n";

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;
const GRID_COLUMN_WRAPPER_STYLE = { marginHorizontal: -8, alignItems: "stretch" } as const;
const recipeKeyExtractor = (item: FoodItem) => item.id;

const RecipeListItem: React.FC<{
  recipe: FoodItem;
  isMobileStack: boolean;
  numColumns: number;
  isLocked: boolean;
  isCustom: boolean;
  isFavorite: boolean;
  onToggleFavorite: (recipe: FoodItem) => void;
  onPressRecipe: (recipe: FoodItem, isLocked: boolean) => void;
  onDeleteRecipe: (recipe: FoodItem) => void;
}> = React.memo(
  ({
    recipe,
    isMobileStack,
    numColumns,
    isLocked,
    isCustom,
    isFavorite,
    onToggleFavorite,
    onPressRecipe,
    onDeleteRecipe,
  }) => {
    const isPremiumRecipe = Boolean(recipe.isPremium);
    const handlePress = useCallback(
      () => onPressRecipe(recipe, isLocked),
      [onPressRecipe, recipe, isLocked]
    );
    const handleToggleFav = useCallback(
      () => onToggleFavorite(recipe),
      [onToggleFavorite, recipe]
    );
    const handleDelete = useCallback(
      () => onDeleteRecipe(recipe),
      [onDeleteRecipe, recipe]
    );

    return (
      <View
        style={numColumns > 1 ? { flex: 1 / numColumns, alignSelf: "stretch" } : undefined}
        className={isMobileStack ? "w-full mb-3.5" : "px-2 mb-4"}
      >
        <RecipeCard
          title={recipe.title}
          category={recipe.category}
          calories={recipe.calories}
          prepTimeMinutes={recipe.prepTimeMinutes}
          difficulty={recipe.difficulty}
          estimatedCostIdr={recipe.estimatedCostIdr}
          ratingAverage={recipe.ratingAverage}
          ratingCount={recipe.ratingCount}
          authorName={recipe.authorName}
          authorPhotoUrl={recipe.authorPhotoUrl}
          verified={recipe.verified}
          communityPostId={recipe.communityPostId}
          imageUrl={recipe.imageUrl}
          isPremium={isPremiumRecipe}
          isLocked={isLocked}
          isCustom={isCustom}
          isFavorite={isFavorite}
          onToggleFavorite={handleToggleFav}
          onDelete={isCustom ? handleDelete : undefined}
          onPress={handlePress}
        />
      </View>
    );
  }
);

RecipeListItem.displayName = "RecipeListItem";

export default function RecipesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const { width } = useWindowDimensions();
  const { language, t } = useTranslation();
  const hasDesktopNav = width >= NAV_DESKTOP_BREAKPOINT;
  const isMobileStack = width < 640;
  const numColumns = isMobileStack ? 1 : width >= 1280 ? 4 : width >= 1024 ? 3 : 2;

  const [sortBy, setSortBy] = useState<RecipeSortOption>("newest");
  const { data: recipes = [], customIds, isLoading, isRefetching, isError, refetch } = useRecipes(sortBy);
  const removeCustomRecipe = useCustomRecipesStore((state) => state.removeCustomRecipe);
  const favorites = useFavoritesStore((state) => state.favorites);
  const toggleFavorite = useFavoritesStore((state) => state.toggleFavorite);
  const personalization = useOnboardingStore((state) => state.personalization);
  const tier = useSubscriptionStore((state) => state.tier);
  const subStatus = useSubscriptionStore((state) => state.status);
  const currentPeriodEnd = useSubscriptionStore((state) => state.currentPeriodEnd);
  const canAccessPremiumRecipes = isEntitled(
    tier,
    subStatus,
    currentPeriodEnd,
    Entitlement.PREMIUM_RECIPES
  );

  const dietaryRestrictions = useMemo(
    () =>
      personalization.dietType && personalization.dietType !== "Omnivore"
        ? [personalization.dietType]
        : [],
    [personalization.dietType]
  );
  const hasFoodFilterPrefs =
    dietaryRestrictions.length > 0 || personalization.allergies.length > 0;

  const [onlyMine, setOnlyMine] = useState<boolean>(view === "mine");
  const [onlySuitable, setOnlySuitable] = useState<boolean>(hasFoodFilterPrefs);
  const hadFoodFilterPrefsRef = React.useRef<boolean>(hasFoodFilterPrefs);
  const [selectedCategory, setSelectedCategory] = useState<string>("Semua");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);

  useEffect(() => {
    setOnlyMine(view === "mine");
  }, [view]);

  useEffect(() => {
    if (!hasFoodFilterPrefs) {
      if (onlySuitable) setOnlySuitable(false);
    } else if (!hadFoodFilterPrefsRef.current) {
      setOnlySuitable(true);
    }
    hadFoodFilterPrefsRef.current = hasFoodFilterPrefs;
  }, [hasFoodFilterPrefs, onlySuitable]);

  const favoriteIds = useMemo(
    () => new Set(favorites.map((item) => item.itemId)),
    [favorites]
  );

  const illustratedCategories = useMemo(
    () => [
      {
        id: "Breakfast",
        label: mealLabel("Breakfast", language),
        subtitle: t("meals.catSub.breakfast"),
        image: MealCategoryIllustrations.Breakfast,
      },
      {
        id: "Lunch",
        label: mealLabel("Lunch", language),
        subtitle: t("meals.catSub.lunch"),
        image: MealCategoryIllustrations.Lunch,
      },
      {
        id: "Dinner",
        label: mealLabel("Dinner", language),
        subtitle: t("meals.catSub.dinner"),
        image: MealCategoryIllustrations.Dinner,
      },
      {
        id: "Snack",
        label: mealLabel("Snack", language),
        subtitle: t("meals.catSub.snack"),
        image: MealCategoryIllustrations.Snacks,
      },
      {
        id: "Drink",
        label: mealLabel("Drink", language),
        subtitle: t("meals.catSub.drink"),
        image: MealCategoryIllustrations.Drinks,
      },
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

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = recipes.filter((r) => {
      if (onlyMine && !customIds.has(r.id) && !favoriteIds.has(r.id)) {
        return false;
      }
      if (
        onlySuitable &&
        hasFoodFilterPrefs &&
        !isRecipeEligible(r, {
          allergies: personalization.allergies,
          dietaryRestrictions,
        })
      ) {
        return false;
      }
      const matchCat =
        selectedCategory === "Semua" ||
        (!r.communityPostId && r.category.toLowerCase() === selectedCategory.toLowerCase());
      const matchSearch =
        !q ||
        r.title.toLowerCase().includes(q) ||
        mealLabel(r.category, language).toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.authorName?.toLowerCase().includes(q) ?? false) ||
        r.ingredients?.some((ing) => ing.name.toLowerCase().includes(q));
      return matchCat && matchSearch;
    });
    return sortBy === "newest" ? matched : sortRecipes(matched, sortBy);
  }, [
    recipes,
    onlyMine,
    onlySuitable,
    hasFoodFilterPrefs,
    personalization.allergies,
    dietaryRestrictions,
    customIds,
    favoriteIds,
    selectedCategory,
    searchQuery,
    language,
    sortBy,
  ]);

  const resetFilters = useCallback(() => {
    setOnlyMine(false);
    setOnlySuitable(false);
    setSearchQuery("");
    setSelectedCategory("Semua");
    setSortBy("newest");
  }, []);

  const handleDeleteCustomRecipe = useCallback(
    (recipe: FoodItem) => {
      confirmDestructive(
        t("recipes.deleteTitle"),
        t("recipes.deleteConfirm", { title: recipe.title }),
        t("common.delete"),
        () => {
          void removeCustomRecipe(recipe.id).catch(() =>
            showAlert(t("recipes.deleteErrorTitle"), t("recipes.deleteErrorBody"), {
              tone: "danger",
              icon: "alert",
            })
          );
        }
      );
    },
    [removeCustomRecipe, t]
  );

  const handlePressRecipe = useCallback(
    (recipe: FoodItem, isLocked: boolean) => {
      if (isLocked) {
        showConfirm({
          title: t("recipes.premiumTitle"),
          message: t("recipes.premiumBody", { title: recipe.title }),
          cancelLabel: t("common.later"),
          confirmLabel: t("recipes.viewPlans"),
          tone: "premium",
          icon: "crown",
          onConfirm: () => router.push("/(app)/upgrade"),
        });
        return;
      }

      router.push({
        pathname: "/(app)/recipe-detail",
        params: { id: recipe.id },
      });
    },
    [router, t]
  );

  const handleToggleFavorite = useCallback(
    (recipe: FoodItem) => {
      void toggleFavorite(recipe);
    },
    [toggleFavorite]
  );

  const renderRecipeItem = useCallback(
    ({ item: recipe }: { item: FoodItem }) => {
      const isCustom = customIds.has(recipe.id);
      const isPremiumRecipe = Boolean(recipe.isPremium);
      const isLocked = isPremiumRecipe && !canAccessPremiumRecipes;

      return (
        <RecipeListItem
          recipe={recipe}
          isMobileStack={isMobileStack}
          numColumns={numColumns}
          isLocked={isLocked}
          isCustom={isCustom}
          isFavorite={favoriteIds.has(recipe.id)}
          onToggleFavorite={handleToggleFavorite}
          onPressRecipe={handlePressRecipe}
          onDeleteRecipe={handleDeleteCustomRecipe}
        />
      );
    },
    [customIds, favoriteIds, canAccessPremiumRecipes, isMobileStack, numColumns, handleToggleFavorite, handlePressRecipe, handleDeleteCustomRecipe]
  );

  const listHeader = useMemo(() => (
    <View>
      <PageHead
        title={t("recipes.title")}
        right={
          <PillButton
            label={t("recipes.personalBtn")}
            size="sm"
            variant="primary"
            accessibilityLabel={t("recipes.addPersonalA11y")}
            onPress={() => setIsCreateModalVisible(true)}
          />
        }
      />

      <View className="mb-3"><FoodPostLinks recipes /></View>

      <Surface className="mb-3.5">
        <View className="flex-row items-center gap-3.5">
          <Mascot
            pose={onlyMine ? "carrot" : "chef"}
            size={60}
            motion="change"
            bubbleText={onlyMine ? t("tunas.bubble.recipesMine") : t("tunas.bubble.recipes")}
            bubbleAlign="left"
            touchFeedback
          />
          <View className="flex-1 min-w-0">
            <AppText weight="semibold" className="text-[15.5px] text-ink leading-5">
              {onlyMine ? t("recipes.chefBannerMineTitle") : t("recipes.chefBannerTitle")}
            </AppText>
            <AppText weight="medium" className="text-[12.5px] text-muted mt-0.5 leading-[18px]">
              {onlyMine ? t("recipes.chefBannerMineSubtitle") : t("recipes.chefBannerSubtitle")}
            </AppText>
          </View>
        </View>
      </Surface>

      <View className="flex-row flex-wrap items-center gap-2 mb-3">
        <FilterChip
          label={t("recipes.allRecipes")}
          selected={!onlyMine}
          onPress={() => setOnlyMine(false)}
        />
        <FilterChip
          label={t("recipes.myRecipes")}
          selected={onlyMine}
          onPress={() => setOnlyMine(true)}
        />
        {hasFoodFilterPrefs && (
          <FilterChip
            label={t("recipes.dietAndAllergyFilter")}
            selected={onlySuitable}
            onPress={() => setOnlySuitable((prev) => !prev)}
          />
        )}
      </View>
      <SearchField
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={t("recipes.searchPlaceholder")}
        accessibilityLabel={t("recipes.searchA11y")}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingRight: 16, alignItems: "center", marginTop: 10 }}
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

      <View className="mt-3.5 mb-5">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingRight: 16 }}
          {...horizontalScrollTouchProps}
        >
          {illustratedCategories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <PressableScale
                key={cat.id}
                onPress={() => setSelectedCategory(isSelected ? "Semua" : cat.id)}
                pressedScale={0.97}
                className={`w-[114px] rounded-[18px] overflow-hidden border ${
                  isSelected ? "bg-selected border-selected-line" : "bg-card border-line"
                }`}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={t("recipes.filterCategoryA11y", { label: cat.label })}
              >
                <View className="w-full h-[64px] bg-card-2 overflow-hidden">
                  <Image
                    source={cat.image}
                    style={FULL_IMAGE_STYLE}
                    resizeMode="cover"
                    fadeDuration={ANDROID_ZERO_FADE}
                  />
                </View>
                <View className="px-2.5 py-2">
                  <AppText
                    weight="semibold"
                    numberOfLines={1}
                    className={`text-[12.5px] ${isSelected ? "text-primary-dark" : "text-ink"}`}
                  >
                    {cat.label}
                  </AppText>
                  <AppText
                    weight="medium"
                    numberOfLines={1}
                    className={`text-[10.5px] mt-0.5 ${isSelected ? "text-primary-text" : "text-muted"}`}
                  >
                    {cat.subtitle}
                  </AppText>
                </View>
              </PressableScale>
            );
          })}
        </ScrollView>

        {selectedCategory !== "Semua" && (
          <View className="flex-row items-center justify-between gap-2 mt-3 px-0.5">
            <AppText weight="semibold" className="text-[13px] text-muted flex-1 min-w-0" numberOfLines={1}>
              {t("recipes.categoryLabel")}{" "}
              <AppText weight="bold" className="text-ink">
                {mealLabel(selectedCategory, language)}
              </AppText>
            </AppText>
            <FilterChip
              label={t("meal.all")}
              selected={false}
              onPress={() => setSelectedCategory("Semua")}
            />
          </View>
        )}
      </View>
    </View>
  ), [
    searchQuery,
    selectedCategory,
    onlyMine,
    onlySuitable,
    hasFoodFilterPrefs,
    sortOptions,
    sortBy,
    illustratedCategories,
    language,
    t,
  ]);

  const listEmpty = useMemo(() => (isLoading ? (
    <View className="gap-2">
      <AppText accessibilityLiveRegion="polite" className="text-muted text-[13px]">
        {t("common.loading")}
      </AppText>
    <View className={isMobileStack ? "gap-3.5" : "flex-row flex-wrap -mx-2"}>
      {[0, 1, 2, 3].map((idx) => (
        <View
          key={idx}
          className={isMobileStack ? "w-full" : "w-full sm:w-1/2 lg:w-1/3 xl:w-1/4 px-2 mb-4"}
        >
          <Surface noPadding className="overflow-hidden">
            <SkeletonPulse height={132} borderRadius={0} />
            <View className="p-3.5 gap-2">
              <SkeletonPulse width="42%" height={12} borderRadius={6} />
              <SkeletonPulse width="82%" height={16} borderRadius={8} />
              <SkeletonPulse width="64%" height={12} borderRadius={6} />
            </View>
          </Surface>
        </View>
      ))}
    </View>
    </View>
  ) : isError ? (
    <Surface className="items-center py-10">
      <AppText weight="semibold" className="text-base text-ink">
        {t("recipes.errorTitle")}
      </AppText>
      <AppText weight="medium" className="text-[13px] text-muted mt-1 mb-4 text-center">
        {t("recipes.errorBody")}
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
        pose={searchQuery.trim() ? "focus" : onlyMine ? "carrot" : "bowl"}
        size={84}
        marginBottom={12}
        motion="empty"
        bubbleText={searchQuery.trim() ? t("tunas.bubble.search") : onlyMine ? t("tunas.bubble.recipesMine") : t("tunas.bubble.recipes")}
        touchFeedback
      />
      <AppText weight="semibold" className="text-base text-ink text-center">
        {t("recipes.emptyTitle")}
      </AppText>
      <AppText weight="medium" className="text-[13px] text-muted text-center max-w-xs mt-1 mb-4">
        {searchQuery
          ? t("recipes.emptySearch", { query: searchQuery })
          : onlySuitable
          ? t("recipes.emptySuitable")
          : onlyMine
          ? t("recipes.emptyMine")
          : t("recipes.emptyCategory", {
              category: mealLabel(selectedCategory, language).toLowerCase(),
            })}
      </AppText>
      <View className="flex-row flex-wrap items-center justify-center gap-2">
        <PillButton label={t("recipes.showAll")} size="sm" onPress={resetFilters} />
        <PillButton
          label={t("recipes.personalRecipe")}
          size="sm"
          variant="primary"
          onPress={() => setIsCreateModalVisible(true)}
        />
      </View>
    </Surface>
  )), [isLoading, isMobileStack, isError, searchQuery, onlySuitable, onlyMine, selectedCategory, refetch, resetFilters, language, t]);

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
        key={`recipes-cols-${numColumns}`}
        data={isLoading || isError ? [] : filteredRecipes}
        keyExtractor={recipeKeyExtractor}
        numColumns={numColumns}
        columnWrapperStyle={numColumns > 1 ? GRID_COLUMN_WRAPPER_STYLE : undefined}
        renderItem={renderRecipeItem}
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
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={50}
        windowSize={5}
        removeClippedSubviews={Platform.OS === "android"}
      />

      <CreateRecipeModal
        visible={isCreateModalVisible}
        onClose={() => setIsCreateModalVisible(false)}
        onRecipeCreated={(newRecipe) => {
          router.push({ pathname: "/(app)/recipe-detail", params: { id: newRecipe.id } });
        }}
      />
    </ScreenWrapper>
  );
}
