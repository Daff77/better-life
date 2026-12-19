import React, { useEffect, useState } from "react";
import { Image, StyleSheet } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { MotionCurves, MotionDurations } from "@/constants/AnimationTokens";

const easeOut = Easing.bezier(...MotionCurves.out);

/** Continue the Android splash over the already mounting route, once per cold start. */
export function LaunchTransition({ onReady }: { onReady: () => void }) {
  const reduced = useReducedMotion();
  const [loaded, setLoaded] = useState(false);
  const [finished, setFinished] = useState(false);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (finished) return;
    if (reduced) {
      onReady();
      return;
    }
    if (!loaded) {
      // Never leave the native splash covering the app if the image fails to decode.
      const fallback = setTimeout(() => {
        onReady();
        setFinished(true);
      }, 400);
      return () => clearTimeout(fallback);
    }

    onReady();
    scale.value = withTiming(1.12, { duration: 480, easing: easeOut });
    opacity.value = withDelay(
      MotionDurations.enter,
      withTiming(0, { duration: MotionDurations.enter, easing: easeOut }, (done) => {
        if (done) runOnJS(setFinished)(true);
      })
    );
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
    };
  }, [finished, loaded, reduced, onReady, scale, opacity]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  if (reduced || finished) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.overlay, overlayStyle]}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <Animated.View style={logoStyle}>
        <Image
          source={require("../../assets/splash-icon.png")}
          style={styles.logo}
          resizeMode="contain"
          fadeDuration={0}
          onLoad={() => setLoaded(true)}
          onError={() => {
            onReady();
            setFinished(true);
          }}
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#edf1ee",
    zIndex: 1,
  },
  logo: { width: 100, height: 100 },
});
