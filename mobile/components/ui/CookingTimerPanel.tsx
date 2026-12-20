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
  withTiming,
} from "react-native-reanimated";
import { AppText } from "./AppText";
import { LineIcon } from "./LineIcon";
import { PressableScale } from "./PressableScale";
import { RingButton } from "./Surface";
import {
  type CookingTimerState,
  MAX_TIMER_DURATION_MS,
  MIN_ADJUST_DURATION_MS,
  formatTimerDisplay,
  getTimerDisplaySeconds,
  getTimerProgress,
  getTimerStatusLabel,
} from "@/lib/cookingTimer";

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

const STATUS_TEXT_COLORS: Record<CookingTimerState["status"], string> = {
  idle: "#56605a",
  running: "#0b6b47",
  paused: "#8f4e00",
  completed: "#0b6b47",
};

const STATUS_DOT_COLORS: Record<CookingTimerState["status"], string> = {
  idle: "#9ba6a0",
  running: "#0e7a52",
  paused: "#f3b23c",
  completed: "#0e7a52",
};

const STATUS_BADGE_BG: Record<CookingTimerState["status"], string> = {
  idle: "bg-card-2",
  running: "bg-primary-light",
  paused: "bg-warn-soft",
  completed: "bg-primary-light",
};

function formatDurationCaption(totalMs: number): string {
  const totalSeconds = Math.max(0, Math.round(totalMs / 1_000));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0 && minutes === 0 && seconds === 0) {
    return `dari ${hours} jam`;
  }
  if (hours > 0 && minutes > 0) {
    return `dari ${hours} jam ${minutes} mnt`;
  }
  if (hours > 0) {
    return `dari ${hours} jam`;
  }
  if (minutes > 0 && seconds === 0) {
    return `dari ${minutes} mnt`;
  }
  if (minutes > 0) {
    return `dari ${minutes} mnt ${seconds} dtk`;
  }
  return `dari ${seconds} dtk`;
}

function getPrimaryActionLabel(status: CookingTimerState["status"]): string {
  switch (status) {
    case "running":
      return "Jeda";
    case "paused":
      return "Lanjut";
    case "completed":
      return "Ulangi";
    case "idle":
    default:
      return "Mulai";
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
        withTiming(1.035, { duration: 140, easing: Easing.out(Easing.cubic) }),
        withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) })
      );
    } else if (reduceMotion || !sameTimer) {
      cancelAnimation(dialScale);
      dialScale.value = 1;
    }
    prevTimerIdRef.current = timer.id;
    prevStatusRef.current = timer.status;

    if (reduceMotion || timer.status !== "running" || timer.deadlineMs === null) {
      lastKeyRef.current = animKey;
      cancelAnimation(arcProgress);
      arcProgress.value = getTimerProgress(timer);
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

  const activeColor = timer.status === "paused" ? "#f3b23c" : "#0e7a52";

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
    timer.status === "completed" ? "Selesai" : formatTimerDisplay(displaySeconds);
  const statusLabel = getTimerStatusLabel(timer.status);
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
      borderColor: "#fbfdfc",
    }),
    [size, activeColor]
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
      accessibilityLabel={`${timer.label}, ${statusLabel}, ${displayText}`}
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
              stroke={tick.major ? "#b8c2bc" : "#d5dbd7"}
              strokeWidth={tick.major ? 1.4 : 1}
              strokeLinecap="round"
            />
          ))}
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#dfe6e1"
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
            style={{ backgroundColor: STATUS_DOT_COLORS[timer.status] }}
          />
          <AppText
            weight="semibold"
            className="text-[11px]"
            style={{ color: STATUS_TEXT_COLORS[timer.status] }}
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
          {formatDurationCaption(timer.totalMs)}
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
  const dialSize = compact ? 108 : 124;
  const isRunning = timer.status === "running";
  const isIdleUntouched =
    timer.status === "idle" && timer.remainingMs === timer.totalMs;
  const canDecrease = !isRunning && timer.totalMs > MIN_ADJUST_DURATION_MS;
  const canIncrease = !isRunning && timer.totalMs < MAX_TIMER_DURATION_MS;
  const primaryLabel = getPrimaryActionLabel(timer.status);
  const primaryAccessibilityLabel =
    timer.status === "running"
      ? `Jeda ${timer.label}`
      : timer.status === "paused"
      ? `Lanjutkan ${timer.label}`
      : timer.status === "completed"
      ? `Ulangi ${timer.label}`
      : `Mulai ${timer.label}`;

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
            <AppText
              weight="semibold"
              numberOfLines={2}
              className={`text-[15px] text-ink leading-5 ${compact ? "text-center" : ""}`}
            >
              {timer.label}
            </AppText>
            <AppText
              weight="medium"
              className={`text-[12px] text-muted mt-0.5 leading-4 ${compact ? "text-center" : ""}`}
            >
              {timer.status === "completed"
                ? "Waktu memasak selesai. Periksa hidangan Anda."
                : timer.status === "running"
                ? "Timer tetap berjalan saat berpindah tab."
                : timer.status === "paused"
                ? "Timer dijeda. Lanjutkan kapan saja."
                : "Atur durasi lalu mulai memasak."}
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
                color={isRunning ? "#1b1406" : "#fbfdfc"}
                strokeWidth={2}
              />
              <AppText
                weight="semibold"
                numberOfLines={1}
                className={`text-[13.5px] ${
                  isRunning ? "text-block-on-amber" : "text-white"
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
              accessibilityLabel={`Reset ${timer.label}`}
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
                className="min-h-[44px] min-w-[44px] h-11 px-3 rounded-full bg-card border border-line-2 flex-row items-center justify-center gap-1.5"
                accessibilityRole="button"
                accessibilityLabel={`Kurangi 1 menit pada ${timer.label}`}
              >
                <LineIcon name="minus" size={14} color="#20382e" strokeWidth={2} />
                <AppText
                  weight="semibold"
                  className="text-[12.5px] text-ink"
                  style={TABULAR_NUMS}
                >
                  1 mnt
                </AppText>
              </PressableScale>

              <PressableScale
                onPress={() => onAdjustMinutes(1)}
                disabled={!canIncrease}
                pressedScale={0.96}
                className="min-h-[44px] min-w-[44px] h-11 px-3 rounded-full bg-card border border-line-2 flex-row items-center justify-center gap-1.5"
                accessibilityRole="button"
                accessibilityLabel={`Tambah 1 menit pada ${timer.label}`}
              >
                <LineIcon name="plus" size={14} color="#20382e" strokeWidth={2} />
                <AppText
                  weight="semibold"
                  className="text-[12.5px] text-ink"
                  style={TABULAR_NUMS}
                >
                  1 mnt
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
            {`Timer lain (${otherTimers.length})`}
          </AppText>

          {otherTimers.map((item, idx) => {
            const itemDisplay =
              item.status === "completed"
                ? "Selesai"
                : formatTimerDisplay(getTimerDisplaySeconds(item));
            const itemRunning = item.status === "running";
            const itemStatusLabel = getTimerStatusLabel(item.status);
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
                  accessibilityLabel={`Fokus ke ${item.label}, ${itemStatusLabel}, ${itemDisplay}`}
                >
                  <View
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: STATUS_DOT_COLORS[item.status] }}
                  />
                  <View className="flex-1 min-w-0">
                    <AppText
                      weight="semibold"
                      numberOfLines={1}
                      className="text-[13.5px] text-ink"
                    >
                      {item.label}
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
                        ? `Jeda ${item.label}`
                        : item.status === "completed"
                        ? `Ulangi ${item.label}`
                        : `Lanjutkan ${item.label}`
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
                      color={itemRunning ? "#1b1406" : "#20382e"}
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
  const isRunning = timer.status === "running";
  const statusLabel = getTimerStatusLabel(timer.status);
  const displayText =
    timer.status === "completed"
      ? "Selesai"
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
            {timer.label}
          </AppText>
          <View className={`px-1.5 py-0.5 rounded ${STATUS_BADGE_BG[timer.status]}`}>
            <AppText
              weight="semibold"
              className="text-[10.5px]"
              style={{ color: STATUS_TEXT_COLORS[timer.status] }}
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
            ? `Jeda ${timer.label}`
            : timer.status === "completed"
            ? `Ulangi ${timer.label}`
            : `Lanjutkan ${timer.label}`
        }
      >
        <LineIcon
          name={isRunning ? "pause" : timer.status === "completed" ? "refresh" : "play"}
          size={16}
          color={isRunning ? "#1b1406" : "#fbfdfc"}
          strokeWidth={2}
        />
      </PressableScale>

      <PressableScale
        onPress={onJumpToSteps}
        pressedScale={0.96}
        className="min-h-[44px] min-w-[44px] h-11 px-3 rounded-full bg-card border border-line-2 items-center justify-center flex-shrink-0"
        accessibilityRole="button"
        accessibilityLabel={`Lihat timer ${timer.label} di tab langkah`}
      >
        <AppText weight="semibold" className="text-[12.5px] text-primary-text">
          Lihat
        </AppText>
      </PressableScale>
    </View>
  );
};
