import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/components/ThemeProvider";

const timelineEnd = 1080;
const playbackDurationMs = 1300;

// Both halves of the supplied sprout share a pivot at the top of the stem.
function Leaf({ right = false, color }: { right?: boolean; color: string }) {
  return (
    <Svg width={100} height={100} viewBox="0 0 240 240">
      <Path
        transform={right ? "translate(240 0) scale(-1 1)" : undefined}
        d="M120 122 C108 83 78 100 57 77 C60 138 111 111 120 153"
        stroke={color}
        strokeWidth={10}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function Glint({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path fill="#efad34" d="M12 0Q13 11 24 12Q13 13 12 24Q11 13 0 12Q11 11 12 0Z" />
    </Svg>
  );
}

/** A single UI-thread timeline, mounted over the first route on Android only. */
export function LaunchTransition({ onReady }: { onReady: () => void }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [laidOut, setLaidOut] = useState(false);
  const [finished, setFinished] = useState(false);
  const time = useSharedValue(0);

  useEffect(() => {
    if (finished || reduced) {
      onReady();
      return;
    }
    // Also release the native splash if the first layout or completion event is lost.
    const fallback = setTimeout(() => {
      onReady();
      setFinished(true);
    }, laidOut ? playbackDurationMs + 400 : 400);
    if (laidOut) {
      onReady();
      time.value = withTiming(timelineEnd, { duration: playbackDurationMs, easing: Easing.linear }, (done) => {
        if (done) runOnJS(setFinished)(true);
      });
    }
    return () => {
      clearTimeout(fallback);
      cancelAnimation(time);
    };
  }, [finished, laidOut, onReady, reduced, time]);

  const overlay = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [840, timelineEnd], [1, 0], "clamp"),
  }));
  const mark = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(time.value, [0, 120, 460, 640, timelineEnd], [0, 3, -27, -24, -24]) },
      { scale: interpolate(time.value, [0, 120, 440, 640, timelineEnd], [1, 0.94, 1.36, 1.28, 1.28]) },
    ],
  }));
  const left = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(time.value, [0, 125, 370, 575], [0, 15, -4, 0], "clamp")}deg` }],
  }));
  const right = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(time.value, [0, 150, 405, 610], [0, -15, 4, 0], "clamp")}deg` }],
  }));
  const seed = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(time.value, [0, 115, 335, 530, 650], [0, 1, -13, 1, 0], "clamp") },
    ],
  }));
  const light = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [220, 350, 490, 725], [0, 1, 1, 0], "clamp"),
    transform: [{ scale: interpolate(time.value, [220, 650], [0.55, 1.12], "clamp") }],
  }));
  const name = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [265, 540], [0, 1], "clamp"),
    transform: [{ translateY: interpolate(time.value, [265, 460, 600], [12, 1, 0], "clamp") }],
  }));

  if (reduced || finished) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: colors.canvas }, overlay]}
      onLayout={() => setLaidOut(true)}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => setFinished(true)} />
      <Animated.View pointerEvents="none" style={[styles.mark, mark]}>
        <View style={[styles.stem, { backgroundColor: colors.primary }]} />
        <Animated.View style={[styles.leaf, left]}><Leaf color={colors.primary} /></Animated.View>
        <Animated.View style={[styles.leaf, right]}><Leaf right color={colors.primary} /></Animated.View>
        <Animated.View style={[styles.seed, seed, { backgroundColor: colors.primary }]} />
        <Animated.View style={[StyleSheet.absoluteFill, light]}>
          <View style={styles.sun}><Glint size={13} /></View>
          <View style={styles.star}><Glint size={8} /></View>
        </Animated.View>
      </Animated.View>
      <Animated.Text pointerEvents="none" maxFontSizeMultiplier={1.4} style={[styles.name, { color: colors.ink }, name]}>
        Better<Text style={{ color: colors.primary }}> Life</Text>
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: "center", justifyContent: "center", zIndex: 10 },
  mark: { width: 100, height: 100 },
  leaf: { ...StyleSheet.absoluteFill, transformOrigin: "50% 64%" },
  stem: { position: "absolute", top: 62, left: 48, width: 4, height: 11, borderRadius: 2 },
  seed: { position: "absolute", top: 27, left: 45, width: 10, height: 10, borderRadius: 5 },
  sun: { position: "absolute", right: 15, top: 11 },
  star: { position: "absolute", left: 8, top: 19 },
  name: { position: "absolute", top: "50%", marginTop: 23, fontFamily: "Urbanist-Bold", fontSize: 30, letterSpacing: -1 },
});
