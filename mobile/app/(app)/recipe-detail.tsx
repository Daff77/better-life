import React, { useState, useEffect, useCallback, useMemo } from "react";
import { View, Image, ScrollView, ActivityIndicator, Platform, AppState, useWindowDimensions } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AnimatedHeart,
  AppText,
  Header,
  NutritionCard,
  MealLogModal,
  PressableScale,
  FadeInView,
  Surface,
  CardHead,
  StatusPill,
  Segmented,
  PillButton,
  RingButton,
  ColorBlock,
  LineIcon,
  RowIcon,
  CookingTimerPanel,
  CookingTimerMiniBar,
  IngredientThumb,
  IngredientSwapSheet,
  SURFACE_SHADOW,
} from "@/components/ui";
import { getMealLogImage } from "@/constants/Assets";
import { mealLabel, DIFFICULTY_LABELS } from "@/constants/MealLabels";
import { useRecipe } from "@/hooks/useRecipesQuery";
import { useAuthStore } from "@/stores/useAuthStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import { useFavoritesStore } from "@/stores/useFavoritesStore";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { useCookingTimerStore } from "@/stores/useCookingTimerStore";
import {
  formatTimerDisplay,
  getRecipeMainTimerId,
  getStepDurationMinutes,
  getStepTimerId,
  getTimerDisplaySeconds,
  resolveCookingRecipeAccess,
  type CookingTimerState,
} from "@/lib/cookingTimer";
import {
  addIngredientToDraft,
  buildJournalMealSnapshot,
  buildUpdatedCustomRecipe,
  createIngredientDraftState,
  evaluateCookingNutrition,
  evaluateCookingSafety,
  removeIngredientFromDraft,
  replaceIngredientInDraft,
  resetIngredientDraft,
  setDraftServings,
  type CookingIngredientDraft,
  type CookingIngredientDraftState,
} from "@/lib/recipeIngredients";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { explainRecipeSelection } from "@better-life/shared";
import type { IngredientItem } from "@/data/ingredientsDatabase";

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const HERO_IMAGE_STYLE = { width: "100%", height: "100%" } as const;
const TABULAR_NUMS = { fontVariant: ["tabular-nums" as const] };

function formatIdr(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Belum tersedia";
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipeId = typeof id === "string" ? id : "";
  const userId = useAuthStore((state) => state.user?.id ?? "guest");

  return <RecipeDetail key={JSON.stringify([userId, recipeId])} recipeId={recipeId} />;
}

function RecipeDetail({ recipeId }: { recipeId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compactTimer = width < 380;
  const { data: recipe, isCustomRecipe, isLoading } = useRecipe(recipeId);

  const tier = useSubscriptionStore((state) => state.tier);
  const subStatus = useSubscriptionStore((state) => state.status);
  const currentPeriodEnd = useSubscriptionStore((state) => state.currentPeriodEnd);

  const addCustomRecipe = useCustomRecipesStore((state) => state.addCustomRecipe);
  const removeCustomRecipe = useCustomRecipesStore((state) => state.removeCustomRecipe);
  const favorites = useFavoritesStore((state) => state.favorites);
  const toggleFavorite = useFavoritesStore((state) => state.toggleFavorite);
  const personalization = useOnboardingStore((state) => state.personalization);

  const timers = useCookingTimerStore((state) => state.timers);
  const timersHydrated = useCookingTimerStore((state) => state.isHydrated);
  const focusedTimerByRecipe = useCookingTimerStore((state) => state.focusedTimerByRecipe);
  const lastTimerEvent = useCookingTimerStore((state) => state.lastEvent);
  const hydrateTimers = useCookingTimerStore((state) => state.hydrate);
  const ensureRecipeTimer = useCookingTimerStore((state) => state.ensureRecipeTimer);
  const selectTimer = useCookingTimerStore((state) => state.selectTimer);
  const startOrToggleStepTimer = useCookingTimerStore((state) => state.startOrToggleStepTimer);
  const startOrResumeTimer = useCookingTimerStore((state) => state.startOrResumeTimer);
  const pauseTimerById = useCookingTimerStore((state) => state.pauseTimerById);
  const resetTimerById = useCookingTimerStore((state) => state.resetTimerById);
  const adjustTimerById = useCookingTimerStore((state) => state.adjustTimerById);
  const clearRecipeTimers = useCookingTimerStore((state) => state.clearRecipeTimers);
  const reconcileAllTimers = useCookingTimerStore((state) => state.reconcileAll);

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<"instructions" | "ingredients">("instructions");
  const [isLogModalVisible, setIsLogModalVisible] = useState(false);
  const [isSavingCustom, setIsSavingCustom] = useState(false);
  const [ingredientDraft, setIngredientDraft] = useState<CookingIngredientDraftState | null>(null);
  const [swapSheet, setSwapSheet] = useState<{
    mode: "replace" | "add";
    targetRow: CookingIngredientDraft | null;
  } | null>(null);

  const access = useMemo(
    () =>
      resolveCookingRecipeAccess(recipe, {
        tier,
        status: subStatus,
        currentPeriodEnd,
      }),
    [recipe, tier, subStatus, currentPeriodEnd]
  );
  const canCook = access.canCook;
  const isLocked = access.isLocked;
  const requiresConnection = access.requiresConnection;

  useEffect(() => {
    void hydrateTimers();
  }, [hydrateTimers]);

  useEffect(() => {
    setHeroImgFailed(false);
  }, [recipe?.id, recipe?.imageUrl]);

  // Keep timer lifecycle strictly bound to access rights and recipe identity.
  useEffect(() => {
    if (!recipe?.id || !timersHydrated) return;
    if (!canCook) {
      clearRecipeTimers(recipe.id);
      setSwapSheet(null);
      return;
    }
    ensureRecipeTimer(recipe.id, recipe.prepTimeMinutes || 15);
  }, [recipe?.id, recipe?.prepTimeMinutes, canCook, timersHydrated, clearRecipeTimers, ensureRecipeTimer]);

  // Keep ingredient draft aligned with recipe/account changes without silently clobbering user edits.
  useEffect(() => {
    if (!recipe) {
      setIngredientDraft(null);
      setSwapSheet(null);
      return;
    }
    setIngredientDraft((prev) => {
      if (
        prev &&
        prev.recipeId === recipe.id &&
        prev.hasModifications &&
        canCook
      ) {
        return prev;
      }
      return createIngredientDraftState(recipe);
    });
  }, [recipe, canCook]);

  const activeRecipeId = recipe?.id ?? "";
  const hasRunningRecipeTimer = useMemo(
    () =>
      Boolean(
        activeRecipeId &&
          canCook &&
          Object.values(timers).some(
            (item) => item.recipeId === activeRecipeId && item.status === "running"
          )
      ),
    [timers, activeRecipeId, canCook]
  );

  // Reconcile running wall-clock deadlines on interval, foreground resume, and web tab visibility/focus.
  useEffect(() => {
    if (!hasRunningRecipeTimer) return;
    reconcileAllTimers();
    const interval = setInterval(() => {
      reconcileAllTimers();
    }, 500);
    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        reconcileAllTimers();
      }
    });
    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        reconcileAllTimers();
      }
    };
    const onFocus = () => {
      reconcileAllTimers();
    };
    if (Platform.OS === "web") {
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", onVisibility);
      }
      if (typeof window !== "undefined") {
        window.addEventListener("focus", onFocus);
      }
    }
    return () => {
      clearInterval(interval);
      appSub.remove();
      if (Platform.OS === "web") {
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", onVisibility);
        }
        if (typeof window !== "undefined") {
          window.removeEventListener("focus", onFocus);
        }
      }
    };
  }, [hasRunningRecipeTimer, reconcileAllTimers]);

  const focusedTimer = useMemo<CookingTimerState | null>(() => {
    if (!activeRecipeId || !canCook) return null;
    const focusedId = focusedTimerByRecipe[activeRecipeId];
    if (focusedId && timers[focusedId]?.recipeId === activeRecipeId) {
      return timers[focusedId];
    }
    const mainId = getRecipeMainTimerId(activeRecipeId);
    return timers[mainId] ?? null;
  }, [activeRecipeId, canCook, focusedTimerByRecipe, timers]);

  const otherActiveTimers = useMemo<CookingTimerState[]>(() => {
    if (!activeRecipeId || !canCook) return [];
    return Object.values(timers).filter(
      (item) =>
        item.recipeId === activeRecipeId &&
        item.id !== focusedTimer?.id &&
        item.status !== "idle"
    );
  }, [activeRecipeId, canCook, focusedTimer?.id, timers]);

  const miniBarTimer = useMemo<CookingTimerState | null>(() => {
    if (!canCook) return null;
    if (focusedTimer && focusedTimer.status !== "idle") return focusedTimer;
    return otherActiveTimers[0] ?? null;
  }, [canCook, focusedTimer, otherActiveTimers]);

  const timerAnnouncement = useMemo<string | null>(() => {
    if (!lastTimerEvent || !activeRecipeId || !canCook) return null;
    const target = timers[lastTimerEvent.timerId];
    if (!target || target.recipeId !== activeRecipeId) return null;
    switch (lastTimerEvent.kind) {
      case "started":
        return `${target.label} dimulai.`;
      case "resumed":
        return `${target.label} dilanjutkan.`;
      case "paused":
        return `${target.label} dijeda.`;
      case "reset":
        return `${target.label} direset.`;
      case "completed":
        return `${target.label} selesai.`;
      default:
        return null;
    }
  }, [lastTimerEvent, activeRecipeId, canCook, timers]);

  const handleToggleTimerItem = useCallback(
    (item: CookingTimerState) => {
      if (!canCook) return;
      if (item.status === "running") {
        pauseTimerById(item.id);
      } else {
        startOrResumeTimer(item.id);
      }
    },
    [canCook, pauseTimerById, startOrResumeTimer]
  );

  const heroImageSource = useMemo(
    () =>
      recipe?.imageUrl && !heroImgFailed
        ? { uri: recipe.imageUrl }
        : getMealLogImage(recipe?.category || recipe?.svgIcon),
    [recipe?.imageUrl, heroImgFailed, recipe?.category, recipe?.svgIcon]
  );

  const effectiveDraft = useMemo(
    () =>
      recipe
        ? ingredientDraft && ingredientDraft.recipeId === recipe.id
          ? ingredientDraft
          : createIngredientDraftState(recipe)
        : null,
    [recipe, ingredientDraft]
  );

  const userRestrictions = useMemo(
    () =>
      personalization.dietType && personalization.dietType !== "Omnivore"
        ? [personalization.dietType]
        : [],
    [personalization.dietType]
  );

  const nutritionSummary = useMemo(
    () =>
      recipe && effectiveDraft
        ? evaluateCookingNutrition(recipe, effectiveDraft)
        : null,
    [recipe, effectiveDraft]
  );

  const cookingSafety = useMemo(
    () =>
      recipe && effectiveDraft
        ? evaluateCookingSafety(recipe, effectiveDraft, {
            allergies: personalization.allergies,
            dietaryRestrictions: userRestrictions,
          })
        : null,
    [recipe, effectiveDraft, personalization.allergies, userRestrictions]
  );

  const journalSnapshot = useMemo(() => {
    if (!recipe || !effectiveDraft || !nutritionSummary) {
      return {
        meal: recipe ?? null,
        nutritionNotice: null as string | null,
        isModifiedForJournal: false,
      };
    }
    if (!canCook) {
      return {
        meal: recipe,
        nutritionNotice: null,
        isModifiedForJournal: false,
      };
    }
    return buildJournalMealSnapshot(recipe, effectiveDraft, nutritionSummary);
  }, [recipe, effectiveDraft, nutritionSummary, canCook]);

  const updatedCustomRecipe = useMemo(() => {
    if (!recipe || !isCustomRecipe || !canCook || !effectiveDraft || !nutritionSummary) {
      return null;
    }
    return buildUpdatedCustomRecipe(recipe, effectiveDraft, nutritionSummary);
  }, [recipe, isCustomRecipe, canCook, effectiveDraft, nutritionSummary]);

  const handleConfirmSwap = useCallback(
    (item: IngredientItem, grams: number) => {
      if (!canCook || !swapSheet) return;
      setIngredientDraft((prev) => {
        if (!prev) return prev;
        if (swapSheet.mode === "add") {
          return addIngredientToDraft(prev, item, grams);
        }
        if (swapSheet.targetRow) {
          return replaceIngredientInDraft(prev, swapSheet.targetRow.rowId, item, grams);
        }
        return prev;
      });
      setSwapSheet(null);
    },
    [canCook, swapSheet]
  );

  const handleRemoveIngredientRow = useCallback(
    (rowId: string) => {
      if (!canCook) return;
      setIngredientDraft((prev) => {
        if (!prev || prev.items.length <= 1) return prev;
        return removeIngredientFromDraft(prev, rowId);
      });
    },
    [canCook]
  );

  const handleChangeServings = useCallback(
    (delta: number) => {
      if (!canCook) return;
      setIngredientDraft((prev) =>
        prev ? setDraftServings(prev, prev.servings + delta) : prev
      );
    },
    [canCook]
  );

  const handleResetIngredients = useCallback(() => {
    if (!recipe) return;
    setIngredientDraft(resetIngredientDraft(recipe));
  }, [recipe]);

  const handleSaveCustomChanges = useCallback(async () => {
    if (!updatedCustomRecipe || isSavingCustom) return;
    setIsSavingCustom(true);
    try {
      await addCustomRecipe(updatedCustomRecipe);
      setIngredientDraft(createIngredientDraftState(updatedCustomRecipe));
      showAlert("Perubahan disimpan", "Resep pribadi telah diperbarui dengan takaran terbaru.");
    } catch {
      showAlert("Belum tersimpan", "Perubahan resep pribadi gagal disimpan. Silakan coba lagi.");
    } finally {
      setIsSavingCustom(false);
    }
  }, [updatedCustomRecipe, isSavingCustom, addCustomRecipe]);

  if (isLoading && !recipe) {
    return (
      <ScreenWrapper className="flex-1 bg-[#edf1ee] items-center justify-center">
        <ActivityIndicator size="large" color="#0e7a52" />
        <AppText weight="medium" className="text-sm text-[#56605a] mt-3">
          Memuat detail resep...
        </AppText>
      </ScreenWrapper>
    );
  }

  if (!recipe || !effectiveDraft || !nutritionSummary || !cookingSafety) {
    return (
      <ScreenWrapper className="flex-1 bg-[#edf1ee]">
        <Header onBack={() => router.back()} title="Resep tidak ditemukan" />
        <View className="flex-1 items-center justify-center p-6">
          <Surface className="items-center max-w-sm w-full py-8">
            <View className="w-12 h-12 rounded-2xl bg-[#fde9e7] items-center justify-center mb-3">
              <LineIcon name="alert" size={22} color="#b92d26" />
            </View>
            <AppText weight="bold" className="text-lg text-[#121a16] mb-1 text-center">
              Resep tidak tersedia
            </AppText>
            <AppText weight="regular" className="text-xs text-[#56605a] text-center mb-5 max-w-xs leading-relaxed">
              Resep yang Anda cari tidak ditemukan atau telah dipindahkan dari katalog.
            </AppText>
            <PillButton
              label="Lihat semua resep"
              variant="primary"
              onPress={() => router.replace("/(app)/(tabs)/recipes")}
              accessibilityLabel="Kembali ke katalog resep"
            />
          </Surface>
        </View>
      </ScreenWrapper>
    );
  }

  const diffLabel = DIFFICULTY_LABELS[recipe.difficulty] ?? recipe.difficulty;
  const isFavorited = favorites.some((f) => f.itemId === recipe.id);
  const isLivePartial =
    nutritionSummary.mode === "live_ingredients" &&
    nutritionSummary.completeness === "partial";
  const isLiveUnavailable =
    nutritionSummary.mode === "live_ingredients" &&
    nutritionSummary.completeness === "unavailable";
  const isLiveComplete =
    nutritionSummary.mode === "live_ingredients" &&
    nutritionSummary.completeness === "complete";
  const logButtonLabel = isLivePartial
    ? "Catat subtotal"
    : isLiveUnavailable
      ? "Catat nilai awal"
      : "Catat";
  const displayPerServing = isLiveUnavailable
    ? nutritionSummary.originalPerServing
    : nutritionSummary.perServing;

  const fitReasons = explainRecipeSelection(
    {
      ...recipe,
      calories: displayPerServing.calories,
      estimatedCostIdr: displayPerServing.estimatedCostIdr ?? undefined,
      nutrition: {
        proteinGrams: displayPerServing.proteinGrams,
        carbsGrams: displayPerServing.carbsGrams,
        fatGrams: displayPerServing.fatGrams,
        fiberGrams: displayPerServing.fiberGrams,
      },
      ingredients: effectiveDraft.items.map((item) => ({
        name: item.name,
        amount: item.amount,
      })),
      allergens: cookingSafety.allergens,
      dietaryTags: cookingSafety.dietaryTags,
    },
    {
      slotCalorieTarget: Math.round((personalization.targetCalories || 2000) / 3),
      allergies: personalization.allergies,
      dietaryRestrictions: userRestrictions,
    }
  );

  const costCaption = isLivePartial
    ? `Subtotal sementara (${nutritionSummary.matchedCount}/${nutritionSummary.totalCount} bahan)`
    : isLiveUnavailable
    ? "Memakai estimasi awal resep"
    : "Rata-rata pasar lokal per porsi";

  const completenessTone: "good" | "warn" | "plain" = isLivePartial || isLiveUnavailable
    ? "warn"
    : isLiveComplete
    ? "good"
    : "plain";

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-[#edf1ee]">
      <Header
        onBack={() => router.back()}
        title={recipe.title}
        subtitle={`${mealLabel(recipe.category)} · ${recipe.prepTimeMinutes} mnt · ${diffLabel}`}
        rightComponent={
          <View className="flex-row items-center gap-2">
            <PressableScale
              onPress={() => void toggleFavorite(recipe)}
              pressedScale={0.93}
              className={`w-11 h-11 rounded-full items-center justify-center border ${
                isFavorited ? "bg-[#fde9e7] border-[#f5c2be]" : "bg-card border-line"
              }`}
              accessibilityRole="button"
              accessibilityState={{ selected: isFavorited }}
              accessibilityLabel={
                isFavorited ? `Hapus ${recipe.title} dari favorit` : `Simpan ${recipe.title} ke favorit`
              }
            >
              <AnimatedHeart
                filled={isFavorited}
                size={17}
                activeColor="#b92d26"
                inactiveColor="#121a16"
              />
            </PressableScale>
            {isCustomRecipe && (
              <RingButton
                icon="trash"
                size="md"
                accessibilityLabel={`Hapus ${recipe.title}`}
                onPress={() => {
                  confirmDestructive(
                    "Hapus Resep Saya",
                    `Hapus resep "${recipe.title}" dari koleksi Anda?`,
                    "Hapus",
                    async () => {
                      try {
                        await removeCustomRecipe(recipe.id);
                        clearRecipeTimers(recipe.id);
                        router.replace("/(app)/(tabs)/recipes");
                      } catch {
                        showAlert("Resep belum dihapus", "Silakan coba lagi.");
                      }
                    }
                  );
                }}
              />
            )}
          </View>
        }
      />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 96 : 120 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-col lg:flex-row lg:gap-5 mt-1">
          {/* Left Column: Hero Art + Cost + Nutrition + Safety + Desktop Action */}
          <FadeInView index={0} className="w-full lg:w-5/12 gap-4 mb-4 lg:mb-0">
            <Surface noPadding className="overflow-hidden">
              <View className="w-full h-56 sm:h-64 lg:h-72 bg-[#f0f4f1] items-center justify-center relative overflow-hidden">
                <Image
                  source={heroImageSource}
                  style={HERO_IMAGE_STYLE}
                  resizeMode="cover"
                  fadeDuration={ANDROID_ZERO_FADE}
                  onError={() => {
                    if (recipe?.imageUrl) setHeroImgFailed(true);
                  }}
                />

                <View className="absolute top-3.5 left-3.5 right-3.5 flex-row items-center gap-1.5 flex-wrap">
                  <StatusPill
                    tone="good"
                    label={isCustomRecipe ? "Resep Saya" : "Terverifikasi"}
                  />
                  {isLivePartial || isLiveUnavailable ? (
                    <StatusPill tone="warn" label="Belum lengkap" />
                  ) : isLiveComplete ? (
                    <StatusPill tone="accent" label="Disesuaikan" />
                  ) : null}
                  <View className="px-3 py-1 rounded-full bg-card">
                    <AppText
                      weight="bold"
                      className="text-xs text-primary-dark"
                      style={TABULAR_NUMS}
                    >
                      {displayPerServing.calories} kcal
                    </AppText>
                  </View>
                  <View className="px-2.5 py-1 rounded-full bg-[#fbfdfc]/92 border border-[#e6eae7] flex-row items-center gap-1">
                    <LineIcon name="clock" size={12} color="#121a16" />
                    <AppText
                      weight="semibold"
                      className="text-[11px] text-[#121a16]"
                      style={TABULAR_NUMS}
                    >
                      {recipe.prepTimeMinutes} mnt
                    </AppText>
                  </View>
                </View>
              </View>

              {/* Quick recipe metadata strip */}
              <View className="p-4 flex-row items-center justify-between border-t border-[#e6eae7] bg-[#fbfdfc] gap-2">
                <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                  <RowIcon tone="soft">
                    <LineIcon name="wallet" size={16} color="#0e7a52" />
                  </RowIcon>
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-[13px] text-[#121a16]">
                      Estimasi biaya bahan
                    </AppText>
                    <AppText weight="regular" className="text-[11px] text-[#56605a]">
                      {costCaption}
                    </AppText>
                  </View>
                </View>
                <AppText
                  weight="bold"
                  className="text-[15px] text-[#0e7a52] flex-shrink-0"
                  style={TABULAR_NUMS}
                >
                  {formatIdr(displayPerServing.estimatedCostIdr)}
                </AppText>
              </View>
            </Surface>

            <View className="gap-2">
              <NutritionCard
                proteinGrams={displayPerServing.proteinGrams}
                carbsGrams={displayPerServing.carbsGrams}
                fatGrams={displayPerServing.fatGrams}
                fiberGrams={displayPerServing.fiberGrams}
                totalCalories={displayPerServing.calories}
              />

              {nutritionSummary.bannerText ? (
                <View
                  accessibilityRole={isLivePartial || isLiveUnavailable ? "alert" : undefined}
                  className={`rounded-[16px] px-3.5 py-2.5 border flex-row items-start gap-2 ${
                    isLivePartial || isLiveUnavailable
                      ? "bg-warn-soft border-warn/20"
                      : "bg-card-2 border-line"
                  }`}
                >
                  <LineIcon
                    name="alert"
                    size={15}
                    color={isLivePartial || isLiveUnavailable ? "#8f4e00" : "#56605a"}
                  />
                  <AppText
                    weight="medium"
                    className={`text-xs flex-1 leading-relaxed ${
                      isLivePartial || isLiveUnavailable ? "text-warn" : "text-muted"
                    }`}
                  >
                    {nutritionSummary.bannerText}
                  </AppText>
                </View>
              ) : null}
            </View>

            {/* Nutritional Fit Reasons & Ingredient Verification Notes */}
            <Surface>
              <CardHead title="Kesesuaian menu & pemeriksaan bahan" />
              <View className="gap-2.5">
                {(!cookingSafety.allergy.safe || !cookingSafety.dietary.compliant) && (
                  <View className="p-3 rounded-[14px] bg-[#fde9e7] border border-[#f5c2be] flex-row items-start gap-2">
                    <LineIcon name="alert" size={16} color="#b92d26" />
                    <AppText weight="semibold" className="text-xs text-[#b92d26] flex-1 leading-relaxed">
                      {!cookingSafety.allergy.safe
                        ? `Perhatian alergi: bahan aktif terdeteksi terkait "${cookingSafety.allergy.violatedAllergen}".`
                        : `Perhatian pola makan: bahan aktif tidak sesuai dengan preferensi "${cookingSafety.dietary.violatedRestriction}".`}
                    </AppText>
                  </View>
                )}

                {fitReasons.map((reason, idx) => (
                  <View key={idx} className="flex-row items-start gap-2">
                    <LineIcon name="check" size={14} color="#0e7a52" />
                    <AppText weight="medium" className="text-xs text-[#121a16] flex-1 leading-relaxed">
                      {reason}
                    </AppText>
                  </View>
                ))}

                {cookingSafety.cautions.length > 0 && (
                  <View className="mt-1 pt-2.5 border-t border-[#e6eae7] gap-2">
                    <AppText weight="semibold" className="text-xs text-[#946000]">
                      Periksa label bahan:
                    </AppText>
                    {cookingSafety.cautions.map((item, idx) => (
                      <View key={idx} className="flex-row items-start gap-2">
                        <LineIcon name="alert" size={14} color="#946000" />
                        <AppText weight="regular" className="text-xs text-[#56605a] flex-1 leading-relaxed">
                          <AppText weight="semibold" className="text-[#121a16]">
                            {item.ingredient} ({item.amount}):
                          </AppText>{" "}
                          {item.note}
                        </AppText>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </Surface>

            <View className="hidden lg:flex">
              <PressableScale
                onPress={() => setIsLogModalVisible(true)}
                className="w-full py-3.5 px-5 rounded-full bg-[#0e7a52] flex-row items-center justify-center gap-2 min-h-[48px]"
                accessibilityRole="button"
                accessibilityLabel={`Catat ${journalSnapshot.meal?.title ?? recipe.title}`}
              >
                <LineIcon name="plus" size={16} color="#ffffff" />
                <AppText weight="semibold" className="text-sm text-white">
                  {logButtonLabel}
                </AppText>
              </PressableScale>
            </View>
          </FadeInView>

          {/* Right Column: Cooking Tabs, Steps, Ingredients */}
          <FadeInView index={1} className="w-full lg:w-7/12 gap-4">
            {requiresConnection && (
              <ColorBlock tone="mist">
                <View className="flex-row items-start gap-2.5">
                  <LineIcon name="alert" size={16} color="#121a16" />
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-sm text-ink" accessibilityRole="alert">
                      Resep lengkap tersedia saat terhubung ke server.
                    </AppText>
                    <AppText weight="regular" className="text-xs text-muted mt-0.5 leading-relaxed">
                      Timer memasak dan pengubahan bahan dikunci sementara agar langkah tidak keliru.
                    </AppText>
                  </View>
                </View>
              </ColorBlock>
            )}

            {isLocked && (
              <ColorBlock tone="amber">
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1">
                    <View className="flex-row items-center gap-1.5 mb-1">
                      <LineIcon name="crown" size={15} color="#1b1406" />
                      <AppText weight="bold" className="text-[11px] uppercase tracking-wider text-[#1b1406]/75">
                        Koleksi Resep Premium
                      </AppText>
                    </View>
                    <AppText weight="semibold" className="text-base text-[#1b1406] mb-1">
                      Buka takaran, timer, dan panduan memasak
                    </AppText>
                    <AppText weight="regular" className="text-xs text-[#1b1406]/80 leading-relaxed mb-3">
                      Aktifkan Premium untuk membuka instruksi lengkap, timer langkah, dan pengubahan bahan.
                    </AppText>
                    <View className="self-start">
                      <PillButton
                        label="Lihat paket Premium"
                        variant="primary"
                        onPress={() => router.push("/(app)/upgrade")}
                        accessibilityLabel="Lihat paket Premium"
                      />
                    </View>
                  </View>
                </View>
              </ColorBlock>
            )}

            <Surface>
              <CardHead
                title={activeTab === "instructions" ? "Langkah memasak" : "Komposisi bahan"}
                subtitle={
                  activeTab === "instructions"
                    ? `${recipe.instructions.length} langkah`
                    : `${effectiveDraft.items.length} bahan · ${effectiveDraft.servings} porsi`
                }
              />

              <View className="mb-3.5">
                <Segmented
                  stretch
                  value={activeTab}
                  onChange={setActiveTab}
                  options={[
                    { value: "instructions", label: "Langkah memasak" },
                    { value: "ingredients", label: `Bahan (${effectiveDraft.items.length})` },
                  ]}
                />
              </View>

              {activeTab === "instructions" ? (
                <FadeInView key="tab-instructions" duration={180} translateY={4} className="gap-3">
                  {canCook && focusedTimer ? (
                    <CookingTimerPanel
                      timer={focusedTimer}
                      otherTimers={otherActiveTimers}
                      compact={compactTimer}
                      announcement={timerAnnouncement}
                      onStartOrResume={() => startOrResumeTimer(focusedTimer.id)}
                      onPause={() => pauseTimerById(focusedTimer.id)}
                      onReset={() => resetTimerById(focusedTimer.id)}
                      onAdjustMinutes={(deltaMinutes) =>
                        adjustTimerById(focusedTimer.id, deltaMinutes * 60_000)
                      }
                      onSelectTimer={(timerId) => selectTimer(recipe.id, timerId)}
                      onToggleOtherTimer={handleToggleTimerItem}
                    />
                  ) : null}

                  {recipe.instructions.map((step) => {
                    const stepMins = canCook && timersHydrated ? getStepDurationMinutes(step) : null;
                    const stepTimerId = getStepTimerId(recipe.id, step.step);
                    const stepTimer = canCook ? timers[stepTimerId] ?? null : null;
                    const isStepRunning = stepTimer?.status === "running";
                    const isStepCompleted = stepTimer?.status === "completed";
                    const isStepPaused = stepTimer?.status === "paused";
                    const stepLabel = stepTimer
                      ? isStepCompleted
                        ? "Selesai · Ulangi"
                        : `${formatTimerDisplay(getTimerDisplaySeconds(stepTimer))} · ${
                            isStepRunning ? "Jeda" : isStepPaused ? "Lanjut" : "Mulai"
                          }`
                      : `Timer ${stepMins} mnt`;

                    return (
                      <View
                        key={step.step}
                        className={`flex-row items-start p-3.5 rounded-[16px] border ${
                          isStepRunning || isStepPaused
                            ? "bg-primary-light/55 border-primary/40"
                            : "bg-[#f0f4f1] border-[#e6eae7]"
                        }`}
                      >
                        <View className="w-7 h-7 rounded-full bg-[#0e7a52] items-center justify-center mr-3 mt-0.5 flex-shrink-0">
                          <AppText
                            weight="bold"
                            className="text-xs text-white"
                            style={TABULAR_NUMS}
                          >
                            {step.step}
                          </AppText>
                        </View>

                        <View className="flex-1 min-w-0">
                          <AppText weight="regular" className="text-[13.5px] text-[#121a16] leading-relaxed">
                            {step.text}
                          </AppText>

                          {stepMins !== null ? (
                            <PressableScale
                              onPress={() => startOrToggleStepTimer(recipe.id, step.step, stepMins)}
                              pressedScale={0.96}
                              className={`flex-row items-center mt-2 min-h-[44px] px-3.5 py-2 rounded-full self-start gap-1.5 border ${
                                isStepRunning
                                  ? "bg-primary border-primary"
                                  : "bg-[#fbfdfc] border-[#e6eae7]"
                              }`}
                              accessibilityRole="button"
                              accessibilityLabel={`Timer langkah ${step.step}, ${stepMins} menit`}
                            >
                              <LineIcon
                                name={isStepRunning ? "pause" : "clock"}
                                size={13}
                                color={isStepRunning ? "#ffffff" : "#0e7a52"}
                              />
                              <AppText
                                weight="semibold"
                                className={`text-[12px] ${
                                  isStepRunning ? "text-white" : "text-[#0e7a52]"
                                }`}
                                style={TABULAR_NUMS}
                              >
                                {stepLabel}
                              </AppText>
                            </PressableScale>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </FadeInView>
              ) : (
                <FadeInView key="tab-ingredients" duration={180} translateY={4} className="gap-3">
                  {canCook && miniBarTimer ? (
                    <CookingTimerMiniBar
                      timer={miniBarTimer}
                      onToggle={() => handleToggleTimerItem(miniBarTimer)}
                      onJumpToSteps={() => setActiveTab("instructions")}
                    />
                  ) : null}

                  {/* Servings & Totals Summary Panel */}
                  <View className="bg-card-2 border border-line rounded-[18px] p-3.5 gap-3">
                    <View className="flex-row items-center justify-between gap-2 flex-wrap">
                      <View className="flex-1 min-w-[140px]">
                        <AppText weight="semibold" className="text-[14px] text-ink">
                          Jumlah porsi masak
                        </AppText>
                        <AppText weight="medium" className="text-[12px] text-muted mt-0.5" style={TABULAR_NUMS}>
                          {nutritionSummary.mode === "live_ingredients"
                            ? `${nutritionSummary.matchedCount}/${nutritionSummary.totalCount} bahan terhitung`
                            : "Memakai gizi bawaan resep"}
                        </AppText>
                      </View>

                      {canCook ? (
                        <View className="flex-row items-center gap-1.5 flex-shrink-0">
                          <RingButton
                            icon="minus"
                            size="sm"
                            variant="solid"
                            disabled={effectiveDraft.servings <= 1}
                            onPress={() => handleChangeServings(-1)}
                            accessibilityLabel="Kurangi jumlah porsi"
                          />
                          <AppText
                            weight="bold"
                            className="text-[15px] text-ink min-w-[36px] text-center"
                            style={TABULAR_NUMS}
                          >
                            {effectiveDraft.servings}x
                          </AppText>
                          <RingButton
                            icon="plus"
                            size="sm"
                            variant="solid"
                            disabled={effectiveDraft.servings >= 12}
                            onPress={() => handleChangeServings(1)}
                            accessibilityLabel="Tambah jumlah porsi"
                          />
                        </View>
                      ) : (
                        <StatusPill label="1 porsi" tone="plain" />
                      )}
                    </View>

                    <View className="border-t border-line pt-2.5 flex-row flex-wrap gap-x-4 gap-y-2">
                      <View className="flex-1 min-w-[120px]">
                        <AppText weight="medium" className="text-[11.5px] text-muted">
                          {isLivePartial
                            ? `Subtotal menu (${effectiveDraft.servings} porsi)`
                            : isLiveUnavailable
                            ? "Subtotal menu"
                            : `Total menu (${effectiveDraft.servings} porsi)`}
                        </AppText>
                        <AppText weight="bold" className="text-[16px] text-ink mt-0.5" style={TABULAR_NUMS}>
                          {isLiveUnavailable
                            ? "Belum terhitung"
                            : `${nutritionSummary.totalMenu.calories} kcal`}
                        </AppText>
                        {!isLiveUnavailable ? (
                          <AppText weight="medium" className="text-[11.5px] text-muted mt-0.5" style={TABULAR_NUMS}>
                            {`P ${nutritionSummary.totalMenu.proteinGrams}g · K ${nutritionSummary.totalMenu.carbsGrams}g · L ${nutritionSummary.totalMenu.fatGrams}g`}
                          </AppText>
                        ) : null}
                      </View>

                      <View className="flex-1 min-w-[120px]">
                        <AppText weight="medium" className="text-[11.5px] text-muted">
                          {isLivePartial ? "Subtotal per porsi" : "Per porsi"}
                        </AppText>
                        <AppText weight="bold" className="text-[16px] text-primary-text mt-0.5" style={TABULAR_NUMS}>
                          {isLiveUnavailable
                            ? `${nutritionSummary.originalPerServing.calories} kcal (awal)`
                            : `${nutritionSummary.perServing.calories} kcal`}
                        </AppText>
                        {nutritionSummary.deltaFromOriginalCalories !== null &&
                        nutritionSummary.deltaFromOriginalCalories !== 0 ? (
                          <AppText weight="semibold" className="text-[11.5px] text-muted mt-0.5" style={TABULAR_NUMS}>
                            {`${nutritionSummary.deltaFromOriginalCalories > 0 ? "+" : ""}${
                              nutritionSummary.deltaFromOriginalCalories
                            } kcal dari awal`}
                          </AppText>
                        ) : isLivePartial ? (
                          <AppText weight="medium" className="text-[11.5px] text-warn mt-0.5" style={TABULAR_NUMS}>
                            {`Awal: ${nutritionSummary.originalPerServing.calories} kcal/porsi`}
                          </AppText>
                        ) : null}
                      </View>
                    </View>

                    <View className="flex-row items-center gap-2 flex-wrap">
                      <StatusPill
                        tone={completenessTone}
                        label={
                          isLiveComplete
                            ? "Lengkap (estimasi katalog)"
                            : isLivePartial
                            ? `Belum lengkap (${nutritionSummary.matchedCount}/${nutritionSummary.totalCount})`
                            : isLiveUnavailable
                            ? "Tidak bisa dihitung otomatis"
                            : "Data awal resep"
                        }
                      />
                    </View>

                    {nutritionSummary.missingIngredients.length > 0 &&
                    nutritionSummary.mode === "live_ingredients" ? (
                      <View className="border-t border-line pt-2 gap-1">
                        <AppText weight="semibold" className="text-[11.5px] text-warn">
                          Bahan belum termasuk hitungan:
                        </AppText>
                        {nutritionSummary.missingIngredients.map((missing) => (
                          <AppText
                            key={missing.rowId}
                            weight="medium"
                            className="text-[11.5px] text-muted leading-4"
                          >
                            {`• ${missing.name}: ${missing.reason}`}
                          </AppText>
                        ))}
                      </View>
                    ) : null}
                  </View>

                  {/* Ingredient List (Hairline-divided rows, no nested white cards) */}
                  <View>
                    {effectiveDraft.items.map((draftRow, idx) => {
                      const evaluation = nutritionSummary.rows[idx];
                      const isLast = idx === effectiveDraft.items.length - 1;
                      const rowNutrition = evaluation?.nutrition;
                      return (
                        <View
                          key={draftRow.rowId}
                          className={`py-3 gap-2 ${isLast ? "" : "border-b border-line"}`}
                        >
                          <View className="flex-row items-start gap-3">
                            <IngredientThumb
                              catalogId={draftRow.catalogId}
                              category={evaluation?.catalogItem?.category}
                              name={draftRow.name}
                              size={42}
                            />
                            <View className="flex-1 min-w-0">
                              <View className="flex-row items-start justify-between gap-2 flex-wrap">
                                <AppText
                                  weight="semibold"
                                  className="text-[14.5px] text-ink leading-5 flex-1 min-w-[120px]"
                                >
                                  {draftRow.name}
                                </AppText>
                                {draftRow.amount ? (
                                  <View className="px-2.5 py-1 rounded-full bg-card-2 border border-line flex-shrink-0">
                                    <AppText
                                      weight="semibold"
                                      className="text-xs text-ink"
                                      style={TABULAR_NUMS}
                                    >
                                      {draftRow.amount}
                                    </AppText>
                                  </View>
                                ) : null}
                              </View>

                              {rowNutrition ? (
                                <View className="flex-row items-center flex-wrap gap-x-2 gap-y-0.5 mt-1">
                                  <AppText
                                    weight="bold"
                                    className="text-[12.5px] text-primary-text"
                                    style={TABULAR_NUMS}
                                  >
                                    {`${rowNutrition.calories} kcal`}
                                  </AppText>
                                  <AppText
                                    weight="medium"
                                    className="text-[12px] text-muted"
                                    style={TABULAR_NUMS}
                                  >
                                    {`P ${rowNutrition.proteinGrams}g · K ${rowNutrition.carbsGrams}g · L ${rowNutrition.fatGrams}g · S ${rowNutrition.fiberGrams}g`}
                                  </AppText>
                                </View>
                              ) : null}

                              <View className="flex-row items-center flex-wrap gap-1.5 mt-1.5">
                                {draftRow.isModified ? (
                                  <StatusPill
                                    tone="accent"
                                    label={draftRow.isAdded ? "Ditambahkan" : "Diganti"}
                                  />
                                ) : null}
                                {evaluation?.statusReason ? (
                                  <StatusPill
                                    tone={evaluation.status === "calculated" ? "plain" : "warn"}
                                    label={evaluation.statusReason}
                                  />
                                ) : null}
                              </View>
                            </View>
                          </View>

                          {canCook ? (
                            <View className="flex-row items-center justify-end gap-2 pl-[54px] flex-wrap">
                              <PillButton
                                label="Ganti"
                                icon="swap"
                                size="sm"
                                variant="ghost"
                                onPress={() =>
                                  setSwapSheet({ mode: "replace", targetRow: draftRow })
                                }
                                accessibilityLabel={`Ganti bahan ${draftRow.name}`}
                              />
                              {effectiveDraft.items.length > 1 ? (
                                <RingButton
                                  icon="trash"
                                  size="sm"
                                  accessibilityLabel={`Hapus bahan ${draftRow.name}`}
                                  onPress={() => handleRemoveIngredientRow(draftRow.rowId)}
                                />
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>

                  {canCook ? (
                    <View className="flex-row items-center flex-wrap gap-2 pt-2 border-t border-line">
                      <PillButton
                        label="Tambah bahan"
                        icon="plus"
                        size="sm"
                        variant="soft"
                        onPress={() => setSwapSheet({ mode: "add", targetRow: null })}
                        accessibilityLabel="Tambah bahan dari katalog"
                      />
                      {effectiveDraft.hasModifications ? (
                        <PillButton
                          label="Reset bahan"
                          icon="refresh"
                          size="sm"
                          variant="plain"
                          onPress={handleResetIngredients}
                          accessibilityLabel="Kembalikan bahan ke resep awal"
                        />
                      ) : null}
                      {isCustomRecipe && updatedCustomRecipe ? (
                        <PillButton
                          label={isSavingCustom ? "Menyimpan..." : "Simpan ke Resep Saya"}
                          icon="check"
                          size="sm"
                          variant="primary"
                          disabled={isSavingCustom}
                          onPress={() => void handleSaveCustomChanges()}
                          accessibilityLabel="Simpan perubahan bahan ke resep pribadi"
                        />
                      ) : null}
                    </View>
                  ) : null}
                </FadeInView>
              )}
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>

      {/* Sticky Bottom Dock for Mobile */}
      <View
        className="lg:hidden -mx-4 px-5 pt-3 bg-[#fbfdfc] border-t border-[#e6eae7]"
        style={[{ paddingBottom: Math.max(insets.bottom, 12) }, { boxShadow: SURFACE_SHADOW } as any]}
      >
        <View className="flex-row items-center justify-between gap-3 max-w-md mx-auto w-full">
          <View className="flex-1 min-w-0">
            <AppText
              weight="bold"
              className="text-lg text-[#121a16]"
              style={[TABULAR_NUMS, { letterSpacing: -0.4 }]}
            >
              {displayPerServing.calories} kcal
            </AppText>
            <AppText weight="regular" numberOfLines={1} className="text-xs text-[#56605a]">
              {isLivePartial
                ? `Subtotal ${nutritionSummary.matchedCount}/${nutritionSummary.totalCount} bahan`
                : `${recipe.prepTimeMinutes} mnt · ${diffLabel}`}
            </AppText>
          </View>
          <PillButton
            label={logButtonLabel}
            variant="primary"
            icon={<LineIcon name="plus" size={15} color="#ffffff" />}
            onPress={() => setIsLogModalVisible(true)}
            accessibilityLabel={`Catat ${journalSnapshot.meal?.title ?? recipe.title}`}
          />
        </View>
      </View>

      <IngredientSwapSheet
        visible={Boolean(swapSheet)}
        mode={swapSheet?.mode ?? "replace"}
        targetRow={swapSheet?.targetRow ?? null}
        userAllergies={personalization.allergies}
        onClose={() => setSwapSheet(null)}
        onConfirm={handleConfirmSwap}
      />

      <MealLogModal
        visible={isLogModalVisible}
        meal={journalSnapshot.meal}
        nutritionNotice={journalSnapshot.nutritionNotice}
        isModifiedRecipe={journalSnapshot.isModifiedForJournal}
        onClose={() => setIsLogModalVisible(false)}
      />
    </ScreenWrapper>
  );
}
