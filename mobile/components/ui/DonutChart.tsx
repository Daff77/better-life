import React, { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useTheme } from "@/components/ThemeProvider";
import { MotionCurves, MotionDurations } from "@/constants/AnimationTokens";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const easeOut = Easing.bezier(...MotionCurves.out);
const SVG_ROTATE_STYLE = { transform: [{ rotate: "-90deg" }] } as const;
const POINTER_NONE_STYLE = { pointerEvents: "none" } as const;

export interface DonutSegment {
  key: string;
  value: number;
  color: string;
}

export interface DonutChartProps {
  segments: DonutSegment[];
  /** Full-circle reference. When the segment sum exceeds it, the ring fills completely. */
  total: number;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  /** Visual gap between adjacent segments, in px along the arc. */
  gap?: number;
  children?: React.ReactNode;
  accessibilityLabel?: string;
}

const DonutArc: React.FC<{
  progress: SharedValue<number>;
  start: number;
  fraction: number;
  color: string;
  radius: number;
  circumference: number;
  center: number;
  strokeWidth: number;
  gap: number;
  reduceMotion: boolean;
}> = React.memo(({
  progress,
  start,
  fraction,
  color,
  radius,
  circumference,
  center,
  strokeWidth,
  gap,
  reduceMotion,
}) => {
  const animatedStart = useSharedValue(start);
  const animatedFraction = useSharedValue(fraction);
  const prevStartRef = useRef(start);
  const prevFractionRef = useRef(fraction);
  const prevReduceMotionRef = useRef(reduceMotion);

  useEffect(() => {
    const valuesChanged =
      prevStartRef.current !== start || prevFractionRef.current !== fraction;
    const motionChanged = prevReduceMotionRef.current !== reduceMotion;

    if (!valuesChanged && !motionChanged) {
      return;
    }

    prevStartRef.current = start;
    prevFractionRef.current = fraction;
    prevReduceMotionRef.current = reduceMotion;

    if (reduceMotion) {
      cancelAnimation(animatedStart);
      cancelAnimation(animatedFraction);
      animatedStart.value = start;
      animatedFraction.value = fraction;
      return;
    }

    const timing = {
      duration: MotionDurations.fill,
      easing: easeOut,
    };
    animatedStart.value = withTiming(start, timing);
    animatedFraction.value = withTiming(fraction, timing);
  }, [start, fraction, reduceMotion, animatedStart, animatedFraction]);

  useEffect(() => {
    return () => {
      cancelAnimation(animatedStart);
      cancelAnimation(animatedFraction);
    };
  }, [animatedStart, animatedFraction]);

  const animatedProps = useAnimatedProps(() => {
    const sweep = progress.value;
    const len = Math.max(0, animatedFraction.value * circumference * sweep - gap);
    return {
      strokeDasharray: `${len} ${circumference}`,
      strokeDashoffset: -animatedStart.value * circumference * sweep,
      strokeOpacity: len > 0.5 ? 1 : 0,
    };
  }, [circumference, gap]);

  return (
    <AnimatedCircle
      cx={center}
      cy={center}
      r={radius}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="butt"
      fill="none"
      animatedProps={animatedProps}
    />
  );
});

DonutArc.displayName = "DonutArc";

/**
 * Multi-segment donut. Each segment is drawn as an arc proportional to `value / total`,
 * sweeping in clockwise from 12 o'clock on mount and morphing smoothly on live updates.
 */
export const DonutChart: React.FC<DonutChartProps> = React.memo(({
  segments,
  total,
  size = 132,
  strokeWidth = 14,
  trackColor,
  gap = 2.5,
  children,
  accessibilityLabel,
}) => {
  const { colors } = useTheme();
  const resolvedTrackColor = trackColor ?? colors.macroTrack;
  const reduceMotion = Boolean(useReducedMotion());
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  const arcs = useMemo(() => {
    const visibleCount = segments.filter((s) => s.value > 0).length;
    const sum = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
    const denom = Math.max(total, sum, 1);
    const effectiveGap = visibleCount > 1 ? gap : 0;

    let cursor = 0;
    return segments.map((s) => {
      const safeVal = Math.max(0, s.value);
      const fraction = safeVal / denom;
      const start = cursor;
      cursor += fraction;
      return {
        key: s.key,
        color: s.color,
        start,
        fraction,
        gap: safeVal > 0 ? effectiveGap : 0,
      };
    });
  }, [segments, total, gap]);

  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const hasAnimatedSweepRef = useRef(false);
  const prevReduceMotionRef = useRef(reduceMotion);

  useEffect(() => {
    if (
      hasAnimatedSweepRef.current &&
      prevReduceMotionRef.current === reduceMotion
    ) {
      return;
    }
    hasAnimatedSweepRef.current = true;
    prevReduceMotionRef.current = reduceMotion;

    if (reduceMotion) {
      cancelAnimation(progress);
      progress.value = 1;
      return;
    }

    progress.value = withTiming(1, {
      duration: MotionDurations.fill,
      easing: easeOut,
    });
  }, [reduceMotion, progress]);

  useEffect(() => {
    return () => cancelAnimation(progress);
  }, [progress]);

  const containerStyle = useMemo(() => ({ width: size, height: size }), [size]);

  return (
    <View
      style={containerStyle}
      className="items-center justify-center"
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Svg width={size} height={size} style={SVG_ROTATE_STYLE}>
        <Circle cx={center} cy={center} r={radius} stroke={resolvedTrackColor} strokeWidth={strokeWidth} fill="none" />
        {arcs.map((arc) => (
          <DonutArc
            key={arc.key}
            progress={progress}
            start={arc.start}
            fraction={arc.fraction}
            color={arc.color}
            radius={radius}
            circumference={circumference}
            center={center}
            strokeWidth={strokeWidth}
            gap={arc.gap}
            reduceMotion={reduceMotion}
          />
        ))}
      </Svg>
      <View style={POINTER_NONE_STYLE} className="absolute items-center justify-center">
        {children}
      </View>
    </View>
  );
});

DonutChart.displayName = "DonutChart";
