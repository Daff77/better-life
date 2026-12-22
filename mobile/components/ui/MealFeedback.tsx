import React, { useEffect } from "react";
import { Platform } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  AnimationEasings,
  AnimationTimings,
  MotionCurves,
  MotionDurations,
} from "@/constants/AnimationTokens";
import { AnimatedPressable, type InteropAnimatedPressableProps } from "@/lib/nativewindInterop";
import { LineIcon, type LineIconProps } from "./LineIcon";
import { webPressableState } from "./PressableScale";

const easeOut = Easing.bezier(...MotionCurves.out);

/** Opt in on the fixed meal controls, keeping long lists free of per-row worklets. */
export function MealPressable({
  pressedScale = 0.97,
  className,
  disabled,
  onPressIn,
  onPressOut,
  ...props
}: InteropAnimatedPressableProps & { pressedScale?: number }) {
  const reduced = useReducedMotion();
  const press = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - 0.1 * press.value,
    transform: [{ scale: reduced ? 1 : 1 - (1 - pressedScale) * press.value }],
  }));

  useEffect(() => {
    if (disabled) press.value = 0;
  }, [disabled, press]);

  return (
    <AnimatedPressable
      {...webPressableState(props)}
      {...props}
      disabled={disabled}
      className={`${Platform.OS === "web" ? "cursor-pointer select-none" : ""} ${className ?? ""}`}
      animatedStyle={disabled ? { opacity: 0.45 } : style}
      onPressIn={(event) => {
        press.value = reduced ? 1 : withTiming(1, { duration: AnimationTimings.microFast, easing: easeOut });
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        press.value = reduced ? 0 : withSpring(0, AnimationEasings.pressSpringConfig);
        onPressOut?.(event);
      }}
    />
  );
}

export function MealCheck(props: Omit<LineIconProps, "name">) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    progress.value = reduced ? 1 : withTiming(1, { duration: MotionDurations.micro, easing: easeOut });
  }, [progress, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.72 + 0.28 * progress.value }],
  }));
  return (
    <Animated.View style={style}>
      <LineIcon name="check" {...props} />
    </Animated.View>
  );
}
