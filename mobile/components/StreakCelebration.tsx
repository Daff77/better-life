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
  cancelAnimation,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { StreakTunas } from "./StreakTunas";
import { useTheme } from "@/components/ThemeProvider";
import { AppText, LineIcon, ModalSheet, PressableScale } from "@/components/ui";
import { Mascot, type MascotPose, useTunasMode } from "@/components/ui/Mascot";
import { AnimationEasings, MotionCurves } from "@/constants/AnimationTokens";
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
  getRollStartCount,
  isRealStreakGain,
  shouldTriggerStreakSoundAndHaptic,
  type CelebrationWeekDay,
  type StreakCelebrationMode,
} from "@/lib/streakCelebrationChoreography";
import { canCelebrateTunas } from "@/lib/tunasState";

const tnum = { fontVariant: ["tabular-nums" as const] };
const outEase = Easing.bezier(...MotionCurves.out);
const inOutEase = Easing.bezier(...MotionCurves.inOut);

const DAILY_SPARK_ANGLES = [-145, -108, -72, -32, 24, 156] as const;
const MILESTONE_SPARK_ANGLES = [
  -165, -135, -105, -75, -45, -15, 18, 52, 128, 162,
] as const;

const WEEKDAY_KEYS = [
  "streak.weekday.mon",
  "streak.weekday.tue",
  "streak.weekday.wed",
  "streak.weekday.thu",
  "streak.weekday.fri",
  "streak.weekday.sat",
  "streak.weekday.sun",
] as const;

interface SparkDotProps {
  angleDeg: number;
  distance: number;
  size: number;
  color: string;
  progress: SharedValue<number>;
}

const SparkDot = React.memo(function SparkDot({
  angleDeg,
  distance,
  size,
  color,
  progress,
}: SparkDotProps) {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad) * distance;
  const dy = Math.sin(rad) * distance;

  const animatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const opacity = p <= 0 || p >= 1 ? 0 : p < 0.28 ? p / 0.28 : (1 - p) / 0.72;
    const scale = 0.5 + Math.sin(Math.PI * p) * 0.65;
    return {
      opacity: opacity * 0.92,
      transform: [{ translateX: dx * p }, { translateY: dy * p }, { scale }],
    };
  });

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no"
      style={[
        {
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  );
});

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

  if (!shouldRoll) {
    return (
      <Animated.View style={scaleStyle}>
        <AppText
          weight="bold"
          className={textClassName}
          style={{ ...tnum, fontSize, lineHeight, letterSpacing, color }}
        >
          {finalLabel}
        </AppText>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={[scaleStyle, { minHeight: lineHeight, justifyContent: "center" }]}
      accessible
      accessibilityLabel={finalLabel}
      accessibilityRole="text"
    >
      <View
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          height: lineHeight,
          overflow: "hidden",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Animated.View style={prevStyle}>
          <AppText
            weight="bold"
            numberOfLines={1}
            className={textClassName}
            style={{ ...tnum, fontSize, lineHeight, letterSpacing, color }}
          >
            {labelForCount(previousCount)}
          </AppText>
        </Animated.View>
        <Animated.View
          style={[
            nextStyle,
            { position: "absolute", left: 0, right: 0, alignItems: "center" },
          ]}
        >
          <AppText
            weight="bold"
            numberOfLines={1}
            className={textClassName}
            style={{ ...tnum, fontSize, lineHeight, letterSpacing, color }}
          >
            {finalLabel}
          </AppText>
        </Animated.View>
      </View>
    </Animated.View>
  );
});

interface WeekDayTileProps {
  day: CelebrationWeekDay;
  index: number;
  calendarProgress: SharedValue<number>;
  calendarStart: number;
  calendarTotalDuration: number;
  itemDuration: number;
  animate: boolean;
  isCompact: boolean;
  isMilestone: boolean;
  weekdayLabel: string;
  statusLabel: string;
  todayTag: string;
  isDark: boolean;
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
  isMilestone,
  weekdayLabel,
  statusLabel,
  todayTag,
  isDark,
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

  const checkAnimatedStyle = useAnimatedStyle(() => {
    if (!animate) {
      return { opacity: 1, transform: [{ scale: 1 }] };
    }
    const raw =
      (calendarProgress.value - startFraction) /
      Math.max(0.01, endFraction - startFraction);
    const t = Math.max(0, Math.min(1, raw));
    const pop = t < 0.7 ? 0.55 + (t / 0.7) * 0.57 : 1.12 - ((t - 0.7) / 0.3) * 0.12;
    return {
      opacity: Math.max(0.35, t),
      transform: [
        { scale: day.kind === "active" || day.kind === "frozen" ? pop : 0.92 + t * 0.08 },
      ],
    };
  });

  const activeBg = colors.selected;
  const frozenBg = isDark ? "rgba(125, 180, 245, 0.14)" : colors.infoSoft;
  const pendingBg = colors.warnSoft;

  const bg =
    day.kind === "active"
      ? activeBg
      : day.kind === "frozen"
        ? frozenBg
        : day.kind === "pending"
          ? pendingBg
          : colors.card2;

  const border = day.isToday
    ? day.kind === "active"
      ? colors.primary
      : colors.warn
    : day.kind === "active"
      ? colors.selectedLine
      : day.kind === "frozen"
        ? isDark
          ? "rgba(125, 180, 245, 0.44)"
          : "rgba(40, 92, 156, 0.3)"
        : colors.line;

  const iconName =
    day.kind === "active"
      ? "check"
      : day.kind === "frozen"
        ? "shield"
        : day.kind === "pending"
          ? "clock"
          : "minus";

  const iconColor =
    day.kind === "active"
      ? colors.primaryText
      : day.kind === "frozen"
        ? colors.info
        : day.kind === "pending"
          ? colors.warn
          : colors.iconMuted;

  const numColor =
    day.kind === "active"
      ? colors.primaryText
      : day.kind === "frozen"
        ? colors.info
        : day.kind === "pending"
          ? colors.warn
          : colors.ink;

  const tileHeight = isMilestone ? (isCompact ? 56 : 64) : isCompact ? 50 : 56;
  const a11yText = `${day.isToday ? `${todayTag}, ` : ""}${weekdayLabel} ${day.dayNumber}, ${statusLabel}`;

  return (
    <Animated.View
      accessible
      accessibilityLabel={a11yText}
      style={[
        {
          flex: 1,
          minHeight: tileHeight,
          borderRadius: isMilestone ? 14 : 12,
          paddingVertical: isMilestone ? 7 : 5,
          paddingHorizontal: 2,
          backgroundColor: bg,
          borderColor: border,
          borderWidth: day.isToday ? 1.5 : 1,
          alignItems: "center",
          justifyContent: "center",
        },
        checkAnimatedStyle,
      ]}
    >
      <AppText
        weight={day.isToday ? "bold" : "semibold"}
        maxFontSizeMultiplier={1.1}
        numberOfLines={1}
        className="text-[10px]"
        style={{ color: day.isToday ? colors.ink : colors.muted }}
      >
        {weekdayLabel}
      </AppText>
      <AppText
        weight="bold"
        maxFontSizeMultiplier={1.12}
        className={isMilestone ? "text-[12.5px] mt-0.5" : "text-[11.5px] mt-0.5"}
        style={{ ...tnum, color: numColor }}
      >
        {day.dayNumber}
      </AppText>
      <View className="mt-0.5 items-center justify-center" accessible={false}>
        <LineIcon
          name={iconName}
          size={isMilestone ? 12 : 11}
          color={iconColor}
          strokeWidth={day.kind === "active" ? 2.6 : 1.9}
        />
      </View>
    </Animated.View>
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
  const startedKeysRef = useRef<Set<string>>(new Set());
  const completedKeysRef = useRef<Set<string>>(new Set());
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const canAnimate =
    appActive &&
    canCelebrateTunas({
      tunasMode,
      reducedMotion,
    });

  // Reanimated shared values driving every stage strictly on the UI thread.
  const entrance = useSharedValue(0);
  const flameScale = useSharedValue(1);
  const flameRotate = useSharedValue(0);
  const flameOpacity = useSharedValue(1);
  const countScale = useSharedValue(1);
  const rollProgress = useSharedValue(1);
  const haloProgress = useSharedValue(0);
  const sparkProgress = useSharedValue(0);
  const dance = useSharedValue(0);
  const calendarProgress = useSharedValue(1);
  const ctaProgress = useSharedValue(1);

  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const snapSettled = useCallback(() => {
    clearSettleTimer();
    cancelAnimation(entrance);
    cancelAnimation(flameScale);
    cancelAnimation(flameRotate);
    cancelAnimation(flameOpacity);
    cancelAnimation(countScale);
    cancelAnimation(rollProgress);
    cancelAnimation(haloProgress);
    cancelAnimation(sparkProgress);
    cancelAnimation(dance);
    cancelAnimation(calendarProgress);
    cancelAnimation(ctaProgress);

    entrance.value = 1;
    flameScale.value = 1;
    flameRotate.value = 0;
    flameOpacity.value = 1;
    countScale.value = 1;
    rollProgress.value = 1;
    haloProgress.value = 0.25;
    sparkProgress.value = 0;
    dance.value = 1;
    calendarProgress.value = 1;
    ctaProgress.value = 1;
  }, [
    clearSettleTimer,
    entrance,
    flameScale,
    flameRotate,
    flameOpacity,
    countScale,
    rollProgress,
    haloProgress,
    sparkProgress,
    dance,
    calendarProgress,
    ctaProgress,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearSettleTimer();
    };
  }, [clearSettleTimer]);

  // Track active account + local day scope and clear stale state immediately on switch/midnight.
  useEffect(() => {
    const rev = accountRevision();
    const scopeId = `${rev}:${account.trim().toLowerCase()}:${todayDate}`;
    const changed = currentScopeRef.current !== "" && currentScopeRef.current !== scopeId;
    currentScopeRef.current = scopeId;

    if (changed) {
      playedEffectIdsRef.current.clear();
      startedKeysRef.current.clear();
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

  // Drive the staged celebration choreography strictly when visible, Active mode,
  // foregrounded, and live Reduced Motion is confirmed false.
  useEffect(() => {
    if (!payload || !stageKey) {
      entrance.value = 0;
      clearSettleTimer();
      return;
    }

    if (!canAnimate) {
      // If choreography was already mid-flight and got interrupted (e.g. backgrounded
      // or live Reduce Motion turned on), mark it completed so it never replays on resume.
      if (startedKeysRef.current.has(stageKey)) {
        completedKeysRef.current.add(stageKey);
        setSettledKey(stageKey);
      }
      snapSettled();
      return;
    }

    if (completedKeysRef.current.has(stageKey) || settledKey === stageKey) {
      snapSettled();
      return;
    }

    if (laidOutKey !== stageKey) {
      // Hold calm pre-start values until native dialog/fullscreen layer has measured.
      return;
    }

    startedKeysRef.current.add(stageKey);

    // One light haptic + sound once on confirmed count change (never replay on resume/skip).
    const effectDecision = shouldTriggerStreakSoundAndHaptic({
      payloadId: payload.id,
      playedIds: playedEffectIdsRef.current,
      canAnimate,
      hasRealGain: canRollCount,
    });
    const feedbackTimer = setTimeout(() => {
      if (!effectDecision.shouldPlayHaptic && !effectDecision.shouldPlaySound) return;
      if (playedEffectIdsRef.current.has(payload.id)) return;
      playedEffectIdsRef.current.add(payload.id);
      if (effectDecision.shouldPlayHaptic)
        triggerLightHaptic({ tunasMode, reducedMotion });
      if (effectDecision.shouldPlaySound) playStreakSound();
    }, timeline.count.start + timeline.count.duration);

    // Reset all stage shared values before running the bounded timeline.
    clearSettleTimer();
    cancelAnimation(entrance);
    cancelAnimation(flameScale);
    cancelAnimation(flameRotate);
    cancelAnimation(flameOpacity);
    cancelAnimation(countScale);
    cancelAnimation(rollProgress);
    cancelAnimation(haloProgress);
    cancelAnimation(sparkProgress);
    cancelAnimation(dance);
    cancelAnimation(calendarProgress);
    cancelAnimation(ctaProgress);

    // Stage 1: Dim + slight neutral blur & container entrance
    entrance.value = 0;
    entrance.value = withTiming(1, {
      duration: timeline.dim.duration,
      easing: outEase,
    });

    // Stage 2: Igniting flame
    const flameRise = Math.round(timeline.flame.duration * 0.45);
    const flameSettle = Math.max(80, timeline.flame.duration - flameRise);
    flameOpacity.value = 0.2;
    flameOpacity.value = withDelay(
      timeline.flame.start,
      withTiming(1, { duration: flameRise, easing: outEase })
    );
    flameScale.value = 0.42;
    flameScale.value = withDelay(
      timeline.flame.start,
      withSequence(
        withTiming(isMilestone ? 1.24 : 1.18, {
          duration: flameRise,
          easing: outEase,
        }),
        withTiming(1, { duration: flameSettle, easing: outEase })
      )
    );
    flameRotate.value = -12;
    flameRotate.value = withDelay(
      timeline.flame.start,
      withSequence(
        withTiming(8, { duration: flameRise, easing: inOutEase }),
        withTiming(0, { duration: flameSettle, easing: outEase })
      )
    );

    // Stage 3: Rolling count previous -> current strictly when real gain
    if (canRollCount) {
      rollProgress.value = 0;
      rollProgress.value = withDelay(
        timeline.count.start,
        withTiming(1, { duration: timeline.count.duration, easing: outEase })
      );
      countScale.value = 0.9;
      countScale.value = withDelay(
        timeline.count.start,
        withSequence(
          withTiming(1.08, {
            duration: Math.round(timeline.count.duration * 0.65),
            easing: outEase,
          }),
          withSpring(1, AnimationEasings.celebrationSpringConfig)
        )
      );
    } else {
      rollProgress.value = 1;
      countScale.value = 0.94;
      countScale.value = withDelay(
        timeline.count.start,
        withSpring(1, AnimationEasings.entranceSpringConfig)
      );
    }

    // Stage 4: Burst (radial sparks + halo ring pulse)
    const haloRise = Math.round(timeline.burst.duration * 0.4);
    const haloTail = Math.max(100, timeline.burst.duration - haloRise);
    haloProgress.value = 0;
    haloProgress.value = withDelay(
      timeline.burst.start,
      withSequence(
        withTiming(1, { duration: haloRise, easing: outEase }),
        withTiming(0.25, { duration: haloTail, easing: outEase })
      )
    );
    sparkProgress.value = 0;
    sparkProgress.value = withDelay(
      timeline.burst.start,
      withTiming(1, { duration: timeline.burst.duration, easing: outEase })
    );

    // Stage 5: Tunas character act (`dance` 0 -> 1 strictly inside tunas window)
    dance.value = 0;
    dance.value = withDelay(
      timeline.tunas.start,
      withTiming(1, { duration: timeline.tunas.duration, easing: Easing.linear })
    );

    // Stage 6: Weekly calendar real streak data stagger checks
    calendarProgress.value = 0;
    calendarProgress.value = withDelay(
      timeline.calendar.start,
      withTiming(1, { duration: timeline.calendar.duration, easing: Easing.linear })
    );

    // Stage 7: Concise motivation + Continue / View streak actions
    ctaProgress.value = 0;
    ctaProgress.value = withDelay(
      timeline.cta.start,
      withTiming(1, { duration: timeline.cta.duration, easing: outEase })
    );

    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      completedKeysRef.current.add(stageKey);
      if (mountedRef.current) {
        setSettledKey(stageKey);
      }
    }, timeline.totalDurationMs + 32);

    return () => {
      clearTimeout(feedbackTimer);
      clearSettleTimer();
      cancelAnimation(entrance);
      cancelAnimation(flameScale);
      cancelAnimation(flameRotate);
      cancelAnimation(flameOpacity);
      cancelAnimation(countScale);
      cancelAnimation(rollProgress);
      cancelAnimation(haloProgress);
      cancelAnimation(sparkProgress);
      cancelAnimation(dance);
      cancelAnimation(calendarProgress);
      cancelAnimation(ctaProgress);
    };
  }, [
    payload?.id,
    stageKey,
    laidOutKey,
    settledKey,
    canAnimate,
    canRollCount,
    isMilestone,
    tunasMode,
    reducedMotion,
    timeline,
    clearSettleTimer,
    snapSettled,
    entrance,
    flameScale,
    flameRotate,
    flameOpacity,
    countScale,
    rollProgress,
    haloProgress,
    sparkProgress,
    dance,
    calendarProgress,
    ctaProgress,
  ]);

  const isCompact = width < 360 || height < 660 || fontScale > 1.15;
  const mascotSize = isMilestone ? (isCompact ? 112 : 144) : isCompact ? 80 : 96;
  const stageSize =
    tunasMode === "off"
      ? isMilestone
        ? isCompact
          ? 100
          : 120
        : isCompact
          ? 76
          : 88
      : mascotSize + (isMilestone ? 28 : 18);

  const badgeSize = isMilestone ? (isCompact ? 42 : 48) : isCompact ? 34 : 38;
  const badgeRight = isMilestone ? (isCompact ? 10 : 14) : isCompact ? 4 : 6;
  const badgeBottom = isMilestone ? 4 : 0;
  const flameAnimatedStyle = useAnimatedStyle(() => {
    // Pass the stage from the central flame to Tunas during takeoff.
    const center = canAnimate ? Math.max(0, 1 - dance.value * 4) : 0;
    return {
      opacity: flameOpacity.value,
      transform: [
        {
          translateX:
            center * (badgeRight + (badgeSize - stageSize - (isMilestone ? 48 : 24)) / 2),
        },
        {
          translateY:
            center * (badgeBottom + (badgeSize - stageSize - (isMilestone ? 20 : 8)) / 2),
        },
        { scale: flameScale.value * (1 + center * 0.6) },
        { rotate: `${flameRotate.value}deg` },
      ],
    };
  });

  const haloAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.9 + haloProgress.value * (isMilestone ? 0.22 : 0.16) }],
    opacity: 0.35 + haloProgress.value * 0.65,
  }));

  const ctaAnimatedStyle = useAnimatedStyle(() => ({
    opacity: canAnimate ? ctaProgress.value : 1,
    pointerEvents:
      canAnimate && ctaProgress.value < 0.1 ? ("none" as const) : ("auto" as const),
    transform: [{ translateY: canAnimate ? (1 - ctaProgress.value) * 12 : 0 }],
  }));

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
    clearSettleTimer();
    setPayload(null);
  }, [clearSettleTimer]);

  const handleViewStreak = useCallback(() => {
    clearSettleTimer();
    setPayload(null);
    if (pathname !== "/streak" && pathname !== "/(app)/streak") {
      router.push("/(app)/streak");
    }
  }, [clearSettleTimer, pathname, router]);

  const formatDaysLabel = useCallback(
    (count: number) => t("streak.popup.days", { count: formatNumber(count, language) }),
    [t, language]
  );

  if (!payload || !stageKey) {
    return null;
  }

  const flameAccent = isDark ? "#F6C86E" : "#C77700";
  const flameBorder = isDark ? "#5C441D" : "#EED097";
  const pose: MascotPose = payload.milestone?.pose ?? "celebrate";

  const sparkAngles = isMilestone ? MILESTONE_SPARK_ANGLES : DAILY_SPARK_ANGLES;
  const milestoneTitle = payload.milestone
    ? language === "en"
      ? payload.milestone.titleEn
      : payload.milestone.titleId
    : "";

  const isMilestoneOnly = payload.kind === "milestone" && payload.milestone !== null;
  const titleText = isMilestoneOnly
    ? t("streak.milestones.bannerTitle")
    : t("streak.popup.title");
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

  const countFontSize = isMilestone ? (isCompact ? 38 : 48) : isCompact ? 28 : 34;
  const countLineHeight = isMilestone ? (isCompact ? 44 : 54) : isCompact ? 34 : 40;

  const stageElement = (
    <View
      key={stageKey}
      onLayout={() => setLaidOutKey(stageKey)}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: stageSize + (isMilestone ? 48 : 24),
        height: stageSize + (isMilestone ? 20 : 8),
        alignItems: "center",
        justifyContent: "center",
        marginBottom: isMilestone ? (isCompact ? 14 : 20) : isCompact ? 8 : 12,
      }}
    >
      {/* Ambient warm amber halo ring */}
      <Animated.View
        style={[
          {
            position: "absolute",
            width: stageSize,
            height: stageSize,
            borderRadius: stageSize / 2,
            backgroundColor: colors.warnSoft,
            borderWidth: isMilestone ? 2 : 1.5,
            borderColor: flameBorder,
          },
          haloAnimatedStyle,
        ]}
      />

      {/* One-shot radial burst sparks (Active mode + motion allowed only) */}
      {canAnimate &&
        sparkAngles.map((angle, idx) => (
          <SparkDot
            key={angle}
            angleDeg={angle}
            distance={
              stageSize * (isMilestone ? 0.62 : 0.56) +
              (idx % 2 === 0 ? (isMilestone ? 14 : 8) : 2)
            }
            size={idx % 2 === 0 ? (isMilestone ? 9 : 7) : isMilestone ? 6 : 5}
            color={idx % 3 === 0 ? colors.primary : flameAccent}
            progress={sparkProgress}
          />
        ))}

      {tunasMode === "off" ? (
        <Animated.View style={flameAnimatedStyle}>
          <LineIcon
            name="flame"
            size={isMilestone ? (isCompact ? 46 : 56) : isCompact ? 36 : 42}
            color={flameAccent}
            strokeWidth={2.1}
          />
        </Animated.View>
      ) : (
        <>
          {showTunasComponent ? (
            <StreakTunas
              size={mascotSize}
              pose={pose}
              progress={dance}
              days={displayStreakCount}
            />
          ) : (
            <Mascot pose={pose} size={mascotSize} globalOverlay />
          )}

          {/* Igniting flame badge paired with Tunas */}
          <Animated.View
            style={[
              {
                position: "absolute",
                right: badgeRight,
                bottom: badgeBottom,
                width: badgeSize,
                height: badgeSize,
                borderRadius: 24,
                backgroundColor: colors.card,
                borderWidth: 1.5,
                borderColor: flameBorder,
                alignItems: "center",
                justifyContent: "center",
                boxShadow: colors.floatShadow,
              } as ViewStyle,
              flameAnimatedStyle,
            ]}
          >
            <View
              style={{
                width: isMilestone ? (isCompact ? 32 : 38) : isCompact ? 26 : 30,
                height: isMilestone ? (isCompact ? 32 : 38) : isCompact ? 26 : 30,
                borderRadius: 19,
                backgroundColor: colors.warnSoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <LineIcon
                name="flame"
                size={isMilestone ? (isCompact ? 19 : 22) : isCompact ? 16 : 18}
                color={flameAccent}
                strokeWidth={2.15}
              />
            </View>
          </Animated.View>
        </>
      )}
    </View>
  );

  const weeklyCalendarElement = (
    <View
      className={
        isMilestone
          ? "w-full rounded-[20px] bg-card border border-line px-3 py-3 mt-4"
          : "w-full rounded-[16px] bg-card-2 border border-line px-2.5 py-2.5 mt-3.5"
      }
    >
      <AppText
        weight="semibold"
        className="text-[11px] uppercase tracking-wider text-muted text-center mb-2"
      >
        {weekTitle}
      </AppText>
      <View className={isCompact ? "flex-row gap-1" : "flex-row gap-1.5"}>
        {weekDays.map((day, idx) => (
          <WeekDayTile
            key={day.dateKey}
            day={day}
            index={idx}
            calendarProgress={calendarProgress}
            calendarStart={timeline.calendar.start}
            calendarTotalDuration={timeline.calendar.duration}
            itemDuration={timeline.calendar.itemDurationMs}
            animate={canAnimate && !isSettled}
            isCompact={isCompact}
            isMilestone={isMilestone}
            weekdayLabel={t(WEEKDAY_KEYS[day.isoWeekday])}
            statusLabel={statusLabelForKind(day.kind)}
            todayTag={todayTag}
            isDark={isDark}
            colors={colors}
          />
        ))}
      </View>
    </View>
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

  const milestoneCard = payload.milestone && (
    <View
      className="w-full rounded-[20px] border px-4 py-3 mt-4 flex-row items-start gap-3"
      style={{
        backgroundColor: colors.selected,
        borderColor: colors.selectedLine,
      }}
    >
      <View
        accessible={false}
        className="w-9 h-9 rounded-full items-center justify-center flex-shrink-0 mt-0.5"
        style={{ backgroundColor: colors.card }}
      >
        <LineIcon name="crown" size={18} color={colors.primaryText} strokeWidth={2} />
      </View>
      <View className="flex-1 min-w-0">
        <AppText
          weight="bold"
          className="text-[11px] uppercase tracking-wider text-primary-text"
        >
          {t("streak.milestones.bannerTitle")}
        </AppText>
        <AppText weight="semibold" className="text-[14px] leading-5 text-ink mt-0.5">
          {t("streak.milestones.bannerBody", {
            title: milestoneTitle,
            days: formatNumber(payload.milestone.days, language),
          })}
        </AppText>
      </View>
    </View>
  );

  const bodyCopy = (
    <View className="items-center w-full" accessibilityLiveRegion="polite">
      <View
        className="flex-row items-center gap-1.5 rounded-full px-3 py-1 mb-2"
        style={{
          maxWidth: "100%",
          backgroundColor: colors.warnSoft,
          borderWidth: 1,
          borderColor: flameBorder,
        }}
      >
        <LineIcon name="flame" size={13} color={flameAccent} strokeWidth={2.1} />
        <AppText
          weight="bold"
          accessibilityRole="header"
          className="text-[12px] text-center"
          style={{ color: colors.warn, letterSpacing: 0.2, flexShrink: 1 }}
        >
          {titleText}
        </AppText>
      </View>

      <RollingStreakCount
        previousCount={rollStartCount}
        targetCount={displayStreakCount}
        shouldRoll={canRollCount && canAnimate && !isSettled}
        labelForCount={formatDaysLabel}
        rollProgress={rollProgress}
        countScale={countScale}
        textClassName="text-ink text-center"
        fontSize={countFontSize}
        lineHeight={countLineHeight}
        letterSpacing={isMilestone ? -1.1 : -0.8}
        color={colors.ink}
      />

      <Animated.View style={[ctaAnimatedStyle, { width: "100%" }]}>
        <AppText
          weight="medium"
          className={
            isMilestone
              ? "text-[15px] leading-[22px] text-muted text-center mt-2 px-2"
              : "text-[13.5px] leading-5 text-muted text-center mt-1 px-1"
          }
        >
          {motivationText}
        </AppText>
      </Animated.View>

      {isMilestone && milestoneCard}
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
          <View className="w-full max-w-[420px] items-center">
            {stageElement}
            {bodyCopy}
            {weeklyCalendarElement}
            {actionsElement}
          </View>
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
        {stageElement}
        {bodyCopy}
        {weeklyCalendarElement}
        {actionsElement}
      </ScrollView>
    </ModalSheet>
  );
});

StreakCelebration.displayName = "StreakCelebration";
