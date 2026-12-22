import React, { useEffect, useMemo, useRef } from "react";
import { View, type ViewStyle } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AnimationEasings, MotionCurves } from "@/constants/AnimationTokens";
import { AppText } from "./AppText";
import { LineIcon } from "./LineIcon";
import { PressableScale } from "./PressableScale";
import { RingButton } from "./Surface";
import { useTheme } from "@/components/ThemeProvider";
import type { ThemePalette } from "@/constants/Theme";
import {
  type CookingTimerState,
  MAX_TIMER_DURATION_MS,
  MIN_ADJUST_DURATION_MS,
  formatTimerDisplay,
  formatTimerFinishTime,
  getCookingTimerDisplayLabel,
  getTimerDisplaySeconds,
  getTimerProgress,
  getTimerStatusLabel,
} from "@/lib/cookingTimer";
import { useTranslation, type TranslationKey } from "@/lib/i18n";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const TABULAR_NUMS = { fontVariant: ["tabular-nums" as const] };
const SVG_ROTATE_STYLE: ViewStyle = { transform: [{ rotate: "-90deg" }] };
const POINTER_NONE_STYLE: ViewStyle = { pointerEvents: "none" };
const STROKE_WIDTH = 6;
const TIP_DOT_SIZE = 8;
const DRIFT_RESYNC_MS = 250;

const SR_ONLY_STYLE: ViewStyle = {
  position: "absolute",
  width: 1,
  height: 1,
  opacity: 0,
  overflow: "hidden",
};

function getStatusTextColors(colors: ThemePalette): Record<CookingTimerState["status"], string> {
  return {
    idle: colors.muted,
    running: colors.primaryText,
    paused: colors.warn,
    completed: colors.primaryText,
  };
}

function getStatusDotColors(colors: ThemePalette): Record<CookingTimerState["status"], string> {
  return {
    idle: colors.iconMuted,
    running: colors.primary,
    paused: colors.blockAmberSolid,
    completed: colors.primary,
  };
}

const STATUS_BADGE_BG: Record<CookingTimerState["status"], string> = {
  idle: "bg-card-2",
  running: "bg-primary-light",
  paused: "bg-warn-soft",
  completed: "bg-primary-light",
};

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

function formatDurationCaption(totalMs: number, t: TranslateFn): string {
  const totalSeconds = Math.max(0, Math.round(totalMs / 1_000));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0 && minutes === 0 && seconds === 0) {
    return t("cooking.dial.captionHours", { hours });
  }
  if (hours > 0 && minutes > 0) {
    return t("cooking.dial.captionHoursMins", { hours, minutes });
  }
  if (hours > 0) {
    return t("cooking.dial.captionHours", { hours });
  }
  if (minutes > 0 && seconds === 0) {
    return t("cooking.dial.captionMins", { minutes });
  }
  if (minutes > 0) {
    return t("cooking.dial.captionMinsSecs", { minutes, seconds });
  }
  return t("cooking.dial.captionSecs", { seconds });
}

function getPrimaryActionLabel(status: CookingTimerState["status"], t: TranslateFn): string {
  switch (status) {
    case "running":
      return t("cooking.timer.action.pause");
    case "paused":
      return t("cooking.timer.action.resume");
    case "completed":
      return t("cooking.timer.action.repeat");
    case "idle":
    default:
      return t("cooking.timer.action.start");
  }
}

interface DialTick {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  major: boolean;
}

function buildDialTicks(size: number, radius: number): DialTick[] {
  const center = size / 2;
  const outerR = radius - STROKE_WIDTH / 2 - 4;
  const ticks: DialTick[] = [];

  for (let i = 0; i < 60; i += 1) {
    const major = i % 5 === 0;
    const len = major ? 5 : 2.5;
    const angle = (i / 60) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ticks.push({
      key: String(i),
      x1: center + cos * outerR,
      y1: center + sin * outerR,
      x2: center + cos * (outerR - len),
      y2: center + sin * (outerR - len),
      major,
    });
  }

  return ticks;
}

interface TimerDialProps {
  timer: CookingTimerState;
  size: number;
}

const TimerDial: React.FC<TimerDialProps> = React.memo(({ timer, size }) => {
  const { language, t } = useTranslation();
  const { colors } = useTheme();
  const statusTextColors = getStatusTextColors(colors);
  const statusDotColors = getStatusDotColors(colors);
  const reduceMotion = Boolean(useReducedMotion());
  const radius = (size - STROKE_WIDTH) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = getTimerProgress(timer);

  const arcProgress = useSharedValue(progress);
  const dialScale = useSharedValue(1);
  const lastKeyRef = useRef<string>("");
  const prevTimerIdRef = useRef<string>(timer.id);
  const prevStatusRef = useRef<CookingTimerState["status"]>(timer.status);

  const ticks = useMemo(() => buildDialTicks(size, radius), [size, radius]);

  useEffect(() => {
    const animKey = `${timer.id}|${timer.status}|${timer.deadlineMs ?? "none"}|${timer.totalMs}|${reduceMotion ? "rm" : "full"}`;
    const keyChanged = lastKeyRef.current !== animKey;
    const sameTimer = prevTimerIdRef.current === timer.id;
    const prevStatus = prevStatusRef.current;

    if (sameTimer && prevStatus !== "completed" && timer.status === "completed" && !reduceMotion) {
      dialScale.value = withSequence(
        withTiming(1.035, { duration: 140, easing: Easing.bezier(...MotionCurves.out) }),
        withSpring(1, AnimationEasings.celebrationSpringConfig)
      );
    } else if (reduceMotion || !sameTimer) {
      cancelAnimation(dialScale);
      dialScale.value = 1;
    }
    prevTimerIdRef.current = timer.id;
    prevStatusRef.current = timer.status;

    if (reduceMotion || timer.status !== "running" || timer.deadlineMs === null) {
      const targetProgress = getTimerProgress(timer);
      const shouldSmoothSettle =
        !reduceMotion &&
        sameTimer &&
        keyChanged &&
        !(prevStatus === "running" && timer.status === "paused") &&
        timer.status !== "completed";
      lastKeyRef.current = animKey;
      cancelAnimation(arcProgress);
      if (shouldSmoothSettle) {
        arcProgress.value = withTiming(targetProgress, {
          duration: 220,
          easing: Easing.bezier(...MotionCurves.out),
        });
      } else {
        arcProgress.value = targetProgress;
      }
      return;
    }

    const liveRemainingMs = Math.max(0, Math.min(timer.totalMs, timer.deadlineMs - Date.now()));
    const liveProgress = timer.totalMs > 0 ? liveRemainingMs / timer.totalMs : 0;

    if (!keyChanged) {
      const expectedMs = arcProgress.value * timer.totalMs;
      if (Math.abs(expectedMs - liveRemainingMs) <= DRIFT_RESYNC_MS) {
        return;
      }
    }

    lastKeyRef.current = animKey;
    cancelAnimation(arcProgress);
    arcProgress.value = liveProgress;
    if (liveRemainingMs > 0) {
      arcProgress.value = withTiming(0, {
        duration: liveRemainingMs,
        easing: Easing.linear,
      });
    }
  }, [
    timer.id,
    timer.status,
    timer.deadlineMs,
    timer.totalMs,
    timer.remainingMs,
    reduceMotion,
    arcProgress,
    dialScale,
  ]);

  useEffect(() => {
    return () => {
      cancelAnimation(arcProgress);
      cancelAnimation(dialScale);
    };
  }, [arcProgress, dialScale]);

  const activeColor = timer.status === "paused" ? colors.blockAmberSolid : colors.primary;

  const animatedCircleProps = useAnimatedProps(() => {
    const clamped = Math.max(0, Math.min(1, arcProgress.value));
    return {
      strokeDashoffset: circumference * (1 - clamped),
      strokeOpacity: clamped > 0.004 ? 1 : 0,
    };
  }, [circumference]);

  const dialPulseStyle = useAnimatedStyle(
    () => ({
      transform: [{ scale: reduceMotion ? 1 : dialScale.value }],
    }),
    [reduceMotion]
  );

  const tipRotateStyle = useAnimatedStyle(
    () => {
      const p = Math.max(0, Math.min(1, arcProgress.value));
      const visible = !reduceMotion && timer.status === "running" && p > 0.005 && p < 0.995;
      return {
        opacity: visible ? 1 : 0,
        transform: [{ rotate: `${p * 360}deg` }],
      };
    },
    [reduceMotion, timer.status]
  );

  const displaySeconds = getTimerDisplaySeconds(timer);
  const displayText =
    timer.status === "completed" ? t("cooking.dial.done") : formatTimerDisplay(displaySeconds);
  const statusLabel = getTimerStatusLabel(timer.status, language);
  const timerLabel = getCookingTimerDisplayLabel(timer, language);
  const isLongReadout = displayText.length >= 8;
  const isCompactDial = size <= 112;

  const dialSizeStyle = useMemo<ViewStyle>(
    () => ({ width: size, height: size }),
    [size]
  );
  const tipLayerBaseStyle = useMemo<ViewStyle>(
    () => ({
      position: "absolute",
      top: 0,
      left: 0,
      width: size,
      height: size,
      pointerEvents: "none",
    }),
    [size]
  );
  const tipDotStyle = useMemo<ViewStyle>(
    () => ({
      position: "absolute",
      top: STROKE_WIDTH / 2 - TIP_DOT_SIZE / 2,
      left: size / 2 - TIP_DOT_SIZE / 2,
      width: TIP_DOT_SIZE,
      height: TIP_DOT_SIZE,
      borderRadius: TIP_DOT_SIZE / 2,
      backgroundColor: activeColor,
      borderWidth: 1.5,
      borderColor: colors.card2,
    }),
    [size, activeColor, colors.card2]
  );

  const readoutSizeClass = isLongReadout
    ? isCompactDial
      ? "text-[14px]"
      : "text-[16px]"
    : isCompactDial
    ? "text-[20px]"
    : "text-[24px]";

  const readoutLineHeight = isLongReadout
    ? isCompactDial
      ? 18
      : 20
    : isCompactDial
    ? 24
    : 28;

  const readoutTracking = isLongReadout ? -0.4 : -0.6;

  return (
    <View
      style={dialSizeStyle}
      className="items-center justify-center flex-shrink-0"
      accessibilityRole="timer"
      accessibilityLabel={`${timerLabel}, ${statusLabel}, ${displayText}`}
    >
      <Animated.View style={[dialSizeStyle, dialPulseStyle]}>
        <Svg width={size} height={size} style={SVG_ROTATE_STYLE}>
          {ticks.map((tick) => (
            <Line
              key={tick.key}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={tick.major ? colors.iconMuted : colors.line2}
              strokeWidth={tick.major ? 1.4 : 1}
              strokeLinecap="round"
            />
          ))}
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={colors.macroTrack}
            strokeWidth={STROKE_WIDTH}
            fill="none"
          />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={activeColor}
            strokeWidth={STROKE_WIDTH}
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={animatedCircleProps}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
        <Animated.View style={[tipLayerBaseStyle, tipRotateStyle]}>
          <View style={tipDotStyle} />
        </Animated.View>
      </Animated.View>

      <View
        style={POINTER_NONE_STYLE}
        className="absolute inset-0 items-center justify-center px-3"
      >
        <View className="flex-row items-center gap-1 mb-0.5">
          <View
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: statusDotColors[timer.status] }}
          />
          <AppText
            weight="semibold"
            className="text-[11px]"
            style={{ color: statusTextColors[timer.status] }}
          >
            {statusLabel}
          </AppText>
        </View>
        <AppText
          weight="bold"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          className={`${readoutSizeClass} text-ink text-center`}
          style={[
            TABULAR_NUMS,
            { letterSpacing: readoutTracking, lineHeight: readoutLineHeight },
          ]}
        >
          {displayText}
        </AppText>
        <AppText
          weight="medium"
          numberOfLines={1}
          className="text-[10.5px] text-muted mt-0.5 text-center"
          style={TABULAR_NUMS}
        >
          {formatDurationCaption(timer.totalMs, t)}
        </AppText>
      </View>
    </View>
  );
});
TimerDial.displayName = "TimerDial";

export interface CookingTimerPanelProps {
  timer: CookingTimerState;
  otherTimers?: CookingTimerState[];
  compact?: boolean;
  announcement?: string | null;
  onStartOrResume: () => void;
  onPause: () => void;
  onReset: () => void;
  onAdjustMinutes: (deltaMinutes: number) => void;
  onSelectTimer?: (timerId: string) => void;
  onToggleOtherTimer?: (timer: CookingTimerState) => void;
}

export const CookingTimerPanel: React.FC<CookingTimerPanelProps> = ({
  timer,
  otherTimers = [],
  compact = false,
  announcement = null,
  onStartOrResume,
  onPause,
  onReset,
  onAdjustMinutes,
  onSelectTimer,
  onToggleOtherTimer,
}) => {
  const { language, t } = useTranslation();
  const { colors } = useTheme();
  const statusDotColors = getStatusDotColors(colors);
  const dialSize = compact ? 108 : 124;
  const isRunning = timer.status === "running";
  const isIdleUntouched =
    timer.status === "idle" && timer.remainingMs === timer.totalMs;
  const canDecrease = !isRunning && timer.totalMs > MIN_ADJUST_DURATION_MS;
  const canIncrease = !isRunning && timer.totalMs < MAX_TIMER_DURATION_MS;
  const displayLabel = getCookingTimerDisplayLabel(timer, language);
  const finishClock = isRunning ? formatTimerFinishTime(timer.deadlineMs, language) : null;
  const primaryLabel = getPrimaryActionLabel(timer.status, t);
  const primaryAccessibilityLabel =
    timer.status === "running"
      ? t("cooking.timer.a11y.pause", { label: displayLabel })
      : timer.status === "paused"
      ? t("cooking.timer.a11y.resume", { label: displayLabel })
      : timer.status === "completed"
      ? t("cooking.timer.a11y.repeat", { label: displayLabel })
      : t("cooking.timer.a11y.start", { label: displayLabel });

  return (
    <View className="bg-card-2 border border-line rounded-[20px] p-3.5 sm:p-4">
      <View
        style={SR_ONLY_STYLE}
        accessibilityLiveRegion="polite"
        accessible={Boolean(announcement)}
      >
        <AppText>{announcement ?? ""}</AppText>
      </View>

      <View
        className={
          compact
            ? "flex-col items-center gap-3.5"
            : "flex-row items-center gap-4"
        }
      >
        <TimerDial timer={timer} size={dialSize} />

        <View className={compact ? "w-full items-center gap-2.5" : "flex-1 min-w-0 gap-2.5"}>
          <View className={compact ? "items-center" : "items-start"}>
            <View className={`flex-row items-center flex-wrap gap-1.5 ${compact ? "justify-center" : ""}`}>
              <AppText
                weight="semibold"
                numberOfLines={2}
                className={`text-[15px] text-ink leading-5 ${compact ? "text-center" : ""}`}
              >
                {displayLabel}
              </AppText>
              {finishClock ? (
                <View className="flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-card border border-line">
                  <LineIcon name="bell" size={11} color={colors.primaryText} />
                  <AppText
                    weight="semibold"
                    className="text-[11px] text-primary-text"
                    style={TABULAR_NUMS}
                  >
                    {t("cooking.dial.finishAt", { time: finishClock })}
                  </AppText>
                </View>
              ) : null}
            </View>
            <AppText
              weight="medium"
              className={`text-[12px] text-muted mt-0.5 leading-4 ${compact ? "text-center" : ""}`}
            >
              {timer.status === "completed"
                ? t("cooking.timer.hint.completed")
                : timer.status === "running"
                ? t("cooking.timer.hint.running")
                : timer.status === "paused"
                ? t("cooking.timer.hint.paused")
                : t("cooking.timer.hint.idle")}
            </AppText>
          </View>

          <View
            className={`flex-row items-center gap-2 flex-wrap ${
              compact ? "justify-center w-full" : "justify-start"
            }`}
          >
            <PressableScale
              onPress={isRunning ? onPause : onStartOrResume}
              pressedScale={0.96}
              className={`min-h-[44px] min-w-[44px] h-11 px-4 rounded-full flex-row items-center justify-center gap-2 ${
                isRunning ? "bg-block-amber" : "bg-primary"
              }`}
              accessibilityRole="button"
              accessibilityLabel={primaryAccessibilityLabel}
            >
              <LineIcon
                name={isRunning ? "pause" : timer.status === "completed" ? "refresh" : "play"}
                size={16}
                color={isRunning ? colors.blockOnAmber : colors.onPrimary}
                strokeWidth={2}
              />
              <AppText
                weight="semibold"
                numberOfLines={1}
                className={`text-[13.5px] ${
                  isRunning ? "text-block-on-amber" : "text-on-primary"
                }`}
              >
                {primaryLabel}
              </AppText>
            </PressableScale>

            <RingButton
              icon="refresh"
              size="md"
              variant="solid"
              disabled={isIdleUntouched}
              onPress={onReset}
              accessibilityLabel={t("cooking.timer.a11y.reset", { label: displayLabel })}
            />
          </View>

          {!isRunning ? (
            <View
              className={`flex-row items-center gap-2 flex-wrap ${
                compact ? "justify-center" : "justify-start"
              }`}
            >
              <PressableScale
                onPress={() => onAdjustMinutes(-1)}
                disabled={!canDecrease}
                pressedScale={0.96}
                className={`min-h-[44px] min-w-[44px] h-11 px-3 rounded-full bg-card border border-line-2 flex-row items-center justify-center gap-1.5 ${
                  canDecrease ? "" : "opacity-40"
                }`}
                accessibilityRole="button"
                accessibilityLabel={t("cooking.timer.a11y.minus1m", { label: displayLabel })}
              >
                <LineIcon name="minus" size={14} color={colors.ink} strokeWidth={2} />
                <AppText
                  weight="semibold"
                  className="text-[12.5px] text-ink"
                  style={TABULAR_NUMS}
                >
                  {t("cooking.timer.oneMin")}
                </AppText>
              </PressableScale>

              <PressableScale
                onPress={() => onAdjustMinutes(1)}
                disabled={!canIncrease}
                pressedScale={0.96}
                className={`min-h-[44px] min-w-[44px] h-11 px-3 rounded-full bg-card border border-line-2 flex-row items-center justify-center gap-1.5 ${
                  canIncrease ? "" : "opacity-40"
                }`}
                accessibilityRole="button"
                accessibilityLabel={t("cooking.timer.a11y.plus1m", { label: displayLabel })}
              >
                <LineIcon name="plus" size={14} color={colors.ink} strokeWidth={2} />
                <AppText
                  weight="semibold"
                  className="text-[12.5px] text-ink"
                  style={TABULAR_NUMS}
                >
                  {t("cooking.timer.oneMin")}
                </AppText>
              </PressableScale>
            </View>
          ) : null}
        </View>
      </View>

      {otherTimers.length > 0 ? (
        <View className="border-t border-line mt-3 pt-2.5">
          <AppText
            weight="semibold"
            className="text-[12px] text-muted mb-1"
            style={TABULAR_NUMS}
          >
            {t("cooking.timer.otherTimers", { count: otherTimers.length })}
          </AppText>

          {otherTimers.map((item, idx) => {
            const itemLabel = getCookingTimerDisplayLabel(item, language);
            const itemDisplay =
              item.status === "completed"
                ? t("cooking.dial.done")
                : formatTimerDisplay(getTimerDisplaySeconds(item));
            const itemRunning = item.status === "running";
            const itemStatusLabel = getTimerStatusLabel(item.status, language);
            const isLast = idx === otherTimers.length - 1;

            return (
              <View
                key={item.id}
                className={`flex-row items-center gap-2 min-h-[48px] py-1 ${
                  isLast ? "" : "border-b border-line"
                }`}
              >
                <PressableScale
                  onPress={() => onSelectTimer?.(item.id)}
                  pressedScale={0.985}
                  className="flex-1 min-w-0 min-h-[44px] flex-row items-center gap-2 pr-1"
                  accessibilityRole="button"
                  accessibilityLabel={t("cooking.timer.a11y.focus", {
                    label: itemLabel,
                    status: itemStatusLabel,
                    display: itemDisplay,
                  })}
                >
                  <View
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: statusDotColors[item.status] }}
                  />
                  <View className="flex-1 min-w-0">
                    <AppText
                      weight="semibold"
                      numberOfLines={1}
                      className="text-[13.5px] text-ink"
                    >
                      {itemLabel}
                    </AppText>
                    <AppText
                      weight="medium"
                      numberOfLines={1}
                      className="text-[11.5px] text-muted"
                    >
                      {itemStatusLabel}
                    </AppText>
                  </View>
                  <AppText
                    weight="bold"
                    className="text-[13.5px] text-ink flex-shrink-0"
                    style={TABULAR_NUMS}
                  >
                    {itemDisplay}
                  </AppText>
                </PressableScale>

                {onToggleOtherTimer ? (
                  <PressableScale
                    onPress={() => onToggleOtherTimer(item)}
                    pressedScale={0.94}
                    className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full items-center justify-center flex-shrink-0 ${
                      itemRunning
                        ? "bg-block-amber"
                        : "bg-card border border-line-2"
                    }`}
                    accessibilityRole="button"
                    accessibilityLabel={
                      itemRunning
                        ? t("cooking.timer.a11y.pause", { label: itemLabel })
                        : item.status === "completed"
                        ? t("cooking.timer.a11y.repeat", { label: itemLabel })
                        : t("cooking.timer.a11y.resume", { label: itemLabel })
                    }
                  >
                    <LineIcon
                      name={
                        itemRunning
                          ? "pause"
                          : item.status === "completed"
                          ? "refresh"
                          : "play"
                      }
                      size={16}
                      color={itemRunning ? colors.blockOnAmber : colors.ink}
                      strokeWidth={2}
                    />
                  </PressableScale>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
};

export interface CookingTimerMiniBarProps {
  timer: CookingTimerState;
  onToggle: () => void;
  onJumpToSteps: () => void;
}

export const CookingTimerMiniBar: React.FC<CookingTimerMiniBarProps> = ({
  timer,
  onToggle,
  onJumpToSteps,
}) => {
  const { language, t } = useTranslation();
  const { colors } = useTheme();
  const statusTextColors = getStatusTextColors(colors);
  const isRunning = timer.status === "running";
  const displayLabel = getCookingTimerDisplayLabel(timer, language);
  const statusLabel = getTimerStatusLabel(timer.status, language);
  const displayText =
    timer.status === "completed"
      ? t("cooking.dial.done")
      : formatTimerDisplay(getTimerDisplaySeconds(timer));

  return (
    <View className="bg-card-2 border border-line rounded-[16px] px-3 py-2 flex-row items-center gap-2">
      <View className="flex-1 min-w-0">
        <View className="flex-row items-center gap-1.5 flex-wrap">
          <AppText
            weight="semibold"
            numberOfLines={1}
            className="text-[13px] text-ink flex-shrink"
          >
            {displayLabel}
          </AppText>
          <View className={`px-1.5 py-0.5 rounded ${STATUS_BADGE_BG[timer.status]}`}>
            <AppText
              weight="semibold"
              className="text-[10.5px]"
              style={{ color: statusTextColors[timer.status] }}
            >
              {statusLabel}
            </AppText>
          </View>
        </View>
        <AppText
          weight="bold"
          className="text-[15px] text-ink mt-0.5"
          style={TABULAR_NUMS}
        >
          {displayText}
        </AppText>
      </View>

      <PressableScale
        onPress={onToggle}
        pressedScale={0.94}
        className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-full items-center justify-center flex-shrink-0 ${
          isRunning ? "bg-block-amber" : "bg-primary"
        }`}
        accessibilityRole="button"
        accessibilityLabel={
          isRunning
            ? t("cooking.timer.a11y.pause", { label: displayLabel })
            : timer.status === "completed"
            ? t("cooking.timer.a11y.repeat", { label: displayLabel })
            : t("cooking.timer.a11y.resume", { label: displayLabel })
        }
      >
        <LineIcon
          name={isRunning ? "pause" : timer.status === "completed" ? "refresh" : "play"}
          size={16}
          color={isRunning ? colors.blockOnAmber : colors.onPrimary}
          strokeWidth={2}
        />
      </PressableScale>

      <PressableScale
        onPress={onJumpToSteps}
        pressedScale={0.96}
        className="min-h-[44px] min-w-[44px] h-11 px-3 rounded-full bg-card border border-line-2 items-center justify-center flex-shrink-0"
        accessibilityRole="button"
        accessibilityLabel={t("cooking.timer.a11y.viewSteps", { label: displayLabel })}
      >
        <AppText weight="semibold" className="text-[12.5px] text-primary-text">
          {t("cooking.timer.view")}
        </AppText>
      </PressableScale>
    </View>
  );
};
