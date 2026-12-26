import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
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

  const hasData = Boolean(data);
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

  const bumpScale = useSharedValue(1);
  const prevCountRef = useRef<number | null>(null);

  // Subtle single bump only when streak actually increments while visible.
  useEffect(() => {
    if (!canAnimate) {
      cancelAnimation(bumpScale);
      bumpScale.value = 1;
    }
  }, [canAnimate, bumpScale]);

  useEffect(() => {
    if (!hasData) return;
    const prev = prevCountRef.current;
    prevCountRef.current = currentStreak;
    if (prev !== null && currentStreak > prev && canAnimate) {
      bumpScale.value = withSequence(
        withTiming(1.1, { duration: 130, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) })
      );
    }
    return () => {
      cancelAnimation(bumpScale);
    };
  }, [hasData, currentStreak, canAnimate, bumpScale]);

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
      ? "rgba(244, 185, 86, 0.38)"
      : "rgba(143, 78, 0, 0.22)"
    : hasStreak
      ? colors.line2
      : colors.line;

  const flameColor = isTodayActive
    ? isDark
      ? "#F6C86E"
      : "#A65B00"
    : hasStreak
      ? colors.warn
      : colors.iconMuted;

  const countColor = isTodayActive
    ? colors.warn
    : hasStreak
      ? colors.ink
      : colors.muted;

  const formattedCount = formatNumber(currentStreak, language);

  const a11yLabel = !hasStreak
    ? t("streak.badge.a11yZero")
    : isTodayActive
      ? t("streak.badge.a11yActive", { count: formattedCount })
      : t("streak.badge.a11yPending", { count: formattedCount });

  return (
    <Animated.View style={[pillStyle, { flexShrink: 0 }]}>
      <PressableScale
        onPress={() => router.push("/(app)/streak")}
        pressedScale={0.95}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        className="flex-row items-center gap-1.5 rounded-full border px-2.5 py-1"
        style={{
          minHeight: 32,
          backgroundColor: badgeBg,
          borderColor: badgeBorder,
        }}
        accessibilityRole="button"
        accessibilityLabel={data ? a11yLabel : t("streak.badge.hint")}
        accessibilityHint={t("streak.badge.hint")}
      >
        <LineIcon
          name="flame"
          size={14}
          color={flameColor}
          strokeWidth={isTodayActive ? 2.15 : 1.9}
        />
        <AppText
          weight="bold"
          className="text-[12.5px]"
          style={{ ...tnum, color: countColor }}
        >
          {data ? formattedCount : "…"}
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
