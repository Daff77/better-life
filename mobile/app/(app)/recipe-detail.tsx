import React, { useState, useEffect, useCallback, useMemo, useRef, type ComponentRef } from "react";
import {
  View,
  Image,
  ScrollView,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AnimatedHeart,
  AppText,
  Header,
  NutritionCard,
  MealLogModal,
  IngredientSwapSheet,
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
} from "@/components/ui";
import { useTheme } from "@/components/ThemeProvider";
import { Mascot } from "@/components/ui/Mascot";
import { FoodPostPhoto } from "@/components/FoodPostPhoto";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { RecipeReviewsSection } from "@/components/RecipeReviewsSection";
import { difficultyLabel, mealLabel } from "@/constants/MealLabels";
import { useRecipe } from "@/hooks/useRecipesQuery";
import { useAuthStore } from "@/stores/useAuthStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import { useFavoritesStore } from "@/stores/useFavoritesStore";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { syncRunningCookingTimerAlerts, useCookingTimerStore } from "@/stores/useCookingTimerStore";
import { useReminderStore } from "@/stores/useReminderStore";
import {
  formatTimerDisplay,
  getCookingTimerDisplayLabel,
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
import {
  calculateIngredientNutrition,
  type IngredientItem,
} from "@/data/ingredientsDatabase";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { formatRatingAverage } from "@/lib/recipeSort";
import { formatCurrencyIdr, useTranslation, type AppLanguage } from "@/lib/i18n";
import { explainRecipeSelection } from "@better-life/shared";

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const HERO_IMAGE_STYLE = { width: "100%", height: "100%" } as const;
const TABULAR_NUMS = { fontVariant: ["tabular-nums" as const] };

function translateCategory(category: string, language: AppLanguage): string {
  if (language !== "en") return category;
  switch (category) {
    case "Protein Hewani":
      return "Animal Protein";
    case "Protein Nabati":
      return "Plant Protein";
    case "Karbohidrat":
      return "Carbs";
    case "Sayuran":
      return "Vegetables";
    case "Buah":
      return "Fruits";
    case "Susu & Telur":
      return "Dairy & Eggs";
    case "Lemak & Bumbu":
      return "Fats & Seasonings";
    case "Minuman":
      return "Beverages";
    default:
      return category;
  }
}

export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipeId = typeof id === "string" ? id : "";
  const userId = useAuthStore((state) => state.user?.id ?? "guest");

  return <RecipeDetail key={JSON.stringify([userId, recipeId])} recipeId={recipeId} />;
}

function RecipeDetail({ recipeId }: { recipeId: string }) {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compactTimer = width < 380;
  const { language, localeTag, t } = useTranslation();
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const rightColYRef = useRef<number>(0);
  const reviewsYRef = useRef<number>(0);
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

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [authorImgFailed, setAuthorImgFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<"instructions" | "ingredients">("instructions");
  const [isLogModalVisible, setIsLogModalVisible] = useState(false);
  const [ingredientDraft, setIngredientDraft] = useState<CookingIngredientDraftState | null>(null);
  const [swapSheet, setSwapSheet] = useState<{
    mode: "replace" | "add";
    targetRow: CookingIngredientDraft | null;
  } | null>(null);
  const [isSavingCustom, setIsSavingCustom] = useState(false);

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
    setAuthorImgFailed(false);
  }, [recipe?.id, recipe?.imageUrl, recipe?.authorPhotoUrl]);

  // Keep timer lifecycle strictly bound to access rights and recipe identity.
  useEffect(() => {
    if (!recipe?.id || !timersHydrated) return;
    if (!canCook) {
      clearRecipeTimers(recipe.id);
      return;
    }
    ensureRecipeTimer(recipe.id, recipe.prepTimeMinutes || 15);
  }, [recipe?.id, recipe?.prepTimeMinutes, canCook, timersHydrated, clearRecipeTimers, ensureRecipeTimer]);

  // Keep ingredient draft aligned with recipe/account/access transitions.
  useEffect(() => {
    if (!recipe) {
      setIngredientDraft(null);
      return;
    }
    setIngredientDraft((prev) => {
      if (prev && prev.recipeId === recipe.id && canCook) {
        return prev;
      }
      return createIngredientDraftState(recipe);
    });
  }, [recipe, canCook]);

  const activeRecipeId = recipe?.id ?? "";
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
    const label = getCookingTimerDisplayLabel(target, language);
    switch (lastTimerEvent.kind) {
      case "started":
        return t("cooking.event.started", { label });
      case "resumed":
        return t("cooking.event.resumed", { label });
      case "paused":
        return t("cooking.event.paused", { label });
      case "reset":
        return t("cooking.event.reset", { label });
      case "completed":
        return t("cooking.event.completed", { label });
      default:
        return null;
    }
  }, [lastTimerEvent, activeRecipeId, canCook, timers, language, t]);

  const maybeEnsureTimerNotificationPermission = useCallback(() => {
    const reminderState = useReminderStore.getState();
    if (!reminderState.cookingTimerAlertEnabled) return;
    if (reminderState.permissionStatus === "undetermined") {
      void reminderState
        .requestPermission()
        .then((status) => {
          if (status === "granted") {
            syncRunningCookingTimerAlerts(true);
          }
        })
        .catch(() => undefined);
    }
  }, []);

  const handleToggleTimerItem = useCallback(
    (item: CookingTimerState) => {
      if (!canCook) return;
      if (item.status === "running") {
        pauseTimerById(item.id);
      } else {
        maybeEnsureTimerNotificationPermission();
        startOrResumeTimer(item.id);
      }
    },
    [canCook, maybeEnsureTimerNotificationPermission, pauseTimerById, startOrResumeTimer]
  );

  const handleStartOrResumeFocusedTimer = useCallback(
    (timerId: string) => {
      if (!canCook) return;
      maybeEnsureTimerNotificationPermission();
      startOrResumeTimer(timerId);
    },
    [canCook, maybeEnsureTimerNotificationPermission, startOrResumeTimer]
  );

  const handleStartOrToggleStepTimer = useCallback(
    (stepNumber: number, stepMins: number) => {
      if (!recipe?.id || !canCook) return;
      const existing = timers[getStepTimerId(recipe.id, stepNumber)];
      if (!existing || existing.status !== "running") {
        maybeEnsureTimerNotificationPermission();
      }
      startOrToggleStepTimer(recipe.id, stepNumber, stepMins);
    },
    [canCook, maybeEnsureTimerNotificationPermission, recipe?.id, startOrToggleStepTimer, timers]
  );

  const heroImageSource = useMemo(
    () =>
      recipe?.imageUrl && !heroImgFailed
        ? { uri: recipe.imageUrl }
        : null,
    [recipe?.imageUrl, heroImgFailed]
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
        ? evaluateCookingNutrition(recipe, effectiveDraft, language)
        : null,
    [recipe, effectiveDraft, language]
  );

  const cookingSafety = useMemo(
    () =>
      recipe && effectiveDraft
        ? evaluateCookingSafety(
            recipe,
            effectiveDraft,
            {
              allergies: personalization.allergies,
              dietaryRestrictions: userRestrictions,
            },
            language
          )
        : null,
    [recipe, effectiveDraft, personalization.allergies, userRestrictions, language]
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
    return buildJournalMealSnapshot(recipe, effectiveDraft, nutritionSummary, language);
  }, [recipe, effectiveDraft, nutritionSummary, canCook, language]);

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
      showAlert(t("cooking.detail.savedTitle"), t("cooking.detail.savedBody"), {
        tone: "success",
        icon: "checkCircle",
      });
    } catch {
      showAlert(t("cooking.detail.saveErrorTitle"), t("cooking.detail.saveErrorBody"), {
        tone: "danger",
        icon: "alert",
      });
    } finally {
      setIsSavingCustom(false);
    }
  }, [updatedCustomRecipe, isSavingCustom, addCustomRecipe, t]);

  if (isLoading && !recipe) {
    return (
      <ScreenWrapper className="flex-1 bg-canvas items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
        <AppText weight="medium" className="text-sm text-muted mt-3">
          {t("cooking.detail.loading")}
        </AppText>
      </ScreenWrapper>
    );
  }

  if (!recipe || !effectiveDraft || !nutritionSummary || !cookingSafety) {
    return (
      <ScreenWrapper className="flex-1 bg-canvas">
        <Header
          onBack={() => (router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)/recipes"))}
          title={t("cooking.detail.notFoundHeader")}
        />
        <View className="flex-1 items-center justify-center p-6">
          <Surface className="items-center max-w-sm w-full py-8">
            <View className="w-12 h-12 rounded-2xl bg-bad-soft items-center justify-center mb-3">
              <LineIcon name="alert" size={22} color={colors.bad} />
            </View>
            <AppText weight="bold" className="text-lg text-ink mb-1 text-center">
              {t("cooking.detail.notFoundTitle")}
            </AppText>
            <AppText weight="regular" className="text-xs text-muted text-center mb-5 max-w-xs leading-relaxed">
              {t("cooking.detail.notFoundBody")}
            </AppText>
            <PillButton
              label={t("cooking.detail.backToCatalog")}
              variant="primary"
              onPress={() => router.replace("/(app)/(tabs)/recipes")}
              accessibilityLabel={t("cooking.detail.backToCatalogA11y")}
            />
          </Surface>
        </View>
      </ScreenWrapper>
    );
  }

  const diffLabel = difficultyLabel(recipe.difficulty, language);
  const minUnit = t("ui.minUnit");
  const headerSubtitle = [
    recipe.communityPostId ? t("recipes.communityBadge") : mealLabel(recipe.category, language),
    recipe.prepTimeMinutes > 0 ? `${recipe.prepTimeMinutes} ${minUnit}` : null,
    recipe.prepTimeMinutes > 0 ? diffLabel : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const hasRating =
    recipe.ratingAverage !== null &&
    recipe.ratingAverage !== undefined &&
    (recipe.ratingCount ?? 0) > 0;
  const formattedRatingAvg = hasRating ? formatRatingAverage(recipe.ratingAverage!, localeTag) : null;
  const hasAuthor = Boolean(recipe.authorName && recipe.authorName.trim().length > 0);
  const authorInitial = hasAuthor ? recipe.authorName!.trim().charAt(0).toUpperCase() : "";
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
    ? t("cooking.detail.logSubtotalBtn")
    : isLiveUnavailable
      ? t("cooking.detail.logOriginalBtn")
      : t("cooking.detail.logBtn");
  const displayPerServing = isLiveUnavailable
    ? nutritionSummary.originalPerServing
    : nutritionSummary.perServing;

  const completenessTone: "good" | "warn" | "bad" | "plain" =
    nutritionSummary.completeness === "complete"
      ? "good"
      : nutritionSummary.completeness === "partial"
      ? "warn"
      : nutritionSummary.completeness === "unavailable"
      ? "bad"
      : "plain";

  const formatCostDisplay = (value: number | null) =>
    value === null || !Number.isFinite(value)
      ? t("cooking.detail.costNotAvailable")
      : formatCurrencyIdr(value, language);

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
    },
    language
  );

  const costCaption = isLivePartial
    ? t("cooking.detail.costPartial", {
        matched: nutritionSummary.matchedCount,
        total: nutritionSummary.totalCount,
      })
    : isLiveUnavailable
    ? t("cooking.detail.costUnavailable")
    : t("cooking.detail.costMarketAvg");

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-canvas">
      <Header
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)/recipes"))}
        title={recipe.title}
        subtitle={headerSubtitle}
        rightComponent={
          <View className="flex-row items-center gap-2">
            <PressableScale
              onPress={() => void toggleFavorite(recipe)}
              pressedScale={0.93}
              className={`w-11 h-11 rounded-full items-center justify-center border ${
                isFavorited ? "bg-bad-soft border-bad/30" : "bg-card border-line"
              }`}
              accessibilityRole="button"
              accessibilityState={{ selected: isFavorited }}
              accessibilityLabel={
                isFavorited
                  ? t("cooking.detail.removeFavA11y", { title: recipe.title })
                  : t("cooking.detail.addFavA11y", { title: recipe.title })
              }
            >
              <AnimatedHeart
                filled={isFavorited}
                size={17}
                activeColor={colors.bad}
                inactiveColor={colors.ink}
              />
            </PressableScale>
            {isCustomRecipe && (
              <RingButton
                icon="trash"
                size="md"
                accessibilityLabel={t("cooking.detail.deleteA11y", { title: recipe.title })}
                onPress={() => {
                  confirmDestructive(
                    t("cooking.detail.deleteTitle"),
                    t("cooking.detail.deleteConfirm", { title: recipe.title }),
                    t("cooking.detail.deleteBtn"),
                    async () => {
                      try {
                        await removeCustomRecipe(recipe.id);
                        clearRecipeTimers(recipe.id);
                        router.replace("/(app)/(tabs)/recipes");
                      } catch {
                        showAlert(
                          t("cooking.detail.deleteFailTitle"),
                          t("cooking.detail.deleteFailBody"),
                          { tone: "danger", icon: "alert" }
                        );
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
        ref={scrollViewRef}
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 96 : 120 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-col lg:flex-row lg:gap-5 mt-1">
          {/* Left Column: Hero Art + Cost + Nutrition + Safety + Desktop Action */}
          <FadeInView index={0} className="w-full lg:w-5/12 gap-4 mb-4 lg:mb-0">
            {isCustomRecipe && canCook && (
              <View className="items-start">
                <PillButton
                  label={t("community.shareRecipe")}
                  variant="soft"
                  onPress={() => router.push({
                    pathname: "/(app)/food-posts",
                    params: { view: "recipes", shareRecipeId: recipe.id },
                  })}
                />
              </View>
            )}
            <Surface noPadding className="overflow-hidden">
              <View className="w-full h-56 sm:h-64 lg:h-72 bg-card-2 items-center justify-center relative overflow-hidden">
                {recipe.communityPostId && !heroImageSource ? (
                  <FoodPostPhoto id={recipe.communityPostId} title={recipe.title} />
                ) : heroImageSource ? (
                  <Image
                    source={heroImageSource}
                    style={HERO_IMAGE_STYLE}
                    resizeMode="cover"
                    fadeDuration={ANDROID_ZERO_FADE}
                    onError={() => setHeroImgFailed(true)}
                  />
                ) : <Mascot pose="bowl" size={92} />}

                <View className="absolute top-3.5 left-3.5 right-3.5 flex-row items-center gap-1.5 flex-wrap">
                  {isCustomRecipe ? (
                    <StatusPill tone="good" label={t("cooking.detail.badgeCustom")} />
                  ) : recipe.verified ? (
                    <VerifiedBadge />
                  ) : null}
                  {isLivePartial || isLiveUnavailable ? (
                    <StatusPill tone="warn" label={t("cooking.detail.badgeIncomplete")} />
                  ) : isLiveComplete ? (
                    <StatusPill tone="accent" label={t("cooking.detail.badgeAdjusted")} />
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
                  {recipe.prepTimeMinutes > 0 ? (
                    <View className="px-2.5 py-1 rounded-full bg-card/90 border border-line flex-row items-center gap-1">
                      <LineIcon name="clock" size={12} color={colors.ink} />
                      <AppText
                        weight="semibold"
                        className="text-[11px] text-ink"
                        style={TABULAR_NUMS}
                      >
                        {recipe.prepTimeMinutes} {minUnit}
                      </AppText>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Rating summary, author & quick jump to reviews */}
              <PressableScale
                onPress={() => {
                  scrollViewRef.current?.scrollTo({
                    y: Math.max(0, rightColYRef.current + reviewsYRef.current - 16),
                    animated: true,
                  });
                }}
                className="px-4 py-3 flex-row items-center justify-between gap-3 border-t border-line bg-card min-h-[44px]"
                accessibilityRole="button"
                accessibilityLabel={t("recipes.reviews.jumpA11y")}
              >
                <View className="flex-row items-center gap-2 flex-1 min-w-0 flex-wrap">
                  <View className="flex-row items-center gap-1">
                    <LineIcon
                      name={hasRating ? "starFilled" : "star"}
                      size={15}
                      color={hasRating ? (isDark ? "#F4B956" : "#c47a08") : colors.iconMuted}
                    />
                    <AppText
                      weight="semibold"
                      className={`text-[13.5px] ${hasRating ? "text-ink" : "text-muted"}`}
                      style={TABULAR_NUMS}
                    >
                      {hasRating
                        ? `${formattedRatingAvg} (${recipe.ratingCount})`
                        : t("recipes.unrated")}
                    </AppText>
                  </View>
                  <AppText weight="medium" className="text-[12.5px] text-muted" style={TABULAR_NUMS}>
                    · {t("recipes.reviews.commentCount", { count: recipe.commentCount ?? 0 })}
                  </AppText>
                </View>
                {hasAuthor ? (
                  <View className="flex-row items-center gap-1.5 flex-shrink-0 max-w-[46%]">
                    {recipe.authorPhotoUrl && !authorImgFailed ? (
                      <Image
                        source={{ uri: recipe.authorPhotoUrl }}
                        style={{ width: 22, height: 22, borderRadius: 11 }}
                        resizeMode="cover"
                        fadeDuration={ANDROID_ZERO_FADE}
                        onError={() => setAuthorImgFailed(true)}
                      />
                    ) : (
                      <View className="w-[22px] h-[22px] rounded-full bg-primary-light items-center justify-center">
                        <AppText weight="bold" className="text-[10px] text-primary-dark">
                          {authorInitial}
                        </AppText>
                      </View>
                    )}
                    <AppText weight="medium" numberOfLines={1} className="text-[12px] text-muted">
                      {recipe.authorName!.trim()}
                    </AppText>
                  </View>
                ) : (
                  <LineIcon name="chevronRight" size={16} color={colors.iconMuted} />
                )}
              </PressableScale>

              {/* Quick recipe metadata strip */}
              <View className="p-4 flex-row items-center justify-between border-t border-line bg-card gap-2">
                <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                  <RowIcon tone="soft">
                    <LineIcon name="wallet" size={16} color={colors.primary} />
                  </RowIcon>
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-[13px] text-ink">
                      {t("cooking.detail.costTitle")}
                    </AppText>
                    <AppText weight="regular" className="text-[11px] text-muted">
                      {costCaption}
                    </AppText>
                  </View>
                </View>
                <AppText
                  weight="bold"
                  className="text-[15px] text-primary flex-shrink-0"
                  style={TABULAR_NUMS}
                >
                  {formatCostDisplay(displayPerServing.estimatedCostIdr)}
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
                    color={isLivePartial || isLiveUnavailable ? colors.warn : colors.muted}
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
              <CardHead title={t("cooking.detail.safetyTitle")} />
              <View className="gap-2.5">
                {(!cookingSafety.allergy.safe || !cookingSafety.dietary.compliant) && (
                  <View className="p-3 rounded-[14px] bg-bad-soft border border-bad/30 flex-row items-start gap-2">
                    <LineIcon name="alert" size={16} color={colors.bad} />
                    <AppText weight="semibold" className="text-xs text-bad flex-1 leading-relaxed">
                      {!cookingSafety.allergy.safe
                        ? t("cooking.detail.allergyAlert", {
                            allergen: cookingSafety.allergy.violatedAllergen ?? "",
                          })
                        : t("cooking.detail.dietAlert", {
                            restriction: cookingSafety.dietary.violatedRestriction ?? "",
                          })}
                    </AppText>
                  </View>
                )}

                {fitReasons.map((reason, idx) => (
                  <View key={idx} className="flex-row items-start gap-2">
                    <LineIcon name="check" size={14} color={colors.primary} />
                    <AppText weight="medium" className="text-xs text-ink flex-1 leading-relaxed">
                      {reason}
                    </AppText>
                  </View>
                ))}

                {cookingSafety.cautions.length > 0 && (
                  <View className="mt-1 pt-2.5 border-t border-line gap-2">
                    <AppText weight="semibold" className="text-xs text-warn">
                      {t("cooking.detail.verifyLabelTitle")}
                    </AppText>
                    {cookingSafety.cautions.map((item, idx) => (
                      <View key={idx} className="flex-row items-start gap-2">
                        <LineIcon name="alert" size={14} color={colors.warn} />
                        <AppText weight="regular" className="text-xs text-muted flex-1 leading-relaxed">
                          <AppText weight="semibold" className="text-ink">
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
                disabled={requiresConnection}
                onPress={() => {
                  if (isLocked) {
                    router.push("/(app)/upgrade");
                    return;
                  }
                  if (!canCook) return;
                  setIsLogModalVisible(true);
                }}
                className={`w-full py-3.5 px-5 rounded-full flex-row items-center justify-center gap-2 min-h-[48px] ${
                  requiresConnection ? "bg-muted opacity-60" : "bg-primary"
                }`}
                accessibilityRole="button"
                accessibilityState={{ disabled: requiresConnection }}
                accessibilityLabel={
                  isLocked
                    ? t("cooking.detail.premiumBtn")
                    : requiresConnection
                    ? t("cooking.detail.connectionLockedBtn")
                    : t("cooking.detail.logA11y", {
                        title: journalSnapshot.meal?.title ?? recipe.title,
                      })
                }
              >
                <LineIcon
                  name={isLocked ? "crown" : requiresConnection ? "alert" : "plus"}
                  size={16}
                  color={colors.onPrimary}
                />
                <AppText weight="semibold" className="text-sm text-on-primary">
                  {isLocked
                    ? t("cooking.detail.premiumBtn")
                    : requiresConnection
                    ? t("cooking.detail.connectionLockedBtn")
                    : logButtonLabel}
                </AppText>
              </PressableScale>
            </View>
          </FadeInView>

          {/* Right Column: Cooking Tabs, Steps, Ingredients */}
          <FadeInView
            index={1}
            className="w-full lg:w-7/12 gap-4"
            onLayout={(event) => {
              rightColYRef.current = event.nativeEvent.layout.y;
            }}
          >
            {requiresConnection && (
              <ColorBlock tone="mist">
                <View className="flex-row items-start gap-2.5">
                  <LineIcon name="alert" size={16} color={colors.blockMistFg} />
                  <View className="flex-1 min-w-0">
                    <AppText
                      weight="semibold"
                      className="text-sm"
                      style={{ color: colors.blockMistFg }}
                      accessibilityRole="alert"
                    >
                      {t("cooking.detail.connectionTitle")}
                    </AppText>
                    <AppText
                      weight="regular"
                      className="text-xs mt-0.5 leading-relaxed"
                      style={{ color: colors.blockMistSub }}
                    >
                      {t("cooking.detail.connectionBody")}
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
                      <LineIcon name="crown" size={15} color={colors.blockAmberFg} />
                      <AppText
                        weight="bold"
                        className="text-[11px] uppercase tracking-wider"
                        style={{ color: colors.blockAmberSub }}
                      >
                        {t("cooking.detail.premiumEyebrow")}
                      </AppText>
                    </View>
                    <AppText
                      weight="semibold"
                      className="text-base mb-1"
                      style={{ color: colors.blockAmberFg }}
                    >
                      {t("cooking.detail.premiumTitle")}
                    </AppText>
                    <AppText
                      weight="regular"
                      className="text-xs leading-relaxed mb-3"
                      style={{ color: colors.blockAmberSub }}
                    >
                      {t("cooking.detail.premiumBody")}
                    </AppText>
                    <View className="self-start">
                      <PillButton
                        label={t("cooking.detail.premiumBtn")}
                        variant="primary"
                        onPress={() => router.push("/(app)/upgrade")}
                        accessibilityLabel={t("cooking.detail.premiumBtn")}
                      />
                    </View>
                  </View>
                </View>
              </ColorBlock>
            )}

            <Surface>
              <CardHead
                title={
                  activeTab === "instructions"
                    ? t("cooking.detail.tabInstructions")
                    : t("cooking.detail.tabComposition")
                }
                subtitle={
                  activeTab === "instructions"
                    ? t("cooking.detail.stepsCount", { count: recipe.instructions.length })
                    : t("cooking.detail.ingredientsSummaryCount", {
                        count: effectiveDraft.items.length,
                        servings: effectiveDraft.servings,
                      })
                }
              />

              <View className="mb-3.5">
                <Segmented
                  stretch
                  value={activeTab}
                  onChange={setActiveTab}
                  options={[
                    { value: "instructions", label: t("cooking.detail.tabInstructions") },
                    {
                      value: "ingredients",
                      label: t("cooking.detail.tabIngredients", {
                        count: effectiveDraft.items.length,
                      }),
                    },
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
                      onStartOrResume={() => handleStartOrResumeFocusedTimer(focusedTimer.id)}
                      onPause={() => pauseTimerById(focusedTimer.id)}
                      onReset={() => resetTimerById(focusedTimer.id)}
                      onAdjustMinutes={(deltaMinutes) =>
                        adjustTimerById(focusedTimer.id, deltaMinutes * 60_000)
                      }
                      onSelectTimer={(timerId) => selectTimer(recipe.id, timerId)}
                      onToggleOtherTimer={handleToggleTimerItem}
                    />
                  ) : null}

                  {recipe.instructions.length === 0 && (
                    <AppText className="text-sm text-muted">{t("cooking.detail.emptySteps")}</AppText>
                  )}
                  {recipe.instructions.map((step) => {
                    const stepMins = canCook && timersHydrated ? getStepDurationMinutes(step) : null;
                    const stepTimerId = getStepTimerId(recipe.id, step.step);
                    const stepTimer = canCook ? timers[stepTimerId] ?? null : null;
                    const isStepRunning = stepTimer?.status === "running";
                    const isStepCompleted = stepTimer?.status === "completed";
                    const isStepPaused = stepTimer?.status === "paused";
                    const stepLabel = stepTimer
                      ? isStepCompleted
                        ? t("cooking.detail.stepDoneRepeat")
                        : `${formatTimerDisplay(getTimerDisplaySeconds(stepTimer))} · ${
                            isStepRunning
                              ? t("cooking.timer.action.pause")
                              : isStepPaused
                              ? t("cooking.timer.action.resume")
                              : t("cooking.timer.action.start")
                          }`
                      : t("cooking.detail.stepTimerDefault", { mins: stepMins ?? 0 });

                    return (
                      <View
                        key={step.step}
                        className={`flex-row items-start p-3.5 rounded-[16px] border ${
                          isStepRunning || isStepPaused
                            ? "bg-primary-light/55 border-primary/40"
                            : "bg-card-2 border-line"
                        }`}
                      >
                        <View className="w-7 h-7 rounded-full bg-primary items-center justify-center mr-3 mt-0.5 flex-shrink-0">
                          <AppText
                            weight="bold"
                            className="text-xs text-on-primary"
                            style={TABULAR_NUMS}
                          >
                            {step.step}
                          </AppText>
                        </View>

                        <View className="flex-1 min-w-0">
                          <AppText weight="regular" className="text-[13.5px] text-ink leading-relaxed">
                            {step.text}
                          </AppText>

                          {stepMins !== null ? (
                            <PressableScale
                              onPress={() => handleStartOrToggleStepTimer(step.step, stepMins)}
                              pressedScale={0.96}
                              className={`flex-row items-center mt-2 min-h-[44px] px-3.5 py-2 rounded-full self-start gap-1.5 border ${
                                isStepRunning
                                  ? "bg-primary border-primary"
                                  : "bg-card border-line"
                              }`}
                              accessibilityRole="button"
                              accessibilityLabel={t("cooking.detail.stepTimerA11y", {
                                step: step.step,
                                mins: stepMins,
                              })}
                            >
                              <LineIcon
                                name={isStepRunning ? "pause" : "clock"}
                                size={13}
                                color={isStepRunning ? colors.onPrimary : colors.primary}
                              />
                              <AppText
                                weight="semibold"
                                className={`text-[12px] ${
                                  isStepRunning ? "text-on-primary" : "text-primary"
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
                          {t("cooking.detail.servingsTitle")}
                        </AppText>
                        <AppText weight="medium" className="text-[12px] text-muted mt-0.5" style={TABULAR_NUMS}>
                          {nutritionSummary.mode === "live_ingredients"
                            ? t("cooking.detail.liveCounted", {
                                matched: nutritionSummary.matchedCount,
                                total: nutritionSummary.totalCount,
                              })
                            : t("cooking.detail.usingSavedNutrition")}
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
                            accessibilityLabel={t("cooking.detail.reduceServingsA11y")}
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
                            accessibilityLabel={t("cooking.detail.increaseServingsA11y")}
                          />
                        </View>
                      ) : (
                        <StatusPill label={t("cooking.detail.oneServing")} tone="plain" />
                      )}
                    </View>

                    <View className="border-t border-line pt-2.5 flex-row flex-wrap gap-x-4 gap-y-2">
                      <View className="flex-1 min-w-[120px]">
                        <AppText weight="medium" className="text-[11.5px] text-muted">
                          {isLivePartial
                            ? t("cooking.detail.subtotalMenuServings", {
                                servings: effectiveDraft.servings,
                              })
                            : isLiveUnavailable
                            ? t("cooking.detail.subtotalMenu")
                            : t("cooking.detail.totalMenuServings", {
                                servings: effectiveDraft.servings,
                              })}
                        </AppText>
                        <AppText weight="bold" className="text-[16px] text-ink mt-0.5" style={TABULAR_NUMS}>
                          {isLiveUnavailable
                            ? t("cooking.detail.notCalculated")
                            : `${nutritionSummary.totalMenu.calories} kcal`}
                        </AppText>
                        {!isLiveUnavailable ? (
                          <AppText weight="medium" className="text-[11.5px] text-muted mt-0.5" style={TABULAR_NUMS}>
                            {`${t("macro.pShort")} ${nutritionSummary.totalMenu.proteinGrams}g · ${t("macro.cShort")} ${nutritionSummary.totalMenu.carbsGrams}g · ${t("macro.fShort")} ${nutritionSummary.totalMenu.fatGrams}g`}
                          </AppText>
                        ) : null}
                      </View>

                      <View className="flex-1 min-w-[120px]">
                        <AppText weight="medium" className="text-[11.5px] text-muted">
                          {isLivePartial
                            ? t("cooking.detail.subtotalPerServing")
                            : t("cooking.detail.perServing")}
                        </AppText>
                        <AppText weight="bold" className="text-[16px] text-primary-text mt-0.5" style={TABULAR_NUMS}>
                          {isLiveUnavailable
                            ? t("cooking.detail.originalPerServingValue", {
                                calories: nutritionSummary.originalPerServing.calories,
                              })
                            : `${nutritionSummary.perServing.calories} kcal`}
                        </AppText>
                        {nutritionSummary.deltaFromOriginalCalories !== null &&
                        nutritionSummary.deltaFromOriginalCalories !== 0 ? (
                          <AppText weight="semibold" className="text-[11.5px] text-muted mt-0.5" style={TABULAR_NUMS}>
                            {t("cooking.detail.deltaFromOriginal", {
                              sign: nutritionSummary.deltaFromOriginalCalories > 0 ? "+" : "",
                              delta: nutritionSummary.deltaFromOriginalCalories,
                            })}
                          </AppText>
                        ) : isLivePartial ? (
                          <AppText weight="medium" className="text-[11.5px] text-warn mt-0.5" style={TABULAR_NUMS}>
                            {t("cooking.detail.originalRate", {
                              calories: nutritionSummary.originalPerServing.calories,
                            })}
                          </AppText>
                        ) : (
                          <AppText weight="medium" className="text-[11.5px] text-muted mt-0.5" style={TABULAR_NUMS}>
                            {`${t("macro.fiberShort")} ${nutritionSummary.perServing.fiberGrams}g · ${formatCostDisplay(nutritionSummary.perServing.estimatedCostIdr)}`}
                          </AppText>
                        )}
                      </View>
                    </View>

                    <View className="flex-row items-center gap-2 flex-wrap">
                      <StatusPill
                        tone={completenessTone}
                        label={
                          isLiveComplete
                            ? t("cooking.detail.statusComplete")
                            : isLivePartial
                            ? t("cooking.detail.statusPartial", {
                                matched: nutritionSummary.matchedCount,
                                total: nutritionSummary.totalCount,
                              })
                            : isLiveUnavailable
                            ? t("cooking.detail.statusUnavailable")
                            : t("cooking.detail.statusOriginal")
                        }
                      />
                      {effectiveDraft.servings > 1 && nutritionSummary.mode === "saved_recipe" ? (
                        <AppText weight="medium" className="text-[11.5px] text-muted">
                          {t("cooking.detail.perServingNotice")}
                        </AppText>
                      ) : null}
                    </View>

                    {nutritionSummary.missingIngredients.length > 0 &&
                    nutritionSummary.mode === "live_ingredients" ? (
                      <View className="border-t border-line pt-2 gap-1">
                        <AppText weight="semibold" className="text-[11.5px] text-warn">
                          {t("cooking.detail.missingIngredientsTitle")}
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

                  {/* Ingredient List (Hairline-divided rows, editable when canCook) */}
                  <View>
                    {effectiveDraft.items.map((draftRow, idx) => {
                      const evaluation = nutritionSummary.rows[idx];
                      const isLast = idx === effectiveDraft.items.length - 1;
                      const catalogItem = evaluation?.catalogItem ?? null;
                      const rowNutrition = evaluation?.nutrition ?? null;
                      const defaultServingCalc =
                        !rowNutrition && catalogItem
                          ? calculateIngredientNutrition(catalogItem, catalogItem.defaultServingGrams)
                          : null;
                      const catalogAliasDifferent = Boolean(
                        catalogItem &&
                          catalogItem.name.trim().toLowerCase() !== draftRow.name.trim().toLowerCase()
                      );

                      return (
                        <View
                          key={draftRow.rowId}
                          className={`py-3 gap-2 ${isLast ? "" : "border-b border-line"}`}
                        >
                          <View className="flex-row items-start gap-3">
                            <IngredientThumb
                              catalogId={draftRow.catalogId}
                              category={catalogItem?.category}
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

                              {catalogItem ? (
                                <AppText weight="medium" className="text-[11.5px] text-muted mt-0.5 leading-4">
                                  {catalogAliasDifferent
                                    ? `${translateCategory(catalogItem.category, language)} · ${catalogItem.name}`
                                    : translateCategory(catalogItem.category, language)}
                                </AppText>
                              ) : (
                                <AppText weight="medium" className="text-[11.5px] text-muted mt-0.5 leading-4">
                                  {t("cooking.detail.unmatchedComplement")}
                                </AppText>
                              )}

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
                                    {`${t("macro.pShort")} ${rowNutrition.proteinGrams}g · ${t("macro.cShort")} ${rowNutrition.carbsGrams}g · ${t("macro.fShort")} ${rowNutrition.fatGrams}g · ${t("macro.fiberShort")} ${rowNutrition.fiberGrams}g`}
                                  </AppText>
                                </View>
                              ) : catalogItem && defaultServingCalc ? (
                                <View className="mt-1 gap-0.5">
                                  <View className="flex-row items-center flex-wrap gap-x-2 gap-y-0.5">
                                    <AppText
                                      weight="bold"
                                      className="text-[12.5px] text-primary-text"
                                      style={TABULAR_NUMS}
                                    >
                                      {`${catalogItem.per100g.calories} kcal / 100 g`}
                                    </AppText>
                                    <AppText
                                      weight="medium"
                                      className="text-[12px] text-muted"
                                      style={TABULAR_NUMS}
                                    >
                                      {`${t("macro.pShort")} ${catalogItem.per100g.proteinGrams}g · ${t("macro.cShort")} ${catalogItem.per100g.carbsGrams}g · ${t("macro.fShort")} ${catalogItem.per100g.fatGrams}g`}
                                    </AppText>
                                  </View>
                                  <AppText
                                    weight="medium"
                                    className="text-[11.5px] text-muted leading-4"
                                    style={TABULAR_NUMS}
                                  >
                                    {t("cooking.detail.catalogRef", {
                                      serving: catalogItem.servingLabel,
                                      calories: defaultServingCalc.calories,
                                    })}
                                  </AppText>
                                </View>
                              ) : null}

                              {(draftRow.isModified ||
                                evaluation?.statusReason ||
                                (catalogItem?.allergens?.length ?? 0) > 0) ? (
                                <View className="flex-row items-center flex-wrap gap-1.5 mt-1.5">
                                  {draftRow.isModified ? (
                                    <StatusPill
                                      tone="accent"
                                      label={
                                        draftRow.isAdded
                                          ? t("cooking.detail.rowAdded")
                                          : t("cooking.detail.rowSwapped")
                                      }
                                    />
                                  ) : null}
                                  {evaluation?.statusReason ? (
                                    <StatusPill
                                      tone={evaluation.status === "calculated" ? "plain" : "warn"}
                                      label={evaluation.statusReason}
                                    />
                                  ) : null}
                                  {catalogItem?.allergens?.length ? (
                                    <StatusPill
                                      tone="warn"
                                      label={t("cooking.swap.allergenShort", {
                                        allergen: catalogItem.allergens.join(", "),
                                      })}
                                    />
                                  ) : null}
                                </View>
                              ) : null}
                            </View>
                          </View>

                          {canCook ? (
                            <View className="flex-row items-center justify-end gap-2 pl-[54px] flex-wrap">
                              <PillButton
                                label={t("cooking.detail.rowSwapBtn")}
                                size="sm"
                                variant="ghost"
                                onPress={() =>
                                  setSwapSheet({ mode: "replace", targetRow: draftRow })
                                }
                                accessibilityLabel={t("cooking.detail.rowSwapA11y", {
                                  name: draftRow.name,
                                })}
                              />
                              {effectiveDraft.items.length > 1 ? (
                                <RingButton
                                  icon="trash"
                                  size="sm"
                                  accessibilityLabel={t("cooking.detail.rowRemoveA11y", {
                                    name: draftRow.name,
                                  })}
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
                        label={t("cooking.detail.addIngredientBtn")}
                        size="sm"
                        variant="soft"
                        onPress={() => setSwapSheet({ mode: "add", targetRow: null })}
                        accessibilityLabel={t("cooking.detail.addIngredientA11y")}
                      />
                      {effectiveDraft.hasModifications ? (
                        <PillButton
                          label={t("cooking.detail.resetIngredientsBtn")}
                          size="sm"
                          variant="plain"
                          onPress={handleResetIngredients}
                          accessibilityLabel={t("cooking.detail.resetIngredientsA11y")}
                        />
                      ) : null}
                      {isCustomRecipe && updatedCustomRecipe ? (
                        <PillButton
                          label={
                            isSavingCustom
                              ? t("cooking.detail.savingCustom")
                              : t("cooking.detail.saveCustomBtn")
                          }
                          size="sm"
                          variant="primary"
                          disabled={isSavingCustom}
                          onPress={() => void handleSaveCustomChanges()}
                          accessibilityLabel={t("cooking.detail.saveCustomA11y")}
                        />
                      ) : null}
                    </View>
                  ) : null}
                </FadeInView>
              )}
            </Surface>

            <View
              onLayout={(event) => {
                reviewsYRef.current = event.nativeEvent.layout.y;
              }}
            >
              <RecipeReviewsSection recipe={recipe} isCustomRecipe={isCustomRecipe} />
            </View>
          </FadeInView>
        </View>
      </ScrollView>

      {/* Sticky Bottom Dock for Mobile */}
      <View
        className="lg:hidden -mx-4 px-5 pt-3 bg-card border-t border-line"
        style={[{ paddingBottom: Math.max(insets.bottom, 12) }, { boxShadow: colors.surfaceShadow } as any]}
      >
        <View className="flex-row items-center justify-between gap-3 max-w-md mx-auto w-full">
          <View className="flex-1 min-w-0">
            <AppText
              weight="bold"
              className="text-lg text-ink"
              style={[TABULAR_NUMS, { letterSpacing: -0.4 }]}
            >
              {displayPerServing.calories} kcal
            </AppText>
            <AppText weight="regular" numberOfLines={1} className="text-xs text-muted">
              {isLivePartial
                ? t("cooking.detail.dockSubtotal", {
                    matched: nutritionSummary.matchedCount,
                    total: nutritionSummary.totalCount,
                  })
                : recipe.prepTimeMinutes > 0
                ? `${recipe.prepTimeMinutes} ${minUnit} · ${diffLabel}`
                : recipe.communityPostId ? t("recipes.communityBadge") : mealLabel(recipe.category, language)}
            </AppText>
          </View>
          <PillButton
            label={
              isLocked
                ? t("cooking.detail.premiumBtn")
                : requiresConnection
                ? t("cooking.detail.connectionLockedBtn")
                : logButtonLabel
            }
            variant="primary"
            disabled={requiresConnection}
            onPress={() => {
              if (isLocked) {
                router.push("/(app)/upgrade");
                return;
              }
              if (!canCook) return;
              setIsLogModalVisible(true);
            }}
            accessibilityLabel={
              isLocked
                ? t("cooking.detail.premiumBtn")
                : requiresConnection
                ? t("cooking.detail.connectionLockedBtn")
                : t("cooking.detail.logA11y", {
                    title: journalSnapshot.meal?.title ?? recipe.title,
                  })
            }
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
