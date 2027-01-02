import React, { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AppText } from "./AppText";
import { useTheme } from "@/components/ThemeProvider";
import {
  AnimationEasings,
  MotionCurves,
  MotionDurations,
} from "@/constants/AnimationTokens";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const easeOut = Easing.bezier(...MotionCurves.out);
const SVG_ROTATE_STYLE = { transform: [{ rotate: "-90deg" }] } as const;
const POINTER_NONE_STYLE = { pointerEvents: "none" } as const;

export interface ProgressRingProps {
  progress: number; // 0 to 100
  size?: number;
  strokeWidth?: number;
  color?: string;
  backgroundColor?: string;
  label?: string;
  showPercent?: boolean;
  textColor?: string;
  labelColor?: string;
  children?: React.ReactNode;
}

export const ProgressRing: React.FC<ProgressRingProps> = React.memo(({
  progress,
  size = 124,
  strokeWidth = 10,
  color,
  backgroundColor,
  label = "Progress",
  showPercent = true,
  textColor,
  labelColor,
  children,
}) => {
  const { colors } = useTheme();
  const resolvedColor = color ?? colors.primary;
  const resolvedBg = backgroundColor ?? colors.macroTrack;
  const reduceMotion = useLiveReducedMotion() !== false;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedProgress = Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0));

  const animatedProgress = useSharedValue(reduceMotion ? clampedProgress : 0);
  const ringScale = useSharedValue(1);
  const hasAnimatedMountRef = useRef(false);
  const prevProgressRef = useRef(clampedProgress);
  const prevReduceMotionRef = useRef(reduceMotion);

  useEffect(() => {
    const isFirstSync = !hasAnimatedMountRef.current;
    const progressChanged = prevProgressRef.current !== clampedProgress;
    const motionChanged = prevReduceMotionRef.current !== reduceMotion;

    if (!isFirstSync && !progressChanged && !motionChanged) {
      return;
    }

    const previousProgress = prevProgressRef.current;
    hasAnimatedMountRef.current = true;
    prevProgressRef.current = clampedProgress;
    prevReduceMotionRef.current = reduceMotion;

    if (reduceMotion) {
      cancelAnimation(animatedProgress);
      cancelAnimation(ringScale);
      animatedProgress.value = clampedProgress;
      ringScale.value = 1;
      return;
    }

    // Ease-out fill: the arc jumps toward the new value first, then settles,
    // so logging a meal reads as immediate feedback.
    animatedProgress.value = withTiming(clampedProgress, {
      duration: MotionDurations.fill,
      easing: easeOut,
      reduceMotion: ReduceMotion.Never,
    });

    if (previousProgress < 100 && clampedProgress >= 100) {
      ringScale.value = withSequence(
        withTiming(1.045, {
          duration: 140,
          easing: easeOut,
          reduceMotion: ReduceMotion.Never,
        }),
        withSpring(1, { ...AnimationEasings.celebrationSpringConfig, reduceMotion: ReduceMotion.Never })
      );
    }
  }, [clampedProgress, animatedProgress, ringScale, reduceMotion]);

  useEffect(() => {
    return () => {
      cancelAnimation(animatedProgress);
      cancelAnimation(ringScale);
    };
  }, [animatedProgress, ringScale]);

  const animatedProps = useAnimatedProps(() => {
    const strokeDashoffset = circumference - (animatedProgress.value / 100) * circumference;
    return {
      strokeDashoffset,
      // A round linecap paints a stray dot at 0%; hide the arc until it has length.
      strokeOpacity: animatedProgress.value > 0.4 ? 1 : 0,
    };
  }, [circumference]);

  const ringPulseStyle = useAnimatedStyle(
    () => ({
      transform: [{ scale: reduceMotion ? 1 : ringScale.value }],
    }),
    [reduceMotion]
  );

  const containerStyle = useMemo(() => ({ width: size, height: size }), [size]);
  const isCompact = size <= 84;

  return (
    <View style={containerStyle} className="items-center justify-center">
      <Animated.View style={ringPulseStyle}>
        <Svg width={size} height={size} style={SVG_ROTATE_STYLE}>
          {/* Background Track */}
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={resolvedBg}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {/* Active Animated Progress Arc */}
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={resolvedColor}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={animatedProps}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </Animated.View>

      {/* Center Value & Label */}
      <View style={POINTER_NONE_STYLE} className="absolute items-center justify-center">
        {children ? (
          children
        ) : (
          <>
            {showPercent && (
              <AppText
                weight="black"
                className={isCompact ? "text-base sm:text-lg text-ink" : "text-2xl text-ink"}
                style={[
                  { fontVariant: ["tabular-nums"] },
                  textColor ? { color: textColor } : undefined,
                ]}
              >
                {Math.round(clampedProgress)}%
              </AppText>
            )}
            {Boolean(label) && (
              <AppText
                weight="medium"
                className={isCompact ? "text-[9px] text-muted" : "text-xs mt-0.5 text-muted"}
                style={labelColor ? { color: labelColor } : undefined}
              >
                {label}
              </AppText>
            )}
          </>
        )}
      </View>
    </View>
  );
});

ProgressRing.displayName = "ProgressRing";

