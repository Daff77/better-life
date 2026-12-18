export type EntrySplashRoute = "/(auth)/get-started" | "/(onboarding)" | "/(app)/(tabs)";

export function resolveEntrySplashRoute(state: {
  isLoading: boolean;
  isAuthenticated: boolean;
  onboardingCompleted: boolean;
}): EntrySplashRoute | null {
  if (state.isLoading) return null;
  if (!state.isAuthenticated) {
    return "/(auth)/get-started";
  }
  if (!state.onboardingCompleted) {
    return "/(onboarding)";
  }
  return "/(app)/(tabs)";
}
