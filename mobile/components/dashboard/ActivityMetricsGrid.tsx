import React, { useCallback, useMemo } from "react";
import { View, ViewStyle } from "react-native";
import { MealCheck, MealPressable } from "@/components/ui/MealFeedback";
import { useRouter } from "expo-router";
import {
  AppText,
  ProgressRing,
  AnimatedNumber,
  LineIcon,
  LineIconName,
} from "@/components/ui";
import { useTheme } from "@/components/ThemeProvider";
import { useActivityStats, useAddWaterMutation } from "@/hooks/useActivityQuery";
import { ActivityStats } from "@/lib/schemas";
import { MAX_WATER_GLASSES } from "@/lib/activityDomain";
import { useStepTrackerStore } from "@/stores/useStepTrackerStore";
import { formatNumber, useTranslation } from "@/lib/i18n";

const tnum = { fontVariant: ["tabular-nums" as const] };
const NUMBER_STYLE_COMPACT = [tnum, { letterSpacing: -0.6, lineHeight: 22 }];
const NUMBER_STYLE_REGULAR = [tnum, { letterSpacing: -0.6, lineHeight: 25 }];

interface StepsSummarySlice {
  steps: number;
  stepGoal: number;
}

interface WaterSummarySlice {
  waterGlasses: number;
  waterGoal: number;
}

const selectStepsSummary = (stats: ActivityStats): StepsSummarySlice => ({
  steps: stats.steps,
  stepGoal: stats.stepGoal,
});

const selectWaterSummary = (stats: ActivityStats): WaterSummarySlice => ({
  waterGlasses: stats.waterGlasses,
  waterGoal: stats.waterGoal,
});

interface CircularMetricCardProps {
  title: string;
  caption: string;
  numericValue: number;
  unit: string;
  progress: number;
  color: string;
  trackColor: string;
  icon: LineIconName;
  isUltraCompact: boolean;
  hasAddAction?: boolean;
  showConfirmation?: boolean;
  disabled?: boolean;
  actionLabel?: string;
  onPress: () => void;
}

const CircularMetricCard = React.memo<CircularMetricCardProps>(
  ({
    title,
    caption,
    numericValue,
    unit,
    progress,
    color,
    trackColor,
    icon,
    isUltraCompact,
    hasAddAction,
    showConfirmation,
    disabled,
    actionLabel,
    onPress,
  }) => {
    const { language } = useTranslation();
    const { colors } = useTheme();
    const fmt = useCallback((n: number) => formatNumber(n, language), [language]);
    const cardShadowStyle = useMemo<ViewStyle>(
      () => ({ boxShadow: colors.surfaceShadow } as ViewStyle),
      [colors.surfaceShadow]
    );
    const badgeBgStyle = useMemo(() => ({ backgroundColor: trackColor }), [trackColor]);
    const addBadgeBgStyle = useMemo(() => ({ backgroundColor: color }), [color]);
    const percentStyle = useMemo(() => [tnum, { color }], [color]);

    return (
      <MealPressable
        onPress={onPress}
        disabled={disabled}
        pressedScale={0.98}
        className={`flex-1 min-w-0 bg-card border border-line rounded-[20px] ${
          isUltraCompact ? "p-3" : "p-3.5"
        }`}
        style={cardShadowStyle}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${numericValue}${unit ? ` ${unit}` : ""}, ${caption}${
          hasAddAction ? `, ${actionLabel}` : ""
        }`}
      >
        <View className="flex-row items-center gap-2">
          <View
            className="w-[26px] h-[26px] rounded-full items-center justify-center flex-shrink-0"
            style={badgeBgStyle}
          >
            <LineIcon name={icon} size={14} color={color} strokeWidth={1.85} />
          </View>
          <AppText weight="semibold" className="text-[12.5px] text-muted flex-1">
            {title}
          </AppText>
          {hasAddAction && (
            <View
              className="w-[24px] h-[24px] rounded-full items-center justify-center flex-shrink-0"
              style={addBadgeBgStyle}
              accessible={false}
              pointerEvents="none"
            >
              {showConfirmation ? (
                <MealCheck size={15} color={colors.onPrimary} strokeWidth={2.5} />
              ) : (
                <LineIcon name="plus" size={12} color={colors.onPrimary} strokeWidth={2.5} />
              )}
            </View>
          )}
        </View>

        <View className="flex-row items-end justify-between gap-1.5 mt-3">
          <View className="flex-1 min-w-0">
            <View className="flex-row flex-wrap items-baseline gap-x-1">
              <AnimatedNumber
                value={numericValue}
                formatter={fmt}
                animateOnMount
                weight="bold"
                className={
                  isUltraCompact ? "text-[18px] text-ink" : "text-[21px] sm:text-[23px] text-ink"
                }
                style={isUltraCompact ? NUMBER_STYLE_COMPACT : NUMBER_STYLE_REGULAR}
              />
              {Boolean(unit) && (
                <AppText weight="semibold" className="text-[11px] text-muted">
                  {unit}
                </AppText>
              )}
            </View>
            <AppText weight="medium" className="text-[12px] text-muted mt-0.5" style={tnum}>
              {caption}
            </AppText>
          </View>

          <View className="flex-shrink-0">
            <ProgressRing
              progress={progress}
              size={isUltraCompact ? 38 : 48}
              strokeWidth={isUltraCompact ? 4 : 5}
              color={color}
              backgroundColor={trackColor}
              showPercent={false}
              label=""
            >
              <AppText
                weight="bold"
                className={isUltraCompact ? "text-[10px]" : "text-[11px]"}
                style={percentStyle}
              >
                {progress}%
              </AppText>
            </ProgressRing>
          </View>
        </View>
      </MealPressable>
    );
  }
);

CircularMetricCard.displayName = "CircularMetricCard";

interface CaloriesMetricCardProps {
  isUltraCompact: boolean;
  isOver: boolean;
  targetCalories: number;
  remainingCalories: number;
  clampedCaloriePct: number;
}

const CaloriesMetricCard = React.memo<CaloriesMetricCardProps>(
  ({ isUltraCompact, isOver, targetCalories, remainingCalories, clampedCaloriePct }) => {
    const router = useRouter();
    const { language, t } = useTranslation();
    const { colors, isDark } = useTheme();
    const handlePress = useCallback(() => {
      router.push("/(app)/analytics");
    }, [router]);

    return (
      <CircularMetricCard
        title={isOver ? t("home.metrics.kcalOver") : t("home.metrics.kcalLeft")}
        caption={t("home.metrics.kcalTarget", { target: formatNumber(targetCalories, language) })}
        numericValue={Math.abs(remainingCalories)}
        unit="kcal"
        progress={clampedCaloriePct}
        color={isDark ? (isOver ? colors.bad : "#F4836E") : isOver ? "#b91c1c" : "#e04f38"}
        trackColor={isDark ? (isOver ? colors.badSoft : "#3A211C") : isOver ? "#fde2e2" : "#fde8e3"}
        icon="flame"
        isUltraCompact={isUltraCompact}
        onPress={handlePress}
      />
    );
  }
);

CaloriesMetricCard.displayName = "CaloriesMetricCard";

interface MealsMetricCardProps {
  isUltraCompact: boolean;
  filledSlotsCount: number;
  entryCount: number;
  mealsPct: number;
}

const MealsMetricCard = React.memo<MealsMetricCardProps>(
  ({ isUltraCompact, filledSlotsCount, entryCount, mealsPct }) => {
    const router = useRouter();
    const { t } = useTranslation();
    const { colors, isDark } = useTheme();
    const handlePress = useCallback(() => {
      router.push("/(app)/(tabs)/meals");
    }, [router]);

    return (
      <CircularMetricCard
        title={t("home.metrics.mealsLogged")}
        caption={t("home.metrics.mealsSlots", { filled: filledSlotsCount })}
        numericValue={entryCount}
        unit={t("home.metrics.mealsUnit")}
        progress={mealsPct}
        color={isDark ? colors.warn : "#d98218"}
        trackColor={isDark ? colors.warnSoft : "#f7ecd8"}
        icon="utensils"
        isUltraCompact={isUltraCompact}
        onPress={handlePress}
      />
    );
  }
);

MealsMetricCard.displayName = "MealsMetricCard";

const StepsMetricCard = React.memo<{ isUltraCompact: boolean }>(({ isUltraCompact }) => {
  const router = useRouter();
  const { language, t } = useTranslation();
  const { colors, isDark } = useTheme();
  const activity = useActivityStats(selectStepsSummary);
  const trackingStatus = useStepTrackerStore((s) => s.status);

  const steps = activity.data?.steps ?? 0;
  const stepGoal = activity.data?.stepGoal ?? 6000;
  const stepsPct = Math.min(100, Math.round((steps / Math.max(1, stepGoal)) * 100));
  const goalFormatted = formatNumber(stepGoal, language);
  const caption = activity.isError
    ? t("home.metrics.loadError")
    : trackingStatus === "tracking" || trackingStatus === "history-only"
    ? t("home.metrics.stepsAuto", { goal: goalFormatted })
    : t("home.metrics.stepsTarget", { goal: goalFormatted });

  const handlePress = useCallback(() => {
    router.push("/(app)/steps");
  }, [router]);

  return (
    <CircularMetricCard
      title={t("home.metrics.stepsTitle")}
      caption={caption}
      numericValue={steps}
      unit=""
      progress={stepsPct}
      color={isDark ? colors.primary : "#0e7a52"}
      trackColor={isDark ? colors.selected : "#dfece5"}
      icon="steps"
      isUltraCompact={isUltraCompact}
      onPress={handlePress}
    />
  );
});

StepsMetricCard.displayName = "StepsMetricCard";

const WaterMetricCard = React.memo<{ isUltraCompact: boolean }>(({ isUltraCompact }) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const activity = useActivityStats(selectWaterSummary);
  const addWaterMutation = useAddWaterMutation();
  const [confirmed, setConfirmed] = React.useState(false);
  React.useEffect(() => {
    if (!addWaterMutation.isSuccess) return;
    setConfirmed(true);
    const timer = setTimeout(() => setConfirmed(false), 720);
    return () => clearTimeout(timer);
  }, [addWaterMutation.isSuccess, addWaterMutation.submittedAt]);

  const waterGlasses = activity.data?.waterGlasses ?? 0;
  const waterGoal = activity.data?.waterGoal ?? 8;
  const waterPct = Math.min(100, Math.round((waterGlasses / Math.max(1, waterGoal)) * 100));

  const isPending = addWaterMutation.isPending;
  const atLimit = waterGlasses >= MAX_WATER_GLASSES;
  const mutateWater = addWaterMutation.mutate;
  const handlePress = useCallback(() => {
    if (!isPending) {
      mutateWater(1);
    }
  }, [isPending, mutateWater]);

  return (
    <CircularMetricCard
      title={t("home.metrics.waterTitle")}
      caption={
        atLimit
          ? t("home.metrics.waterLimit")
          : addWaterMutation.isError
          ? t("home.metrics.waterSaveError")
          : t("home.metrics.waterTarget", { goal: waterGoal })
      }
      numericValue={waterGlasses}
      unit={t("home.metrics.waterUnit")}
      progress={waterPct}
      color={isDark ? colors.info : "#1e6f9f"}
      trackColor={isDark ? colors.infoSoft : "#dfeaf2"}
      icon="droplet"
      isUltraCompact={isUltraCompact}
      hasAddAction={!atLimit}
      showConfirmation={confirmed && addWaterMutation.isSuccess}
      disabled={atLimit || isPending}
      actionLabel={t("home.metrics.waterAddA11y")}
      onPress={handlePress}
    />
  );
});

WaterMetricCard.displayName = "WaterMetricCard";

export interface ActivityMetricsGridProps {
  isWide: boolean;
  isUltraCompact: boolean;
  isOver: boolean;
  targetCalories: number;
  remainingCalories: number;
  clampedCaloriePct: number;
  filledSlotsCount: number;
  entryCount: number;
  mealsPct: number;
}

export const ActivityMetricsGrid = React.memo<ActivityMetricsGridProps>(
  ({
    isWide,
    isUltraCompact,
    isOver,
    targetCalories,
    remainingCalories,
    clampedCaloriePct,
    filledSlotsCount,
    entryCount,
    mealsPct,
  }) => {
    const caloriesCard = (
      <CaloriesMetricCard
        isUltraCompact={isUltraCompact}
        isOver={isOver}
        targetCalories={targetCalories}
        remainingCalories={remainingCalories}
        clampedCaloriePct={clampedCaloriePct}
      />
    );
    const mealsCard = (
      <MealsMetricCard
        isUltraCompact={isUltraCompact}
        filledSlotsCount={filledSlotsCount}
        entryCount={entryCount}
        mealsPct={mealsPct}
      />
    );
    const stepsCard = <StepsMetricCard isUltraCompact={isUltraCompact} />;
    const waterCard = <WaterMetricCard isUltraCompact={isUltraCompact} />;

    if (isWide) {
      return (
        <View className="flex-row gap-3">
          {caloriesCard}
          {mealsCard}
          {stepsCard}
          {waterCard}
        </View>
      );
    }

    return (
      <View className="gap-2.5">
        <View className="flex-row gap-2.5">
          {caloriesCard}
          {mealsCard}
        </View>
        <View className="flex-row gap-2.5">
          {stepsCard}
          {waterCard}
        </View>
      </View>
    );
  }
);

ActivityMetricsGrid.displayName = "ActivityMetricsGrid";
