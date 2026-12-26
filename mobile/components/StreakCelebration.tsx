import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ScrollView,
  View,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import { usePathname, useRouter } from "expo-router";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/components/ThemeProvider";
import { AppText, LineIcon, ModalSheet, PressableScale } from "@/components/ui";
import { Mascot, type MascotPose, useTunasMode } from "@/components/ui/Mascot";
import {
  AnimationEasings,
  MotionCurves,
  MotionDurations,
} from "@/constants/AnimationTokens";
import { Shadows } from "@/constants/DesignTokens";
import { useActivityIdentity } from "@/hooks/useActivityIdentity";
import { useAppActive } from "@/hooks/useAppActive";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";
import { useStreakEffects } from "@/hooks/useStreakQuery";
import { accountRevision } from "@/lib/accountScope";
import { streakApi } from "@/lib/api/streakApi";
import { triggerLightHaptic } from "@/lib/haptics";
import { formatNumber, useTranslation } from "@/lib/i18n";
import {
  evaluateStreakCelebration,
  hydrateStreakPopupSeen,
  markStreakPopupSeen,
  type StreakCelebrationKind,
  type StreakCelebrationPayload,
} from "@/lib/streakCelebration";
import { canCelebrateTunas } from "@/lib/tunasState";

const tnum = { fontVariant: ["tabular-nums" as const] };
const outEase = Easing.bezier(...MotionCurves.out);

const SPARK_ANGLES_DEG = [-145, -108, -72, -32, 24, 156] as const;

interface SparkDotProps {
  angleDeg: number;
  distance: number;
  size: number;
  color: string;
  progress: SharedValue<number>;
}

function SparkDot({ angleDeg, distance, size, color, progress }: SparkDotProps) {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad) * distance;
  const dy = Math.sin(rad) * distance;

  const animatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const opacity = p <= 0 || p >= 1 ? 0 : p < 0.3 ? p / 0.3 : (1 - p) / 0.7;
    const scale = 0.55 + Math.sin(Math.PI * p) * 0.55;
    return {
      opacity: opacity * 0.9,
      transform: [
        { translateX: dx * p },
        { translateY: dy * p },
        { scale },
      ],
    };
  });

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no"
      style={[
        {
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  );
}

/**
 * Global signed-in streak celebration popup mounted once in `(app)/_layout.tsx`.
 * - Fires at most once per account per local day on a confirmed `pending -> active` gain
 *   (including day 1), never on first hydration, cached history, or background updates.
 * - Combines and acknowledges confirmed milestones via `streakApi.acknowledgeMilestones`.
 * - Honors `tunasMode` (`active`, `quiet`, `off`), live Reduce Motion, Light/Dark tokens,
 *   screen readers, and compact 320px / large-font viewports.
 */
export const StreakCelebration: React.FC = React.memo(() => {
  const router = useRouter();
  const pathname = usePathname();
  const { colors, isDark } = useTheme();
  const { t, language } = useTranslation();
  const { width, height, fontScale } = useWindowDimensions();

  const { account, date: todayDate } = useActivityIdentity();
  const tunasMode = useTunasMode();
  const reducedMotion = useLiveReducedMotion();
  const appActive = useAppActive();
  const { data: summary } = useStreakEffects();

  const [payload, setPayload] = useState<StreakCelebrationPayload | null>(null);
  const currentScopeRef = useRef("");
  const payloadSeqRef = useRef(0);
  const hapticPlayedIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const canAnimate =
    appActive &&
    canCelebrateTunas({
      tunasMode,
      reducedMotion,
    });

  const flameScale = useSharedValue(1);
  const flameRotate = useSharedValue(0);
  const countScale = useSharedValue(1);
  const haloProgress = useSharedValue(0);
  const sparkProgress = useSharedValue(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Track active account + local day scope and clear any stale popup immediately on switch/midnight.
  useEffect(() => {
    const rev = accountRevision();
    const scopeId = `${rev}:${account.trim().toLowerCase()}:${todayDate}`;
    currentScopeRef.current = scopeId;

    setPayload((prev) => {
      if (!prev) return null;
      if (prev.account !== account || prev.date !== todayDate) return null;
      return prev;
    });

    if (account && account !== "guest") {
      void hydrateStreakPopupSeen(account);
    }
  }, [account, todayDate]);

  // Evaluate confirmed server snapshots for daily pending -> active gain and/or milestones.
  useEffect(() => {
    if (!summary || !account || account === "guest") return;
    const rev = accountRevision();
    const scopeId = `${rev}:${account.trim().toLowerCase()}:${todayDate}`;
    currentScopeRef.current = scopeId;

    const decision = evaluateStreakCelebration({
      revision: rev,
      account,
      todayDate,
      appActive,
      summary,
    });
    if (!decision) return;

    const currentStreak = Math.max(0, Math.round(summary.currentStreak || 0));
    const milestone = decision.highestMilestone;
    const ackDays = decision.ackMilestoneDays;

    const applyPopup = (includeDaily: boolean) => {
      if (!mountedRef.current || rev !== accountRevision() || currentScopeRef.current !== scopeId) {
        return;
      }

      if (!includeDaily && !milestone) return;

      if (ackDays.length > 0) {
        void streakApi.acknowledgeMilestones(account, ackDays);
      }

      const nextId = `${scopeId}:${++payloadSeqRef.current}`;
      const nextKind: StreakCelebrationKind =
        includeDaily && milestone
          ? "daily_milestone"
          : milestone
            ? "milestone"
            : "daily";

      setPayload((prev) => {
        if (prev && prev.account === account && prev.date === todayDate) {
          const mergedMilestone = milestone ?? prev.milestone;
          const hadDaily = prev.kind === "daily" || prev.kind === "daily_milestone";
          const mergedKind: StreakCelebrationKind =
            mergedMilestone
              ? hadDaily || includeDaily
                ? "daily_milestone"
                : "milestone"
              : "daily";
          return {
            ...prev,
            kind: mergedKind,
            currentStreak: Math.max(prev.currentStreak, currentStreak),
            milestone: mergedMilestone,
            ackMilestoneDays: Array.from(new Set([...prev.ackMilestoneDays, ...ackDays])),
          };
        }
        return {
          id: nextId,
          kind: nextKind,
          account,
          date: todayDate,
          currentStreak,
          milestone,
          ackMilestoneDays: ackDays,
        };
      });
    };

    if (decision.shouldTriggerDaily) {
      void markStreakPopupSeen(account, todayDate, rev).then((claimed) => {
        applyPopup(claimed);
      });
    } else {
      applyPopup(false);
    }
  }, [summary, account, todayDate, appActive]);

  // Run celebratory Reanimated choreography only when visible, Active mode, foreground, and Reduce Motion is off.
  useEffect(() => {
    const resetResting = () => {
      cancelAnimation(flameScale);
      cancelAnimation(flameRotate);
      cancelAnimation(countScale);
      cancelAnimation(haloProgress);
      cancelAnimation(sparkProgress);
      flameScale.value = 1;
      flameRotate.value = 0;
      countScale.value = 1;
      haloProgress.value = 0;
      sparkProgress.value = 0;
    };

    if (!payload || !canAnimate) {
      resetResting();
      return;
    }

    // One light haptic on initial popup display when allowed (never replay on resume).
    if (hapticPlayedIdRef.current !== payload.id) {
      hapticPlayedIdRef.current = payload.id;
      triggerLightHaptic({ tunasMode, reducedMotion });
    }

    // Flame entry spring + 3 gentle bounded flicker cycles, then calm rest.
    flameScale.value = 0.72;
    flameScale.value = withSequence(
      withSpring(1.16, {
        ...AnimationEasings.celebrationSpringConfig,
        reduceMotion: ReduceMotion.Never,
      }),
      withRepeat(
        withSequence(
          withTiming(1.09, {
            duration: 380,
            easing: Easing.inOut(Easing.sin),
            reduceMotion: ReduceMotion.Never,
          }),
          withTiming(0.96, {
            duration: 340,
            easing: Easing.inOut(Easing.sin),
            reduceMotion: ReduceMotion.Never,
          }),
          withTiming(1, {
            duration: 360,
            easing: Easing.inOut(Easing.sin),
            reduceMotion: ReduceMotion.Never,
          })
        ),
        3,
        false
      )
    );

    flameRotate.value = 0;
    flameRotate.value = withRepeat(
      withSequence(
        withTiming(-5, {
          duration: 320,
          easing: Easing.inOut(Easing.sin),
          reduceMotion: ReduceMotion.Never,
        }),
        withTiming(4, {
          duration: 340,
          easing: Easing.inOut(Easing.sin),
          reduceMotion: ReduceMotion.Never,
        }),
        withTiming(0, {
          duration: 360,
          easing: Easing.inOut(Easing.sin),
          reduceMotion: ReduceMotion.Never,
        })
      ),
      3,
      false
    );

    // Subtle streak day count pop.
    countScale.value = 0.88;
    countScale.value = withDelay(
      80,
      withSpring(1, {
        ...AnimationEasings.celebrationSpringConfig,
        reduceMotion: ReduceMotion.Never,
      })
    );

    // Warm halo pulse expands once and settles softly.
    haloProgress.value = 0;
    haloProgress.value = withSequence(
      withTiming(1, {
        duration: 460,
        easing: outEase,
        reduceMotion: ReduceMotion.Never,
      }),
      withTiming(0.25, {
        duration: 520,
        easing: outEase,
        reduceMotion: ReduceMotion.Never,
      })
    );

    // Crisp radial spark burst once on entry.
    sparkProgress.value = 0;
    sparkProgress.value = withDelay(
      90,
      withTiming(1, {
        duration: 620,
        easing: outEase,
        reduceMotion: ReduceMotion.Never,
      })
    );

    return resetResting;
  }, [payload?.id, canAnimate, tunasMode, reducedMotion, flameScale, flameRotate, countScale, haloProgress, sparkProgress]);

  const flameAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: flameScale.value },
      { rotate: `${flameRotate.value}deg` },
    ],
  }));

  const countAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: countScale.value }],
  }));

  const haloAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.94 + haloProgress.value * 0.14 }],
    opacity: 0.55 + haloProgress.value * 0.45,
  }));

  const handleClose = useCallback(() => {
    setPayload(null);
  }, []);

  const handleViewStreak = useCallback(() => {
    setPayload(null);
    if (pathname !== "/streak" && pathname !== "/(app)/streak") {
      router.push("/(app)/streak");
    }
  }, [pathname, router]);

  const isCompact = width < 360 || height < 640 || fontScale > 1.15;
  const displayStreakCount = useMemo(() => {
    if (!payload) return 0;
    return payload.kind === "milestone" && payload.milestone
      ? payload.milestone.days
      : payload.currentStreak;
  }, [payload]);

  if (!payload) {
    return null;
  }

  const flameAccent = isDark ? "#F6C86E" : "#C77700";
  const flameBorder = isDark ? "#5C441D" : "#EED097";
  const mascotSize = isCompact ? 78 : 96;
  const stageSize = tunasMode === "off" ? (isCompact ? 86 : 98) : mascotSize + 20;
  const pose: MascotPose = payload.milestone?.pose ?? "celebrate";

  const milestoneTitle = payload.milestone
    ? language === "en"
      ? payload.milestone.titleEn
      : payload.milestone.titleId
    : "";

  const isMilestoneOnly = payload.kind === "milestone" && payload.milestone !== null;
  const titleText = isMilestoneOnly
    ? t("streak.milestones.bannerTitle")
    : t("streak.popup.title");
  const daysText = t("streak.popup.days", { count: displayStreakCount });
  const messageText = isMilestoneOnly && payload.milestone
    ? t("streak.milestones.bannerBody", {
        title: milestoneTitle,
        days: formatNumber(payload.milestone.days, language),
      })
    : t("streak.popup.message");
  const viewLabel = t("streak.popup.view");
  const closeLabel = t("streak.popup.close");

  const viewingStreak = pathname === "/streak" || pathname === "/(app)/streak";

  const dialogShadow: ViewStyle = {
    ...Shadows.elevated,
    shadowColor: colors.shadowColor,
    boxShadow: colors.elevatedShadow,
  } as ViewStyle;

  const primaryShadow: ViewStyle = {
    boxShadow: `0px 4px 12px ${colors.primaryGlow}`,
  } as ViewStyle;

  return (
    <ModalSheet
      visible={Boolean(payload)}
      onClose={handleClose}
      variant="dialog"
      showHandle={false}
      dismissible
      accessibilityLabel={`${titleText}. ${daysText}. ${messageText}`}
      backdropClassName={isCompact ? "p-3.5" : "p-5"}
      contentClassName="w-full max-w-[348px] bg-card rounded-[28px] border border-line-2 overflow-hidden"
      contentStyle={dialogShadow}
    >
      {/* Top-right explicit dismiss icon button (>=44x44) */}
      <View
        style={{
          position: "absolute",
          top: 10,
          right: 10,
          zIndex: 10,
        }}
      >
        <PressableScale
          onPress={handleClose}
          pressedScale={0.92}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          className="w-11 h-11 rounded-full bg-card-2 border border-line items-center justify-center"
        >
          <LineIcon name="close" size={18} color={colors.ink2} strokeWidth={2} />
        </PressableScale>
      </View>

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: isCompact ? 18 : 24,
          paddingTop: isCompact ? 22 : 28,
          paddingBottom: isCompact ? 18 : 22,
          alignItems: "center",
        }}
      >
        {/* Hero celebration stage: halo + optional sparks + Tunas PNG pose + animated flame */}
        <View
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: stageSize + 24,
            height: stageSize + 8,
            alignItems: "center",
            justifyContent: "center",
            marginBottom: isCompact ? 10 : 14,
          }}
        >
          {/* Ambient warm amber halo ring */}
          <Animated.View
            style={[
              {
                position: "absolute",
                width: stageSize,
                height: stageSize,
                borderRadius: stageSize / 2,
                backgroundColor: colors.warnSoft,
                borderWidth: 1.5,
                borderColor: flameBorder,
              },
              haloAnimatedStyle,
            ]}
          />

          {/* Subtle one-shot radial spark dots (Active mode + motion allowed only) */}
          {canAnimate &&
            SPARK_ANGLES_DEG.map((angle, idx) => (
              <SparkDot
                key={angle}
                angleDeg={angle}
                distance={stageSize * 0.56 + (idx % 2 === 0 ? 8 : 2)}
                size={idx % 2 === 0 ? 7 : 5}
                color={idx % 3 === 0 ? colors.primary : flameAccent}
                progress={sparkProgress}
              />
            ))}

          {tunasMode === "off" ? (
            <Animated.View style={flameAnimatedStyle}>
              <LineIcon
                name="flame"
                size={isCompact ? 38 : 44}
                color={flameAccent}
                strokeWidth={2}
              />
            </Animated.View>
          ) : (
            <>
              <Mascot
                pose={pose}
                size={mascotSize}
                motion={canAnimate ? "celebrate" : undefined}
                globalOverlay
              />
              {/* Animated flame badge paired with Tunas */}
              <Animated.View
                style={[
                  {
                    position: "absolute",
                    right: isCompact ? 6 : 8,
                    bottom: 0,
                    width: isCompact ? 36 : 40,
                    height: isCompact ? 36 : 40,
                    borderRadius: 20,
                    backgroundColor: colors.card,
                    borderWidth: 1.5,
                    borderColor: flameBorder,
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: colors.floatShadow,
                  } as ViewStyle,
                  flameAnimatedStyle,
                ]}
              >
                <View
                  style={{
                    width: isCompact ? 28 : 32,
                    height: isCompact ? 28 : 32,
                    borderRadius: 16,
                    backgroundColor: colors.warnSoft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <LineIcon
                    name="flame"
                    size={isCompact ? 17 : 19}
                    color={flameAccent}
                    strokeWidth={2.1}
                  />
                </View>
              </Animated.View>
            </>
          )}
        </View>

        {/* Copy block */}
        <View
          className="items-center w-full"
          accessibilityLiveRegion="polite"
        >
          <View
            className="flex-row items-center gap-1.5 rounded-full px-3 py-1 mb-2"
            style={{
              maxWidth: "100%",
              backgroundColor: colors.warnSoft,
              borderWidth: 1,
              borderColor: flameBorder,
            }}
          >
            <LineIcon name="flame" size={13} color={flameAccent} strokeWidth={2.1} />
            <AppText
              weight="bold"
              accessibilityRole="header"
              className="text-[12px] text-center"
              style={{ color: colors.warn, letterSpacing: 0.2, flexShrink: 1 }}
            >
              {titleText}
            </AppText>
          </View>

          <Animated.View style={countAnimatedStyle}>
            <AppText
              weight="bold"
              className={isCompact ? "text-[28px] text-ink text-center" : "text-[34px] text-ink text-center"}
              style={{
                ...tnum,
                lineHeight: isCompact ? 34 : 40,
                letterSpacing: -0.8,
              }}
            >
              {daysText}
            </AppText>
          </Animated.View>

          <AppText
            weight="medium"
            className="text-[14px] leading-5 text-muted text-center mt-1.5 px-1"
          >
            {messageText}
          </AppText>

          {/* Combined confirmed milestone highlight when both daily gain & milestone occur together */}
          {payload.kind === "daily_milestone" && payload.milestone && (
            <View
              className="w-full rounded-[16px] border px-3.5 py-2.5 mt-3.5 flex-row items-start gap-2.5"
              style={{
                backgroundColor: colors.selected,
                borderColor: colors.selectedLine,
              }}
            >
              <View
                accessible={false}
                className="w-8 h-8 rounded-full items-center justify-center flex-shrink-0 mt-0.5"
                style={{ backgroundColor: colors.card }}
              >
                <LineIcon name="crown" size={16} color={colors.primaryText} strokeWidth={2} />
              </View>
              <View className="flex-1 min-w-0">
                <AppText
                  weight="bold"
                  className="text-[11px] uppercase tracking-wider text-primary-text"
                >
                  {t("streak.milestones.bannerTitle")}
                </AppText>
                <AppText
                  weight="semibold"
                  className="text-[13.5px] leading-[18px] text-ink mt-0.5"
                >
                  {t("streak.milestones.bannerBody", {
                    title: milestoneTitle,
                    days: formatNumber(payload.milestone.days, language),
                  })}
                </AppText>
              </View>
            </View>
          )}
        </View>

        <View className="w-full mt-5">
          <PressableScale
            onPress={viewingStreak ? handleClose : handleViewStreak}
            pressedScale={0.97}
            pressedOpacity={0.92}
            accessibilityRole="button"
            accessibilityLabel={viewingStreak ? closeLabel : viewLabel}
            className="w-full min-h-[48px] px-4 py-3 rounded-full bg-primary items-center justify-center"
            style={primaryShadow}
          >
            <AppText
              weight="bold"
              numberOfLines={2}
              className="text-[14.5px] leading-5 text-on-primary text-center"
            >
              {viewingStreak ? closeLabel : viewLabel}
            </AppText>
          </PressableScale>
        </View>
      </ScrollView>
    </ModalSheet>
  );
});

StreakCelebration.displayName = "StreakCelebration";
