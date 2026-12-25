import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { AppText, LineIcon, PressableScale } from "@/components/ui";
import { useTunasMode } from "@/components/ui/Mascot";
import { useTheme } from "@/components/ThemeProvider";
import { useStreakSummary } from "@/hooks/useStreakQuery";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";
import { useAppActive } from "@/hooks/useAppActive";
import { canAnimateTunas } from "@/lib/tunasState";
import { formatNumber, useTranslation } from "@/lib/i18n";

const tnum = { fontVariant: ["tabular-nums" as const] };

/**
 * Compact, accessible streak flame & count pill for the Home header.
 * Isolated memoized leaf so streak updates never force full Home re-renders.
 */
export const HomeStreakBadge = React.memo(() => {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { t, language } = useTranslation();
  const tunasMode = useTunasMode();
  const reducedMotion = useLiveReducedMotion();
  const appActive = useAppActive();
  const screenFocused = useIsFocused();
  const { data } = useStreakSummary();

  const currentStreak = data?.currentStreak ?? 0;
  const isTodayActive = data?.todayStatus === "active";
  const hasStreak = currentStreak > 0;
  const canAnimate =
    hasStreak &&
    canAnimateTunas({
      tunasMode,
      reducedMotion,
      appActive,
      screenFocused,
    });

  const flameScale = useSharedValue(1);
  const bumpScale = useSharedValue(1);
  const prevCountRef = useRef<number | null>(null);

  // Subtle idle flame pulse when streak is active and animations are allowed.
  useEffect(() => {
    if (!canAnimate) {
      cancelAnimation(flameScale);
      flameScale.value = 1;
      return;
    }
    flameScale.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 1100, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) })
      ),
      1,
      false
    );
    return () => {
      cancelAnimation(flameScale);
    };
  }, [canAnimate, flameScale]);

  // Subtle single bump when streak increments while visible.
  useEffect(() => {
    const prev = prevCountRef.current;
    if (!data) return;
    prevCountRef.current = currentStreak;
    if (prev !== null && currentStreak > prev && canAnimate) {
      bumpScale.value = withSequence(
        withTiming(1.12, { duration: 140, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 220, easing: Easing.out(Easing.quad) })
      );
    }
  }, [currentStreak, canAnimate, bumpScale, data]);

  const flameStyle = useAnimatedStyle(() => ({
    transform: [{ scale: flameScale.value }],
  }));

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bumpScale.value }],
  }));

  const badgeBg = isTodayActive
    ? colors.warnSoft
    : hasStreak
      ? colors.card
      : colors.card2;

  const badgeBorder = isTodayActive
    ? isDark
      ? "#5C441D"
      : "#EED097"
    : hasStreak
      ? colors.line2
      : colors.line;

  const flameColor = isTodayActive
    ? isDark
      ? "#F6C86E"
      : "#C77700"
    : hasStreak
      ? colors.warn
      : colors.iconMuted;

  const countColor = isTodayActive
    ? colors.warn
    : hasStreak
      ? colors.ink
      : colors.muted;

  const a11yLabel = !hasStreak
    ? t("streak.badge.a11yZero")
    : isTodayActive
      ? t("streak.badge.a11yActive", { count: currentStreak })
      : t("streak.badge.a11yPending", { count: currentStreak });

  return (
    <Animated.View style={pillStyle}>
      <PressableScale
        onPress={() => router.push("/(app)/streak")}
        pressedScale={0.94}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        className="flex-row items-center gap-1.5 rounded-full border px-2.5"
        style={{
          minHeight: 32,
          backgroundColor: badgeBg,
          borderColor: badgeBorder,
        }}
        accessibilityRole="button"
        accessibilityLabel={data ? a11yLabel : t("streak.badge.hint")}
        accessibilityHint={t("streak.badge.hint")}
      >
        <Animated.View style={flameStyle}>
          <LineIcon
            name="flame"
            size={15}
            color={flameColor}
            strokeWidth={2}
          />
        </Animated.View>
        <AppText
          weight="bold"
          className="text-[13px]"
          style={{ ...tnum, color: countColor, lineHeight: 16 }}
        >
          {data ? formatNumber(currentStreak, language) : "…"}
        </AppText>
        {hasStreak && !isTodayActive && (
          <View
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: colors.warn }}
            accessible={false}
          />
        )}
      </PressableScale>
    </Animated.View>
  );
});

HomeStreakBadge.displayName = "HomeStreakBadge";
