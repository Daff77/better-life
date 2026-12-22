import "react-native-gesture-handler";
import React, { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { SplashScreen, Stack } from "expo-router";
import { useFonts } from "expo-font";
import { QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { queryClient } from "@/lib/queryClient";
import { useAuthStore } from "@/stores/useAuthStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { CookingTimerEffects } from "@/components/CookingTimerEffects";
import { ThemeProvider, useTheme } from "@/components/ThemeProvider";
import { LaunchTransition } from "@/components/ui/LaunchTransition";
import { AppDialogHost } from "@/components/ui/AppDialog";
import { SheetBackground } from "@/components/ui/SheetBackdrop";
import "../styles/global.css";
import "@/lib/nativewindInterop";

const SPLASH_SAFETY_TIMEOUT_MS = 2000;
const ROOT_CONTAINER_STYLE = { flex: 1 } as const;

function RootNavigator({ onReady }: { onReady: () => void }) {
  const { colors } = useTheme();
  const stackOptions = React.useMemo(
    () => ({
      headerShown: false,
      animation: (Platform.OS === "android" ? "none" : "slide_from_right") as "none" | "slide_from_right",
      contentStyle: { backgroundColor: colors.canvas },
    }),
    [colors.canvas]
  );

  return (
    <>
      <SheetBackground>
        <Stack screenOptions={stackOptions}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="(onboarding)" options={{ headerShown: false }} />
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" options={{ headerShown: false }} />
        </Stack>
        <AppDialogHost />
      </SheetBackground>
      <CookingTimerEffects />
      {Platform.OS === "android" && <LaunchTransition onReady={onReady} />}
    </>
  );
}

if (__DEV__) {
  // Filter out benign React Native, Reanimated, and dependency warnings from terminal/console
  const IGNORED_WARNING_SUBSTRINGS = [
    "pointerEvents",
    "[Reanimated]",
    "react-native-svg",
    "NativeWind",
    "Non-serializable",
    "Sending `onAnimatedValueUpdate`",
    "Overriding previous layout animation",
    "Support for defaultProps",
    "expo-notifications",
  ];

  const originalWarn = console.warn;
  console.warn = (...args: any[]) => {
    const message = typeof args[0] === "string" ? args[0] : "";
    if (IGNORED_WARNING_SUBSTRINGS.some((substr) => message.includes(substr))) {
      return;
    }
    originalWarn(...args);
  };
}

// Prevent auto-hiding the splash screen until assets and initial auth hydration are ready
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    "Urbanist-Regular": require("../assets/fonts/Urbanist-Regular.ttf"),
    "Urbanist-Medium": require("../assets/fonts/Urbanist-Medium.ttf"),
    "Urbanist-SemiBold": require("../assets/fonts/Urbanist-SemiBold.ttf"),
    "Urbanist-Bold": require("../assets/fonts/Urbanist-Bold.ttf"),
    "Urbanist-ExtraBold": require("../assets/fonts/Urbanist-ExtraBold.ttf"),
  });
  const isAuthLoading = useAuthStore((state) => state.isLoading);
  const isPreferencesHydrated = usePreferencesStore((state) => state.isHydrated);
  const [splashSafetyTimedOut, setSplashSafetyTimedOut] = useState(false);
  const hasHiddenSplashRef = useRef(false);

  useEffect(() => {
    void useAuthStore.getState().initializeAuth();
    void usePreferencesStore.getState().hydratePreferences();
    // Account-specific hydration is completed by initializeAuth before screens receive the session.
  }, []);

  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    if (fontsReady && !isAuthLoading && isPreferencesHydrated) return;
    const timer = setTimeout(() => {
      setSplashSafetyTimedOut(true);
    }, SPLASH_SAFETY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [fontsReady, isAuthLoading, isPreferencesHydrated]);

  const isAppReady =
    (fontsReady && !isAuthLoading && isPreferencesHydrated) || splashSafetyTimedOut;

  const hideSplash = React.useCallback(() => {
    if (hasHiddenSplashRef.current) return;
    hasHiddenSplashRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (isAppReady && Platform.OS !== "android") hideSplash();
  }, [isAppReady, hideSplash]);

  if (!isAppReady) {
    return null;
  }

  return (
    <GestureHandlerRootView style={ROOT_CONTAINER_STYLE}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <RootNavigator onReady={hideSplash} />
        </ThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
