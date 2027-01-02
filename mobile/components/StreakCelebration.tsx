import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  useDerivedValue,
  useAnimatedReaction,
  interpolate,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StreakFlame, StreakEmber } from "./StreakFlame";
import { StreakTunas } from "./StreakTunas";
import { useTheme } from "@/components/ThemeProvider";
import { AppText, LineIcon, ModalSheet, PressableScale } from "@/components/ui";
import { Mascot, type MascotPose, useTunasMode } from "@/components/ui/Mascot";
import { MotionCurves } from "@/constants/AnimationTokens";
import { Shadows } from "@/constants/DesignTokens";
import { useActivityIdentity } from "@/hooks/useActivityIdentity";
import { useAppActive } from "@/hooks/useAppActive";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";
import { useStreakEffects } from "@/hooks/useStreakQuery";
import { accountRevision } from "@/lib/accountScope";
import { streakApi } from "@/lib/api/streakApi";
import { triggerLightHaptic } from "@/lib/haptics";
import { formatNumber, useTranslation } from "@/lib/i18n";
import { playStreakSound } from "@/lib/streakSound";
import {
  evaluateStreakCelebration,
  hydrateStreakPopupSeen,
  markStreakPopupSeen,
  type StreakCelebrationKind,
  type StreakCelebrationPayload,
} from "@/lib/streakCelebration";
import {
  buildCelebrationWeekDays,
  getCelebrationMode,
  getCelebrationTimeline,
  getEmberFlight,
  getRollStartCount,
  isRealStreakGain,
  shouldTriggerStreakSoundAndHaptic,
  type CelebrationWeekDay,
  type StreakCelebrationMode,
} from "@/lib/streakCelebrationChoreography";
import { canCelebrateTunas } from "@/lib/tunasState";

const tnum = { fontVariant: ["tabular-nums" as const] };
const outEase = Easing.bezierFn(...MotionCurves.out);
const inOutEase = Easing.bezierFn(...MotionCurves.inOut);

const WEEKDAY_KEYS = [
  "streak.weekday.mon",
  "streak.weekday.tue",
  "streak.weekday.wed",
  "streak.weekday.thu",
  "streak.weekday.fri",
  "streak.weekday.sat",
  "streak.weekday.sun",
] as const;

function stageProgress(ms: number, stage: { start: number; duration: number }) {
  "worklet";
  return Math.min(1, Math.max(0, (ms - stage.start) / stage.duration));
}
interface RollingStreakCountProps {
  previousCount: number;
  targetCount: number;
  shouldRoll: boolean;
  labelForCount: (count: number) => string;
  rollProgress: SharedValue<number>;
  countScale: SharedValue<number>;
  textClassName: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  color: string;
}

/**
 * Displays the streak count with a UI-thread vertical odometer roll strictly
 * when there is a confirmed real gain and motion is allowed. Screen readers
 * always receive the final settled count label without intermediate flicker.
 */
const RollingStreakCount = React.memo(function RollingStreakCount({
  previousCount,
  targetCount,
  shouldRoll,
  labelForCount,
  rollProgress,
  countScale,
  textClassName,
  fontSize,
  lineHeight,
  letterSpacing,
  color,
}: RollingStreakCountProps) {
  const travel = Math.round(lineHeight * 0.95);

  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: countScale.value }],
  }));

  const prevStyle = useAnimatedStyle(() => {
    const p = rollProgress.value;
    return {
      opacity: 1 - Math.min(1, p * 1.45),
      transform: [{ translateY: -travel * p }],
    };
  });

  const nextStyle = useAnimatedStyle(() => {
    const p = rollProgress.value;
    return {
      opacity: Math.min(1, p * 1.2),
      transform: [{ translateY: travel * (1 - p) }],
    };
  });

  const finalLabel = labelForCount(targetCount);
  const font = { ...tnum, fontSize, lineHeight, letterSpacing, color };
  return (
    <Animated.View
      accessible
      accessibilityRole="text"
      accessibilityLabel={finalLabel}
      style={[{ width: "100%", alignItems: "center", overflow: "hidden" }, scaleStyle]}
    >
      {shouldRoll && (
        <Animated.View
          style={[StyleSheet.absoluteFill, prevStyle]}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <AppText
            weight="bold"
            numberOfLines={1}
            adjustsFontSizeToFit
            className={textClassName}
            style={font}
          >
            {labelForCount(previousCount)}
          </AppText>
        </Animated.View>
      )}
      <Animated.View
        style={[{ width: "100%" }, shouldRoll && nextStyle]}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <AppText
          weight="bold"
          numberOfLines={1}
          adjustsFontSizeToFit
          className={textClassName}
          style={font}
        >
          {finalLabel}
        </AppText>
      </Animated.View>
    </Animated.View>
  );
});

interface WeekDayTileProps {
  day: CelebrationWeekDay;
  calendarProgress: SharedValue<number>;
  calendarStart: number;
  calendarTotalDuration: number;
  itemDuration: number;
  animate: boolean;
  isCompact: boolean;
  weekdayLabel: string;
  statusLabel: string;
  todayTag: string;
  colors: ReturnType<typeof useTheme>["colors"];
}

const WeekDayTile = React.memo(function WeekDayTile({
  day,
  calendarProgress,
  calendarStart,
  calendarTotalDuration,
  itemDuration,
  animate,
  isCompact,
  weekdayLabel,
  statusLabel,
  todayTag,
  colors,
}: WeekDayTileProps) {
  const startFraction = Math.max(
    0,
    Math.min(1, (day.revealDelayMs - calendarStart) / Math.max(1, calendarTotalDuration))
  );
  const endFraction = Math.max(
    startFraction + 0.05,
    Math.min(
      1,
      (day.revealDelayMs - calendarStart + itemDuration) /
        Math.max(1, calendarTotalDuration)
    )
  );

  const active = day.kind === "active";
  const frozen = day.kind === "frozen";
  const pending = day.kind === "pending";
  const color = frozen ? colors.info : pending ? colors.warn : colors.muted;
  const checkAnimatedStyle = useAnimatedStyle(() => {
    const t = animate
      ? Math.max(
          0,
          Math.min(
            1,
            (calendarProgress.value - startFraction) / (endFraction - startFraction)
          )
        )
      : 1;
    return {
      opacity: Math.min(1, t * 3),
      transform: [
        { translateY: (1 - t) * 8 },
        { scale: interpolate(t, [0, 0.65, 1], [0.85, day.isToday ? 1.16 : 1.04, 1]) },
      ],
    };
  });
  return (
    <View
      accessible
      accessibilityLabel={
        (day.isToday ? todayTag + ", " : "") +
        weekdayLabel +
        " " +
        day.dayNumber +
        ", " +
        statusLabel
      }
      style={{ flex: 1, alignItems: "center", gap: 7 }}
    >
      <AppText
        weight={day.isToday ? "bold" : "medium"}
        numberOfLines={1}
        maxFontSizeMultiplier={1.1}
        style={{
          fontSize: isCompact ? 11 : 12,
          color: day.isToday ? colors.ink : colors.muted,
        }}
      >
        {weekdayLabel}
      </AppText>
      <Animated.View
        style={[
          {
            width: isCompact ? 26 : 30,
            height: isCompact ? 26 : 30,
            borderRadius: 16,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: active
              ? day.isToday
                ? colors.primary
                : colors.selected
              : frozen
                ? colors.infoSoft
                : pending
                  ? colors.warnSoft
                  : colors.card2,
          },
          checkAnimatedStyle,
        ]}
      >
        {active || frozen || pending ? (
          <LineIcon
            name={active ? "check" : frozen ? "shield" : "clock"}
            size={16}
            color={active ? (day.isToday ? colors.onPrimary : colors.primaryText) : color}
            strokeWidth={2.4}
          />
        ) : (
          <AppText maxFontSizeMultiplier={1.12} style={{ fontSize: 12, color }}>
            {day.dayNumber}
          </AppText>
        )}
      </Animated.View>
    </View>
  );
});

/**
 * Global signed-in streak celebration overlay mounted once in `(app)/_layout.tsx`.
 * - Daily (`kind === "daily"`): 1.5s compact card dialog.
 * - Milestone (`kind === "milestone" | "daily_milestone"`): 3.2s fullscreen celebration.
 * - Staged sequence: dim + neutral blur -> igniting flame -> rolling count (only on
 *   real confirmed gain) -> burst -> Tunas character act -> real 7-day calendar stagger
 *   checks -> concise motivation + Continue / View streak.
 * - Always provides accessible Skip (while animating) and Close controls; respects live
 *   Reduce Motion, `tunasMode` (`active`, `quiet`, `off`), foreground/background, Light/Dark
 *   theme tokens, ID/EN localization, and all existing server/account/day guards.
 */
export const StreakCelebration: React.FC = React.memo(() => {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { t, language } = useTranslation();
  const { width, height, fontScale } = useWindowDimensions();

  const { account, date: todayDate } = useActivityIdentity();
  const tunasMode = useTunasMode();
  const reducedMotion = useLiveReducedMotion();
  const appActive = useAppActive();
  const { data: summary } = useStreakEffects();

  const [payload, setPayload] = useState<StreakCelebrationPayload | null>(null);
  const [laidOutKey, setLaidOutKey] = useState<string>();
  const [settledKey, setSettledKey] = useState<string>();

  const currentScopeRef = useRef("");
  const payloadSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const playedEffectIdsRef = useRef<Set<string>>(new Set());
  const completedKeysRef = useRef<Set<string>>(new Set());

  const canAnimate = appActive && canCelebrateTunas({ tunasMode, reducedMotion });
  const elapsed = useSharedValue(0);
  const target = useSharedValue({ x: 0, y: 0 });
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Track active account + local day scope and clear stale state immediately on switch/midnight.
  useEffect(() => {
    const rev = accountRevision();
    const scopeId = `${rev}:${account.trim().toLowerCase()}:${todayDate}`;
    const changed = currentScopeRef.current !== "" && currentScopeRef.current !== scopeId;
    currentScopeRef.current = scopeId;

    if (changed) {
      playedEffectIdsRef.current.clear();
      completedKeysRef.current.clear();
      setLaidOutKey(undefined);
      setSettledKey(undefined);
    }

    setPayload((prev) => {
      if (!prev) return null;
      if (prev.account !== account || prev.date !== todayDate) return null;
      return prev;
    });

    if (account && account !== "guest") {
      void hydrateStreakPopupSeen(account);
    }
  }, [account, todayDate]);

  // Evaluate confirmed server snapshots for daily pending -> active gain and/or milestones.
  useEffect(() => {
    if (!summary || !account || account === "guest") return;
    const rev = accountRevision();
    const scopeId = `${rev}:${account.trim().toLowerCase()}:${todayDate}`;
    currentScopeRef.current = scopeId;

    const decision = evaluateStreakCelebration({
      revision: rev,
      account,
      todayDate,
      appActive,
      summary,
    });
    if (!decision) return;

    const currentStreak = decision.currentStreak;
    const previousStreak = decision.previousStreak;
    const hasRealGain = decision.hasRealGain;
    const milestone = decision.highestMilestone;
    const ackDays = decision.ackMilestoneDays;

    const applyPopup = (includeDaily: boolean) => {
      if (
        !mountedRef.current ||
        rev !== accountRevision() ||
        currentScopeRef.current !== scopeId
      ) {
        return;
      }

      if (!includeDaily && !milestone) return;

      if (ackDays.length > 0) {
        void streakApi.acknowledgeMilestones(account, ackDays);
      }

      const nextId = `${scopeId}:${++payloadSeqRef.current}`;
      const nextKind: StreakCelebrationKind =
        includeDaily && milestone ? "daily_milestone" : milestone ? "milestone" : "daily";

      setPayload((prev) => {
        if (prev && prev.account === account && prev.date === todayDate) {
          const mergedMilestone = milestone ?? prev.milestone;
          const hadDaily = prev.kind === "daily" || prev.kind === "daily_milestone";
          const mergedKind: StreakCelebrationKind = mergedMilestone
            ? hadDaily || includeDaily
              ? "daily_milestone"
              : "milestone"
            : "daily";
          const mergedPrevStreak =
            prev.previousStreak !== null ? prev.previousStreak : previousStreak;
          const mergedCurrent = Math.max(prev.currentStreak, currentStreak);
          return {
            ...prev,
            kind: mergedKind,
            previousStreak: mergedPrevStreak,
            currentStreak: mergedCurrent,
            hasRealGain:
              prev.hasRealGain ||
              hasRealGain ||
              isRealStreakGain(mergedPrevStreak, mergedCurrent),
            milestone: mergedMilestone,
            ackMilestoneDays: Array.from(new Set([...prev.ackMilestoneDays, ...ackDays])),
          };
        }
        return {
          id: nextId,
          kind: nextKind,
          account,
          date: todayDate,
          previousStreak,
          currentStreak,
          hasRealGain,
          milestone,
          ackMilestoneDays: ackDays,
        };
      });
    };

    if (decision.shouldTriggerDaily) {
      void markStreakPopupSeen(account, todayDate, rev).then((claimed) => {
        applyPopup(claimed);
      });
    } else {
      applyPopup(false);
    }
  }, [summary, account, todayDate, appActive]);

  const mode: StreakCelebrationMode = payload
    ? getCelebrationMode(payload.kind)
    : "daily";
  const isMilestone = mode === "milestone";
  const timeline = useMemo(
    () => getCelebrationTimeline(payload?.kind ?? "daily"),
    [payload?.kind]
  );
  const stageKey = payload ? `${payload.id}:${mode}` : undefined;

  const displayStreakCount = useMemo(() => {
    if (!payload) return 0;
    return payload.kind === "milestone" && payload.milestone
      ? payload.milestone.days
      : payload.currentStreak;
  }, [payload]);

  // Strictly roll only on a real confirmed count gain where previousStreak < currentStreak.
  const canRollCount = Boolean(
    payload &&
    payload.hasRealGain &&
    isRealStreakGain(payload.previousStreak, payload.currentStreak) &&
    displayStreakCount === payload.currentStreak
  );
  const rollStartCount = useMemo(() => {
    if (!payload || !canRollCount) return displayStreakCount;
    return getRollStartCount(payload.previousStreak, payload.currentStreak);
  }, [payload, canRollCount, displayStreakCount]);

  const isSettled = Boolean(
    !canAnimate ||
    (stageKey && (settledKey === stageKey || completedKeysRef.current.has(stageKey)))
  );

  // Keep every moving part on one UI-thread clock. React only receives the
  // count landing and the end of the act, regardless of refresh rate.
  const snapSettled = useCallback(() => {
    cancelAnimation(elapsed);
    elapsed.value = timeline.totalDurationMs;
  }, [elapsed, timeline]);
  const liveStage = useRef<string | undefined>(undefined);
  const finish = useCallback((id: string) => {
    if (!mountedRef.current || liveStage.current !== id) return;
    completedKeysRef.current.add(id);
    setSettledKey(id);
  }, []);
  const id = payload?.id;
  const feedback = useCallback(
    (key: string) => {
      if (
        !id ||
        key !== liveStage.current ||
        !mountedRef.current ||
        completedKeysRef.current.has(key)
      )
        return;
      const effect = shouldTriggerStreakSoundAndHaptic({
        payloadId: id,
        playedIds: playedEffectIdsRef.current,
        canAnimate,
        hasRealGain: canRollCount,
      });
      if (!effect.shouldPlayHaptic && !effect.shouldPlaySound) return;
      playedEffectIdsRef.current.add(id);
      if (effect.shouldPlayHaptic) triggerLightHaptic({ tunasMode, reducedMotion });
      if (effect.shouldPlaySound) playStreakSound();
    },
    [id, canAnimate, canRollCount, tunasMode, reducedMotion]
  );

  useEffect(() => {
    if (!stageKey) {
      elapsed.value = 0;
      return;
    }
    if (!canAnimate || isSettled) {
      if (reducedMotion !== null) completedKeysRef.current.add(stageKey);
      snapSettled();
      return;
    }
    elapsed.value = 0;
    if (laidOutKey !== stageKey) return;
    liveStage.current = stageKey;
    elapsed.value = withTiming(
      timeline.totalDurationMs,
      {
        duration: timeline.totalDurationMs,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.Never,
      },
      (finished) => {
        if (finished) scheduleOnRN(finish, stageKey);
      }
    );
    return () => {
      liveStage.current = undefined;
      cancelAnimation(elapsed);
    };
  }, [
    elapsed,
    stageKey,
    laidOutKey,
    canAnimate,
    reducedMotion,
    isSettled,
    timeline,
    snapSettled,
    finish,
  ]);
  useAnimatedReaction(
    () => elapsed.value >= timeline.count.start + timeline.count.duration,
    (landed, wasLanded) => {
      if (stageKey && landed && !wasLanded && !isSettled)
        scheduleOnRN(feedback, stageKey);
    }
  );

  const entrance = useDerivedValue(() =>
    outEase(stageProgress(elapsed.value, timeline.dim))
  );
  const ignition = useDerivedValue(() => stageProgress(elapsed.value, timeline.flame));
  const rollProgress = useDerivedValue(() =>
    inOutEase(stageProgress(elapsed.value, timeline.count))
  );
  const burst = useDerivedValue(() => stageProgress(elapsed.value, timeline.burst));
  const countScale = useDerivedValue(() =>
    interpolate(burst.value, [0, 0.17, 0.5, 1], [1, 1.09, 0.99, 1])
  );
  const dance = useDerivedValue(() => stageProgress(elapsed.value, timeline.tunas));
  const calendarProgress = useDerivedValue(() =>
    stageProgress(elapsed.value, timeline.calendar)
  );
  const flightWindow = useMemo(() => getEmberFlight(timeline), [timeline]);
  const flight = useDerivedValue(() => stageProgress(elapsed.value, flightWindow));
  const ctaAnimatedStyle = useAnimatedStyle(() => {
    const p = canAnimate ? outEase(stageProgress(elapsed.value, timeline.cta)) : 1;
    return {
      opacity: p,
      pointerEvents: p < 0.1 ? ("none" as const) : ("auto" as const),
      transform: [{ translateY: 12 * (1 - p) }],
    };
  });
  const calendarStyle = useAnimatedStyle(() => {
    const p = canAnimate ? outEase(Math.min(1, calendarProgress.value * 2.5)) : 1;
    return { opacity: p, transform: [{ translateY: 14 * (1 - p) }] };
  });
  const numberStyle = useAnimatedStyle(() => {
    const p = canAnimate ? outEase(Math.min(1, ignition.value * 1.75)) : 1;
    return { opacity: p, transform: [{ translateY: 10 * (1 - p) }] };
  });
  const isCompact = width < 360 || height < 680 || fontScale > 1.15;
  const mascotSize = isMilestone ? (isCompact ? 148 : 192) : isCompact ? 106 : 132;

  const weekDays = useMemo(
    () =>
      buildCelebrationWeekDays({
        todayDate,
        dayStatuses: summary?.dayStatuses,
        earliestActiveDate: summary?.earliestActiveDate ?? null,
        timeline,
      }),
    [todayDate, summary?.dayStatuses, summary?.earliestActiveDate, timeline]
  );

  const handleSkip = useCallback(() => {
    if (!stageKey) return;
    completedKeysRef.current.add(stageKey);
    snapSettled();
    setSettledKey(stageKey);
  }, [stageKey, snapSettled]);

  const handleClose = useCallback(() => {
    setPayload(null);
  }, []);

  const handleViewStreak = useCallback(() => {
    setPayload(null);
    if (pathname !== "/streak" && pathname !== "/(app)/streak") {
      router.push("/(app)/streak");
    }
  }, [pathname, router]);

  const formatDaysLabel = useCallback(
    (count: number) => t("streak.popup.days", { count: formatNumber(count, language) }),
    [t, language]
  );

  if (!payload || !stageKey) {
    return null;
  }

  const pose: MascotPose = payload.milestone?.pose ?? "celebrate";
  const milestoneTitle = payload.milestone
    ? language === "en"
      ? payload.milestone.titleEn
      : payload.milestone.titleId
    : "";

  const titleText = milestoneTitle || t("streak.popup.title");
  const daysText = formatDaysLabel(displayStreakCount);
  const motivationText = isMilestone
    ? t("streak.popup.milestoneMotivation")
    : displayStreakCount === 1
      ? t("streak.popup.dailyMotivationDay1")
      : t("streak.popup.message");

  const continueLabel = t("streak.popup.continue");
  const viewLabel = t("streak.popup.view");
  const skipLabel = t("streak.popup.skip");
  const skipA11yLabel = t("streak.popup.skipA11y");
  const closeLabel = t("streak.popup.close");
  const weekTitle = t("streak.popup.weekTitle");
  const todayTag = t("streak.calendar.todayTag");

  const viewingStreak = pathname === "/streak" || pathname === "/(app)/streak";
  const showSkip = canAnimate && !isSettled;
  const showTunasComponent = tunasMode === "active" && canAnimate;

  const dialogShadow: ViewStyle = {
    ...Shadows.elevated,
    shadowColor: colors.shadowColor,
    boxShadow: colors.elevatedShadow,
  } as ViewStyle;

  const primaryShadow: ViewStyle = {
    boxShadow: `0px 4px 12px ${colors.primaryGlow}`,
  } as ViewStyle;

  const statusLabelForKind = (kind: CelebrationWeekDay["kind"]) => {
    switch (kind) {
      case "active":
        return t("streak.calendar.statusActive");
      case "frozen":
        return t("streak.calendar.statusFrozen");
      case "pending":
        return t("streak.calendar.statusPending");
      case "before":
        return t("streak.calendar.statusBefore");
      default:
        return t("streak.calendar.statusMissed");
    }
  };

  const countFontSize = isMilestone ? (isCompact ? 40 : 52) : isCompact ? 32 : 40;
  const countLineHeight = Math.ceil(countFontSize * 1.15);
  const todayActive = weekDays[6].kind === "active";
  const stageElement = (
    <View
      key={stageKey}
      onLayout={() => setLaidOutKey(stageKey)}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: mascotSize,
        height: mascotSize,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {canAnimate || tunasMode === "off" ? (
        <StreakFlame
          size={mascotSize}
          ignition={ignition}
          burst={burst}
          dance={dance}
          revealTunas={showTunasComponent}
          milestone={isMilestone}
        />
      ) : null}
      {showTunasComponent ? (
        <StreakTunas
          size={mascotSize}
          pose={pose}
          progress={dance}
          days={displayStreakCount}
        />
      ) : (
        tunasMode !== "off" && <Mascot pose={pose} size={mascotSize} globalOverlay />
      )}
    </View>
  );

  const weeklyCalendarElement = (
    <Animated.View
      style={[{ width: "100%", marginTop: isMilestone ? 24 : 16 }, calendarStyle]}
      onLayout={({ nativeEvent: { layout } }) => {
        target.value = {
          x: (layout.width * 3) / 7,
          y: layout.y + layout.height - (isCompact ? 13 : 15),
        };
      }}
    >
      <AppText weight="semibold" className="text-xs text-muted text-center mb-3">
        {weekTitle}
      </AppText>
      <View className="flex-row">
        {weekDays.map((day) => (
          <WeekDayTile
            key={day.dateKey}
            day={day}
            calendarProgress={calendarProgress}
            calendarStart={timeline.calendar.start}
            calendarTotalDuration={timeline.calendar.duration}
            itemDuration={timeline.calendar.itemDurationMs}
            animate={canAnimate && !isSettled}
            isCompact={isCompact}
            weekdayLabel={t(WEEKDAY_KEYS[day.isoWeekday])}
            statusLabel={statusLabelForKind(day.kind)}
            todayTag={todayTag}
            colors={colors}
          />
        ))}
      </View>
    </Animated.View>
  );
  const actionsElement = (
    <Animated.View style={[ctaAnimatedStyle, { width: "100%" }]}>
      <View
        className={
          isMilestone
            ? "mt-5 gap-2.5"
            : viewingStreak || isCompact
              ? "mt-4 gap-2"
              : "mt-4 flex-row gap-2.5"
        }
      >
        <PressableScale
          onPress={handleClose}
          pressedScale={0.97}
          pressedOpacity={0.92}
          accessibilityRole="button"
          accessibilityLabel={continueLabel}
          className={
            isMilestone || viewingStreak || isCompact
              ? "w-full min-h-[48px] px-4 py-3 rounded-full bg-primary items-center justify-center"
              : "flex-1 min-h-[48px] px-4 py-3 rounded-full bg-primary items-center justify-center"
          }
          style={primaryShadow}
        >
          <AppText
            weight="bold"
            numberOfLines={2}
            className="text-[14.5px] leading-5 text-on-primary text-center"
          >
            {continueLabel}
          </AppText>
        </PressableScale>

        {!viewingStreak && (
          <PressableScale
            onPress={handleViewStreak}
            pressedScale={0.97}
            pressedOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel={viewLabel}
            className={
              isMilestone || isCompact
                ? "w-full min-h-[48px] px-4 py-3 rounded-full bg-card border border-line-2 items-center justify-center"
                : "flex-1 min-h-[48px] px-4 py-3 rounded-full bg-card-2 border border-line-2 items-center justify-center"
            }
          >
            <AppText
              weight="bold"
              numberOfLines={2}
              className="text-[14.5px] leading-5 text-ink text-center"
            >
              {viewLabel}
            </AppText>
          </PressableScale>
        )}
      </View>
    </Animated.View>
  );

  const topControls = (
    <View
      style={
        isMilestone
          ? {
              flexDirection: "row",
              alignItems: "center",
              justifyContent: showSkip ? "space-between" : "flex-end",
              paddingHorizontal: isCompact ? 14 : 20,
              paddingTop: Math.max(insets.top, 12),
              paddingBottom: 6,
              zIndex: 10,
            }
          : {
              flexDirection: "row",
              alignItems: "center",
              justifyContent: showSkip ? "space-between" : "flex-end",
              paddingHorizontal: 10,
              paddingTop: 10,
              paddingBottom: 2,
              zIndex: 10,
            }
      }
      pointerEvents="box-none"
    >
      {showSkip && (
        <PressableScale
          onPress={handleSkip}
          pressedScale={0.94}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={skipA11yLabel}
          className="min-h-[44px] min-w-[44px] px-3.5 rounded-full bg-card-2 border border-line items-center justify-center"
        >
          <AppText weight="semibold" className="text-[13px] text-ink-2">
            {skipLabel}
          </AppText>
        </PressableScale>
      )}

      <PressableScale
        onPress={handleClose}
        pressedScale={0.92}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        className="w-11 h-11 rounded-full bg-card-2 border border-line items-center justify-center"
      >
        <LineIcon name="close" size={18} color={colors.ink2} strokeWidth={2} />
      </PressableScale>
    </View>
  );

  const celebration = (
    <View className="w-full max-w-[420px] items-center">
      {stageElement}
      <Animated.View
        style={[{ width: "100%", alignItems: "center", marginTop: 6 }, numberStyle]}
      >
        <RollingStreakCount
          previousCount={rollStartCount}
          targetCount={displayStreakCount}
          shouldRoll={canRollCount && canAnimate && !isSettled}
          labelForCount={formatDaysLabel}
          rollProgress={rollProgress}
          countScale={countScale}
          textClassName="text-center"
          fontSize={countFontSize}
          lineHeight={countLineHeight}
          letterSpacing={-1}
          color={colors.primaryText}
        />
        <AppText
          weight="bold"
          accessibilityRole="header"
          className="text-lg text-ink text-center mt-1"
        >
          {titleText}
        </AppText>
      </Animated.View>
      {weeklyCalendarElement}
      <Animated.View style={[{ width: "100%", marginTop: 16 }, ctaAnimatedStyle]}>
        <AppText weight="medium" className="text-sm text-muted text-center">
          {motivationText}
        </AppText>
      </Animated.View>
      {actionsElement}
      {canAnimate && todayActive && (
        <StreakEmber size={mascotSize} flight={flight} target={target} />
      )}
    </View>
  );

  if (isMilestone) {
    // Translucent theme-aware neutral veil over SheetBackdrop's slight blur keeps
    // normal text >= 4.5:1 contrast across Light and Dark themes.
    const veilColor = isDark ? "rgba(18, 22, 21, 0.86)" : "rgba(237, 241, 238, 0.88)";

    return (
      <ModalSheet
        dialogEntrance={canAnimate ? entrance : undefined}
        visible={Boolean(payload)}
        onClose={handleClose}
        variant="fullscreen"
        showHandle={false}
        dismissible
        accessibilityLabel={`${titleText}. ${daysText}. ${motivationText}`}
      >
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: veilColor }]}
          pointerEvents="none"
        />
        {topControls}
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            paddingHorizontal: isCompact ? 18 : 24,
            paddingTop: isCompact ? 10 : 16,
            paddingBottom: Math.max(insets.bottom, 20) + 12,
          }}
        >
          {celebration}
        </ScrollView>
      </ModalSheet>
    );
  }

  return (
    <ModalSheet
      dialogEntrance={canAnimate ? entrance : undefined}
      visible={Boolean(payload)}
      onClose={handleClose}
      variant="dialog"
      showHandle={false}
      dismissible
      accessibilityLabel={`${titleText}. ${daysText}. ${motivationText}`}
      backdropClassName={isCompact ? "p-3.5" : "p-5"}
      contentClassName="w-full max-w-[356px] bg-card rounded-[28px] border border-line-2 overflow-hidden"
      contentStyle={dialogShadow}
    >
      {topControls}
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: isCompact ? 16 : 22,
          paddingTop: isCompact ? 2 : 4,
          paddingBottom: isCompact ? 16 : 20,
          alignItems: "center",
        }}
      >
        {celebration}
      </ScrollView>
    </ModalSheet>
  );
});

StreakCelebration.displayName = "StreakCelebration";
