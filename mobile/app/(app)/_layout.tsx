import React from "react";
import { View, Platform, ActivityIndicator } from "react-native";
import { Redirect, Stack } from "expo-router";
import { useStepTracking } from "@/hooks/useStepTracking";
import { useActivityIdentity } from "@/hooks/useActivityIdentity";
import { useAuthStore } from "@/stores/useAuthStore";
import { useJournalStore } from "@/stores/useJournalStore";
import { NotificationResponseEffects } from "@/components/NotificationResponseEffects";
import { StreakCelebration } from "@/components/StreakCelebration";
import { useTheme } from "@/components/ThemeProvider";

function AuthenticatedStepTracking() {
  useStepTracking();
  const { account, date } = useActivityIdentity();
  const previous = React.useRef({ account, date });
  React.useEffect(() => {
    const last = previous.current;
    previous.current = { account, date };
    const journal = useJournalStore.getState();
    // Follow midnight only when the user was viewing today's journal.
    if (last.account === account && last.date !== date && journal.activeDate === last.date) {
      journal.setActiveDate(date);
    }
  }, [account, date]);
  return null;
}

export default function AppLayout() {
  const { colors } = useTheme();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  if (isLoading) {
    return (
      <View className="flex-1 bg-canvas items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/get-started" />;
  }

  return (
    <View className="flex-1 overflow-hidden bg-canvas" style={{ flex: 1, overflow: "hidden" }}>
      <AuthenticatedStepTracking />
      <NotificationResponseEffects />
      <StreakCelebration />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: Platform.OS === "android" ? "none" : "slide_from_right",
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="recipe-detail" options={{ headerShown: false }} />
        <Stack.Screen name="meal-planner" options={{ headerShown: false }} />
        <Stack.Screen name="analytics" options={{ headerShown: false }} />
        <Stack.Screen name="assistant" options={{ headerShown: false }} />
        <Stack.Screen name="food-posts" options={{ headerShown: false }} />
        <Stack.Screen name="moderation" options={{ headerShown: false }} />
        <Stack.Screen name="community" options={{ headerShown: false }} />
        <Stack.Screen name="reminders" options={{ headerShown: false }} />
        <Stack.Screen name="streak" options={{ headerShown: false }} />
        <Stack.Screen name="steps" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="food-preferences" options={{ headerShown: false }} />
        <Stack.Screen name="account-data" options={{ headerShown: false }} />
        <Stack.Screen name="help" options={{ headerShown: false }} />
        <Stack.Screen name="upgrade" options={{ headerShown: false, presentation: "modal" }} />
      </Stack>
    </View>
  );
}
