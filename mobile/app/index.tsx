import React, { useEffect } from "react";
import { Image, Platform, View } from "react-native";
import { Redirect } from "expo-router";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AppText } from "@/components/ui";
import { BrandImages } from "@/constants/Assets";
import {
  AnimationEasings,
  MotionCurves,
  MotionDurations,
} from "@/constants/AnimationTokens";
import { resolveEntrySplashRoute } from "@/lib/entrySplashRoute";
import { useAuthStore } from "@/stores/useAuthStore";
import { useTranslation } from "@/lib/i18n";

const easeOut = Easing.bezier(...MotionCurves.out);
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const WORDMARK_STYLE = { width: 248, height: 82 } as const;
const LOGO_CONTAINER_STYLE = { alignItems: "center", zIndex: 2 } as const;
const HINT_CONTAINER_STYLE = {
  position: "absolute",
  bottom: 40,
  alignItems: "center",
  zIndex: 3,
} as const;

export default function SplashScreen() {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);
  const onboardingCompleted = useAuthStore((state) => state.onboardingCompleted);

  const targetRoute = resolveEntrySplashRoute({
    isLoading,
    isAuthenticated,
    onboardingCompleted,
  });

  // Reanimated shared values running on the UI thread (used only if splash UI is displayed while loading)
  const logoScale = useSharedValue(reduceMotion ? 1 : 0.92);
  const logoOpacity = useSharedValue(0);
  const hintOpacity = useSharedValue(0);

  useEffect(() => {
    if (!isLoading) return;
    if (reduceMotion) {
      logoScale.value = 1;
      logoOpacity.value = withTiming(1, { duration: 120, easing: easeOut });
      hintOpacity.value = withDelay(
        200,
        withTiming(1, { duration: MotionDurations.micro, easing: easeOut })
      );
    } else {
      logoScale.value = withDelay(
        80,
        withSpring(1, AnimationEasings.entranceSpringConfig)
      );
      logoOpacity.value = withDelay(
        80,
        withTiming(1, { duration: 320, easing: easeOut })
      );
      hintOpacity.value = withDelay(
        560,
        withTiming(1, { duration: 280, easing: easeOut })
      );
    }

    return () => {
      cancelAnimation(logoScale);
      cancelAnimation(logoOpacity);
      cancelAnimation(hintOpacity);
    };
  }, [isLoading, hintOpacity, logoOpacity, logoScale, reduceMotion]);

  const logoAnimatedStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: reduceMotion ? [] : [{ scale: logoScale.value }],
  }));

  const hintAnimatedStyle = useAnimatedStyle(() => ({
    opacity: hintOpacity.value,
  }));

  if (targetRoute) {
    return <Redirect href={targetRoute} />;
  }

  return (
    <View className="flex-1 bg-canvas items-center justify-center relative">
      {/* Brand Logo & Name */}
      <Animated.View style={[LOGO_CONTAINER_STYLE, logoAnimatedStyle]}>
        <Image
          source={BrandImages.wordmarkPng}
          style={WORDMARK_STYLE}
          resizeMode="contain"
          fadeDuration={ANDROID_ZERO_FADE}
          accessibilityLabel="Better Life Logo"
        />
      </Animated.View>

      <Animated.View style={[HINT_CONTAINER_STYLE, hintAnimatedStyle]}>
        <AppText weight="semibold" className="text-sm text-muted tracking-wide">
          {t("splash.loading")}</AppText>
      </Animated.View>
    </View>
  );
}
