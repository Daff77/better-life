import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, ViewStyle } from "react-native";
import { MealCheck, MealPressable } from "@/components/ui/MealFeedback";
import { useStepCelebration } from "@/hooks/useStepCelebration";
import { useAppActive } from "@/hooks/useAppActive";
import { useRouter, useIsFocused } from "expo-router";
import {
  AppText,
  ProgressRing,
  AnimatedNumber,
  LineIcon,
  LineIconName,
} from "@/components/ui";
import { Mascot, useTunasMode, type MascotPose } from "@/components/ui/Mascot";
import { useTheme } from "@/components/ThemeProvider";
import {
  useActivityIdentity,
  useActivityStats,
  useAddWaterMutation,
  type WaterConfirmedPayload,
} from "@/hooks/useActivityQuery";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";
import { triggerLightHaptic } from "@/lib/haptics";
import {
  canCelebrateTunas,
  hasCelebratedGoal,
  hydrateTunasCelebrations,
  markGoalCelebrated,
  shouldCelebrateGoalTransition,
} from "@/lib/tunasState";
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
  mascotPose: MascotPose;
  mascotCelebrationKey?: string | null;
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
    mascotPose,
    mascotCelebrationKey,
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
    const showMascot = useTunasMode() !== "off";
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
          {showMascot ? (
            <Mascot
              key={mascotCelebrationKey ?? mascotPose}
              pose={mascotPose}
              size={isUltraCompact ? 26 : 30}
              motion={mascotCelebrationKey ? "celebrate" : undefined}
            />
          ) : (
            <View
              className="w-[26px] h-[26px] rounded-full items-center justify-center flex-shrink-0"
              style={badgeBgStyle}
            >
              <LineIcon name={icon} size={14} color={color} strokeWidth={1.85} />
            </View>
          )}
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
        mascotPose="metricEnergy"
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
        mascotPose="metricMeals"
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
  const crossing = useStepCelebration(steps, stepGoal, activity.isSuccess);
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
      mascotPose="metricSteps"
      mascotCelebrationKey={crossing}
      isUltraCompact={isUltraCompact}
      onPress={handlePress}
    />
  );
});

StepsMetricCard.displayName = "StepsMetricCard";

interface WaterMetricCardProps {
  isUltraCompact: boolean;
  onGoalCelebration: (info: { glasses: number; goal: number; date: string; account: string }) => void;
}

const WaterMetricCard = React.memo<WaterMetricCardProps>(
  ({ isUltraCompact, onGoalCelebration }) => {
    const { t } = useTranslation();
    const { colors, isDark } = useTheme();
    const tunasMode = useTunasMode();
    const reducedMotion = useLiveReducedMotion();
    const { account, date } = useActivityIdentity();
    const activity = useActivityStats(selectWaterSummary);
    const focused = useIsFocused();
    const foreground = useAppActive();
    const activeIdentityRef = useRef({ account, date });
    activeIdentityRef.current = { account, date };

    useEffect(() => {
      void hydrateTunasCelebrations();
    }, [account]);

    const handleWaterConfirmed = useCallback(
      ({ previousGlasses, nextStats, account: reqAccount, date: reqDate }: WaterConfirmedPayload) => {
        if (
          activeIdentityRef.current.account !== reqAccount ||
          activeIdentityRef.current.date !== reqDate
        ) {
          return;
        }
        if (!focused || !foreground) return;
        triggerLightHaptic({ tunasMode, reducedMotion });
        if (!canCelebrateTunas({ tunasMode, reducedMotion })) return;
        const goal = nextStats.waterGoal;
        if (goal <= 0 || nextStats.waterGlasses < goal) return;

        void (async () => {
          const already = await hasCelebratedGoal("water", reqDate, goal);
          if (
            activeIdentityRef.current.account !== reqAccount ||
            activeIdentityRef.current.date !== reqDate
          ) {
            return;
          }
          if (
            shouldCelebrateGoalTransition({
              previousValue: previousGlasses,
              nextValue: nextStats.waterGlasses,
              goal,
              alreadyCelebrated: already,
            })
          ) {
            if (!(await markGoalCelebrated("water", reqDate, goal))) return;
            onGoalCelebration({
              glasses: nextStats.waterGlasses,
              goal,
              date: reqDate,
              account: reqAccount,
            });
          }
        })();
      },
      [tunasMode, reducedMotion, onGoalCelebration, focused, foreground]
    );

    const addWaterMutation = useAddWaterMutation({
      onWaterConfirmed: handleWaterConfirmed,
    });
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
        unit={t(waterGlasses === 1 ? "home.metrics.waterSingle" : "home.metrics.waterUnit")}
        progress={waterPct}
        color={isDark ? colors.info : "#1e6f9f"}
        trackColor={isDark ? colors.infoSoft : "#dfeaf2"}
        icon="droplet"
        mascotPose="metricWater"
        isUltraCompact={isUltraCompact}
        hasAddAction={!atLimit}
        showConfirmation={confirmed && addWaterMutation.isSuccess}
        disabled={atLimit || isPending}
        actionLabel={t("home.metrics.waterAddA11y")}
        onPress={handlePress}
      />
    );
  }
);

WaterMetricCard.displayName = "WaterMetricCard";

const WaterStatusStrip = React.memo<{
  isUltraCompact: boolean;
  celebration: { glasses: number; goal: number; key: string } | null;
  onDismissCelebration: () => void;
}>(({ isUltraCompact, celebration, onDismissCelebration }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tunasMode = useTunasMode();
  const water = useActivityStats(selectWaterSummary);
  const [tipDismissed, setTipDismissed] = useState(false);

  const glasses = water.data?.waterGlasses ?? 0;
  const goal = water.data?.waterGoal ?? 8;

  if (tunasMode === "off") return null;

  if (celebration && tunasMode === "active") {
    return (
      <View
        accessibilityLiveRegion="polite"
        className="mt-2.5 px-3 py-2 rounded-[16px] bg-primary-light border border-selected-line flex-row items-center gap-2.5"
      >
        <Mascot
          key={celebration.key}
          pose="celebrate"
          size={40}
          motion="celebrate"
          bubbleText={t("home.waterGoalCelebration", {
            glasses: celebration.glasses,
            goal: celebration.goal,
          })}
          bubbleAlign="left"
        />
        <AppText weight="semibold" className="text-[12.5px] text-primary-text flex-1 min-w-0 leading-4">
          {t("home.waterGoalCelebration", {
            glasses: celebration.glasses,
            goal: celebration.goal,
          })}
        </AppText>
        <MealPressable
          onPress={onDismissCelebration}
          className="w-11 h-11 rounded-full items-center justify-center flex-shrink-0"
          accessibilityRole="button"
          accessibilityLabel={t("tunas.dismissBubbleA11y")}
        >
          <LineIcon name="close" size={16} color={colors.primaryText} />
        </MealPressable>
      </View>
    );
  }

  if (isUltraCompact || tipDismissed || water.isPending || water.isError || glasses >= goal) {
    return null;
  }

  return (
    <View className="mt-2.5 px-3 py-2 rounded-[16px] bg-card border border-line flex-row items-center gap-2.5">
      <Mascot
        pose="water"
        size={38}
        bubbleText={t("home.tunasWaterBubble", { glasses, goal })}
        bubbleAlign="left"
        touchFeedback
      />
      <View className="flex-1 min-w-0">
        <AppText weight="semibold" className="text-[12.5px] text-ink leading-4">
          {t("home.waterTipTitle")}
        </AppText>
        <AppText weight="medium" className="text-[12px] text-muted leading-4 mt-0.5" style={tnum}>
          {t("home.waterTipBody", { glasses, goal })}
        </AppText>
      </View>
      <MealPressable
        onPress={() => setTipDismissed(true)}
        className="w-11 h-11 rounded-full items-center justify-center flex-shrink-0"
        accessibilityRole="button"
        accessibilityLabel={t("tunas.dismissBubbleA11y")}
      >
        <LineIcon name="close" size={15} color={colors.muted} />
      </MealPressable>
    </View>
  );
});

WaterStatusStrip.displayName = "WaterStatusStrip";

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
    const { account, date } = useActivityIdentity();
    const tunasMode = useTunasMode();
    const [celebration, setCelebration] = useState<{
      glasses: number;
      goal: number;
      key: string;
    } | null>(null);

    // Clear any transient celebration on account/date change or mode switch.
    useEffect(() => {
      setCelebration(null);
    }, [account, date, tunasMode]);

    // Auto-dismiss transient water celebration banner after 6s.
    useEffect(() => {
      if (!celebration) return;
      const timer = setTimeout(() => setCelebration(null), 6000);
      return () => clearTimeout(timer);
    }, [celebration]);

    const handleWaterCelebration = useCallback(
      (info: { glasses: number; goal: number; date: string; account: string }) => {
        setCelebration({
          glasses: info.glasses,
          goal: info.goal,
          key: `${info.account}:${info.date}:${info.goal}:${Date.now()}`,
        });
      },
      []
    );

    const dismissCelebration = useCallback(() => setCelebration(null), []);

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
    const waterCard = (
      <WaterMetricCard
        isUltraCompact={isUltraCompact}
        onGoalCelebration={handleWaterCelebration}
      />
    );

    const statusStrip = (
      <WaterStatusStrip
        isUltraCompact={isUltraCompact}
        celebration={celebration}
        onDismissCelebration={dismissCelebration}
      />
    );

    if (isWide) {
      return (
        <View>
          <View className="flex-row gap-3">
            {caloriesCard}
            {mealsCard}
            {stepsCard}
            {waterCard}
          </View>
          {statusStrip}
        </View>
      );
    }

    return (
      <View>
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
        {statusStrip}
      </View>
    );
  }
);

ActivityMetricsGrid.displayName = "ActivityMetricsGrid";
