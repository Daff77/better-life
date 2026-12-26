import { FoodPostLinks } from "@/components/FoodPostLinks";
import { FoodPostPhoto } from "@/components/FoodPostPhoto";
import { postedMealId } from "@/lib/postedMeal";
import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  ScrollView,
  Image,
  TextInput,
  Platform,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useReducedMotion,
} from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { streakQueryKey } from "@/hooks/useStreakQuery";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  ProgressBar,
  DonutChart,
  AnimatedNumber,
  MealLogModal,
  MealCard,
  ModalSheet,
  PressableScale,
  FadeInView,
  LineIcon,
  LineIconName,
  Surface,
  CardHead,
  RingButton,
  PillButton,
  StatusPill,
  ColorBlock,
  ListRow,
  RowIcon,
} from "@/components/ui";
import { useAuthStore } from "@/stores/useAuthStore";
import { Mascot, useTunasMode } from "@/components/ui/Mascot";
import { HomeWaveMascot } from "@/components/dashboard/HomeWaveMascot";
import { HomeStreakBadge } from "@/components/dashboard/HomeStreakBadge";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import {
  useJournalStore,
  computeJournalAggregates,
} from "@/stores/useJournalStore";
import { useReminderStore } from "@/stores/useReminderStore";
import { useFavoritesStore } from "@/stores/useFavoritesStore";
import { computeAdaptiveReminderInsight } from "@/lib/adaptiveReminderDomain";
import {
  useActivityIdentity,
  useRefetchWeeklySummaryOnNutritionChange,
  useWeeklySummary,
} from "@/hooks/useActivityQuery";
import { ActivityMetricsGrid } from "@/components/dashboard/ActivityMetricsGrid";
import { MealPressable } from "@/components/ui/MealFeedback";
import { useTheme } from "@/components/ThemeProvider";
import { MealCategoryIllustrations, MealLogImages, getMealLogImage } from "@/constants/Assets";
import { NAV_DESKTOP_BREAKPOINT } from "@/components/layout/ResponsiveTabBar";
import type { FoodItem } from "@/lib/schemas";
import { useRecipes } from "@/hooks/useRecipesQuery";
import { JournalEntry } from "@/lib/schemas";
import { filterEligibleRecipes, shiftCalendarDateKey } from "@better-life/shared";
import { formatShortDateRange } from "@/lib/dateFormat";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { horizontalScrollTouchProps } from "@/lib/tabSwipeGuard";
import { formatNumber, getLocaleTag, useTranslation, type AppLanguage } from "@/lib/i18n";

const tnum = { fontVariant: ["tabular-nums" as const] };
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;

const JournalEntryThumb = React.memo<{
  photoUrl?: string;
  fallback: any;
}>(({ photoUrl, fallback }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  const source = useMemo(
    () => (photoUrl && !failed ? { uri: photoUrl } : fallback),
    [photoUrl, failed, fallback]
  );

  return (
    <Image
      source={source}
      style={FULL_IMAGE_STYLE}
      resizeMode="cover"
      fadeDuration={ANDROID_ZERO_FADE}
      onError={() => {
        if (photoUrl) setFailed(true);
      }}
    />
  );
});

JournalEntryThumb.displayName = "JournalEntryThumb";

function formatJournalDateLabel(dateKey: string, language: AppLanguage): string {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const local = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat(getLocaleTag(language), {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(local);
}

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { language, t } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const compactMealCards = width < 390 || fontScale > 1;
  const hasDesktopNav = width >= NAV_DESKTOP_BREAKPOINT;
  const isWide = width >= 1100;
  const isUltraCompact = width < 360;

  const fmt = (n: number) => formatNumber(n, language);
  const reportJournalError = () =>
    showAlert(t("home.journalErrorTitle"), t("home.journalErrorBody"), {
      tone: "danger",
      icon: "alert",
    });

  const user = useAuthStore((state) => state.user);
  const personalization = useOnboardingStore((state) => state.personalization);
  const isPremium = useSubscriptionStore((state) => state.isPremium);

  const { account, date: todayDate } = useActivityIdentity();
  const queryClient = useQueryClient();
  const tunasMode = useTunasMode();
  const showHeaderMascot = tunasMode !== "off" && width >= 384 && fontScale < 1.25;
  const reduceMotion = Boolean(useReducedMotion());
  const journals = useJournalStore((state) => state.journals);
  const activeDate = useJournalStore((state) => state.activeDate);
  const setActiveDate = useJournalStore((state) => state.setActiveDate);
  const isHydrated = useJournalStore((state) => state.isHydrated);
  const storageError = useJournalStore((state) => state.storageError);
  const [retryingJournal, setRetryingJournal] = useState(false);
  const loadedDates = useJournalStore((state) => state.loadedDates);
  const loadJournalDate = useJournalStore((state) => state.loadJournalDate);
  const selectedDate = activeDate || todayDate;
  const isViewingToday = selectedDate === todayDate;
  const selectedDateLabel = useMemo(
    () => formatJournalDateLabel(selectedDate, language),
    [selectedDate, language]
  );
  const lastUndoAction = useJournalStore((state) => state.lastUndoAction);
  const undoLastAction = useJournalStore((state) => state.undoLastAction);
  const dismissUndo = useJournalStore((state) => state.dismissUndo);
  const todayJournal = journals[selectedDate];
  const journalReady = isHydrated && Boolean(todayJournal || loadedDates[selectedDate]);
  const aggregates = useMemo(
    () => computeJournalAggregates(todayJournal, personalization.targetCalories),
    [todayJournal, personalization.targetCalories]
  );

  const mealSlots = useReminderStore((state) => state.mealSlots);
  const masterEnabled = useReminderStore((state) => state.masterEnabled);
  const setMealSlotTime = useReminderStore((state) => state.setMealSlotTime);

  const favorites = useFavoritesStore((state) => state.favorites);
  const toggleFavorite = useFavoritesStore((state) => state.toggleFavorite);
  const favoriteIdSet = useMemo(() => new Set(favorites.map((f) => f.itemId)), [favorites]);

  const { data: recipes, refetch: refetchRecipes } = useRecipes();
  const suggestions = useMemo(
    () => filterEligibleRecipes(recipes, {
      allergies: personalization.allergies,
      dietaryRestrictions: personalization.dietType ? [personalization.dietType] : [],
    }).slice(0, 8),
    [recipes, personalization]
  );
  const [selectedMealForLog, setSelectedMealForLog] = useState<FoodItem | null>(null);
  const [isLogModalVisible, setIsLogModalVisible] = useState<boolean>(false);

  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [editTitle, setEditTitle] = useState<string>("");
  const [editQuantity, setEditQuantity] = useState<number>(1);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  const weeklySummaryQuery = useWeeklySummary();
  const weeklyDigest = weeklySummaryQuery.data ?? null;
  const refetchWeeklySummary = weeklySummaryQuery.refetch;
  const [isRefreshingHome, setIsRefreshingHome] = useState(false);

  const handleRefreshHome = React.useCallback(async () => {
    setIsRefreshingHome(true);
    try {
      await Promise.all([
        refetchWeeklySummary(),
        queryClient.invalidateQueries({ queryKey: streakQueryKey(account, todayDate) }),
        refetchRecipes(),
        loadJournalDate(selectedDate),
      ]);
    } finally {
      setIsRefreshingHome(false);
    }
  }, [refetchWeeklySummary, refetchRecipes, loadJournalDate, selectedDate, queryClient, account, todayDate]);

  useEffect(() => {
    if (isHydrated && !journals[selectedDate] && !loadedDates[selectedDate]) {
      void loadJournalDate(selectedDate);
    }
  }, [isHydrated, selectedDate, journals, loadedDates, loadJournalDate]);

  const currentTarget = journals[todayDate]?.targetCalories;
  useEffect(() => {
    if (!storageError && currentTarget !== undefined && personalization.targetCalories > 0 && currentTarget !== personalization.targetCalories) {
      void useJournalStore
        .getState()
        .setTargetCalories(personalization.targetCalories, todayDate)
        .catch(() =>
          showAlert(t("home.journalErrorTitle"), t("home.journalErrorBody"), {
            tone: "danger",
            icon: "alert",
          })
        );
    }
  }, [personalization.targetCalories, todayDate, currentTarget, storageError, t]);

  useRefetchWeeklySummaryOnNutritionChange(
    refetchWeeklySummary,
    journals,
    personalization.targetCalories
  );

  const adaptiveInsight = useMemo(() => {
    const insight = computeAdaptiveReminderInsight({
      journals,
      mealSlots,
      masterEnabled,
      language,
    });
    if (!insight || insight.kind === "on_track") return null;
    return insight;
  }, [journals, mealSlots, masterEnabled, language]);

  const progressPercent = Math.min(999, Math.round(aggregates.progressRatio * 100));
  const clampedCaloriePct = Math.min(100, Math.max(0, progressPercent));

  const userInitials = useMemo(() => {
    if (!user?.name) return "BL";
    const parts = user.name.trim().split(" ");
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return user.name.slice(0, 2).toUpperCase();
  }, [user?.name]);

  const formattedToday = useMemo(() => {
    const parts = todayDate.split("-").map(Number);
    const local =
      parts.length === 3 && parts.every((n) => Number.isFinite(n))
        ? new Date(parts[0], parts[1] - 1, parts[2])
        : new Date();
    return local.toLocaleDateString(getLocaleTag(language), {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  }, [todayDate, language]);

  const localizedMealSlots = useMemo<
    ReadonlyArray<{
      id: "Breakfast" | "Lunch" | "Dinner" | "Snack";
      label: string;
      subtitle: string;
      icon: LineIconName;
      legacyIcon: string;
      illustration: any;
      accentBg: string;
    }>
  >(
    () => [
      {
        id: "Breakfast",
        label: t("home.slot.breakfast"),
        subtitle: t("home.slot.breakfastSub"),
        icon: "sunrise",
        legacyIcon: "Breakfast",
        illustration: MealCategoryIllustrations.Breakfast,
        accentBg: isDark ? colors.categories.breakfast.bg : "#fff3da",
      },
      {
        id: "Lunch",
        label: t("home.slot.lunch"),
        subtitle: t("home.slot.lunchSub"),
        icon: "sun",
        legacyIcon: "Lunch",
        illustration: MealCategoryIllustrations.Lunch,
        accentBg: isDark ? colors.categories.lunch.bg : "#e5f5eb",
      },
      {
        id: "Dinner",
        label: t("home.slot.dinner"),
        subtitle: t("home.slot.dinnerSub"),
        icon: "moon",
        legacyIcon: "Dinner",
        illustration: MealCategoryIllustrations.Dinner,
        accentBg: isDark ? colors.categories.dinner.bg : "#edf0fa",
      },
      {
        id: "Snack",
        label: t("home.slot.snack"),
        subtitle: t("home.slot.snackSub"),
        icon: "apple",
        legacyIcon: "Snacks",
        illustration: MealCategoryIllustrations.Snacks,
        accentBg: isDark ? colors.categories.snack.bg : "#f0f5df",
      },
    ],
    [t, colors, isDark]
  );

  const groupedJournal = useMemo(() => {
    const entries = todayJournal?.entries || [];
    return localizedMealSlots.map((slot) => {
      const slotEntries = entries.filter((e) =>
        slot.id === "Snack" ? e.category === "Snack" || (e as any).category === "Drink" : e.category === slot.id
      );
      return {
        ...slot,
        entries: slotEntries,
        totalCalories: slotEntries.reduce((sum, item) => sum + item.calories, 0),
      };
    });
  }, [todayJournal?.entries, localizedMealSlots]);

  const filledSlotsCount = useMemo(
    () => groupedJournal.filter((s) => s.entries.length > 0).length,
    [groupedJournal]
  );

  const allEntries = useMemo(
    () =>
      groupedJournal.flatMap((slot) =>
        slot.entries.map((entry) => ({ entry, slot }))
      ),
    [groupedJournal]
  );

  const handleOpenLogModal = (meal: FoodItem) => {
    setSelectedMealForLog(meal);
    setIsLogModalVisible(true);
  };

  const handleOpenSlotLog = (slotId: string, slotLabel: string, legacyIcon: string) => {
    const isDrink = slotId === "Drink";
    const lowerLabel = slotLabel.toLowerCase();
    setSelectedMealForLog({
      id: `custom-${slotId.toLowerCase()}`,
      title: isDrink ? t("home.slot.drinkQuickTitle") : t("home.slot.customTitle", { slot: lowerLabel }),
      category: slotId === "Snack" || isDrink ? "Snack" : (slotId as any),
      calories: isDrink ? 120 : 300,
      description: t("home.slot.customDesc", { slot: lowerLabel }),
      svgIcon: legacyIcon as any,
      ingredients: [],
      instructions: [],
      nutrition: isDrink
        ? { proteinGrams: 3, carbsGrams: 24, fatGrams: 1, fiberGrams: 3 }
        : { proteinGrams: 20, carbsGrams: 35, fatGrams: 10, fiberGrams: 4 },
      prepTimeMinutes: isDrink ? 5 : 15,
      difficulty: "Easy",
    });
    setIsLogModalVisible(true);
  };

  const handleOpenEditEntry = (entry: JournalEntry) => {
    setEditingEntry(entry);
    setEditTitle(entry.title);
    setEditQuantity(entry.quantity || 1);
  };

  const handleSaveEditEntry = async () => {
    if (!editingEntry || isSavingEdit) return;
    const cleanedTitle = editTitle.trim();
    if (!cleanedTitle) return;
    setIsSavingEdit(true);
    try {
      await useJournalStore
        .getState()
        .updateEntry(
          editingEntry.id,
          {
            title: cleanedTitle,
            quantity: editQuantity,
          },
          selectedDate
        );
      setEditingEntry(null);
    } catch {
      reportJournalError();
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteEntry = (entryId: string, title: string) => {
    confirmDestructive(
      t("home.deleteEntryTitle"),
      isViewingToday
        ? t("home.deleteEntryTodayBody", { title })
        : t("home.deleteEntryDateBody", { title, date: selectedDateLabel }),
      t("common.delete"),
      () => {
        void useJournalStore.getState().removeEntry(entryId, selectedDate).catch(reportJournalError);
      }
    );
  };

  const handleClearToday = () => {
    confirmDestructive(
      isViewingToday
        ? t("home.clearTodayTitle")
        : t("home.clearDateTitle", { date: selectedDateLabel }),
      isViewingToday
        ? t("home.clearTodayBody")
        : t("home.clearDateBody", { date: selectedDateLabel }),
      t("home.clearAction"),
      () => {
        void useJournalStore.getState().clearDay(selectedDate).catch(reportJournalError);
      }
    );
  };

  const targetCalories = aggregates.targetCalories || 2253;
  const targetProtein = aggregates.targetProteinGrams || 141;
  const targetCarbs = aggregates.targetCarbsGrams || 282;
  const targetFat = aggregates.targetFatGrams || 63;
  const isOver = aggregates.remainingCalories < 0;

  const mealTargetCount = 4;
  const mealsPct = Math.min(100, Math.round((aggregates.entryCount / mealTargetCount) * 100));
  const proteinPct = Math.min(100, Math.round((aggregates.totalProteinGrams / Math.max(1, targetProtein)) * 100));
  const carbsPct = Math.min(100, Math.round((aggregates.totalCarbsGrams / Math.max(1, targetCarbs)) * 100));
  const fatPct = Math.min(100, Math.round((aggregates.totalFatGrams / Math.max(1, targetFat)) * 100));

  /* ---------------------------------------------------------------- Head */
  const head = (
    <View className="mb-4">
      <View className="flex-row items-center justify-between gap-3 mb-2">
        <AppText weight="medium" className="flex-1 text-[13px] text-muted capitalize">
          {formattedToday}
        </AppText>
        <HomeStreakBadge />
      </View>
      <View className="flex-row items-center justify-between gap-3 mb-4">
        <View className="flex-row items-center gap-2.5 min-w-0 flex-1">
          {showHeaderMascot && isViewingToday && journalReady && !storageError && <HomeWaveMascot entryCount={aggregates.entryCount} />}
          <View className="min-w-0 flex-1">
            <AppText
              weight="semibold"
              className="text-[25px] sm:text-[30px] text-ink"
              style={{ letterSpacing: -0.6, lineHeight: 31 }}
              accessibilityRole="header"
            >
              {t("home.today")}
            </AppText>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <MealPressable
            onPress={() => router.push({ pathname: "/(app)/assistant", params: { mode: "photo" } })}
            pressedScale={0.93}
            className="w-12 h-12 rounded-full bg-primary-light items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={t("home.photoCalorieA11y")}
            accessibilityHint={t("home.photoCalorieHint")}
          >
            <LineIcon name="camera" size={23} color={colors.primaryText} strokeWidth={1.9} />
          </MealPressable>
          <MealPressable
            onPress={() => router.push("/(app)/(tabs)/meals")}
            pressedScale={0.93}
            className="w-12 h-12 rounded-full bg-primary items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={t("home.logMealA11y")}
          >
            <LineIcon name="plus" size={18} color={colors.onPrimary} strokeWidth={2.3} />
          </MealPressable>

          {!hasDesktopNav && (
            <MealPressable
              onPress={() => router.push("/(app)/(tabs)/profile")}
              className="w-12 h-12 rounded-full bg-card border border-line items-center justify-center flex-shrink-0"
              accessibilityRole="button"
              accessibilityLabel={t("nav.openProfile")}
            >
              <View className="w-[34px] h-[34px] rounded-full bg-primary-light items-center justify-center">
                <AppText weight="bold" className="text-[11.5px] text-primary-text">
                  {userInitials}
                </AppText>
              </View>
            </MealPressable>
          )}
        </View>
      </View>

      <ActivityMetricsGrid
        isWide={isWide}
        isUltraCompact={isUltraCompact}
        isOver={isOver}
        targetCalories={targetCalories}
        remainingCalories={aggregates.remainingCalories}
        clampedCaloriePct={clampedCaloriePct}
        filledSlotsCount={filledSlotsCount}
        entryCount={aggregates.entryCount}
        mealsPct={mealsPct}
      />
    </View>
  );

  /* --------------------------------------------------- Adaptive Callout */
  const renderAdaptiveBanner = () => {
    if (!adaptiveInsight || !isViewingToday) return null;
    return (
      <ColorBlock tone="amber">
        <View className="flex-row items-center justify-between flex-wrap gap-3">
          <View className="flex-1 min-w-[200px]">
            <AppText weight="bold" className="text-[11px] uppercase tracking-wider text-warn">
              {t("home.adaptiveReminder")}
            </AppText>
            <AppText weight="semibold" className="text-[14.5px] text-ink mt-0.5">
              {adaptiveInsight.title}
            </AppText>
            <AppText
              weight="regular"
              className="text-xs mt-0.5 leading-relaxed"
              style={{ color: colors.blockAmberSub }}
            >
              {adaptiveInsight.message}
            </AppText>
          </View>
          {adaptiveInsight.actionLabel && (
            <PillButton
              label={adaptiveInsight.actionLabel}
              size="sm"
              variant="primary"
              onPress={() => {
                if (
                  adaptiveInsight.kind === "habit_shift" &&
                  adaptiveInsight.slotId &&
                  adaptiveInsight.suggestedTime
                ) {
                  setMealSlotTime(adaptiveInsight.slotId, adaptiveInsight.suggestedTime);
                } else if (adaptiveInsight.journalCategory) {
                  const slotMatch = localizedMealSlots.find(
                    (s) => s.id === adaptiveInsight.journalCategory
                  );
                  if (slotMatch) {
                    handleOpenSlotLog(slotMatch.id, slotMatch.label, slotMatch.legacyIcon);
                  } else {
                    router.push("/(app)/(tabs)/meals");
                  }
                } else {
                  router.push("/(app)/(tabs)/meals");
                }
              }}
            />
          )}
        </View>
      </ColorBlock>
    );
  };

  /* -------------------------------------------------------------- Energy */
  const kcalProtein = aggregates.totalProteinGrams * 4;
  const kcalCarbs = aggregates.totalCarbsGrams * 4;
  const kcalFat = aggregates.totalFatGrams * 9;
  const remaining = Math.max(0, targetCalories - aggregates.totalConsumed);

  const renderEnergy = () => {
    const macroRows = [
      { key: "p", label: t("macro.protein"), value: aggregates.totalProteinGrams, target: targetProtein, pct: proteinPct, color: colors.macroProtein },
      { key: "c", label: t("macro.carbs"), value: aggregates.totalCarbsGrams, target: targetCarbs, pct: carbsPct, color: colors.macroCarbs },
      { key: "f", label: t("macro.fat"), value: aggregates.totalFatGrams, target: targetFat, pct: fatPct, color: colors.macroFat },
    ];

    return (
      <Surface>
        <CardHead
          title={t("home.energyMacros")}
          caption={
            isViewingToday
              ? t("home.energyCaptionToday")
              : t("home.energyCaptionDate", { date: selectedDateLabel })
          }
          right={
            <RingButton
              accessibilityLabel={t("home.openTrendsA11y")}
              onPress={() => router.push("/(app)/analytics")}
            />
          }
        />

        <View className="flex-row items-center gap-4">
          <DonutChart
            size={128}
            strokeWidth={13}
            total={targetCalories}
            trackColor={colors.macroTrack}
            accessibilityLabel={t("home.donutA11y", {
              consumed: fmt(aggregates.totalConsumed),
              target: fmt(targetCalories),
            })}
            segments={[
              { key: "p", value: kcalProtein, color: colors.macroProtein },
              { key: "c", value: kcalCarbs, color: colors.macroCarbs },
              { key: "f", value: kcalFat, color: colors.macroFat },
            ]}
          >
            <AnimatedNumber
              value={aggregates.totalConsumed}
              formatter={fmt}
              animateOnMount
              weight="bold"
              className="text-[22px] text-ink"
              style={[tnum, { letterSpacing: -0.6, lineHeight: 26 }]}
            />
            <AppText weight="medium" className="text-[10.5px] text-muted" style={tnum}>
              {t("home.ofTargetKcal", { target: fmt(targetCalories) })}
            </AppText>
          </DonutChart>

          <View className="flex-1 min-w-0 gap-3">
            {macroRows.map((m) => (
              <View key={m.key}>
                <View className="flex-row items-center justify-between mb-1.5 gap-2">
                  <View className="flex-row items-center gap-1.5 flex-shrink">
                    <View className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
                    <AppText weight="semibold" className="text-[12.5px] text-ink">
                      {m.label}
                    </AppText>
                  </View>
                  <AppText weight="semibold" className="text-[12px] text-ink" style={tnum}>
                    {Math.round(m.value)}
                    <AppText weight="medium" className="text-[11px] text-muted">
                      /{m.target}g
                    </AppText>
                  </AppText>
                </View>
                <ProgressBar progress={m.pct} color={m.color} backgroundColor={colors.macroTrack} height={5} />
              </View>
            ))}
          </View>
        </View>

        <View className="flex-row items-center justify-between mt-4 pt-3 border-t border-line">
          <AppText weight="medium" className="text-[12.5px] text-muted" style={tnum}>
            {t("home.targetReached", { pct: progressPercent })}
          </AppText>
          <StatusPill
            label={
              isOver
                ? t("home.overKcal", { kcal: fmt(Math.abs(aggregates.remainingCalories)) })
                : t("home.remainingKcal", { kcal: fmt(remaining) })
            }
            tone={isOver ? "warn" : "accent"}
            dot={false}
          />
        </View>
      </Surface>
    );
  };

  /* ------------------------------------------------------------- Journal */
  const renderJournal = () => {
    const slotRows = [groupedJournal.slice(0, 2), groupedJournal.slice(2, 4)];
    const drinkEntries = (todayJournal?.entries || []).filter(
      (e) =>
        (e as any).category === "Drink" ||
        e.mealId === "custom-drink" ||
        /minum|jus|smoothie|kopi|teh|susu|infused|matcha|kelapa|latte|sparkler/i.test(e.title)
    );
    const drinkCalories = drinkEntries.reduce((sum, item) => sum + item.calories, 0);

    return (
      <Surface>
        <CardHead
          title={isViewingToday ? t("home.journalToday") : t("home.journalHistory")}
          caption={
            isViewingToday
              ? aggregates.entryCount === 0
                ? t("home.journalEmptyToday")
                : t("home.journalCountToday", { count: aggregates.entryCount })
              : aggregates.entryCount === 0
              ? t("home.journalEmptyDate", { date: selectedDateLabel })
              : t("home.journalCountDate", {
                  count: aggregates.entryCount,
                  date: selectedDateLabel,
                })
          }
          right={
            <RingButton
              accessibilityLabel={t("home.viewAllMealsA11y")}
              onPress={() => router.push("/(app)/(tabs)/meals")}
            />
          }
        />

        {/* Date selector to browse journal history while distinguishing today */}
        <View
          className={`mb-3.5 p-2 rounded-[16px] border flex-row items-center justify-between gap-2 flex-wrap ${
            isViewingToday
              ? "bg-card-2 border-line"
              : "bg-warn-soft"
          }`}
          style={
            isViewingToday
              ? undefined
              : { borderColor: isDark ? colors.categories.breakfast.border : "#f3dfb8" }
          }
        >
          <View className="flex-row items-center gap-1.5 flex-1 min-w-[180px]">
            <PressableScale
              onPress={() => setActiveDate(shiftCalendarDateKey(selectedDate, -1))}
              pressedScale={0.93}
              hitSlop={4}
              className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center flex-shrink-0"
              accessibilityRole="button"
              accessibilityLabel={t("home.prevDayJournalA11y")}
            >
              <LineIcon name="arrowLeft" size={16} color={colors.primaryText} />
            </PressableScale>

            <View className="flex-1 min-w-0 px-2">
              <AppText
                weight="bold"
                className={`text-[13px] ${
                  isViewingToday ? "text-ink" : "text-warn"
                }`}
                style={tnum}
              >
                {isViewingToday
                  ? t("home.todayChip", { date: selectedDateLabel })
                  : t("home.historyChip", { date: selectedDateLabel })}
              </AppText>
              {!isViewingToday && (
                <AppText weight="medium" className="text-[11px] text-warn">
                  {t("home.pastDateNote")}
                </AppText>
              )}
            </View>

            <PressableScale
              onPress={() => {
                if (selectedDate < todayDate) {
                  setActiveDate(shiftCalendarDateKey(selectedDate, 1));
                }
              }}
              disabled={selectedDate >= todayDate}
              pressedScale={0.93}
              hitSlop={4}
              className={`w-11 h-11 rounded-full bg-card border border-line items-center justify-center flex-shrink-0 ${
                selectedDate >= todayDate ? "opacity-40" : ""
              }`}
              accessibilityRole="button"
              accessibilityLabel={t("home.nextDayJournalA11y")}
            >
              <LineIcon name="chevronRight" size={16} color={colors.primaryText} />
            </PressableScale>
          </View>

          {!isViewingToday && (
            <PressableScale
              onPress={() => setActiveDate(todayDate)}
              pressedScale={0.95}
              className="min-h-[44px] px-3.5 rounded-full bg-primary items-center justify-center flex-shrink-0"
              accessibilityRole="button"
              accessibilityLabel={t("home.backToTodayA11y")}
            >
              <AppText weight="semibold" className="text-[12px] text-on-primary">
                {t("home.today")}
              </AppText>
            </PressableScale>
          )}
        </View>

        {/* Undo Banner for Delete or Day Reset */}
        {lastUndoAction && (
          <View className="mb-3 p-3 rounded-[16px] bg-selected flex-row items-center justify-between gap-2.5">
            <AppText weight="medium" numberOfLines={2} className="text-xs text-primary-dark flex-1">
              {lastUndoAction.label}
            </AppText>
            <View className="flex-row items-center gap-2">
              <PressableScale
                onPress={() => void undoLastAction().catch(reportJournalError)}
                className="min-h-[44px] px-3.5 rounded-full bg-primary items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={t("home.undoA11y")}
              >
                <AppText weight="bold" className="text-xs text-on-primary">
                  {t("home.undo")}
                </AppText>
              </PressableScale>
              <PressableScale
                onPress={dismissUndo}
                className="w-11 h-11 rounded-full items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={t("home.dismissUndoA11y")}
              >
                <LineIcon name="close" size={16} color={colors.primaryText} />
              </PressableScale>
            </View>
          </View>
        )}

        <View className="gap-2.5">
          <FoodPostLinks />
          {slotRows.map((row, rowIdx) => (
            <View key={rowIdx} className="flex-row gap-2.5">
              {row.map((slot) => {
                const has = slot.entries.length > 0;
                const recent = slot.entries[slot.entries.length - 1];
                const recentPhoto = postedMealId(recent?.mealId);
                return (
                  <View key={slot.id} className="flex-1 min-w-0">
                    <MealPressable
                      onPress={() => handleOpenSlotLog(slot.id, slot.label, slot.legacyIcon)}
                      pressedScale={0.98}
                      className="grow rounded-[18px] overflow-hidden"
                      style={{ backgroundColor: slot.accentBg }}
                      accessibilityRole="button"
                      accessibilityLabel={t("home.slot.a11y", {
                        label: slot.label,
                        calories: slot.totalCalories,
                      })}
                    >
                      <View className="w-full h-[64px] bg-card-2 relative overflow-hidden">
                        {recentPhoto ? <FoodPostPhoto id={recentPhoto} title={recent.title} /> : (
                          <Image
                            source={slot.illustration}
                            style={FULL_IMAGE_STYLE}
                            resizeMode="cover"
                            fadeDuration={ANDROID_ZERO_FADE}
                          />
                        )}
                        <View
                          className="absolute top-2 left-2 w-6 h-6 rounded-full items-center justify-center"
                          style={{
                            backgroundColor: isDark
                              ? "rgba(29, 36, 33, 0.88)"
                              : "rgba(255, 255, 255, 0.92)",
                          }}
                        >
                          <LineIcon name={slot.icon} size={13} color={colors.primaryText} />
                        </View>
                        {has && (
                          <View
                            className="absolute top-2 right-2 px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: isDark
                                ? "rgba(29, 36, 33, 0.92)"
                                : "rgba(251, 253, 252, 0.96)",
                            }}
                          >
                            <AppText
                              weight="semibold"
                              className="text-[10px] text-primary-dark"
                              style={tnum}
                            >
                              {t("home.menuCountShort", { count: slot.entries.length })}
                            </AppText>
                          </View>
                        )}
                      </View>

                      <View
                        className={`grow py-2.5 flex-row items-center justify-between ${
                          isUltraCompact ? "px-1.5 gap-1" : compactMealCards ? "px-2 gap-1" : "px-3 gap-2"
                        }`}
                      >
                        <View className="flex-1 min-w-0">
                          <AppText
                            weight="semibold"
                            numberOfLines={2}
                            className={`text-ink leading-[17px] ${isUltraCompact ? "text-[12px]" : "text-[13.5px]"}`}
                          >
                            {slot.label}
                          </AppText>
                          <AppText
                            weight="medium"
                            numberOfLines={2}
                            className="text-[11.5px] text-muted mt-0.5"
                            style={tnum}
                          >
                            {slot.totalCalories > 0 ? `${fmt(slot.totalCalories)} kcal` : slot.subtitle}
                          </AppText>
                        </View>

                        <View
                          className={`rounded-full items-center justify-center flex-shrink-0 ${
                            compactMealCards ? "w-[26px] h-[26px]" : "w-8 h-8"
                          }`}
                          style={{ backgroundColor: colors.primary }}
                        >
                          <LineIcon name="plus" size={15} color={colors.onPrimary} strokeWidth={2.4} />
                        </View>
                      </View>
                    </MealPressable>
                  </View>
                );
              })}
            </View>
          ))}

          {/* 5th Illustrated Card: Drink */}
          <MealPressable
            onPress={() => handleOpenSlotLog("Drink", t("home.slot.drinkQuickTitle"), "Drinks")}
            pressedScale={0.985}
            className="rounded-[18px] overflow-hidden flex-row items-center p-2.5 pr-3"
            style={{ backgroundColor: isDark ? colors.categories.drink.bg : "#fff0e8" }}
            accessibilityRole="button"
            accessibilityLabel={t("meal.drink")}
          >
            <View className="w-[68px] h-[52px] rounded-[12px] overflow-hidden bg-card-2 relative flex-shrink-0">
              <Image
                source={MealCategoryIllustrations.Drinks}
                style={FULL_IMAGE_STYLE}
                resizeMode="cover"
                fadeDuration={ANDROID_ZERO_FADE}
              />
            </View>

            <View className="flex-1 min-w-0 ml-3 mr-2">
              <AppText
                weight="semibold"
                className="text-[14px] text-ink leading-[18px]"
              >
                {t("home.slot.drink")}
              </AppText>
              <AppText
                weight="medium"
                numberOfLines={2}
                className="text-[12px] text-muted mt-0.5"
                style={tnum}
              >
                {drinkCalories > 0
                  ? t("home.slot.drinkLogged", {
                      kcal: fmt(drinkCalories),
                      count: drinkEntries.length,
                    })
                  : t("home.slot.drinkSub")}
              </AppText>
            </View>

            <View
              className="w-8 h-8 rounded-full items-center justify-center flex-shrink-0"
              style={{ backgroundColor: colors.primary }}
            >
              <LineIcon name="plus" size={15} color={colors.onPrimary} strokeWidth={2.4} />
            </View>
          </MealPressable>
        </View>

        {!storageError && !journalReady && (
          <AppText accessibilityLiveRegion="polite" className="text-muted text-center mt-4">
            {t("home.reloadingJournal")}
          </AppText>
        )}
        {!storageError && journalReady && allEntries.length === 0 && (
          <View className="mt-4 items-center py-3 px-2 gap-2">
            <Mascot
              pose="bowl"
              size={64}
              motion="empty"
              touchFeedback
              bubbleText={t("home.tunasBowlBubble")}
            />
            <AppText weight="medium" className="text-[12.5px] text-muted text-center">
              {isViewingToday
                ? t("home.journalEmptyToday")
                : t("home.journalEmptyDate", { date: selectedDateLabel })}
            </AppText>
            <PillButton
              label={t("home.logMealBtn")}
              size="sm"
              variant="primary"
              onPress={() => router.push("/(app)/(tabs)/meals")}
            />
          </View>
        )}

        {allEntries.length > 0 && (
          <View className="mt-4">
            <View className="flex-row items-center justify-between gap-2 mb-1 flex-wrap">
              <AppText weight="semibold" className="text-[12.5px] text-muted">
                {isViewingToday
                  ? t("home.loggedTodayLabel")
                  : t("home.loggedDateLabel", { date: selectedDateLabel })}
              </AppText>
              <PressableScale
                onPress={handleClearToday}
                className="min-h-[44px] justify-center px-2"
                accessibilityRole="button"
                accessibilityLabel={
                  isViewingToday
                    ? t("home.clearTodayTitle")
                    : t("home.clearDateTitle", { date: selectedDateLabel })
                }
              >
                <AppText weight="semibold" className="text-[12px] text-bad">
                  {isViewingToday ? t("home.clearToday") : t("home.clearDate")}
                </AppText>
              </PressableScale>
            </View>
            {allEntries.map(({ entry: item, slot }, i) => {
              const postId = postedMealId(item.mealId);
              const matchedRecipe = recipes.find(
                (r) => r.id === item.mealId || r.title.toLowerCase() === item.title.toLowerCase()
              );
              const photoUrl = (item as any).imageUrl || matchedRecipe?.imageUrl;
              const isDrinkEntry =
                item.mealId === "custom-drink" ||
                /minum|jus|smoothie|kopi|teh|susu|infused|matcha|kelapa|latte|sparkler/i.test(item.title);
              const fallbackIllustration = isDrinkEntry
                ? MealLogImages.Drinks
                : getMealLogImage(slot.id);
              return (
                <Animated.View
                  key={item.id}
                  entering={reduceMotion ? undefined : FadeIn.duration(200)}
                  exiting={reduceMotion ? undefined : FadeOut.duration(140)}
                  layout={reduceMotion ? undefined : LinearTransition.duration(220)}
                >
                  <ListRow
                    last={i === allEntries.length - 1}
                    onPress={() => handleOpenEditEntry(item)}
                    leading={
                      <View className="w-10 h-10 rounded-[11px] bg-card-2 overflow-hidden items-center justify-center flex-shrink-0 border border-line">
                        {postId ? <FoodPostPhoto id={postId} title={item.title} /> : (
                          <JournalEntryThumb photoUrl={photoUrl} fallback={fallbackIllustration} />
                        )}
                      </View>
                    }
                    title={`${item.quantity !== 1 ? `${item.quantity}x ` : ""}${item.title}`}
                    caption={t("home.entryCaption", {
                      slot: slot.label,
                      calories: item.calories,
                      p: Math.round((item.proteinGrams || 0) * 10) / 10,
                      c: Math.round((item.carbsGrams || 0) * 10) / 10,
                      f: Math.round((item.fatGrams || 0) * 10) / 10,
                    })}
                    trailing={
                      <View className="flex-row items-center gap-3">
                        <RingButton
                          icon="edit"
                          size="sm"
                          accessibilityLabel={t("home.editEntryA11y", { title: item.title })}
                          onPress={() => handleOpenEditEntry(item)}
                        />
                        <RingButton
                          icon="close"
                          size="sm"
                          accessibilityLabel={t("home.deleteEntryA11y", { title: item.title })}
                          onPress={() => handleDeleteEntry(item.id, item.title)}
                        />
                      </View>
                    }
                  />
                </Animated.View>
              );
            })}
          </View>
        )}
      </Surface>
    );
  };

  /* --------------------------------------------------- 7-Day Real Digest */
  const renderWeeklySummary = () => {
    if (!weeklyDigest) return null;
    const hasLogged = weeklyDigest.loggedDaysCount > 0;
    return (
      <Surface>
        <CardHead
          title={t("home.weeklyTitle")}
          caption={formatShortDateRange(weeklyDigest.startDate, weeklyDigest.endDate, language)}
          right={
            <StatusPill
              tone={hasLogged ? "good" : "plain"}
              label={
                hasLogged
                  ? t("home.weeklyActiveDays", { count: weeklyDigest.loggedDaysCount })
                  : t("home.weeklyNoEntries")
              }
              dot={false}
            />
          }
        />

        {!hasLogged ? (
          <AppText weight="medium" className="text-[12.5px] text-muted leading-5">
            {t("home.weeklyEmpty")}
          </AppText>
        ) : (
          <View className="flex-row flex-wrap gap-2.5">
            <View className="flex-1 min-w-[110px] bg-card-2 border border-line rounded-[15px] p-3">
              <AppText weight="medium" className="text-[11px] text-muted">
                {t("home.avgCalories")}
              </AppText>
              <AppText weight="bold" className="text-[17px] text-ink mt-0.5" style={tnum}>
                {fmt(weeklyDigest.averageDailyCalories)}{" "}
                <AppText weight="medium" className="text-[11px] text-muted">
                  kcal
                </AppText>
              </AppText>
            </View>
            <View className="flex-1 min-w-[110px] bg-card-2 border border-line rounded-[15px] p-3">
              <AppText weight="medium" className="text-[11px] text-muted">
                {t("home.avgProtein")}
              </AppText>
              <AppText weight="bold" className="text-[17px] text-primary-text mt-0.5" style={tnum}>
                {weeklyDigest.averageProteinGrams}g{" "}
                <AppText weight="medium" className="text-[11px] text-muted">
                  {t("home.perDayUnit")}
                </AppText>
              </AppText>
            </View>
            <PressableScale
              onPress={() => router.push("/(app)/streak")}
              pressedScale={0.97}
              className="flex-1 min-w-[110px] bg-card-2 border border-line rounded-[15px] p-3"
              accessibilityRole="button"
              accessibilityLabel={`${t("home.loggingStreak")}: ${t("home.streakDays", { count: weeklyDigest.currentStreakDays })}. ${t("streak.home.viewFullStreak")}`}
            >
              <AppText weight="medium" className="text-[11px] text-muted">
                {t("home.loggingStreak")}
              </AppText>
              <AppText weight="bold" className="text-[17px] text-ink mt-0.5" style={tnum}>
                {t("home.streakDays", { count: weeklyDigest.currentStreakDays })}
              </AppText>
            </PressableScale>
          </View>
        )}
      </Surface>
    );
  };

  /* ------------------------------------------------------------ Planning */
  const renderPlanning = () => {
    const rows = [
      { title: t("home.planAiTitle"), caption: t("home.planAiCaption"), icon: "heart" as const, premiumBadge: false, onPress: () => router.push("/(app)/assistant") },
      {
        title: t("home.planPlannerTitle"),
        caption: t("home.planPlannerCaption"),
        icon: "calendar" as const,
        premiumBadge: !isPremium,
        onPress: () => router.push("/(app)/meal-planner"),
      },
      {
        title: t("home.planAnalyticsTitle"),
        caption: t("home.planAnalyticsCaption"),
        icon: "chart" as const,
        premiumBadge: false,
        onPress: () => router.push("/(app)/analytics"),
      },
      {
        title: t("home.planArticlesTitle"),
        icon: "book" as const,
        premiumBadge: false,
        onPress: () => router.push("/(app)/community"),
      },
    ];

    return (
      <Surface dense>
        {rows.map((row, i) => (
          <ListRow
            key={row.title}
            last={i === rows.length - 1}
            onPress={row.onPress}
            leading={<RowIcon icon={row.icon} tone="accent" />}
            title={row.title}
            caption={row.caption}
            trailing={
              <View className="flex-row items-center gap-2">
                {row.premiumBadge && <StatusPill label="Premium" tone="warn" dot={false} />}
                <LineIcon name="chevronRight" size={18} color={colors.iconMuted} />
              </View>
            }
          />
        ))}
      </Surface>
    );
  };

  /* --------------------------------------------------------- Inspiration */
  const renderInspiration = () => suggestions.length === 0 ? null : (
    <View>
      <View className="flex-row items-center justify-between mb-3">
        <AppText weight="semibold" className="text-[18px] text-ink" style={{ letterSpacing: -0.2 }}>
          {t("home.inspirationTitle")}
        </AppText>
        <RingButton
          accessibilityLabel={t("home.allRecipesA11y")}
          onPress={() => router.push("/(app)/(tabs)/recipes")}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
        decelerationRate="fast"
        snapToInterval={hasDesktopNav ? undefined : 222}
        {...horizontalScrollTouchProps}
      >
        {suggestions.map((meal) => (
          <View key={meal.id} className="w-[210px]">
            <MealCard
              title={meal.title}
              mealType={meal.category}
              calories={meal.calories}
              description={meal.description}
              prepTimeMinutes={meal.prepTimeMinutes}
              estimatedCostIdr={meal.estimatedCostIdr}
              imageUrl={meal.imageUrl}
              communityPostId={meal.communityPostId}
              ratingAverage={meal.ratingAverage}
              ratingCount={meal.ratingCount}
              isFavorite={favoriteIdSet.has(meal.id)}
              onToggleFavorite={() => void toggleFavorite(meal)}
              showLogButton
              onLogMeal={() => handleOpenLogModal(meal)}
              onPress={() => router.push({ pathname: "/(app)/recipe-detail", params: { id: meal.id } })}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );

  const editPreviewCalories = editingEntry
    ? Math.round(
        (editingEntry.baseCalories ||
          (editingEntry.quantity > 0
            ? editingEntry.calories / editingEntry.quantity
            : editingEntry.calories)) * editQuantity
      )
    : 0;

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-canvas">
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshingHome}
            onRefresh={() => void handleRefreshHome()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        contentContainerStyle={{ paddingTop: hasDesktopNav ? 8 : 16, paddingBottom: hasDesktopNav ? 56 : 120 }}
      >
        <FadeInView index={0}>{head}</FadeInView>

        {storageError && (
          <Surface className="gap-2 mb-3">
            <AppText accessibilityRole="alert" className="text-bad">
              {t("home.storageError")}
            </AppText>
            <PillButton
              label={retryingJournal ? t("home.reloadingJournal") : t("home.reloadJournal")}
              disabled={retryingJournal}
              onPress={async () => {
                setRetryingJournal(true);
                try {
                  await useJournalStore.getState().retryHydration();
                } finally {
                  setRetryingJournal(false);
                }
              }}
            />
          </Surface>
        )}

        {adaptiveInsight && (
          <FadeInView index={1} className="mb-3.5">
            {renderAdaptiveBanner()}
          </FadeInView>
        )}

        {isWide ? (
          <View className="gap-4">
            <View className="flex-row gap-4 items-start">
              <View className="flex-[7] gap-4 min-w-0">
                <FadeInView index={1}>{renderEnergy()}</FadeInView>
                <FadeInView index={2}>{renderWeeklySummary()}</FadeInView>
                <FadeInView index={3}>{renderPlanning()}</FadeInView>
              </View>
              <View className="flex-[5] gap-4 min-w-0">
                <FadeInView index={2}>{renderJournal()}</FadeInView>
              </View>
            </View>
            <FadeInView index={4} className="mt-4">
              {renderInspiration()}
            </FadeInView>
          </View>
        ) : (
          <View className="gap-3.5">
            <FadeInView index={1}>{renderEnergy()}</FadeInView>
            <FadeInView index={2}>{renderJournal()}</FadeInView>
            <FadeInView index={3}>{renderWeeklySummary()}</FadeInView>
            <FadeInView index={4}>{renderPlanning()}</FadeInView>
            <FadeInView index={5} className="mt-2">
              {renderInspiration()}
            </FadeInView>
          </View>
        )}
      </ScrollView>

      <MealLogModal visible={isLogModalVisible} meal={selectedMealForLog} onClose={() => setIsLogModalVisible(false)} />

      {/* Edit Logged Entry Modal */}
      <ModalSheet
        visible={editingEntry !== null}
        onClose={() => !isSavingEdit && setEditingEntry(null)}
        dismissible={!isSavingEdit}
        variant="sheet"
        accessibilityLabel={t("home.editModalTitle")}
        contentClassName="w-full max-w-md bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
          {editingEntry && (
            <ScrollView
              style={{ flexShrink: 1, minHeight: 0 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingHorizontal: 20,
                paddingTop: 8,
                paddingBottom: Platform.OS === "web" ? 20 : Math.max(insets.bottom, 20),
              }}
            >
              <CardHead
                title={t("home.editModalTitle")}
                caption={t("home.editModalCaption")}
                right={
                  <RingButton
                    icon="close"
                    onPress={() => !isSavingEdit && setEditingEntry(null)}
                    accessibilityLabel={t("common.close")}
                  />
                }
              />

              <View className="gap-3.5">
                <View>
                  <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                    {t("home.foodNameLabel")}
                  </AppText>
                  <TextInput
                    value={editTitle}
                    onChangeText={setEditTitle}
                    placeholder={t("home.foodNamePlaceholder")}
                    placeholderTextColor={colors.placeholder}
                    keyboardAppearance={colors.keyboardAppearance}
                    className="h-11 px-3.5 rounded-[14px] bg-card-2 border border-line text-ink text-sm"
                    style={{ fontFamily: "Urbanist-SemiBold" }}
                  />
                </View>

                <View className="flex-row items-center justify-between rounded-[16px] bg-card-2 border border-line px-3.5 py-2.5 gap-2">
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-[13.5px] text-ink">
                      {t("home.servingsLabel")}
                    </AppText>
                    <AppText weight="bold" className="text-xs text-primary-text mt-0.5" style={tnum}>
                      {t("home.totalKcalPreview", { kcal: editPreviewCalories })}
                    </AppText>
                  </View>

                  <View className="flex-row items-center gap-2 flex-shrink-0">
                    <PressableScale
                      onPress={() =>
                        setEditQuantity((q) => Math.max(0.25, Math.round((q - 0.25) * 100) / 100))
                      }
                      className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                      accessibilityRole="button"
                      accessibilityLabel={t("home.decreaseServingA11y")}
                    >
                      <LineIcon name="minus" size={15} color={colors.primaryText} />
                    </PressableScale>
                    <AppText weight="bold" className="text-[15px] text-ink min-w-[46px] text-center" style={tnum}>
                      {editQuantity}x
                    </AppText>
                    <PressableScale
                      onPress={() =>
                        setEditQuantity((q) => Math.min(10, Math.round((q + 0.25) * 100) / 100))
                      }
                      className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                      accessibilityRole="button"
                      accessibilityLabel={t("home.increaseServingA11y")}
                    >
                      <LineIcon name="plus" size={15} color={colors.primaryText} />
                    </PressableScale>
                  </View>
                </View>

                <View className="flex-row gap-2.5 pt-1">
                  <PillButton
                    label={t("common.cancel")}
                    onPress={() => setEditingEntry(null)}
                    disabled={isSavingEdit}
                    className="flex-1"
                  />
                  <PillButton
                    label={isSavingEdit ? t("common.saving") : t("common.save")}
                    variant="primary"
                    onPress={() => void handleSaveEditEntry()}
                    disabled={isSavingEdit || !editTitle.trim()}
                    className="flex-1"
                    accessibilityLabel={t("home.saveEditA11y")}
                  />
                </View>
              </View>
            </ScrollView>
          )}
        </View>
      </ModalSheet>
    </ScreenWrapper>
  );
}
