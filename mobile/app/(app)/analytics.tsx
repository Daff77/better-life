import React, { useState, useEffect } from "react";
import {
  View,
  ScrollView,
  ActivityIndicator,
  Share,
  Platform,
  TextInput,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AnimatedNumber,
  AppText,
  FadeInView,
  Header,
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
  SkeletonPulse,
} from "@/components/ui";
import { useTheme } from "@/components/ThemeProvider";
import { MotionCurves, MotionDurations } from "@/constants/AnimationTokens";
import { Mascot } from "@/components/ui/Mascot";
import { useAnalyticsStore } from "@/stores/useAnalyticsStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { useJournalStore, computeJournalAggregates } from "@/stores/useJournalStore";
import {
  DateRangeOption,
  formatIdr,
  formatGrams,
  buildAccessibleDayDescription,
  DailyAnalyticsPoint,
} from "@/lib/analyticsDomain";
import { formatShortDateRange } from "@/lib/dateFormat";
import { mealLabel } from "@/constants/MealLabels";
import { formatNumber, useTranslation } from "@/lib/i18n";

import { shiftCalendarDateKey } from "@better-life/shared";
import { accountRevision } from "@/lib/accountScope";
import { showAlert } from "@/lib/confirm";
import {
  useActivityIdentity,
  useRefetchWeeklySummaryOnNutritionChange,
  useWeeklySummary,
} from "@/hooks/useActivityQuery";

const WEEKDAY_KEYS = [
  "analytics.weekday.0",
  "analytics.weekday.1",
  "analytics.weekday.2",
  "analytics.weekday.3",
  "analytics.weekday.4",
  "analytics.weekday.5",
  "analytics.weekday.6",
] as const;

const ADHERENCE_KEYS: Record<
  DailyAnalyticsPoint["adherenceStatus"],
  "analytics.adherence.on_target" | "analytics.adherence.under_target" | "analytics.adherence.over_target" | "analytics.adherence.no_data"
> = {
  on_target: "analytics.adherence.on_target",
  under_target: "analytics.adherence.under_target",
  over_target: "analytics.adherence.over_target",
  no_data: "analytics.adherence.no_data",
};

const barEaseOut = Easing.bezier(...MotionCurves.out);

const AnimatedTrendBar: React.FC<{
  targetHeightPct: number;
  color: string;
  index: number;
}> = ({ targetHeightPct, color, index }) => {
  const reduceMotion = useReducedMotion();
  const heightPct = useSharedValue(reduceMotion ? targetHeightPct : 0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(heightPct);
      heightPct.value = targetHeightPct;
      return;
    }

    heightPct.value = withDelay(
      Math.min(index, 14) * 24,
      withTiming(targetHeightPct, {
        duration: MotionDurations.fill,
        easing: barEaseOut,
      })
    );
    return () => {
      cancelAnimation(heightPct);
    };
  }, [targetHeightPct, index, reduceMotion, heightPct]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: `${heightPct.value}%`,
  }));

  return (
    <Animated.View
      style={[
        {
          width: "100%",
          borderRadius: 8,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  );
};

const AnimatedTimingFill: React.FC<{
  targetPct: number;
  color: string;
}> = ({ targetPct, color }) => {
  const reduceMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, targetPct));
  const widthPct = useSharedValue(reduceMotion ? clamped : 0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(widthPct);
      widthPct.value = clamped;
      return;
    }

    widthPct.value = withTiming(clamped, {
      duration: MotionDurations.fill,
      easing: barEaseOut,
    });
    return () => {
      cancelAnimation(widthPct);
    };
  }, [clamped, reduceMotion, widthPct]);

  const animatedStyle = useAnimatedStyle(() => ({
    width: `${widthPct.value}%`,
  }));

  return (
    <Animated.View
      style={[
        {
          height: "100%",
          borderRadius: 999,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  );
};

export default function AnalyticsScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { colors, isDark } = useTheme();

  const isPremium = useSubscriptionStore((state) => state.isPremium);
  const personalization = useOnboardingStore((state) => state.personalization);
  const savePersonalization = useOnboardingStore((state) => state.savePersonalization);
  const journals = useJournalStore((state) => state.journals);
  const { date: todayLocalKey } = useActivityIdentity();
  const recentConsumedHistory = useJournalStore((state) => state.recentConsumedHistory);
  const isHydrated = useJournalStore((state) => state.isHydrated);
  const loadedDates = useJournalStore((state) => state.loadedDates);
  const loadJournalDate = useJournalStore((state) => state.loadJournalDate);

  useEffect(() => {
    if (isHydrated && !journals[todayLocalKey] && !loadedDates[todayLocalKey]) {
      void loadJournalDate(todayLocalKey);
    }
  }, [isHydrated, todayLocalKey, journals, loadedDates, loadJournalDate]);

  const {
    range,
    startDate,
    endDate,
    analyticsData,
    selectedPoint,
    isLoading,
    error,
    setRange,
    setSelectedPoint,
    fetchAnalytics,
    exportReport,
  } = useAnalyticsStore();

  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const weeklySummaryQuery = useWeeklySummary();
  const weeklyDigest = weeklySummaryQuery.data ?? null;
  const refetchWeeklySummary = weeklySummaryQuery.refetch;

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchWeeklySummary(),
        ...(isPremium ? [fetchAnalytics()] : []),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const [customStartInput, setCustomStartInput] = useState<string>(
    startDate ?? shiftCalendarDateKey(todayLocalKey, -6)
  );
  const [customEndInput, setCustomEndInput] = useState<string>(endDate ?? todayLocalKey);

  useRefetchWeeklySummaryOnNutritionChange(
    refetchWeeklySummary,
    journals,
    personalization.targetCalories
  );

  const currentWeight = personalization.weight || 65;
  const targetWeight = personalization.targetWeight || currentWeight;
  const weightDelta = Math.round((currentWeight - targetWeight) * 10) / 10;
  const isAtTargetWeight = Math.abs(weightDelta) <= 0.5;

  const handleAdjustWeight = async (deltaKg: number) => {
    const nextWeight = Math.max(30, Math.min(300, Math.round((currentWeight + deltaKg) * 10) / 10));
    const result = await savePersonalization({ weight: nextWeight });
    if (!result.success) {
      showAlert(
        t("analytics.weightSaveErrorTitle"),
        result.error || t("analytics.weightSaveErrorBody"),
        { tone: "danger", icon: "alert" }
      );
    }
  };

  // Collect recent consumed meal history across repository history with in-memory fallback
  const fallbackFromJournals = Object.entries(journals)
    .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
    .flatMap(([dateKey, journal]) =>
      (journal.entries || []).map((entry) => ({
        ...entry,
        dateKey,
      }))
    )
    .slice(0, 8);

  const consumedHistory =
    recentConsumedHistory.length > 0
      ? recentConsumedHistory.slice(0, 8)
      : fallbackFromJournals;

  const todayAggregates = computeJournalAggregates(
    journals[todayLocalKey],
    personalization.targetCalories || 2000
  );

  const renderMonitoringOverview = () => (
    <View className="gap-4 mb-4">
      {/* 1. Monitoring Berat Badan & Target BB */}
      <Surface>
        <CardHead
          title={t("analytics.weightCardTitle")}
          right={
            <StatusPill
              tone={isAtTargetWeight ? "ok" : "warn"}
              label={
                isAtTargetWeight
                  ? t("analytics.targetAchieved")
                  : weightDelta > 0
                  ? t("analytics.weightAboveTarget", { delta: weightDelta })
                  : t("analytics.weightBelowTarget", { delta: Math.abs(weightDelta) })
              }
            />
          }
        />

        <View className="flex-col sm:flex-row gap-3 mt-1">
          <View className="flex-1 bg-card-2 border border-line rounded-[18px] p-3.5">
            <AppText weight="medium" className="text-[11.5px] text-muted">
              {t("analytics.currentWeight")}
            </AppText>
            <View className="flex-row items-center justify-between flex-wrap gap-2 mt-1">
              <AppText
                weight="bold"
                className="text-[24px] text-ink"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {currentWeight}{" "}
                <AppText weight="semibold" className="text-[12px] text-muted">
                  kg
                </AppText>
              </AppText>
              <View className="flex-row items-center gap-2">
                <PressableScale
                  onPress={() => handleAdjustWeight(-0.5)}
                  disabled={currentWeight <= 30}
                  className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("analytics.reduceWeightA11y")}
                >
                  <LineIcon name="minus" size={16} color={colors.ink} />
                </PressableScale>
                <PressableScale
                  onPress={() => handleAdjustWeight(0.5)}
                  disabled={currentWeight >= 300}
                  className="w-11 h-11 rounded-full bg-primary-light items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("analytics.increaseWeightA11y")}
                >
                  <LineIcon name="plus" size={16} color={colors.primary} />
                </PressableScale>
              </View>
            </View>
          </View>

          <View className="flex-1 bg-card-2 border border-line rounded-[18px] p-3.5 justify-between">
            <AppText weight="medium" className="text-[11.5px] text-muted">
              {t("analytics.targetWeight")}
            </AppText>
            <View className="flex-row items-baseline justify-between mt-1">
              <AppText
                weight="bold"
                className="text-[24px] text-primary"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {targetWeight}{" "}
                <AppText weight="semibold" className="text-[12px] text-muted">
                  kg
                </AppText>
              </AppText>
              <AppText weight="semibold" className="text-[11.5px] text-muted">
                {personalization.height} cm
              </AppText>
            </View>
          </View>
        </View>

        <View className="mt-3.5 pt-3 border-t border-line flex-row items-center justify-between flex-wrap gap-2">
          <AppText weight="medium" className="text-[12px] text-muted">
            {t("analytics.todayIntake")}{" "}
            <AppText weight="bold" className="text-ink">
              {formatNumber(todayAggregates.totalConsumed, language)} /{" "}
              {formatNumber(todayAggregates.targetCalories, language)} kcal
            </AppText>
          </AppText>
          <AppText weight="semibold" className="text-[12px] text-primary-text">
            {t("macro.pShort")} {todayAggregates.totalProteinGrams}g · {t("macro.cShort")} {todayAggregates.totalCarbsGrams}g · {t("macro.fShort")}{" "}
            {todayAggregates.totalFatGrams}g
          </AppText>
        </View>
      </Surface>

      {/* 2. Ringkasan Mingguan dari Data Nyata */}
      {weeklyDigest && (
        <Surface>
          <CardHead
            title={t("analytics.weeklyTitle")}
            subtitle={formatShortDateRange(weeklyDigest.startDate, weeklyDigest.endDate, language)}
            right={
              <StatusPill
                tone={weeklyDigest.loggedDaysCount > 0 ? "ok" : "neutral"}
                label={t("analytics.daysLoggedBadge", { count: weeklyDigest.loggedDaysCount })}
              />
            }
          />
          {weeklyDigest.loggedDaysCount === 0 ? (
            <AppText weight="regular" className="text-xs text-muted leading-relaxed">
              {t("analytics.noWeeklyLogs")}
            </AppText>
          ) : (
            <View className="flex-row flex-wrap gap-2.5">
              <View className="flex-1 min-w-[110px] bg-card-2 border border-line rounded-[16px] p-3">
                <AppText weight="medium" className="text-[11px] text-muted">
                  {t("analytics.avgCalories")}
                </AppText>
                <AppText
                  weight="bold"
                  className="text-[18px] text-ink mt-0.5"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {formatNumber(weeklyDigest.averageDailyCalories, language)} kcal
                </AppText>
              </View>
              <View className="flex-1 min-w-[110px] bg-card-2 border border-line rounded-[16px] p-3">
                <AppText weight="medium" className="text-[11px] text-muted">
                  {t("analytics.avgMacros")}
                </AppText>
                <AppText
                  weight="bold"
                  className="text-[13.5px] text-primary-text mt-1"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("macro.pShort")} {weeklyDigest.averageProteinGrams}g · {t("macro.cShort")} {weeklyDigest.averageCarbsGrams}g · {t("macro.fShort")} {weeklyDigest.averageFatGrams}g
                </AppText>
              </View>
              <PressableScale
                onPress={() => router.push("/(app)/streak")}
                pressedScale={0.97}
                className="flex-1 min-w-[100px] bg-card-2 border border-line rounded-[16px] p-3"
                accessibilityRole="button"
                accessibilityLabel={`${t("analytics.activeStreak")}: ${t("common.daysCount", { count: weeklyDigest.currentStreakDays })}. ${t("streak.home.viewFullStreak")}`}
              >
                <AppText weight="medium" className="text-[11px] text-muted">
                  {t("analytics.activeStreak")}
                </AppText>
                <AppText
                  weight="bold"
                  className="text-[18px] text-ink mt-0.5"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("common.daysCount", { count: weeklyDigest.currentStreakDays })}
                </AppText>
              </PressableScale>
            </View>
          )}
        </Surface>
      )}

      {/* 3. Histori Menu yang Dikonsumsi */}
      <Surface>
        <CardHead
          title={t("analytics.historyTitle")}
          right={
            <PressableScale
              onPress={() => router.push("/(app)/(tabs)")}
              className="min-h-[44px] px-3.5 rounded-full bg-card-2 border border-line items-center justify-center"
              accessibilityRole="button"
            >
              <AppText weight="bold" className="text-[12px] text-ink">
                {t("analytics.openJournal")}
              </AppText>
            </PressableScale>
          }
        />

        {consumedHistory.length === 0 ? (
          <View className="py-5 items-center">
            <AppText weight="medium" className="text-[13px] text-muted text-center">
              {t("analytics.noMenuHistory")}
            </AppText>
          </View>
        ) : (
          <View>
            {consumedHistory.map((item, idx) => (
              <ListRow
                key={`${item.dateKey}-${item.id}-${idx}`}
                first={idx === 0}
                last={idx === consumedHistory.length - 1}
                left={
                  <RowIcon tone="green">
                    <LineIcon name="utensils" size={15} color={colors.primary} />
                  </RowIcon>
                }
                title={item.title}
                subtitle={`${mealLabel(item.category, language)} · ${item.dateKey} · ${t("macro.pShort")} ${item.proteinGrams ?? 0}g · ${t("macro.cShort")} ${
                  item.carbsGrams ?? 0
                }g · ${t("macro.fShort")} ${item.fatGrams ?? 0}g`}
                right={
                  <AppText
                    weight="bold"
                    className="text-[13px] text-ink"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {item.calories} kcal
                  </AppText>
                }
              />
            ))}
          </View>
        )}
      </Surface>
    </View>
  );

  useEffect(() => {
    if (isPremium) {
      fetchAnalytics();
    }
  }, [todayLocalKey, isPremium, fetchAnalytics]);

  const handleExport = async (format: "csv" | "json") => {
    const revision = accountRevision();
    try {
      setExporting(true);
      setExportNotice(null);
      const res = await exportReport(format);
      if (revision !== accountRevision()) return;
      const isCsv = format === "csv";
      const content = isCsv && typeof res === "string" ? res : JSON.stringify(res, null, 2);
      if (Platform.OS !== "web") {
        await Share.share({ title: t("analytics.exportShareTitle"), message: content });
        return;
      }
      const msg =
        format === "csv"
          ? t("analytics.exportCsvOk")
          : t("analytics.exportJsonOk");

      if (Platform.OS === "web" && typeof document !== "undefined") {
        const mime = isCsv
          ? "text/csv;charset=utf-8;"
          : "application/json;charset=utf-8;";
        const ext = isCsv ? "csv" : "json";
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", `better_life_nutrition_${range}.${ext}`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setExportNotice(msg);
      setTimeout(() => setExportNotice(null), 4000);
    } catch {
      setExportNotice(t("analytics.exportError"));
      setTimeout(() => setExportNotice(null), 4000);
    } finally {
      setExporting(false);
    }
  };

  // If user does not have Premium entitlement, display Monitoring overview + clean Vialo upgrade gate
  if (!isPremium) {
    return (
      <ScreenWrapper maxWidth="wide" className="flex-1 bg-canvas" testID="analytics-screen-locked">
        <Header
          onBack={() => router.back()}
          title={t("analytics.title")}
          rightComponent={<StatusPill tone="warn" label={t("analytics.freeBadge")} />}
        />

        <ScrollView
          className="flex-1 pt-2"
          contentContainerStyle={{ paddingBottom: 64 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => void handleRefresh()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <View className="max-w-xl mx-auto w-full gap-4 mt-2">
            {renderMonitoringOverview()}

            <ColorBlock tone="amber">
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 min-w-0">
                  <View className="flex-row items-center gap-2 mb-2">
                    <View
                      className="w-9 h-9 rounded-full items-center justify-center"
                      style={{
                        backgroundColor: isDark
                          ? "rgba(246, 200, 110, 0.14)"
                          : "rgba(27, 20, 6, 0.1)",
                      }}
                    >
                      <LineIcon name="crown" size={18} color={colors.blockAmberFg} />
                    </View>
                    <AppText
                      weight="bold"
                      className="text-xs uppercase tracking-wider"
                      style={{ color: colors.blockAmberSub }}
                    >
                      {t("analytics.premiumEyebrow")}
                    </AppText>
                  </View>
                  <AppText
                    weight="semibold"
                    className="text-2xl mb-1.5"
                    style={{ letterSpacing: -0.5, color: colors.blockAmberFg }}
                  >
                    {t("analytics.premiumHeadline")}
                  </AppText>
                </View>
                <Mascot
                  pose="focus"
                  size={56}
                  motion="welcome"
                  bubbleText={t("tunas.bubble.analytics")}
                  bubbleAlign="right"
                  touchFeedback
                />
              </View>
              <AppText
                weight="regular"
                className="text-xs leading-relaxed mb-4"
                style={{ color: colors.blockAmberSub }}
              >
                {t("analytics.premiumDesc")}
              </AppText>
              <View className="self-start">
                <PillButton
                  label={t("analytics.upgradeBtn")}
                  variant="primary"
                  onPress={() => router.push("/(app)/upgrade")}
                  accessibilityLabel={t("analytics.upgradeA11y")}
                />
              </View>
            </ColorBlock>

            <Surface>
              <CardHead
                title={t("analytics.featuresTitle")}
              />
              <ListRow
                first
                left={
                  <RowIcon tone="green">
                    <LineIcon name="chart" size={16} color={colors.primary} />
                  </RowIcon>
                }
                title={t("analytics.featTrends")}
              />
              <ListRow
                left={
                  <RowIcon tone="amber">
                    <LineIcon name="flame" size={16} color={colors.warn} />
                  </RowIcon>
                }
                title={t("analytics.featMacros")}
              />
              <ListRow
                last
                left={
                  <RowIcon tone="soft">
                    <LineIcon name="wallet" size={16} color={colors.ink} />
                  </RowIcon>
                }
                title={t("analytics.featSpending")}
              />
            </Surface>
          </View>
        </ScrollView>
      </ScreenWrapper>
    );
  }

  // Calculate chart max height scale
  const dailyTrends = analyticsData?.dailyTrends || [];
  const targetCalories = analyticsData?.summary.targetCalories || 2000;
  const maxCaloriesInTrend = Math.max(
    targetCalories * 1.25,
    ...dailyTrends.map((p) => p.calories)
  );

  const delta = analyticsData?.summary.targetComparison.deltaKcal || 0;
  const isWithinTarget = Math.abs(delta) <= targetCalories * 0.1;

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-canvas" testID="analytics-screen">
      <Header
        onBack={() => router.back()}
        title={t("analytics.title")}
        rightComponent={
          <RingButton
            onPress={() => fetchAnalytics()}
            accessibilityLabel={t("analytics.refreshA11y")}
          >
            <LineIcon name="refresh" size={16} color={colors.ink} />
          </RingButton>
        }
      />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {renderMonitoringOverview()}

        {/* Top Controls Strip: Range Segmented Control + Export Action */}
        <View className="flex-row items-center justify-between flex-wrap gap-2.5 mb-4">
          <Segmented<DateRangeOption>
            value={range}
            onChange={(val) => {
              if (val === "custom") {
                void setRange("custom", customStartInput, customEndInput);
              } else {
                void setRange(val);
              }
            }}
            options={[
              { value: "7d", label: t("analytics.range7d") },
              { value: "30d", label: t("analytics.range30d") },
              { value: "custom", label: t("analytics.rangeCustom") },
            ]}
          />
          <PillButton
            label={exporting ? t("analytics.preparingCsv") : Platform.OS === "web" ? t("analytics.exportCsv") : t("analytics.shareCsv")}
            size="sm"
            variant="ghost"
            onPress={() => handleExport("csv")}
            disabled={exporting}
            accessibilityLabel={Platform.OS === "web" ? t("analytics.exportCsvA11y") : t("analytics.shareCsvA11y")}
          />
        </View>

        {range === "custom" && (
          <Surface className="mb-4 py-3.5 px-4">
            <View className="flex-col sm:flex-row sm:items-end gap-3">
              <View className="flex-1">
                <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                  {t("analytics.startDateLabel")}
                </AppText>
                <TextInput
                  value={customStartInput}
                  onChangeText={setCustomStartInput}
                  placeholder="2026-11-10"
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  className="min-h-[44px] h-11 px-3 rounded-[12px] bg-card-2 border border-line text-ink text-[16px]"
                  style={{ fontFamily: "Urbanist-SemiBold" }}
                />
              </View>
              <View className="flex-1">
                <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                  {t("analytics.endDateLabel")}
                </AppText>
                <TextInput
                  value={customEndInput}
                  onChangeText={setCustomEndInput}
                  placeholder="2026-11-18"
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  className="min-h-[44px] h-11 px-3 rounded-[12px] bg-card-2 border border-line text-ink text-[16px]"
                  style={{ fontFamily: "Urbanist-SemiBold" }}
                />
              </View>
              <PillButton
                label={t("analytics.applyBtn")}
                variant="primary"
                size="sm"
                onPress={() => void setRange("custom", customStartInput.trim(), customEndInput.trim())}
              />
            </View>
          </Surface>
        )}

        {exportNotice && (
          <Surface className="mb-4 py-3 px-4 bg-good-soft border-selected-line">
            <View className="flex-row items-center gap-2">
              <LineIcon name="check" size={15} color={colors.good} />
              <AppText weight="semibold" className="text-xs text-good flex-1">
                {exportNotice}
              </AppText>
            </View>
          </Surface>
        )}

        {isLoading && !analyticsData ? (
          <View className="gap-4">
            <Surface>
              <SkeletonPulse width="48%" height={18} borderRadius={8} className="mb-3" />
              <SkeletonPulse width="56%" height={38} borderRadius={10} className="mb-4" />
              <View className="flex-col sm:flex-row gap-3">
                <SkeletonPulse height={88} borderRadius={18} className="flex-1" />
                <SkeletonPulse height={88} borderRadius={18} className="flex-1" />
                <SkeletonPulse height={88} borderRadius={18} className="flex-1" />
              </View>
            </Surface>
            <Surface>
              <SkeletonPulse width="40%" height={18} borderRadius={8} className="mb-4" />
              <SkeletonPulse height={150} borderRadius={14} />
            </Surface>
          </View>
        ) : error ? (
          <Surface className="py-10 items-center justify-center">
            <View className="w-11 h-11 rounded-2xl bg-bad-soft items-center justify-center mb-3">
              <LineIcon name="alert" size={20} color={colors.bad} />
            </View>
            <AppText weight="bold" className="text-sm text-bad mb-1">
              {t("analytics.loadFailedTitle")}
            </AppText>
            <AppText weight="regular" className="text-xs text-muted text-center mb-4 max-w-xs">
              {error}
            </AppText>
            <PillButton
              label={t("common.retry")}
              variant="primary"
              onPress={() => fetchAnalytics()}
            />
          </Surface>
        ) : (
          <View className="gap-4">
            {/* 1. Target Comparison & Adherence Summary Card */}
            <FadeInView index={0}>
              <Surface>
                <CardHead
                  title={t("analytics.dailyAvgTitle")}
                  subtitle={t("analytics.dailyCalTargetSub", { target: formatNumber(targetCalories, language) })}
                  right={
                    <StatusPill
                      tone={isWithinTarget ? "ok" : delta > 0 ? "warn" : "info"}
                      label={t("analytics.diffBadge", { delta: delta > 0 ? `+${delta}` : delta })}
                    />
                  }
                />

                <View className="flex-row items-baseline gap-2 mb-4 flex-wrap">
                  <AnimatedNumber
                    value={analyticsData?.summary.averageDailyCalories ?? 0}
                    formatter={(v) => formatNumber(Math.round(v), language)}
                    duration={420}
                    weight="semibold"
                    className="text-3xl sm:text-4xl text-ink"
                    style={{ fontVariant: ["tabular-nums"], letterSpacing: -1.1 }}
                  />
                  <AppText
                    weight="regular"
                    className="text-sm text-muted"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {t("analytics.perDaySuffix", { target: formatNumber(targetCalories, language) })}
                  </AppText>
                </View>

                {/* 3 Filled Vialo ColorBlocks */}
                <View className="flex-col sm:flex-row gap-3">
                  <ColorBlock tone="green" className="flex-1">
                    <View className="flex-row items-center justify-between mb-1.5">
                      <AppText
                        weight="semibold"
                        className="text-[11px] uppercase tracking-wider"
                        style={{ color: colors.blockGreenSub }}
                      >
                        {t("analytics.adherenceScore")}
                      </AppText>
                      <LineIcon name="target" size={15} color={colors.blockGreenFg} />
                    </View>
                    <AnimatedNumber
                      value={analyticsData?.summary.adherenceScore ?? 0}
                      formatter={(v) => `${Math.round(v)}%`}
                      duration={420}
                      weight="semibold"
                      className="text-2xl"
                      style={{
                        color: colors.blockGreenFg,
                        fontVariant: ["tabular-nums"],
                        letterSpacing: -0.6,
                      }}
                    />
                    <AppText
                      weight="regular"
                      className="text-[11px] mt-0.5"
                      style={{ color: colors.blockGreenSub }}
                    >
                      {t("analytics.adherenceCalibrated")}
                    </AppText>
                  </ColorBlock>

                  <ColorBlock tone="amber" className="flex-1">
                    <View className="flex-row items-center justify-between mb-1.5">
                      <AppText
                        weight="semibold"
                        className="text-[11px] uppercase tracking-wider"
                        style={{ color: colors.blockAmberSub }}
                      >
                        {t("analytics.fiberIntake")}
                      </AppText>
                      <LineIcon name="leaf" size={15} color={colors.blockAmberFg} />
                    </View>
                    <AppText
                      weight="semibold"
                      className="text-xl"
                      style={{
                        color: colors.blockAmberFg,
                        fontVariant: ["tabular-nums"],
                        letterSpacing: -0.5,
                      }}
                    >
                      {analyticsData?.summary.fiberScore === "Optimal"
                        ? t("analytics.fiberOptimal")
                        : analyticsData?.summary.fiberScore === "Needs Improvement"
                        ? t("analytics.fiberNeedsImprovement")
                        : analyticsData?.summary.fiberScore || t("analytics.adherence.no_data")}
                    </AppText>
                    <AppText
                      weight="regular"
                      className="text-[11px] mt-0.5"
                      style={{ color: colors.blockAmberSub }}
                    >
                      {t("analytics.fiberStandard")}
                    </AppText>
                  </ColorBlock>

                  <ColorBlock tone="mint" className="flex-1">
                    <View className="flex-row items-center justify-between mb-1.5">
                      <AppText
                        weight="semibold"
                        className="text-[11px] uppercase tracking-wider"
                        style={{ color: colors.blockMintSub }}
                      >
                        {t("analytics.loggedDaysTitle")}
                      </AppText>
                      <LineIcon name="calendar" size={15} color={colors.blockMintFg} />
                    </View>
                    <AppText
                      weight="semibold"
                      className="text-2xl"
                      style={{
                        color: colors.blockMintFg,
                        fontVariant: ["tabular-nums"],
                        letterSpacing: -0.6,
                      }}
                    >
                      {analyticsData?.consistency.loggedDaysCount} / {analyticsData?.consistency.totalDaysInRange}
                    </AppText>
                    <AppText
                      weight="regular"
                      className="text-[11px] mt-0.5"
                      style={{ color: colors.blockMintSub, fontVariant: ["tabular-nums"] }}
                    >
                      {t("analytics.dataCoveragePct", { pct: analyticsData?.consistency.dataCoveragePercentage ?? 0 })}
                    </AppText>
                  </ColorBlock>
                </View>
              </Surface>
            </FadeInView>

            {/* 2. Vialo-styled Calorie Trend Bar Chart */}
            <FadeInView index={1}>
              <Surface>
                <CardHead
                  title={t("analytics.trendTitle")}
                  subtitle={t("analytics.trendSubtitle")}
                  right={
                    <View className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-warn-soft border border-warn/30">
                      <View className="w-2.5 h-0.5 bg-warn" />
                      <AppText
                        weight="semibold"
                        className="text-[11px] text-warn"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {t("analytics.targetLineBadge", { target: formatNumber(targetCalories, language) })}
                      </AppText>
                    </View>
                  }
                />

                {/* Accessible narrative for screen readers */}
                <View
                  accessibilityRole="summary"
                  accessibilityLabel={t("analytics.trendA11y", { range, narrative: analyticsData?.narrative || "" })}
                  style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
                >
                  <AppText weight="regular" className="text-xs text-transparent h-0">
                    {analyticsData?.narrative}
                  </AppText>
                </View>

                <View className="overflow-hidden">
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ minWidth: "100%", paddingTop: 18, paddingBottom: 4 }}
                >
                  <View className="flex-row items-end h-48 pb-7 pt-2 relative flex-1 justify-between"
                    style={{ gap: dailyTrends.length === 7 ? 6 : 10 }}
                  >
                    {/* Vialo .bars__grid dashed horizontal reference lines */}
                    {[0.25, 0.5, 0.75, 1].map((step) => (
                      <View
                        key={step}
                        style={{
                          bottom: 28 + step * 140,
                          left: 0,
                          right: 0,
                          borderBottomColor: colors.analytics.gridLine,
                        }}
                        className="absolute h-[1px] border-b border-dashed z-0"
                      />
                    ))}

                    {/* Target Calorie Line */}
                    <View
                      style={{
                        bottom: 28 + (targetCalories / maxCaloriesInTrend) * 140,
                        left: 0,
                        right: 0,
                        borderBottomColor: colors.macroCarbs,
                      }}
                      className="absolute h-[1px] border-b border-dashed z-0"
                    />

                    {dailyTrends.map((pt, barIdx) => {
                      const isSelected = selectedPoint?.date === pt.date;
                      const barHeightPct = pt.hasData
                        ? Math.max(8, Math.min(100, Math.round((pt.calories / maxCaloriesInTrend) * 100)))
                        : 6;

                      const barColor = !pt.hasData
                        ? colors.analytics.noData
                        : pt.adherenceStatus === "on_target"
                        ? colors.analytics.onTarget
                        : pt.adherenceStatus === "over_target"
                        ? colors.macroCarbs
                        : colors.macroFiber;

                      return (
                        <PressableScale
                          key={pt.date}
                          onPress={() => setSelectedPoint(pt)}
                          pressedScale={0.97}
                          accessibilityRole="button"
                          accessibilityLabel={buildAccessibleDayDescription(pt, language)}
                          className="items-center justify-end h-full flex-1 min-w-[30px] max-w-[46px] z-10"
                        >
                          {/* Selected Day Calorie Pill */}
                          {isSelected && pt.hasData && (
                            <View className="absolute -top-5 px-2 py-0.5 rounded-full bg-primary items-center justify-center z-20">
                              <AppText
                                weight="bold"
                                className="text-[10px] text-on-primary"
                                style={{ fontVariant: ["tabular-nums"] }}
                              >
                                {pt.calories}
                              </AppText>
                            </View>
                          )}

                          {/* Vialo .bars__track ghost column + .bars__fill */}
                          <View
                            className={`w-full h-full rounded-[10px] bg-card-2 overflow-hidden justify-end ${
                              isSelected ? "border-2 border-primary" : "border border-line"
                            }`}
                          >
                            <AnimatedTrendBar
                              targetHeightPct={barHeightPct}
                              color={barColor}
                              index={barIdx}
                            />
                          </View>

                          {/* Day Label */}
                          <View className="absolute -bottom-6 items-center">
                            <AppText
                              weight={isSelected ? "bold" : "medium"}
                              className={`text-[11px] ${
                                isSelected ? "text-primary-dark" : "text-muted"
                              }`}
                            >
                              {dailyTrends.length === 7
                                ? t(WEEKDAY_KEYS[new Date(pt.date).getUTCDay()])
                                : pt.date.slice(-2)}
                            </AppText>
                          </View>
                        </PressableScale>
                      );
                    })}
                  </View>
                </ScrollView>
                </View>

                {/* Legend */}
                <View className="w-full flex-row flex-wrap gap-x-4 gap-y-2 pt-4 mt-2 border-t border-line">
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0"
                      style={{ backgroundColor: colors.analytics.onTarget }}
                    />
                    <AppText weight="medium" className="text-xs text-muted">
                      {t("analytics.legendOnTarget")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0"
                      style={{ backgroundColor: colors.macroFiber }}
                    />
                    <AppText weight="medium" className="text-xs text-muted">
                      {t("analytics.legendUnderTarget")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0"
                      style={{ backgroundColor: colors.macroCarbs }}
                    />
                    <AppText weight="medium" className="text-xs text-muted">
                      {t("analytics.legendOverTarget")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0"
                      style={{ backgroundColor: colors.analytics.noData }}
                    />
                    <AppText weight="medium" className="text-xs text-muted">
                      {t("analytics.legendNoData")}
                    </AppText>
                  </View>
                </View>
              </Surface>
            </FadeInView>

            {/* 3. Selected Day Detailed Inspector */}
            {selectedPoint && (
              <FadeInView key={selectedPoint.date} duration={220} translateY={4}>
                <Surface>
                  <CardHead
                    title={formatShortDateRange(selectedPoint.date, selectedPoint.date, language)}
                    right={(() => {
                      const badgeLabel = t(ADHERENCE_KEYS[selectedPoint.adherenceStatus] ?? "analytics.adherence.no_data");
                      const tone =
                        selectedPoint.adherenceStatus === "on_target"
                          ? "ok"
                          : selectedPoint.adherenceStatus === "over_target"
                          ? "warn"
                          : selectedPoint.adherenceStatus === "no_data"
                          ? "neutral"
                          : "info";
                      return <StatusPill tone={tone} label={badgeLabel} />;
                    })()}
                  />

                  {selectedPoint.hasData ? (
                    <View className="gap-4">
                      {/* Day Macro Stats Strip: 2x2 rows on mobile */}
                      <View className="gap-2.5">
                        {[
                          [
                            { label: t("macro.calories"), value: `${selectedPoint.calories} kcal`, accent: true },
                            { label: t("macro.protein"), value: formatGrams(selectedPoint.proteinGrams) },
                          ],
                          [
                            { label: t("macro.carbsFull"), value: formatGrams(selectedPoint.carbsGrams) },
                            { label: t("macro.fat"), value: formatGrams(selectedPoint.fatGrams) },
                          ],
                        ].map((row, rowIdx) => (
                          <View key={rowIdx} className="flex-row gap-2.5">
                            {row.map((m) => (
                              <View
                                key={m.label}
                                className="flex-1 min-w-0 p-3 rounded-[14px] bg-card-2 border border-line"
                              >
                                <AppText weight="medium" className="text-[11px] text-muted">
                                  {m.label}
                                </AppText>
                                <AppText
                                  weight="semibold"
                                  className={`text-sm mt-0.5 ${
                                    m.accent ? "text-primary" : "text-ink"
                                  }`}
                                  style={{ fontVariant: ["tabular-nums"] }}
                                >
                                  {m.value}
                                </AppText>
                              </View>
                            ))}
                          </View>
                        ))}
                      </View>

                      {/* Meal entries logged for this day */}
                      <View>
                        <AppText weight="semibold" className="text-xs text-muted mb-1">
                          {t("analytics.dayMealsCount", { count: selectedPoint.meals.length })}
                        </AppText>
                        {selectedPoint.meals.map((meal, idx) => (
                          <ListRow
                            key={meal.id}
                            first={idx === 0}
                            last={idx === selectedPoint.meals.length - 1}
                            left={
                              <RowIcon tone="green">
                                <LineIcon name="utensils" size={15} color={colors.primary} />
                              </RowIcon>
                            }
                            title={meal.name}
                            subtitle={mealLabel(meal.type, language)}
                            right={
                              <View className="items-end">
                                <AppText
                                  weight="semibold"
                                  className="text-[13px] text-ink"
                                  style={{ fontVariant: ["tabular-nums"] }}
                                >
                                  {meal.calories} kcal
                                </AppText>
                                {meal.estimatedCostIdr ? (
                                  <AppText
                                    weight="regular"
                                    className="text-[11px] text-muted"
                                    style={{ fontVariant: ["tabular-nums"] }}
                                  >
                                    {formatIdr(meal.estimatedCostIdr)}
                                  </AppText>
                                ) : null}
                              </View>
                            }
                          />
                        ))}
                      </View>
                    </View>
                  ) : (
                    <View className="py-6 items-center justify-center bg-card-2 rounded-[16px] border border-line px-4">
                      <AppText weight="semibold" className="text-sm text-ink mb-1">
                        {t("analytics.dayNoLogsTitle")}
                      </AppText>
                      <AppText weight="regular" className="text-xs text-muted text-center max-w-xs leading-relaxed">
                        {t("analytics.dayNoLogsDesc")}
                      </AppText>
                    </View>
                  )}
                </Surface>
              </FadeInView>
            )}

            {/* 4. Macronutrient Energy Distribution */}
            <FadeInView index={2}>
              <Surface>
                <CardHead
                  title={t("analytics.macroEnergyTitle")}
                  subtitle={t("analytics.macroEnergySubtitle")}
                  right={<StatusPill tone="ok" label={t("analytics.macroEnergyBadge")} />}
                />

                <MixBar
                  height={12}
                  segments={[
                    {
                      value: analyticsData?.macroDistribution.proteinPercentage || 25,
                      color: colors.macroProtein,
                      label: t("macro.protein"),
                    },
                    {
                      value: analyticsData?.macroDistribution.carbsPercentage || 50,
                      color: colors.macroCarbs,
                      label: t("macro.carbs"),
                    },
                    {
                      value: analyticsData?.macroDistribution.fatPercentage || 25,
                      color: colors.macroFat,
                      label: t("macro.fat"),
                    },
                  ]}
                />

                <View className="flex-col sm:flex-row gap-3 mt-4">
                  {[
                    {
                      label: t("macro.protein"),
                      pct: analyticsData?.macroDistribution.proteinPercentage || 0,
                      actual: formatGrams(analyticsData?.macroDistribution.grams.protein || 0),
                      target: formatGrams(analyticsData?.macroDistribution.targetGrams.protein || 0),
                      dotColor: colors.macroProtein,
                    },
                    {
                      label: t("macro.carbsFull"),
                      pct: analyticsData?.macroDistribution.carbsPercentage || 0,
                      actual: formatGrams(analyticsData?.macroDistribution.grams.carbs || 0),
                      target: formatGrams(analyticsData?.macroDistribution.targetGrams.carbs || 0),
                      dotColor: colors.macroCarbs,
                    },
                    {
                      label: t("macro.fatHealthy"),
                      pct: analyticsData?.macroDistribution.fatPercentage || 0,
                      actual: formatGrams(analyticsData?.macroDistribution.grams.fat || 0),
                      target: formatGrams(analyticsData?.macroDistribution.targetGrams.fat || 0),
                      dotColor: colors.macroFat,
                    },
                  ].map((m) => (
                    <View
                      key={m.label}
                      className="flex-1 p-3.5 rounded-[16px] bg-card-2 border border-line"
                    >
                      <View className="flex-row items-center justify-between mb-1.5">
                        <View className="flex-row items-center gap-1.5">
                          <View
                            style={{ backgroundColor: m.dotColor }}
                            className="w-2.5 h-2.5 rounded-[3px]"
                          />
                          <AppText weight="semibold" className="text-xs text-ink">
                            {m.label}
                          </AppText>
                        </View>
                        <AppText
                          weight="bold"
                          className="text-xs text-muted"
                          style={{ fontVariant: ["tabular-nums"] }}
                        >
                          {m.pct}%
                        </AppText>
                      </View>
                      <AppText
                        weight="semibold"
                        className="text-lg text-ink"
                        style={{ fontVariant: ["tabular-nums"], letterSpacing: -0.4 }}
                      >
                        {m.actual}
                      </AppText>
                      <AppText
                        weight="regular"
                        className="text-[11px] text-muted mt-0.5"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {t("analytics.dailyTargetItem", { target: m.target })}
                      </AppText>
                    </View>
                  ))}
                </View>
              </Surface>
            </FadeInView>

            {/* 5 & 6. Two-column grid: Consistency & Spending */}
            <FadeInView index={3}>
              <View className="flex-col lg:flex-row gap-4">
                {/* Logging Consistency & Meal Timing */}
                <Surface className="flex-1">
                  <CardHead
                    title={t("analytics.consistencyTitle")}
                    subtitle={t("analytics.consistencySubtitle")}
                  />

                  <View className="flex-row gap-3 mb-4">
                    <PressableScale
                      onPress={() => router.push("/(app)/streak")}
                      pressedScale={0.97}
                      className="flex-1 p-3.5 rounded-[16px] bg-card-2 border border-line"
                      accessibilityRole="button"
                      accessibilityLabel={`${t("analytics.activeStreak")}: ${t("common.daysCount", { count: analyticsData?.consistency.currentStreakDays ?? 0 })}. ${t("streak.home.viewFullStreak")}`}
                    >
                      <AppText weight="medium" className="text-[11px] text-muted">
                        {t("analytics.activeStreak")}
                      </AppText>
                      <AppText
                        weight="semibold"
                        className="text-xl text-primary mt-0.5"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {t("common.daysCount", { count: analyticsData?.consistency.currentStreakDays ?? 0 })}
                      </AppText>
                      <AppText weight="regular" className="text-[11px] text-muted mt-0.5">
                        {t("analytics.consecutiveLogs")}
                      </AppText>
                    </PressableScale>

                    <View className="flex-1 p-3.5 rounded-[16px] bg-card-2 border border-line">
                      <AppText weight="medium" className="text-[11px] text-muted">
                        {t("analytics.avgSessions")}
                      </AppText>
                      <AppText
                        weight="semibold"
                        className="text-xl text-ink mt-0.5"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {t("analytics.sessionsPerDay", { count: analyticsData?.consistency.averageMealsPerLoggedDay ?? 0 })}
                      </AppText>
                      <AppText
                        weight="regular"
                        className="text-[11px] text-muted mt-0.5"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {t("analytics.totalPortions", { count: analyticsData?.consistency.totalMealsLogged ?? 0 })}
                      </AppText>
                    </View>
                  </View>

                  <View className="gap-2.5">
                    {[
                      {
                        label: t("meal.breakfast"),
                        pct: analyticsData?.consistency.mealTimingDistribution.breakfastPercentage || 0,
                        color: colors.macroCarbs,
                      },
                      {
                        label: t("meal.lunch"),
                        pct: analyticsData?.consistency.mealTimingDistribution.lunchPercentage || 0,
                        color: colors.macroProtein,
                      },
                      {
                        label: t("meal.dinner"),
                        pct: analyticsData?.consistency.mealTimingDistribution.dinnerPercentage || 0,
                        color: colors.macroFiber,
                      },
                      {
                        label: t("meal.snack"),
                        pct: analyticsData?.consistency.mealTimingDistribution.snacksPercentage || 0,
                        color: colors.macroFat,
                      },
                    ].map((s) => (
                      <View key={s.label} className="flex-row items-center justify-between gap-3">
                        <AppText weight="medium" className="text-xs text-ink w-24">
                          {s.label}
                        </AppText>
                        <View className="flex-1 h-2 rounded-full bg-card-2 overflow-hidden border border-line">
                          <AnimatedTimingFill targetPct={s.pct} color={s.color} />
                        </View>
                        <AppText
                          weight="semibold"
                          className="text-xs text-muted w-10 text-right"
                          style={{ fontVariant: ["tabular-nums"] }}
                        >
                          {s.pct}%
                        </AppText>
                      </View>
                    ))}
                  </View>
                </Surface>

                {/* Estimated Grocery & Food Spending */}
                <Surface className="flex-1">
                  <CardHead
                    title={t("analytics.spendingTitle")}
                    info={t("analytics.spendingInfo")}
                    right={
                      <StatusPill
                        tone="ok"
                        label={t("analytics.spendingCoverageBadge", { pct: analyticsData?.spending.pricingCoveragePct ?? 0 })}
                      />
                    }
                  />

                  <ListRow
                    first
                    left={
                      <RowIcon tone="green">
                        <LineIcon name="wallet" size={16} color={colors.primary} />
                      </RowIcon>
                    }
                    title={t("analytics.spendingTotalTitle")}
                    subtitle={t("analytics.spendingTotalSub", {
                      period:
                        range === "7d"
                          ? t("analytics.7dRange")
                          : range === "30d"
                          ? t("analytics.30dRange")
                          : analyticsData?.startDate && analyticsData?.endDate
                          ? formatShortDateRange(analyticsData.startDate, analyticsData.endDate, language)
                          : t("analytics.customRangeLabel"),
                    })}
                    right={
                      <AppText
                        weight="semibold"
                        className="text-sm text-primary"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {formatIdr(analyticsData?.spending.totalEstimatedCostIdr || 0)}
                      </AppText>
                    }
                  />
                  <ListRow
                    left={
                      <RowIcon tone="amber">
                        <LineIcon name="calendar" size={16} color={colors.warn} />
                      </RowIcon>
                    }
                    title={t("analytics.spendingDailyTitle")}
                    right={
                      <AppText
                        weight="semibold"
                        className="text-sm text-ink"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {formatIdr(analyticsData?.spending.averageDailyCostIdr || 0)}
                      </AppText>
                    }
                  />
                  <ListRow
                    last
                    left={
                      <RowIcon tone="soft">
                        <LineIcon name="utensils" size={16} color={colors.ink} />
                      </RowIcon>
                    }
                    title={t("analytics.spendingPerMealTitle")}
                    right={
                      <AppText
                        weight="semibold"
                        className="text-sm text-ink"
                        style={{ fontVariant: ["tabular-nums"] }}
                      >
                        {formatIdr(analyticsData?.spending.averageCostPerMealIdr || 0)}
                      </AppText>
                    }
                  />
                </Surface>
              </View>
            </FadeInView>

            {/* 7. Clinical Narrative & Recommendations */}
            <Surface>
              <CardHead
                title={t("analytics.summaryGuideTitle")}
              />
              <AppText weight="regular" className="text-[13px] text-ink-2 leading-relaxed mb-3">
                {analyticsData?.narrative}
              </AppText>

              <View className="pt-2 border-t border-line">
                {analyticsData?.insights.map((insight, idx) => (
                  <ListRow
                    key={idx}
                    first={idx === 0}
                    last={idx === (analyticsData?.insights.length || 1) - 1}
                    left={
                      <RowIcon tone="green">
                        <LineIcon name="sparkle" size={15} color={colors.primary} />
                      </RowIcon>
                    }
                    title={insight}
                  />
                ))}
              </View>

              <View className="mt-3 pt-3 border-t border-line">
                <AppText weight="regular" className="text-[11px] text-muted text-center">
                  {t("analytics.disclaimer")}
                </AppText>
              </View>
            </Surface>
          </View>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}
