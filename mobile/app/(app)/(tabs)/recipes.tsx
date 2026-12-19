import React, { useState, useMemo, useCallback } from "react";
import { View, ScrollView, FlatList, Image, Platform, Alert, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  RecipeCard,
  FilterChip,
  SearchField,
  PageHead,
  Surface,
  PillButton,
  LineIcon,
  PressableScale,
  CreateRecipeModal,
  SkeletonPulse,
} from "@/components/ui";
import { useRecipes } from "@/hooks/useRecipesQuery";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import { Entitlement } from "@/lib/subscriptionDomain";
import { NAV_DESKTOP_BREAKPOINT } from "@/components/layout/ResponsiveTabBar";
import { mealLabel } from "@/constants/MealLabels";
import { MealIllustrations } from "@/constants/Assets";
import { horizontalScrollTouchProps } from "@/lib/tabSwipeGuard";
import { FoodItem } from "@/data/mockRecipes";
import { confirmDestructive, showAlert } from "@/lib/confirm";

const ILLUSTRATED_CATEGORIES = [
  { id: "Breakfast", label: "Sarapan", subtitle: "Menu pagi", image: MealIllustrations.Breakfast },
  { id: "Lunch", label: "Makan Siang", subtitle: "Menu utama", image: MealIllustrations.Lunch },
  { id: "Dinner", label: "Makan Malam", subtitle: "Menu hangat", image: MealIllustrations.Dinner },
  { id: "Snack", label: "Camilan", subtitle: "Kudapan sehat", image: MealIllustrations.Snacks },
  { id: "Drink", label: "Minuman", subtitle: "Segar & hidrasi", image: MealIllustrations.Drinks },
] as const;

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;
const GRID_COLUMN_WRAPPER_STYLE = { marginHorizontal: -8 } as const;
const recipeKeyExtractor = (item: FoodItem) => item.id;

const RecipeListItem: React.FC<{
  recipe: FoodItem;
  isMobileStack: boolean;
  numColumns: number;
  isLocked: boolean;
  isCustom: boolean;
  onPressRecipe: (recipe: FoodItem, isLocked: boolean) => void;
  onDeleteRecipe: (recipe: FoodItem) => void;
}> = React.memo(
  ({
    recipe,
    isMobileStack,
    numColumns,
    isLocked,
    isCustom,
    onPressRecipe,
    onDeleteRecipe,
  }) => {
    const isPremiumRecipe = Boolean((recipe as any).isPremium);
    const handlePress = useCallback(
      () => onPressRecipe(recipe, isLocked),
      [onPressRecipe, recipe, isLocked]
    );
    const handleDelete = useCallback(
      () => onDeleteRecipe(recipe),
      [onDeleteRecipe, recipe]
    );

    return (
      <View
        style={numColumns > 1 ? { flex: 1 / numColumns } : undefined}
        className={isMobileStack ? "w-full mb-3.5" : "px-2 mb-4"}
      >
        <RecipeCard
          title={recipe.title}
          category={recipe.category}
          calories={recipe.calories}
          prepTimeMinutes={recipe.prepTimeMinutes}
          difficulty={recipe.difficulty}
          description={recipe.description}
          proteinGrams={recipe.nutrition?.proteinGrams}
          carbsGrams={recipe.nutrition?.carbsGrams}
          fatGrams={recipe.nutrition?.fatGrams}
          imageUrl={recipe.imageUrl}
          svgName={recipe.svgIcon}
          isPremium={isPremiumRecipe}
          isLocked={isLocked}
          isCustom={isCustom}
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
  const { width } = useWindowDimensions();
  const hasDesktopNav = width >= NAV_DESKTOP_BREAKPOINT;
  const isMobileStack = width < 640;
  const numColumns = isMobileStack ? 1 : width >= 1280 ? 4 : width >= 1024 ? 3 : 2;

  const { data: recipes = [], isLoading, isError, refetch } = useRecipes();
  const removeCustomRecipe = useCustomRecipesStore((state) => state.removeCustomRecipe);
  const hasEntitlement = useSubscriptionStore((state) => state.hasEntitlement);

  const [selectedCategory, setSelectedCategory] = useState<string>("Semua");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      const matchCat =
        selectedCategory === "Semua" || r.category.toLowerCase() === selectedCategory.toLowerCase();
      const matchSearch =
        !q ||
        r.title.toLowerCase().includes(q) ||
        mealLabel(r.category).toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.ingredients?.some((ing) => ing.name.toLowerCase().includes(q));
      return matchCat && matchSearch;
    });
  }, [recipes, selectedCategory, searchQuery]);

  const resetFilters = useCallback(() => {
    setSearchQuery("");
    setSelectedCategory("Semua");
  }, []);

  const handleDeleteCustomRecipe = useCallback(
    (recipe: FoodItem) => {
      confirmDestructive(
        "Hapus Resep Saya",
        `Hapus resep "${recipe.title}" dari koleksi Anda?`,
        "Hapus",
        () => {
          void removeCustomRecipe(recipe.id).catch(() => showAlert("Resep belum dihapus", "Silakan coba lagi."));
        }
      );
    },
    [removeCustomRecipe]
  );

  const handlePressRecipe = useCallback(
    (recipe: FoodItem, isLocked: boolean) => {
      if (isLocked) {
        if (Platform.OS === "web") {
          router.push("/(app)/upgrade");
          return;
        }
        Alert.alert(
          "Koleksi Resep Premium",
          `"${recipe.title}" termasuk koleksi resep terkalibrasi nutrisi dengan takaran lengkap.\n\nAktifkan Better Life Premium untuk membuka semua resep.`,
          [
            { text: "Nanti", style: "cancel" },
            { text: "Lihat Paket", onPress: () => router.push("/(app)/upgrade") },
          ]
        );
        return;
      }

      router.push({
        pathname: "/(app)/recipe-detail",
        params: { id: recipe.id },
      });
    },
    [router]
  );

  const canAccessPremiumRecipes = hasEntitlement(Entitlement.PREMIUM_RECIPES);

  const renderRecipeItem = useCallback(
    ({ item: recipe }: { item: FoodItem }) => {
      const isCustom = recipe.id.startsWith("custom-recipe-");
      const isPremiumRecipe = Boolean((recipe as any).isPremium);
      const isLocked = isPremiumRecipe && !canAccessPremiumRecipes;

      return (
        <RecipeListItem
          recipe={recipe}
          isMobileStack={isMobileStack}
          numColumns={numColumns}
          isLocked={isLocked}
          isCustom={isCustom}
          onPressRecipe={handlePressRecipe}
          onDeleteRecipe={handleDeleteCustomRecipe}
        />
      );
    },
    [canAccessPremiumRecipes, isMobileStack, numColumns, handlePressRecipe, handleDeleteCustomRecipe]
  );

  const listHeader = useMemo(() => (
    <View>
      <PageHead
        title="Resep"
        right={
          <PressableScale
            onPress={() => setIsCreateModalVisible(true)}
            pressedScale={0.93}
            className="w-11 h-11 rounded-full bg-primary items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel="Tambah resep"
          >
            <LineIcon name="plus" size={18} color="#ffffff" strokeWidth={2.3} />
          </PressableScale>
        }
      />

      <SearchField
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Cari resep, misal salad, sup, atau salmon"
        accessibilityLabel="Cari resep sehat"
      />

      <View className="mt-3.5 mb-5">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingRight: 16 }}
          {...horizontalScrollTouchProps}
        >
          {ILLUSTRATED_CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <PressableScale
                key={cat.id}
                onPress={() => setSelectedCategory(isSelected ? "Semua" : cat.id)}
                pressedScale={0.97}
                className={`w-[114px] rounded-[18px] overflow-hidden border ${
                  isSelected ? "bg-block-ink border-block-ink" : "bg-card border-line"
                }`}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Filter resep ${cat.label}`}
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
                    className={`text-[12.5px] ${isSelected ? "text-white" : "text-ink"}`}
                  >
                    {cat.label}
                  </AppText>
                  <AppText
                    weight="medium"
                    numberOfLines={1}
                    className={`text-[10.5px] mt-0.5 ${isSelected ? "text-white/75" : "text-muted"}`}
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
              Kategori: <AppText weight="bold" className="text-ink">{mealLabel(selectedCategory)}</AppText>
            </AppText>
            <FilterChip
              label="Semua"
              selected={false}
              onPress={() => setSelectedCategory("Semua")}
            />
          </View>
        )}
      </View>
    </View>
  ), [searchQuery, selectedCategory]);

  const listEmpty = useMemo(() => (isLoading ? (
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
  ) : isError ? (
    <Surface className="items-center py-10">
      <AppText weight="semibold" className="text-base text-ink">
        Resep belum bisa dimuat
      </AppText>
      <AppText weight="medium" className="text-[13px] text-muted mt-1 mb-4 text-center">
        Periksa koneksi Anda, lalu coba muat ulang.
      </AppText>
      <PillButton label="Muat ulang" variant="primary" icon="refresh" onPress={() => refetch()} />
    </Surface>
  ) : (
    <Surface className="items-center py-10 px-6">
      <View className="w-12 h-12 rounded-full bg-primary-light items-center justify-center mb-3">
        <LineIcon name="book" size={20} color="#0e7a52" />
      </View>
      <AppText weight="semibold" className="text-base text-ink text-center">
        Resep tidak ditemukan
      </AppText>
      <AppText weight="medium" className="text-[13px] text-muted text-center max-w-xs mt-1 mb-4">
        {searchQuery
          ? `Tidak ada resep untuk "${searchQuery}".`
          : `Belum ada resep ${mealLabel(selectedCategory).toLowerCase()}.`}
      </AppText>
      <View className="flex-row flex-wrap items-center justify-center gap-2">
        <PillButton label="Tampilkan semua" size="sm" onPress={resetFilters} />
        <PillButton
          label="Tambah resep"
          size="sm"
          variant="primary"
          icon="plus"
          onPress={() => setIsCreateModalVisible(true)}
        />
      </View>
    </Surface>
  )), [isLoading, isMobileStack, isError, searchQuery, selectedCategory, refetch, resetFilters]);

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
