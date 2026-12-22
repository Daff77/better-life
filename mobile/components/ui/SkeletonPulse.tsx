import React, { useEffect, useMemo } from "react";
import { DimensionValue, StyleProp, ViewStyle } from "react-native";
import {
  Easing,
  SharedValue,
  cancelAnimation,
  makeMutable,
  useAnimatedStyle,
  useReducedMotion,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { AnimatedView } from "@/lib/nativewindInterop";
import { useTheme } from "@/components/ThemeProvider";
import { MotionCurves } from "@/constants/AnimationTokens";

export interface SkeletonPulseProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

const inOutEase = Easing.bezier(...MotionCurves.inOut);
const MIN_OPACITY = 0.45;
const MAX_OPACITY = 0.88;
const REDUCED_MOTION_OPACITY = 0.65;

let sharedPulseOpacity: SharedValue<number> | null = null;
let activePulseSubscribers = 0;

function ensureSharedPulse(): SharedValue<number> {
  if (!sharedPulseOpacity) {
    sharedPulseOpacity = makeMutable(MIN_OPACITY);
  }
  return sharedPulseOpacity;
}

export function subscribeSharedSkeletonPulse(): SharedValue<number> {
  const pulse = ensureSharedPulse();
  activePulseSubscribers += 1;
  if (activePulseSubscribers === 1) {
    pulse.value = MIN_OPACITY;
    pulse.value = withRepeat(
      withTiming(MAX_OPACITY, { duration: 750, easing: inOutEase }),
      -1,
      true
    );
  }
  return pulse;
}

export function unsubscribeSharedSkeletonPulse(): void {
  activePulseSubscribers = Math.max(0, activePulseSubscribers - 1);
  if (activePulseSubscribers === 0 && sharedPulseOpacity) {
    cancelAnimation(sharedPulseOpacity);
    sharedPulseOpacity.value = MIN_OPACITY;
  }
}

export function getActiveSkeletonPulseSubscribersForTests(): number {
  return activePulseSubscribers;
}

/**
 * Calm shimmerless skeleton placeholder pulsing gently between 0.45 and 0.88 opacity
 * (static 0.65 opacity when reduced motion is enabled). Uses a single shared Reanimated
 * driver across all mounted instances so lists of skeletons do not spawn N worklet loops.
 */
export const SkeletonPulse: React.FC<SkeletonPulseProps> = React.memo(({
  width = "100%",
  height = 16,
  borderRadius = 12,
  className = "",
  style,
}) => {
  const { colors } = useTheme();
  const reduceMotion = Boolean(useReducedMotion());
  const sharedPulse = useMemo(() => ensureSharedPulse(), []);

  useEffect(() => {
    if (reduceMotion) {
      return;
    }
    subscribeSharedSkeletonPulse();
    return () => {
      unsubscribeSharedSkeletonPulse();
    };
  }, [reduceMotion]);

  const animatedStyle = useAnimatedStyle(
    () => ({
      opacity: reduceMotion ? REDUCED_MOTION_OPACITY : sharedPulse.value,
    }),
    [reduceMotion, sharedPulse]
  );

  const combinedStyle = useMemo(
    () => [
      {
        width,
        height,
        borderRadius,
        backgroundColor: colors.skeleton,
      },
      style,
    ],
    [width, height, borderRadius, colors.skeleton, style]
  );

  return (
    <AnimatedView
      animatedStyle={animatedStyle}
      className={className}
      style={combinedStyle}
    />
  );
});

SkeletonPulse.displayName = "SkeletonPulse";
