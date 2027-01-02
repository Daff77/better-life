import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, StatusBar, View, type ViewStyle } from "react-native";
import { useRouter } from "expo-router";
import { AppText } from "./ui/AppText";
import { FadeInView } from "./ui/FadeInView";
import { LineIcon } from "./ui/LineIcon";
import { Mascot, useTunasMode } from "./ui/Mascot";
import { PressableScale } from "./ui/PressableScale";
import { useTheme } from "@/components/ThemeProvider";
import { MOCK_RECIPES } from "@/data/mockRecipes";
import { getCookingTimerDisplayLabel } from "@/lib/cookingTimer";
import { useTranslation } from "@/lib/i18n";
import { useAuthStore } from "@/stores/useAuthStore";
import { useCookingTimerStore } from "@/stores/useCookingTimerStore";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import { useReminderStore } from "@/stores/useReminderStore";

interface CompletionBannerState {
  seq: number;
  recipeId: string;
  timerLabel: string;
  recipeTitle: string | null;
}

const OVERLAY_CONTAINER_STYLE: ViewStyle = {
  position: "absolute",
  left: 0,
  right: 0,
  top: 0,
  zIndex: 999,
  alignItems: "center",
  paddingHorizontal: 16,
  pointerEvents: "box-none",
};

/**
 * Global foreground/background cooking timer reconciler and completion banner presenter.
 */
export function CookingTimerEffects(): React.ReactElement | null {
  const router = useRouter();
  const { language, t } = useTranslation();
  const { colors } = useTheme();
  const tunasMode = useTunasMode();
  const bannerCardStyle = useMemo<ViewStyle>(
    () => ({ boxShadow: colors.floatShadow } as ViewStyle),
    [colors.floatShadow]
  );
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const timers = useCookingTimerStore((state) => state.timers);
  const isHydrated = useCookingTimerStore((state) => state.isHydrated);
  const lastEvent = useCookingTimerStore((state) => state.lastEvent);
  const reconcileAll = useCookingTimerStore((state) => state.reconcileAll);
  const cookingTimerAlertEnabled = useReminderStore(
    (state) => state.cookingTimerAlertEnabled
  );
  const customRecipes = useCustomRecipesStore((state) => state.customRecipes);

  const [isForeground, setIsForeground] = useState<boolean>(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      return document.visibilityState !== "hidden";
    }
    return AppState.currentState === "active";
  });
  const [banner, setBanner] = useState<CompletionBannerState | null>(null);
  const handledSeqRef = useRef<number>(lastEvent?.seq ?? 0);

  const hasRunningTimer = useMemo(
    () =>
      Boolean(
        isAuthenticated &&
          isHydrated &&
          Object.values(timers).some((timer) => timer.status === "running")
      ),
    [isAuthenticated, isHydrated, timers]
  );

  // Clear stale banner & reset event cursor on sign-out or account change.
  useEffect(() => {
    if (!isAuthenticated) {
      handledSeqRef.current = 0;
      setBanner(null);
    }
  }, [isAuthenticated]);

  // Hydrate persisted cooking timers once signed in so background timers resume cleanly.
  useEffect(() => {
    if (isAuthenticated && !isHydrated) {
      void useCookingTimerStore.getState().hydrate();
    }
  }, [isAuthenticated, isHydrated]);

  // Listen to native AppState + Web visibility/focus transitions globally.
  useEffect(() => {
    const syncAppState = (nextState: string) => {
      const active = nextState === "active";
      setIsForeground(active);
      if (active) {
        reconcileAll(Date.now());
      }
    };

    const appSub = AppState.addEventListener("change", syncAppState);
    const onVisibility = () => {
      if (typeof document === "undefined") return;
      const visible = document.visibilityState !== "hidden";
      setIsForeground(visible);
      if (visible) {
        reconcileAll(Date.now());
      }
    };
    const onFocus = () => {
      setIsForeground(true);
      reconcileAll(Date.now());
    };

    if (Platform.OS === "web") {
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", onVisibility);
      }
      if (typeof window !== "undefined") {
        window.addEventListener("focus", onFocus);
      }
    }

    return () => {
      appSub.remove();
      if (Platform.OS === "web") {
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", onVisibility);
        }
        if (typeof window !== "undefined") {
          window.removeEventListener("focus", onFocus);
        }
      }
    };
  }, [reconcileAll]);

  // Single global 500ms tick loop while foregrounded and at least one timer is running.
  useEffect(() => {
    if (!hasRunningTimer || !isForeground) return;
    reconcileAll(Date.now());
    const interval = setInterval(() => {
      reconcileAll(Date.now());
    }, 500);
    return () => clearInterval(interval);
  }, [hasRunningTimer, isForeground, reconcileAll]);

  // Surface a non-blocking foreground alert banner whenever a running timer completes.
  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.seq <= handledSeqRef.current) return;
    handledSeqRef.current = lastEvent.seq;

    if (!isAuthenticated || cookingTimerAlertEnabled === false) return;
    if (lastEvent.kind !== "completed") return;

    const completedTimer = useCookingTimerStore.getState().timers[lastEvent.timerId];
    if (!completedTimer || completedTimer.status !== "completed") return;

    const recipeMatch =
      MOCK_RECIPES.find((r) => r.id === completedTimer.recipeId) ??
      customRecipes.find((r) => r.id === completedTimer.recipeId);
    const displayLabel = getCookingTimerDisplayLabel(completedTimer, language);

    setBanner({
      seq: lastEvent.seq,
      recipeId: completedTimer.recipeId,
      timerLabel: displayLabel,
      recipeTitle: recipeMatch?.title ?? null,
    });
  }, [lastEvent, isAuthenticated, cookingTimerAlertEnabled, customRecipes, language]);

  // Auto-dismiss banner gently after 9 seconds if the user ignores it.
  useEffect(() => {
    if (!banner) return;
    const timeout = setTimeout(() => {
      setBanner((prev) => (prev && prev.seq === banner.seq ? null : prev));
    }, 9000);
    return () => clearTimeout(timeout);
  }, [banner]);

  const handleOpenRecipe = useCallback(() => {
    if (!banner) return;
    const targetRecipeId = banner.recipeId;
    setBanner(null);
    router.push({
      pathname: "/(app)/recipe-detail",
      params: { id: targetRecipeId },
    });
  }, [banner, router]);

  if (!banner) return null;

  const topOffset =
    Platform.OS === "ios"
      ? 54
      : Platform.OS === "android"
      ? Math.max((StatusBar.currentHeight ?? 24) + 8, 28)
      : 16;

  const bodyText = banner.recipeTitle
    ? t("cooking.alert.doneRecipeBody", {
        label: banner.timerLabel,
        recipe: banner.recipeTitle,
      })
    : t("cooking.alert.doneBody", { label: banner.timerLabel });

  return (
    <View style={[OVERLAY_CONTAINER_STYLE, { paddingTop: topOffset }]}>
      <FadeInView duration={200} translateY={-8} className="w-full max-w-md">
        <View
          accessibilityLiveRegion="polite"
          className="bg-card border border-primary/25 rounded-[22px] px-3.5 py-2.5 flex-row items-center gap-2.5"
          style={bannerCardStyle}
        >
          {tunasMode !== "off" && (
            <View className="w-10 h-10 rounded-full bg-primary-light items-center justify-center flex-shrink-0 overflow-hidden">
              <Mascot pose="chef" size={38} motion="celebrate" globalOverlay key={banner.seq} />
            </View>
          )}

          <View className="flex-1 min-w-0">
            <AppText weight="semibold" numberOfLines={1} className="text-[13.5px] text-ink">
              {t("cooking.alert.doneTitle")}
            </AppText>
            <AppText weight="medium" numberOfLines={2} className="text-[12px] text-muted leading-4">
              {bodyText}
            </AppText>
          </View>

          <PressableScale
            onPress={handleOpenRecipe}
            pressedScale={0.96}
            className="min-h-[44px] min-w-[44px] px-3 rounded-full bg-primary items-center justify-center flex-shrink-0"
            accessibilityRole="button"
            accessibilityLabel={t("cooking.alert.openRecipe")}
          >
            <AppText weight="semibold" className="text-[12.5px] text-on-primary">
              {t("cooking.alert.openRecipe")}
            </AppText>
          </PressableScale>

          <PressableScale
            onPress={() => setBanner(null)}
            pressedScale={0.92}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full items-center justify-center flex-shrink-0"
            accessibilityRole="button"
            accessibilityLabel={t("cooking.alert.dismissA11y")}
          >
            <LineIcon name="close" size={16} color={colors.muted} />
          </PressableScale>
        </View>
      </FadeInView>
    </View>
  );
}
