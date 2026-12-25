import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useIsFocused } from "expo-router";
import Animated, {
  Easing,
  FadeIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import {
  STREAK_FREEZE_CAP,
  STREAK_FREEZE_EARN_INTERVAL,
  shiftCalendarDateKey,
  type StreakDayRecord,
  type StreakMilestoneState,
} from "@better-life/shared";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  CardHead,
  FadeInView,
  Header,
  LineIcon,
  ListRow,
  PillButton,
  PressableScale,
  ProgressBar,
  RowIcon,
  StatusPill,
  Surface,
} from "@/components/ui";
import { Mascot, type MascotPose, useTunasMode } from "@/components/ui/Mascot";
import { useTheme } from "@/components/ThemeProvider";
import {
  useActivityIdentity,
} from "@/hooks/useActivityQuery";
import {
  useStreakMonthCalendar,
  useStreakSummary,
} from "@/hooks/useStreakQuery";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";
import { useAppActive } from "@/hooks/useAppActive";
import { useReminderStore } from "@/stores/useReminderStore";
import { streakApi } from "@/lib/api/streakApi";
import { canAnimateTunas, canCelebrateTunas } from "@/lib/tunasState";
import { triggerLightHaptic } from "@/lib/haptics";
import { formatNumber, getLocaleTag, useTranslation, type AppLanguage } from "@/lib/i18n";

const tnum = { fontVariant: ["tabular-nums" as const] };

const WEEKDAY_HEADER_KEYS = [
  "streak.weekday.mon",
  "streak.weekday.tue",
  "streak.weekday.wed",
  "streak.weekday.thu",
  "streak.weekday.fri",
  "streak.weekday.sat",
  "streak.weekday.sun",
] as const;

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthKey: string, lang: AppLanguage): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat(getLocaleTag(lang), {
    month: "long",
    year: "numeric",
  }).format(dt);
}

function formatFullDateLabel(dateKey: string, lang: AppLanguage): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return dateKey;
  return new Intl.DateTimeFormat(getLocaleTag(lang), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

function formatShortDate(isoOrDate: string | null, lang: AppLanguage): string {
  if (!isoOrDate) return "";
  const dt = new Date(isoOrDate);
  if (!Number.isFinite(dt.getTime())) return isoOrDate.slice(0, 10);
  return new Intl.DateTimeFormat(getLocaleTag(lang), {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

function getIsoWeekdayIndex(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  return (jsDay + 6) % 7; // Mon=0..Sun=6
}

function getWeekdayShortKey(dateKey: string) {
  return WEEKDAY_HEADER_KEYS[getIsoWeekdayIndex(dateKey)];
}

function getHeroPose(milestones: StreakMilestoneState[]): MascotPose {
  const unlocked = milestones.filter((m) => m.unlocked);
  if (unlocked.length === 0) return "wave";
  return unlocked[unlocked.length - 1].pose;
}

type CellKind = "active" | "frozen" | "pending" | "missed" | "future" | "before";

function classifyCalendarDay(
  dateKey: string,
  today: string,
  earliestActiveDate: string | null,
  statusMap: Record<string, string>
): CellKind {
  if (dateKey > today) return "future";
  const st = statusMap[dateKey];
  if (st === "active") return "active";
  if (st === "frozen") return "frozen";
  if (dateKey === today) return "pending";
  if (!earliestActiveDate || dateKey < earliestActiveDate) return "before";
  return "missed";
}

export default function StreakDetailScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { t, language } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const isCompact = width < 380 || fontScale > 1.15;

  const { account, date: todayDate } = useActivityIdentity();
  const currentMonthKey = todayDate.slice(0, 7);
  const [visibleMonth, setVisibleMonth] = useState(currentMonthKey);
  const [selectedDate, setSelectedDate] = useState(todayDate);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const tunasMode = useTunasMode();
  const reducedMotion = useLiveReducedMotion();
  const appActive = useAppActive();
  const screenFocused = useIsFocused();

  const reminderMaster = useReminderStore((s) => s.masterEnabled);
  const streakReminderEnabled = useReminderStore((s) => Boolean(s.streakReminderEnabled));
  const streakReminderTime = useReminderStore((s) => s.streakReminderTime || "20:00");

  const summaryQuery = useStreakSummary();
  const calendarQuery = useStreakMonthCalendar(visibleMonth);
  const summary = summaryQuery.data ?? calendarQuery.data?.summary;

  // Keep visible month following midnight when user hasn't navigated away.
  const prevTodayRef = useRef(todayDate);
  useEffect(() => {
    const prev = prevTodayRef.current;
    prevTodayRef.current = todayDate;
    if (prev !== todayDate) {
      if (selectedDate === prev) setSelectedDate(todayDate);
      if (visibleMonth === prev.slice(0, 7)) setVisibleMonth(currentMonthKey);
    }
  }, [todayDate, selectedDate, visibleMonth, currentMonthKey]);

  // One-time confirmed milestone celebration state
  const celebratedRef = useRef<Set<string>>(new Set());
  const [bannerMilestone, setBannerMilestone] = useState<StreakMilestoneState | null>(null);
  const heroBump = useSharedValue(1);

  useEffect(() => {
    if (!screenFocused || !appActive || summary?.source !== "server") return;
    const pending = summary?.pendingCelebrations ?? [];
    if (pending.length === 0) return;

    const highest = [...pending].sort((a, b) => b.days - a.days)[0];
    const claimKey = `${account}:${highest.days}`;
    if (celebratedRef.current.has(claimKey)) return;
    celebratedRef.current.add(claimKey);

    setBannerMilestone(highest);

    // Fire light haptic ONCE only on confirmed milestone when allowed
    triggerLightHaptic({ tunasMode, reducedMotion });

    if (canCelebrateTunas({ tunasMode, reducedMotion })) {
      heroBump.value = withSequence(
        withTiming(1.06, { duration: 160, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 240, easing: Easing.out(Easing.quad) })
      );
    }

    // Acknowledge all currently pending confirmed milestones so neither this nor other devices replay them
    for (const m of pending) celebratedRef.current.add(`${account}:${m.days}`);
    void streakApi.acknowledgeMilestones(account, pending.map((m) => m.days));
  }, [summary?.source, summary?.pendingCelebrations, account, screenFocused, appActive, tunasMode, reducedMotion, heroBump]);

  useEffect(() => {
    if (!canAnimateTunas({ tunasMode, reducedMotion, appActive, screenFocused })) {
      cancelAnimation(heroBump);
      heroBump.value = 1;
    }
  }, [tunasMode, reducedMotion, appActive, screenFocused, heroBump]);

  const heroBumpStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heroBump.value }],
  }));

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([summaryQuery.refetch(), calendarQuery.refetch()]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const dayRecordMap = useMemo(() => {
    const map = new Map<string, StreakDayRecord>();
    for (const d of summary?.days ?? []) map.set(d.date, d);
    for (const d of calendarQuery.data?.monthDays ?? []) map.set(d.date, d);
    return map;
  }, [summary?.days, calendarQuery.data?.monthDays]);

  const last7Days = useMemo(() => {
    const out: string[] = [];
    for (let i = 6; i >= 0; i--) {
      out.push(shiftCalendarDateKey(todayDate, -i));
    }
    return out;
  }, [todayDate]);

  const calendarCells = useMemo(() => {
    const [y, m] = visibleMonth.split("-").map(Number);
    const firstKey = `${visibleMonth}-01`;
    const leadingBlanks = getIsoWeekdayIndex(firstKey);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: Array<string | null> = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${visibleMonth}-${String(d).padStart(2, "0")}`);
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [visibleMonth]);

  const statusMap = summary?.dayStatuses ?? {};
  const earliestActive = summary?.earliestActiveDate ?? null;
  const selectedKind = classifyCalendarDay(selectedDate, todayDate, earliestActive, statusMap);
  const selectedDetail: StreakDayRecord = dayRecordMap.get(selectedDate) ?? {
    date: selectedDate,
    status: selectedKind === "active" || selectedKind === "frozen" ? selectedKind : selectedKind === "pending" ? "pending" : "missed",
    foodLogged: false,
    waterMet: false,
    stepsMet: false,
    mealCount: 0,
    waterGlasses: 0,
    waterGoal: 8,
    steps: 0,
    stepGoal: 6000,
  };

  const selectedStatusLabel = (() => {
    switch (selectedKind) {
      case "active":
        return t("streak.calendar.statusActive");
      case "frozen":
        return t("streak.calendar.statusFrozen");
      case "pending":
        return t("streak.calendar.statusPending");
      case "future":
        return t("streak.calendar.statusFuture");
      case "before":
        return t("streak.calendar.statusBefore");
      default:
        return t("streak.calendar.statusMissed");
    }
  })();

  const selectedStatusTone: "good" | "info" | "warn" | "plain" =
    selectedKind === "active"
      ? "good"
      : selectedKind === "frozen"
        ? "info"
        : selectedKind === "pending"
          ? "warn"
          : "plain";

  const canGoNextMonth = visibleMonth < currentMonthKey;
  const activeColor = colors.primary;
  const activeBg = colors.goodSoft;
  const frozenColor = colors.info;
  const frozenBg = colors.infoSoft;
  const pendingColor = colors.warn;
  const pendingBg = colors.warnSoft;

  const milestones = summary?.milestones ?? [];
  const unlockedMilestonesCount = milestones.filter((m) => m.unlocked).length;
  const freezesAvailable = summary?.freezesAvailable ?? 0;
  const freezeCap = summary?.freezeCap ?? STREAK_FREEZE_CAP;
  const freezeInterval = summary?.freezeEarnInterval ?? STREAK_FREEZE_EARN_INTERVAL;
  const freezeProgress = summary?.freezeProgressDays ?? 0;
  const freezePct = freezesAvailable >= freezeCap
    ? 100
    : Math.min(100, Math.round((freezeProgress / Math.max(1, freezeInterval)) * 100));

  const syncLabel =
    summary?.source === "server"
      ? t("streak.sync.server")
      : summary?.source === "merged"
        ? t("streak.sync.merged")
        : t("streak.sync.local");

  const heroStatusLabel =
    summary?.todayStatus === "active"
      ? t("streak.hero.statusActive")
      : (summary?.currentStreak ?? 0) > 0
        ? t("streak.hero.statusPending")
        : t("streak.hero.statusStart");

  const heroStatusTone: "good" | "warn" | "plain" =
    summary?.todayStatus === "active"
      ? "good"
      : (summary?.currentStreak ?? 0) > 0
        ? "warn"
        : "plain";

  const fmt = (n: number) => formatNumber(n, language);

  return (
    <ScreenWrapper edges={["top"]}>
      <Header
        title={t("streak.title")}
        onBack={() => router.back()}
      />

      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 sm:px-6 pb-10 pt-2 gap-4"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {!summary && summaryQuery.isLoading ? (
          <Surface className="items-center justify-center py-12">
            <ActivityIndicator size="small" color={colors.primary} />
            <AppText weight="medium" className="text-[13px] text-muted mt-3">
              {t("streak.loading")}
            </AppText>
          </Surface>
        ) : !summary && summaryQuery.isError ? (
          <Surface className="items-center py-8 gap-3">
            <LineIcon name="alert" size={24} color={colors.warn} />
            <AppText weight="medium" className="text-[14px] text-ink text-center">
              {t("streak.error")}
            </AppText>
            <PillButton
              label={t("streak.retry")}
              variant="primary"
              size="sm"
              onPress={() => void summaryQuery.refetch()}
            />
          </Surface>
        ) : summary ? (
          <>
            {/* One-time confirmed milestone celebration banner */}
            {bannerMilestone && (
              <Animated.View
                entering={
                  reducedMotion === false
                    ? FadeIn.duration(260)
                    : undefined
                }
              >
                <Surface
                  style={{
                    backgroundColor: colors.selected,
                    borderColor: colors.selectedLine,
                  }}
                >
                  <View className="flex-row items-center gap-3">
                    {tunasMode !== "off" && (
                      <Mascot
                        pose={bannerMilestone.pose}
                        size={56}
                        motion={canCelebrateTunas({ tunasMode, reducedMotion }) ? "celebrate" : undefined}
                      />
                    )}
                    <View className="flex-1 min-w-0">
                      <AppText weight="bold" className="text-[11px] uppercase tracking-wider text-primary-text">
                        {t("streak.milestones.bannerTitle")}
                      </AppText>
                      <AppText weight="bold" className="text-[15px] text-ink mt-0.5">
                        {t("streak.milestones.bannerBody", {
                          title: language === "en" ? bannerMilestone.titleEn : bannerMilestone.titleId,
                          days: fmt(bannerMilestone.days),
                        })}
                      </AppText>
                    </View>
                    <PillButton
                      label={t("streak.milestones.bannerDismiss")}
                      size="sm"
                      variant="primary"
                      onPress={() => setBannerMilestone(null)}
                    />
                  </View>
                </Surface>
              </Animated.View>
            )}

            {/* Hero Card */}
            <FadeInView index={0}>
              <Surface>
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center flex-wrap gap-2 mb-2">
                      <StatusPill
                        tone={heroStatusTone}
                        label={heroStatusLabel}
                        dot={summary.todayStatus === "active"}
                      />
                      <AppText weight="medium" className="text-[11.5px] text-muted">
                        {syncLabel}
                      </AppText>
                    </View>

                    <Animated.View
                      className="flex-row items-center gap-2.5"
                      style={heroBumpStyle}
                    >
                      <View
                        className="w-11 h-11 rounded-[14px] items-center justify-center flex-shrink-0"
                        style={{
                          backgroundColor:
                            summary.currentStreak > 0 ? colors.warnSoft : colors.card2,
                        }}
                      >
                        <LineIcon
                          name="flame"
                          size={22}
                          color={
                            summary.currentStreak > 0
                              ? isDark
                                ? "#F6C86E"
                                : "#C77700"
                              : colors.iconMuted
                          }
                          strokeWidth={2}
                        />
                      </View>
                      <View className="min-w-0 flex-1">
                        <AppText
                          weight="bold"
                          className="text-[32px] text-ink"
                          style={{ ...tnum, lineHeight: 36, letterSpacing: -0.8 }}
                        >
                          {t("streak.hero.days", { count: summary.currentStreak })}
                        </AppText>
                        <AppText weight="medium" className="text-[12.5px] text-muted">
                          {t("streak.hero.current")}
                        </AppText>
                      </View>
                    </Animated.View>
                  </View>

                  {tunasMode !== "off" && (
                    <Mascot
                      pose={getHeroPose(milestones)}
                      size={isCompact ? 56 : 72}
                      motion={summary.todayStatus === "active" ? "goal" : "welcome"}
                      bubbleText={
                        summary.todayStatus === "active"
                          ? t("streak.hero.bubbleActive")
                          : t("streak.hero.bubblePending")
                      }
                      bubbleAlign="right"
                      touchFeedback
                    />
                  )}
                </View>

                {/* 3 Key Stats */}
                <View className="flex-row flex-wrap gap-2.5 mt-4">
                  <View className="flex-1 min-w-[92px] bg-card-2 border border-line rounded-[14px] p-3">
                    <AppText weight="medium" className="text-[11px] text-muted">
                      {t("streak.stats.current")}
                    </AppText>
                    <AppText weight="bold" className="text-[19px] text-ink mt-0.5" style={tnum}>
                      {fmt(summary.currentStreak)}
                    </AppText>
                  </View>
                  <View className="flex-1 min-w-[92px] bg-card-2 border border-line rounded-[14px] p-3">
                    <AppText weight="medium" className="text-[11px] text-muted">
                      {t("streak.stats.longest")}
                    </AppText>
                    <AppText weight="bold" className="text-[19px] text-primary-text mt-0.5" style={tnum}>
                      {fmt(summary.longestStreak)}
                    </AppText>
                  </View>
                  <View className="flex-1 min-w-[92px] bg-card-2 border border-line rounded-[14px] p-3">
                    <AppText weight="medium" className="text-[11px] text-muted">
                      {t("streak.stats.totalActive")}
                    </AppText>
                    <AppText weight="bold" className="text-[19px] text-ink mt-0.5" style={tnum}>
                      {fmt(summary.totalActiveDays)}
                    </AppText>
                  </View>
                </View>

                <AppText weight="regular" className="text-[12px] text-muted mt-3 leading-relaxed">
                  {t("streak.hero.rule")}
                  {summary.todayStatus === "pending" && summary.currentStreak > 0
                    ? ` ${t("streak.hero.pendingKeep")}`
                    : ""}
                </AppText>
              </Surface>
            </FadeInView>

            {/* Streak Freezes Card */}
            <FadeInView index={1}>
              <Surface>
                <CardHead
                  title={t("streak.freeze.title")}
                  right={
                    <StatusPill
                      tone={freezesAvailable > 0 ? "info" : "plain"}
                      label={t("streak.freeze.count", {
                        count: freezesAvailable,
                        cap: freezeCap,
                      })}
                      dot={false}
                    />
                  }
                />

                <View className="flex-row items-center gap-2.5 mt-1 mb-3">
                  {Array.from({ length: freezeCap }).map((_, idx) => {
                    const filled = idx < freezesAvailable;
                    return (
                      <View
                        key={idx}
                        className="flex-1 flex-row items-center justify-center gap-2 rounded-[14px] border py-2.5 px-3"
                        style={{
                          backgroundColor: filled ? frozenBg : colors.card2,
                          borderColor: filled ? colors.info : colors.line,
                        }}
                      >
                        <LineIcon
                          name="shield"
                          size={18}
                          color={filled ? frozenColor : colors.iconMuted}
                          strokeWidth={1.9}
                        />
                        <AppText
                          weight="semibold"
                          className="text-[12.5px]"
                          style={{ color: filled ? frozenColor : colors.muted }}
                        >
                          {filled ? `Freeze ${idx + 1}` : `—`}
                        </AppText>
                      </View>
                    );
                  })}
                </View>

                <ProgressBar
                  progress={freezePct / 100}
                  color={colors.info}
                  height={8}
                />
                <AppText weight="semibold" className="text-[12px] text-ink mt-2" style={tnum}>
                  {freezesAvailable >= freezeCap
                    ? t("streak.freeze.capped", { cap: freezeCap })
                    : t("streak.freeze.progress", {
                        progress: freezeProgress,
                        interval: freezeInterval,
                      })}
                </AppText>
                <AppText weight="regular" className="text-[12px] text-muted mt-1 leading-relaxed">
                  {t("streak.freeze.desc", {
                    interval: freezeInterval,
                    cap: freezeCap,
                  })}
                </AppText>
              </Surface>
            </FadeInView>

            {/* Last 7 Days Week Strip */}
            <FadeInView index={2}>
              <Surface>
                <CardHead title={t("streak.week.title")} />
                <View className="flex-row justify-between gap-1.5 mt-1">
                  {last7Days.map((dateKey) => {
                    const kind = classifyCalendarDay(dateKey, todayDate, earliestActive, statusMap);
                    const isSelected = selectedDate === dateKey;
                    const dayNum = Number(dateKey.slice(8, 10));
                    const weekday = t(getWeekdayShortKey(dateKey));
                    const bg =
                      kind === "active"
                        ? activeBg
                        : kind === "frozen"
                          ? frozenBg
                          : kind === "pending"
                            ? pendingBg
                            : colors.card2;
                    const border = isSelected
                      ? colors.ink
                      : kind === "active"
                        ? colors.primary
                        : kind === "frozen"
                          ? colors.info
                          : kind === "pending"
                            ? colors.warn
                            : colors.line;
                    const iconName =
                      kind === "active"
                        ? "check"
                        : kind === "frozen"
                          ? "shield"
                          : kind === "pending"
                            ? "clock"
                            : "minus";
                    const iconColor =
                      kind === "active"
                        ? activeColor
                        : kind === "frozen"
                          ? frozenColor
                          : kind === "pending"
                            ? pendingColor
                            : colors.iconMuted;

                    return (
                      <PressableScale
                        key={dateKey}
                        onPress={() => {
                          setSelectedDate(dateKey);
                          const mKey = dateKey.slice(0, 7);
                          if (mKey !== visibleMonth) setVisibleMonth(mKey);
                        }}
                        pressedScale={0.93}
                        className="flex-1 items-center justify-center rounded-[14px] border py-2 px-0.5"
                        style={{
                          minHeight: 62,
                          backgroundColor: bg,
                          borderColor: border,
                          borderWidth: isSelected ? 1.8 : 1,
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={t("streak.calendar.dayA11y", {
                          date: formatFullDateLabel(dateKey, language),
                          status:
                            kind === "active"
                              ? t("streak.calendar.statusActive")
                              : kind === "frozen"
                                ? t("streak.calendar.statusFrozen")
                                : kind === "pending"
                                  ? t("streak.calendar.statusPending")
                                  : t("streak.calendar.statusMissed"),
                        })}
                      >
                        <AppText
                          weight="semibold"
                          className="text-[10.5px] text-muted"
                          numberOfLines={1}
                        >
                          {weekday}
                        </AppText>
                        <AppText
                          weight="bold"
                          className="text-[13px] text-ink mt-0.5"
                          style={tnum}
                        >
                          {dayNum}
                        </AppText>
                        <View className="mt-1">
                          <LineIcon name={iconName} size={13} color={iconColor} strokeWidth={2.2} />
                        </View>
                      </PressableScale>
                    );
                  })}
                </View>
              </Surface>
            </FadeInView>

            {/* Navigable Monthly Calendar */}
            <FadeInView index={3}>
              <Surface>
                <View className="flex-row items-center justify-between gap-2 mb-3">
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-[16px] text-ink">
                      {t("streak.calendar.title")}
                    </AppText>
                    <AppText weight="medium" className="text-[12.5px] text-muted capitalize">
                      {formatMonthLabel(visibleMonth, language)}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <PressableScale
                      onPress={() => setVisibleMonth((prev) => shiftMonthKey(prev, -1))}
                      pressedScale={0.92}
                      className="w-11 h-11 rounded-full bg-card-2 border border-line items-center justify-center"
                      accessibilityRole="button"
                      accessibilityLabel={t("streak.calendar.prevMonthA11y")}
                    >
                      <LineIcon name="arrowLeft" size={18} color={colors.ink} />
                    </PressableScale>
                    <PressableScale
                      onPress={() => {
                        if (canGoNextMonth) {
                          setVisibleMonth((prev) => shiftMonthKey(prev, 1));
                        }
                      }}
                      disabled={!canGoNextMonth}
                      pressedScale={0.92}
                      className="w-11 h-11 rounded-full bg-card-2 border border-line items-center justify-center"
                      style={{ opacity: canGoNextMonth ? 1 : 0.4 }}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !canGoNextMonth }}
                      accessibilityLabel={t("streak.calendar.nextMonthA11y")}
                    >
                      <LineIcon name="chevronRight" size={18} color={colors.ink} />
                    </PressableScale>
                  </View>
                </View>

                {/* Weekday Header */}
                <View className="flex-row mb-1.5">
                  {WEEKDAY_HEADER_KEYS.map((key) => (
                    <View key={key} className="flex-1 items-center py-1">
                      <AppText weight="semibold" className="text-[11px] text-muted">
                        {t(key)}
                      </AppText>
                    </View>
                  ))}
                </View>

                {/* Calendar Grid */}
                <View className="gap-1.5">
                  {Array.from({ length: calendarCells.length / 7 }).map((_, rowIdx) => (
                    <View key={rowIdx} className="flex-row gap-1.5">
                      {calendarCells.slice(rowIdx * 7, rowIdx * 7 + 7).map((dateKey, colIdx) => {
                        if (!dateKey) {
                          return <View key={`blank-${rowIdx}-${colIdx}`} className="flex-1 h-10" />;
                        }
                        const kind = classifyCalendarDay(dateKey, todayDate, earliestActive, statusMap);
                        const isSelected = selectedDate === dateKey;
                        const dayNum = Number(dateKey.slice(8, 10));
                        const bg =
                          kind === "active"
                            ? activeBg
                            : kind === "frozen"
                              ? frozenBg
                              : kind === "pending"
                                ? pendingBg
                                : "transparent";
                        const border = isSelected
                          ? colors.ink
                          : kind === "pending"
                            ? colors.warn
                            : kind === "active"
                              ? colors.selectedLine
                              : kind === "frozen"
                                ? colors.info
                                : colors.line;
                        const textColor =
                          kind === "active"
                            ? colors.primaryText
                            : kind === "frozen"
                              ? colors.info
                              : kind === "pending"
                                ? colors.warn
                                : kind === "future" || kind === "before"
                                  ? colors.muted
                                  : colors.ink2;

                        return (
                          <PressableScale
                            key={dateKey}
                            onPress={() => setSelectedDate(dateKey)}
                            pressedScale={0.92}
                            className="flex-1 items-center justify-center rounded-[11px] border"
                            style={{
                              minHeight: 40,
                              backgroundColor: bg,
                              borderColor: border,
                              borderWidth: isSelected ? 1.8 : kind === "missed" || kind === "future" || kind === "before" ? 0.5 : 1,
                              opacity: kind === "future" ? 0.45 : kind === "before" ? 0.6 : 1,
                            }}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            accessibilityLabel={t("streak.calendar.dayA11y", {
                              date: formatFullDateLabel(dateKey, language),
                              status:
                                kind === "active"
                                  ? t("streak.calendar.statusActive")
                                  : kind === "frozen"
                                    ? t("streak.calendar.statusFrozen")
                                    : kind === "pending"
                                      ? t("streak.calendar.statusPending")
                                      : kind === "future"
                                        ? t("streak.calendar.statusFuture")
                                        : kind === "before"
                                          ? t("streak.calendar.statusBefore")
                                          : t("streak.calendar.statusMissed"),
                            })}
                          >
                            <AppText
                              weight={kind === "active" || kind === "frozen" || kind === "pending" ? "bold" : "medium"}
                              className="text-[12.5px]"
                              style={{ ...tnum, color: textColor }}
                            >
                              {dayNum}
                            </AppText>
                            <View className="h-1.5 items-center justify-center">
                              {kind === "active" && (
                                <View
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: colors.primary }}
                                />
                              )}
                              {kind === "frozen" && (
                                <View
                                  className="w-2.5 h-1 rounded-full"
                                  style={{ backgroundColor: colors.info }}
                                />
                              )}
                              {kind === "pending" && (
                                <View
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: colors.warn }}
                                />
                              )}
                            </View>
                          </PressableScale>
                        );
                      })}
                    </View>
                  ))}
                </View>

                {/* Legend */}
                <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 pt-3 border-t border-line">
                  <View className="flex-row items-center gap-1.5">
                    <View className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: colors.primary }} />
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.calendar.legendActive")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View className="w-3 h-1.5 rounded-full" style={{ backgroundColor: colors.info }} />
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.calendar.legendFrozen")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: colors.warn }} />
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.calendar.legendPending")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View className="w-2.5 h-2.5 rounded-full border border-line-2" />
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.calendar.legendMissed")}
                    </AppText>
                  </View>
                </View>

                {/* Selected Day Breakdown */}
                <View className="mt-3 pt-3 border-t border-line">
                  <View className="flex-row items-center justify-between flex-wrap gap-2 mb-2.5">
                    <AppText weight="semibold" className="text-[13.5px] text-ink capitalize flex-1 min-w-0">
                      {t("streak.calendar.selectedTitle", {
                        date: formatFullDateLabel(selectedDate, language),
                      })}
                    </AppText>
                    <StatusPill tone={selectedStatusTone} label={selectedStatusLabel} dot={false} />
                  </View>

                  <View className="gap-2">
                    <View className="flex-row items-center justify-between gap-2 bg-card-2 rounded-[12px] px-3 py-2.5 border border-line">
                      <View className="flex-row items-center gap-2 flex-1 min-w-0">
                        <LineIcon
                          name="utensils"
                          size={15}
                          color={selectedDetail.foodLogged ? colors.primary : colors.iconMuted}
                        />
                        <AppText weight="medium" className="text-[13px] text-ink">
                          {t("streak.calendar.foodRow")}
                        </AppText>
                      </View>
                      <AppText
                        weight="semibold"
                        className="text-[12.5px]"
                        style={{
                          ...tnum,
                          color: selectedDetail.foodLogged ? colors.primaryText : colors.muted,
                        }}
                      >
                        {t("streak.calendar.foodValue", { count: selectedDetail.mealCount })}
                      </AppText>
                    </View>

                    <View className="flex-row items-center justify-between gap-2 bg-card-2 rounded-[12px] px-3 py-2.5 border border-line">
                      <View className="flex-row items-center gap-2 flex-1 min-w-0">
                        <LineIcon
                          name="droplet"
                          size={15}
                          color={selectedDetail.waterMet ? colors.primary : colors.iconMuted}
                        />
                        <AppText weight="medium" className="text-[13px] text-ink">
                          {t("streak.calendar.waterRow")}
                        </AppText>
                      </View>
                      <AppText
                        weight="semibold"
                        className="text-[12.5px]"
                        style={{
                          ...tnum,
                          color: selectedDetail.waterMet ? colors.primaryText : colors.muted,
                        }}
                      >
                        {t("streak.calendar.waterValue", {
                          current: fmt(selectedDetail.waterGlasses),
                          goal: fmt(selectedDetail.waterGoal),
                        })}
                      </AppText>
                    </View>

                    <View className="flex-row items-center justify-between gap-2 bg-card-2 rounded-[12px] px-3 py-2.5 border border-line">
                      <View className="flex-row items-center gap-2 flex-1 min-w-0">
                        <LineIcon
                          name="steps"
                          size={15}
                          color={selectedDetail.stepsMet ? colors.primary : colors.iconMuted}
                        />
                        <AppText weight="medium" className="text-[13px] text-ink">
                          {t("streak.calendar.stepsRow")}
                        </AppText>
                      </View>
                      <AppText
                        weight="semibold"
                        className="text-[12.5px]"
                        style={{
                          ...tnum,
                          color: selectedDetail.stepsMet ? colors.primaryText : colors.muted,
                        }}
                      >
                        {t("streak.calendar.stepsValue", {
                          current: fmt(selectedDetail.steps),
                          goal: fmt(selectedDetail.stepGoal),
                        })}
                      </AppText>
                    </View>
                  </View>
                </View>
              </Surface>
            </FadeInView>

            {/* Milestones Section */}
            <FadeInView index={4}>
              <Surface>
                <CardHead
                  title={t("streak.milestones.title")}
                  subtitle={t("streak.milestones.subtitle", {
                    unlocked: unlockedMilestonesCount,
                    total: milestones.length,
                  })}
                />
                <View className="gap-2.5 mt-1">
                  {milestones.map((m) => {
                    const title = language === "en" ? m.titleEn : m.titleId;
                    const daysLeft = Math.max(0, m.days - summary.longestStreak);
                    return (
                      <View
                        key={m.key}
                        className="flex-row items-center gap-3 rounded-[16px] border p-3"
                        style={{
                          backgroundColor: m.unlocked ? colors.selected : colors.card2,
                          borderColor: m.unlocked ? colors.selectedLine : colors.line,
                        }}
                      >
                        {tunasMode !== "off" ? (
                          <View style={{ opacity: m.unlocked ? 1 : 0.4 }}>
                            <Mascot
                              pose={m.pose}
                              size={48}
                              motion={m.unlocked ? "goal" : undefined}
                            />
                          </View>
                        ) : (
                          <View
                            className="w-11 h-11 rounded-[12px] items-center justify-center flex-shrink-0"
                            style={{
                              backgroundColor: m.unlocked ? colors.goodSoft : colors.card,
                            }}
                          >
                            <LineIcon
                              name={m.unlocked ? "checkCircle" : "lock"}
                              size={20}
                              color={m.unlocked ? colors.primary : colors.iconMuted}
                            />
                          </View>
                        )}
                        <View className="flex-1 min-w-0">
                          <AppText weight="semibold" className="text-[14.5px] text-ink" numberOfLines={1}>
                            {title}
                          </AppText>
                          <AppText weight="medium" className="text-[12px] text-muted mt-0.5" style={tnum}>
                            {m.unlocked && m.unlockedAt
                              ? t("streak.milestones.unlockedOn", {
                                  date: formatShortDate(m.unlockedAt, language),
                                })
                              : t("streak.milestones.daysTarget", { count: fmt(m.days) })}
                          </AppText>
                        </View>
                        <StatusPill
                          tone={m.unlocked ? "good" : "plain"}
                          label={
                            m.unlocked
                              ? t("streak.milestones.unlocked")
                              : t("streak.milestones.lockedDaysLeft", { count: fmt(daysLeft) })
                          }
                          dot={false}
                        />
                      </View>
                    );
                  })}
                </View>
              </Surface>
            </FadeInView>

            {/* Reminder Shortcut */}
            <FadeInView index={5}>
              <Surface dense>
                <ListRow
                  first
                  last
                  leading={
                    <RowIcon
                      icon="bell"
                      tone={streakReminderEnabled && reminderMaster ? "green" : "plain"}
                    />
                  }
                  title={t("streak.reminder.shortcutTitle")}
                  caption={
                    streakReminderEnabled && reminderMaster
                      ? t("streak.reminder.shortcutOn", { time: streakReminderTime })
                      : t("streak.reminder.shortcutOff")
                  }
                  trailing={
                    <LineIcon name="chevronRight" size={18} color={colors.iconMuted} />
                  }
                  onPress={() => router.push("/(app)/reminders")}
                />
              </Surface>
            </FadeInView>
          </>
        ) : null}
      </ScrollView>
    </ScreenWrapper>
  );
}
