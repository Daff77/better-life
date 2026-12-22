import React, { useCallback, useEffect, useRef } from "react";
import { LayoutChangeEvent, View, ViewProps } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/components/ThemeProvider";
import { MotionCurves, MotionDurations } from "@/constants/AnimationTokens";

const easeOut = Easing.bezier(...MotionCurves.out);

export interface ProgressBarProps extends ViewProps {
  progress: number; // 0 to 1 or 0 to 100
  color?: string;
  backgroundColor?: string;
  height?: number;
}

export const ProgressBar: React.FC<ProgressBarProps> = React.memo(({
  progress,
  color,
  backgroundColor,
  height = 6,
  className,
  style,
  onLayout,
  ...props
}) => {
  const { colors } = useTheme();
  const resolvedColor = color ?? colors.primary;
  const resolvedBg = backgroundColor ?? colors.macroTrack;
  const reduceMotion = Boolean(useReducedMotion());
  // Normalize progress between 0 and 100
  const safeProgress = Number.isFinite(progress) ? progress : 0;
  const normalized =
    safeProgress > 1
      ? Math.min(100, safeProgress)
      : Math.min(100, Math.max(0, safeProgress * 100));
  const targetRatio = normalized / 100;

  const trackWidthSV = useSharedValue(0);
  const animatedRatio = useSharedValue(reduceMotion ? targetRatio : 0);
  const hasAnimatedMountRef = useRef(false);
  const prevTargetRatioRef = useRef(targetRatio);
  const prevReduceMotionRef = useRef(reduceMotion);

  useEffect(() => {
    const isFirstSync = !hasAnimatedMountRef.current;
    const ratioChanged = prevTargetRatioRef.current !== targetRatio;
    const motionChanged = prevReduceMotionRef.current !== reduceMotion;

    if (!isFirstSync && !ratioChanged && !motionChanged) {
      return;
    }

    hasAnimatedMountRef.current = true;
    prevTargetRatioRef.current = targetRatio;
    prevReduceMotionRef.current = reduceMotion;

    if (reduceMotion) {
      cancelAnimation(animatedRatio);
      animatedRatio.value = targetRatio;
      return;
    }

    animatedRatio.value = withTiming(targetRatio, {
      duration: MotionDurations.fill,
      easing: easeOut,
    });
  }, [targetRatio, animatedRatio, reduceMotion]);

  useEffect(() => {
    return () => {
      cancelAnimation(animatedRatio);
    };
  }, [animatedRatio]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const width = event.nativeEvent.layout.width;
      if (width > 0 && width !== trackWidthSV.value) {
        trackWidthSV.value = width;
      }
      onLayout?.(event);
    },
    [onLayout, trackWidthSV]
  );

  // GPU-composited translateX once container width is measured; width% fallback before first layout
  const animatedStyle = useAnimatedStyle(() => {
    const ratio = Math.max(0, Math.min(1, animatedRatio.value));
    const measuredWidth = trackWidthSV.value;
    if (measuredWidth <= 0) {
      return {
        width: `${Math.round(ratio * 100)}%`,
        transform: [{ translateX: 0 }],
      };
    }
    return {
      width: measuredWidth,
      transform: [{ translateX: -measuredWidth * (1 - ratio) }],
    };
  });

  return (
    <View
      onLayout={handleLayout}
      style={[{ height, borderRadius: height / 2, backgroundColor: resolvedBg }, style]}
      className={`w-full overflow-hidden ${className || ""}`}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(normalized) }}
      {...props}
    >
      <Animated.View
        style={[
          {
            backgroundColor: resolvedColor,
            height: "100%",
            borderRadius: height / 2,
          },
          animatedStyle,
        ]}
      />
    </View>
  );
});

ProgressBar.displayName = "ProgressBar";
