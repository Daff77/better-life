import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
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
import { useActivityIdentity } from "@/hooks/useActivityQuery";
import {
  useStreakMonthCalendar,
  useStreakSummary,
} from "@/hooks/useStreakQuery";
import { useReminderStore } from "@/stores/useReminderStore";
import {
  formatNumber,
  getLocaleTag,
  useTranslation,
  type AppLanguage,
} from "@/lib/i18n";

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
  const isCompact = width < 360 || fontScale > 1.18;
  const isTight = width < 340 || fontScale > 1.3;

  const { date: todayDate } = useActivityIdentity();
  const currentMonthKey = todayDate.slice(0, 7);
  const [visibleMonth, setVisibleMonth] = useState(currentMonthKey);
  const [selectedDate, setSelectedDate] = useState(todayDate);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const tunasMode = useTunasMode();
  const hideHeroMascot = tunasMode === "off" || (width < 360 && fontScale > 1.28);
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
    status:
      selectedKind === "active" || selectedKind === "frozen"
        ? selectedKind
        : selectedKind === "pending"
          ? "pending"
          : "missed",
    foodLogged: false,
    waterMet: false,
    stepsMet: false,
    mealCount: 0,
    waterGlasses: 0,
    waterGoal: 8,
    steps: 0,
    stepGoal: 6000,
  };

  const statusLabelForKind = (kind: CellKind) => {
    switch (kind) {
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
  };

  const selectedStatusLabel = statusLabelForKind(selectedKind);
  const selectedStatusTone: "good" | "info" | "warn" | "plain" =
    selectedKind === "active"
      ? "good"
      : selectedKind === "frozen"
        ? "info"
        : selectedKind === "pending"
          ? "warn"
          : "plain";

  const canGoNextMonth = visibleMonth < currentMonthKey;
  const isViewingPastMonth = visibleMonth !== currentMonthKey;

  const activeColor = colors.primary;
  const activeBg = colors.goodSoft;
  const frozenColor = colors.info;
  const frozenBg = colors.infoSoft;
  const pendingColor = colors.warn;
  const pendingBg = colors.warnSoft;
  const flameAccent = isDark ? "#F6C86E" : "#A65B00";
  const flameRing = isDark
    ? "rgba(244, 185, 86, 0.24)"
    : "rgba(143, 78, 0, 0.16)";

  const milestones = summary?.milestones ?? [];
  const unlockedMilestonesCount = milestones.filter((m) => m.unlocked).length;
  const nextMilestoneKey = milestones.find((m) => !m.unlocked)?.key ?? null;

  const freezesAvailable = summary?.freezesAvailable ?? 0;
  const freezeCap = summary?.freezeCap ?? STREAK_FREEZE_CAP;
  const freezeInterval = summary?.freezeEarnInterval ?? STREAK_FREEZE_EARN_INTERVAL;
  const freezeProgress = summary?.freezeProgressDays ?? 0;
  const freezePct =
    freezesAvailable >= freezeCap
      ? 100
      : Math.min(100, Math.round((freezeProgress / Math.max(1, freezeInterval)) * 100));

  const syncLabel =
    summary?.source === "server"
      ? t("streak.sync.server")
      : summary?.source === "merged"
        ? t("streak.sync.merged")
        : t("streak.sync.local");

  const syncDotColor =
    summary?.source === "server"
      ? colors.good
      : summary?.source === "merged"
        ? colors.warn
        : colors.iconMuted;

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
  const currentStreak = summary?.currentStreak ?? 0;
  const hasStreak = currentStreak > 0;
  const heroUnitLabel =
    currentStreak === 1 ? t("streak.hero.unitSingular") : t("streak.hero.unitPlural");

  const breakdownRows = [
    {
      key: "food",
      icon: "utensils" as const,
      label: t("streak.calendar.foodRow"),
      value: t("streak.calendar.foodValue", { count: fmt(selectedDetail.mealCount) }),
      met: selectedDetail.foodLogged,
    },
    {
      key: "water",
      icon: "droplet" as const,
      label: t("streak.calendar.waterRow"),
      value: t("streak.calendar.waterValue", {
        current: fmt(selectedDetail.waterGlasses),
        goal: fmt(selectedDetail.waterGoal),
      }),
      met: selectedDetail.waterMet,
    },
    {
      key: "steps",
      icon: "steps" as const,
      label: t("streak.calendar.stepsRow"),
      value: t("streak.calendar.stepsValue", {
        current: fmt(selectedDetail.steps),
        goal: fmt(selectedDetail.stepGoal),
      }),
      met: selectedDetail.stepsMet,
    },
  ];

  return (
    <ScreenWrapper edges={["top"]} noPadding>
      <View className="px-4 sm:px-6 lg:px-8">
        <Header title={t("streak.title")} onBack={() => router.back()} />
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 sm:px-6 lg:px-8 pb-10 pt-1 gap-4"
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
          <Surface className="items-center justify-center py-14">
            <ActivityIndicator size="small" color={colors.primary} />
            <AppText weight="medium" className="text-[13px] text-muted mt-3">
              {t("streak.loading")}
            </AppText>
          </Surface>
        ) : !summary && summaryQuery.isError ? (
          <Surface className="items-center py-10 gap-3">
            <View
              className="w-11 h-11 rounded-full items-center justify-center"
              style={{ backgroundColor: colors.warnSoft }}
            >
              <LineIcon name="alert" size={22} color={colors.warn} />
            </View>
            <AppText weight="medium" className="text-[14px] text-ink text-center leading-5">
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
            {/* Hero Card */}
            <FadeInView index={0}>
              <Surface>
                {/* Status & sync meta row */}
                <View className="flex-row items-center justify-between flex-wrap gap-x-3 gap-y-1.5 mb-3.5">
                  <StatusPill
                    tone={heroStatusTone}
                    label={heroStatusLabel}
                    dot={summary.todayStatus === "active"}
                  />
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: syncDotColor }}
                      accessible={false}
                    />
                    <AppText weight="medium" className="text-[12px] text-muted">
                      {syncLabel}
                    </AppText>
                  </View>
                </View>

                {/* Focal streak badge, figure & mascot */}
                <View className="flex-row items-center justify-between gap-3">
                  <View className="flex-row items-center gap-3 flex-1 min-w-0">
                    <View
                      className="items-center justify-center flex-shrink-0"
                      style={{
                        width: isCompact ? 50 : 58,
                        height: isCompact ? 50 : 58,
                        borderRadius: isCompact ? 16 : 18,
                        backgroundColor: hasStreak ? colors.warnSoft : colors.card2,
                        borderWidth: 1,
                        borderColor: hasStreak ? flameRing : colors.line,
                      }}
                      accessible={false}
                    >
                      <View
                        className="items-center justify-center"
                        style={{
                          width: isCompact ? 38 : 44,
                          height: isCompact ? 38 : 44,
                          borderRadius: isCompact ? 12 : 14,
                          backgroundColor: hasStreak
                            ? isDark
                              ? "rgba(244, 185, 86, 0.14)"
                              : "rgba(255, 255, 255, 0.55)"
                            : "transparent",
                        }}
                      >
                        <LineIcon
                          name="flame"
                          size={isCompact ? 24 : 28}
                          color={hasStreak ? flameAccent : colors.iconMuted}
                          strokeWidth={hasStreak ? 2.1 : 1.8}
                        />
                      </View>
                    </View>

                    <View className="flex-1 min-w-0">
                      <View className="flex-row items-baseline flex-wrap gap-x-1.5">
                        <AppText
                          weight="bold"
                          className={isTight ? "text-[30px] text-ink" : isCompact ? "text-[34px] text-ink" : "text-[40px] text-ink"}
                          style={{
                            ...tnum,
                            letterSpacing: -1,
                            lineHeight: isTight ? 36 : isCompact ? 40 : 46,
                          }}
                        >
                          {fmt(currentStreak)}
                        </AppText>
                        <AppText
                          weight="semibold"
                          className={isCompact ? "text-[15px] text-ink-2" : "text-[17px] text-ink-2"}
                        >
                          {heroUnitLabel}
                        </AppText>
                      </View>
                      <AppText weight="medium" className="text-[12.5px] text-muted mt-0.5">
                        {t("streak.hero.current")}
                      </AppText>
                    </View>
                  </View>

                  {!hideHeroMascot && (
                    <Mascot
                      pose={getHeroPose(milestones)}
                      size={isCompact ? 50 : 68}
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

                {/* Unified 3-stat strip */}
                <View
                  className={`mt-4 rounded-[16px] bg-card-2 border border-line overflow-hidden ${
                    isTight ? "py-2.5 px-3 gap-2" : "flex-row items-stretch"
                  }`}
                >
                  <View
                    className={
                      isTight
                        ? "flex-row items-center justify-between"
                        : "flex-1 py-3 px-2.5 items-center justify-center"
                    }
                  >
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.stats.current")}
                    </AppText>
                    <AppText
                      weight="bold"
                      className="text-[18px] text-ink mt-0.5"
                      style={tnum}
                    >
                      {fmt(currentStreak)}
                    </AppText>
                  </View>

                  <View
                    className={isTight ? "h-px bg-line" : "w-px bg-line my-2.5"}
                    accessible={false}
                  />

                  <View
                    className={
                      isTight
                        ? "flex-row items-center justify-between"
                        : "flex-1 py-3 px-2.5 items-center justify-center"
                    }
                  >
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.stats.longest")}
                    </AppText>
                    <AppText
                      weight="bold"
                      className="text-[18px] text-primary-text mt-0.5"
                      style={tnum}
                    >
                      {fmt(summary.longestStreak)}
                    </AppText>
                  </View>

                  <View
                    className={isTight ? "h-px bg-line" : "w-px bg-line my-2.5"}
                    accessible={false}
                  />

                  <View
                    className={
                      isTight
                        ? "flex-row items-center justify-between"
                        : "flex-1 py-3 px-2.5 items-center justify-center"
                    }
                  >
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.stats.totalActive")}
                    </AppText>
                    <AppText
                      weight="bold"
                      className="text-[18px] text-ink mt-0.5"
                      style={tnum}
                    >
                      {fmt(summary.totalActiveDays)}
                    </AppText>
                  </View>
                </View>

                {/* Daily rule note */}
                <View className="flex-row items-start gap-2 mt-3.5 pt-3 border-t border-line">
                  <View className="mt-0.5" accessible={false}>
                    <LineIcon name="info" size={14} color={colors.iconMuted} />
                  </View>
                  <AppText
                    weight="regular"
                    className="flex-1 text-[12px] text-muted leading-[18px]"
                  >
                    {t("streak.hero.rule")}
                    {summary.todayStatus === "pending" && hasStreak
                      ? ` ${t("streak.hero.pendingKeep")}`
                      : ""}
                  </AppText>
                </View>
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
                        count: fmt(freezesAvailable),
                        cap: fmt(freezeCap),
                      })}
                      dot={false}
                    />
                  }
                  className="mb-3"
                />

                <View className="flex-row flex-wrap gap-2.5 mb-3.5">
                  {Array.from({ length: freezeCap }).map((_, idx) => {
                    const filled = idx < freezesAvailable;
                    const slotNum = idx + 1;
                    return (
                      <View
                        key={idx}
                        className="flex-1 min-w-[116px] flex-row items-center justify-center gap-2 rounded-[14px] border py-2.5 px-3"
                        style={{
                          backgroundColor: filled ? frozenBg : colors.card2,
                          borderColor: filled
                            ? isDark
                              ? "rgba(125, 180, 245, 0.45)"
                              : "rgba(40, 92, 156, 0.3)"
                            : colors.line,
                        }}
                        accessibilityLabel={
                          filled
                            ? t("streak.freeze.slotA11yReady", { index: slotNum })
                            : t("streak.freeze.slotA11yEmpty", { index: slotNum })
                        }
                      >
                        <LineIcon
                          name="shield"
                          size={17}
                          color={filled ? frozenColor : colors.iconMuted}
                          strokeWidth={filled ? 2 : 1.7}
                        />
                        <AppText
                          weight="semibold"
                          className="text-[12.5px]"
                          style={{ color: filled ? frozenColor : colors.muted }}
                        >
                          {filled
                            ? t("streak.freeze.slotReady", { index: slotNum })
                            : t("streak.freeze.slotEmpty")}
                        </AppText>
                      </View>
                    );
                  })}
                </View>

                <View className="flex-row items-center justify-between gap-2 mb-1.5">
                  <AppText
                    weight="semibold"
                    className="flex-1 min-w-0 text-[12px] text-ink"
                    style={tnum}
                  >
                    {freezesAvailable >= freezeCap
                      ? t("streak.freeze.capped", { cap: fmt(freezeCap) })
                      : t("streak.freeze.progress", {
                          progress: fmt(freezeProgress),
                          interval: fmt(freezeInterval),
                        })}
                  </AppText>
                  <AppText weight="bold" className="text-[12px] text-info" style={tnum}>
                    {freezePct}%
                  </AppText>
                </View>

                <ProgressBar
                  progress={freezePct / 100}
                  color={colors.info}
                  height={8}
                />

                <AppText
                  weight="regular"
                  className="text-[12px] text-muted mt-2.5 leading-[18px]"
                >
                  {t("streak.freeze.desc", {
                    interval: fmt(freezeInterval),
                    cap: fmt(freezeCap),
                  })}
                </AppText>
              </Surface>
            </FadeInView>

            {/* Last 7 Days Week Strip */}
            <FadeInView index={2}>
              <Surface>
                <CardHead
                  title={t("streak.week.title")}
                  subtitle={t("streak.week.subtitle")}
                  className="mb-3"
                />
                <View className={isCompact ? "flex-row justify-between gap-1" : "flex-row justify-between gap-1.5"}>
                  {last7Days.map((dateKey) => {
                    const kind = classifyCalendarDay(dateKey, todayDate, earliestActive, statusMap);
                    const isSelected = selectedDate === dateKey;
                    const isToday = dateKey === todayDate;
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
                        ? colors.selectedLine
                        : kind === "frozen"
                          ? isDark
                            ? "rgba(125, 180, 245, 0.48)"
                            : "rgba(40, 92, 156, 0.32)"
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
                    const numColor =
                      kind === "active"
                        ? colors.primaryText
                        : kind === "frozen"
                          ? colors.info
                          : kind === "pending"
                            ? colors.warn
                            : colors.ink;

                    return (
                      <PressableScale
                        key={dateKey}
                        onPress={() => {
                          setSelectedDate(dateKey);
                          const mKey = dateKey.slice(0, 7);
                          if (mKey !== visibleMonth) setVisibleMonth(mKey);
                        }}
                        pressedScale={0.93}
                        className="flex-1 items-center justify-center rounded-[13px] py-2 px-0.5"
                        style={{
                          minHeight: isCompact ? 62 : 66,
                          backgroundColor: bg,
                          borderColor: border,
                          borderWidth: isSelected ? 2 : 1,
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${
                          isToday ? `${t("streak.calendar.todayTag")}, ` : ""
                        }${t("streak.calendar.dayA11y", {
                          date: formatFullDateLabel(dateKey, language),
                          status: statusLabelForKind(kind),
                        })}`}
                      >
                        <AppText
                          weight={isToday ? "bold" : "semibold"}
                          maxFontSizeMultiplier={1.12}
                          className="text-[10.5px]"
                          style={{ color: isToday ? colors.ink : colors.muted }}
                          numberOfLines={1}
                        >
                          {weekday}
                        </AppText>
                        <AppText
                          weight="bold"
                          maxFontSizeMultiplier={1.15}
                          className="text-[13px] mt-0.5"
                          style={{ ...tnum, color: numColor }}
                        >
                          {dayNum}
                        </AppText>
                        <View className="mt-1 items-center justify-center">
                          <LineIcon
                            name={iconName}
                            size={12}
                            color={iconColor}
                            strokeWidth={2.2}
                          />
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
                    <AppText
                      weight="semibold"
                      className="text-[16px] text-ink leading-5"
                      accessibilityRole="header"
                    >
                      {t("streak.calendar.title")}
                    </AppText>
                    <View className="flex-row items-center flex-wrap gap-2 mt-0.5">
                      <AppText
                        weight="medium"
                        className="text-[12.5px] text-muted capitalize"
                      >
                        {formatMonthLabel(visibleMonth, language)}
                      </AppText>
                      {isViewingPastMonth && (
                        <PressableScale
                          onPress={() => {
                            setVisibleMonth(currentMonthKey);
                            setSelectedDate(todayDate);
                          }}
                          pressedScale={0.94}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                          className="px-2 py-0.5 rounded-full bg-primary-light"
                          accessibilityRole="button"
                          accessibilityLabel={t("streak.calendar.jumpToday")}
                        >
                          <AppText
                            weight="semibold"
                            className="text-[11px] text-primary-text"
                          >
                            {t("streak.calendar.jumpToday")}
                          </AppText>
                        </PressableScale>
                      )}
                    </View>
                  </View>

                  <View className="flex-row items-center gap-1.5 flex-shrink-0">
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
                      style={{ opacity: canGoNextMonth ? 1 : 0.38 }}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !canGoNextMonth }}
                      accessibilityLabel={t("streak.calendar.nextMonthA11y")}
                    >
                      <LineIcon name="chevronRight" size={18} color={colors.ink} />
                    </PressableScale>
                  </View>
                </View>

                {/* Weekday Header */}
                <View className="flex-row mb-1">
                  {WEEKDAY_HEADER_KEYS.map((key) => (
                    <View key={key} className="flex-1 items-center py-1">
                      <AppText
                        weight="semibold"
                        maxFontSizeMultiplier={1.12}
                        className="text-[11px] text-muted"
                        numberOfLines={1}
                      >
                        {t(key)}
                      </AppText>
                    </View>
                  ))}
                </View>

                {/* Calendar Grid */}
                <View className={isCompact ? "gap-1" : "gap-1.5"}>
                  {Array.from({ length: calendarCells.length / 7 }).map((_, rowIdx) => (
                    <View key={rowIdx} className={isCompact ? "flex-row gap-1" : "flex-row gap-1.5"}>
                      {calendarCells.slice(rowIdx * 7, rowIdx * 7 + 7).map((dateKey, colIdx) => {
                        if (!dateKey) {
                          return <View key={`blank-${rowIdx}-${colIdx}`} className="flex-1 h-11" />;
                        }
                        const kind = classifyCalendarDay(dateKey, todayDate, earliestActive, statusMap);
                        const isSelected = selectedDate === dateKey;
                        const isToday = dateKey === todayDate;
                        const dayNum = Number(dateKey.slice(8, 10));
                        const bg =
                          kind === "active"
                            ? activeBg
                            : kind === "frozen"
                              ? frozenBg
                              : kind === "pending"
                                ? pendingBg
                                : isSelected
                                  ? colors.card2
                                  : "transparent";
                        const border = isSelected
                          ? colors.ink
                          : kind === "pending"
                            ? colors.warn
                            : kind === "active"
                              ? isToday
                                ? colors.primary
                                : colors.selectedLine
                              : kind === "frozen"
                                ? isToday
                                  ? colors.info
                                  : isDark
                                    ? "rgba(125, 180, 245, 0.45)"
                                    : "rgba(40, 92, 156, 0.3)"
                                : "transparent";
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
                            className="flex-1 items-center justify-center rounded-[12px]"
                            style={{
                              minHeight: 44,
                              backgroundColor: bg,
                              borderColor: border,
                              borderWidth: isSelected ? 2 : border === "transparent" ? 0 : 1,
                              opacity: kind === "future" ? 0.42 : kind === "before" ? 0.58 : 1,
                            }}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            accessibilityLabel={`${
                              isToday ? `${t("streak.calendar.todayTag")}, ` : ""
                            }${t("streak.calendar.dayA11y", {
                              date: formatFullDateLabel(dateKey, language),
                              status: statusLabelForKind(kind),
                            })}`}
                          >
                            <AppText
                              weight={
                                isToday || kind === "active" || kind === "frozen" || kind === "pending"
                                  ? "bold"
                                  : "medium"
                              }
                              maxFontSizeMultiplier={1.15}
                              className="text-[12.5px]"
                              style={{ ...tnum, color: textColor }}
                            >
                              {dayNum}
                            </AppText>
                            <View className="h-1.5 items-center justify-center mt-0.5">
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
                <View className="flex-row flex-wrap items-center gap-x-4 gap-y-2 mt-3 pt-3 border-t border-line">
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: colors.primary }}
                    />
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.calendar.legendActive")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-3 h-1.5 rounded-full"
                      style={{ backgroundColor: colors.info }}
                    />
                    <AppText weight="medium" className="text-[11.5px] text-muted">
                      {t("streak.calendar.legendFrozen")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <View
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: colors.warn }}
                    />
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
                <View className="mt-3.5 pt-3.5 border-t border-line">
                  <View className="flex-row items-center justify-between flex-wrap gap-2 mb-2.5">
                    <AppText
                      weight="semibold"
                      className="text-[13.5px] text-ink capitalize flex-1 min-w-[160px]"
                    >
                      {t("streak.calendar.selectedTitle", {
                        date: formatFullDateLabel(selectedDate, language),
                      })}
                    </AppText>
                    <StatusPill
                      tone={selectedStatusTone}
                      label={selectedStatusLabel}
                      dot={selectedKind === "active"}
                    />
                  </View>

                  <View className="rounded-[16px] bg-card-2 border border-line overflow-hidden">
                    {breakdownRows.map((row, idx) => (
                      <View
                        key={row.key}
                        className={`px-3 py-2.5 ${idx > 0 ? "border-t border-line" : ""} ${
                          isTight ? "gap-1" : "flex-row items-center justify-between gap-2.5"
                        }`}
                        accessibilityLabel={`${row.label}: ${row.value}, ${
                          row.met
                            ? t("streak.calendar.goalMetA11y")
                            : t("streak.calendar.goalNotMetA11y")
                        }`}
                      >
                        <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                          <View
                            className="w-7 h-7 rounded-full items-center justify-center flex-shrink-0"
                            style={{
                              backgroundColor: row.met ? colors.goodSoft : colors.card,
                            }}
                          >
                            <LineIcon
                              name={row.icon}
                              size={14}
                              color={row.met ? colors.primary : colors.iconMuted}
                            />
                          </View>
                          <AppText weight="medium" className="text-[13px] text-ink flex-1 min-w-0">
                            {row.label}
                          </AppText>
                        </View>

                        <View
                          className={`flex-row items-center gap-1.5 ${
                            isTight ? "pl-[38px]" : "flex-shrink-0"
                          }`}
                        >
                          <AppText
                            weight="semibold"
                            className="text-[12.5px]"
                            style={{
                              ...tnum,
                              color: row.met ? colors.primaryText : colors.muted,
                            }}
                          >
                            {row.value}
                          </AppText>
                          {row.met && (
                            <LineIcon
                              name="checkCircle"
                              size={14}
                              color={colors.primary}
                              strokeWidth={2}
                            />
                          )}
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              </Surface>
            </FadeInView>

            {/* Milestones / Achievements List */}
            <FadeInView index={4}>
              <Surface>
                <CardHead
                  title={t("streak.milestones.title")}
                  subtitle={t("streak.milestones.subtitle", {
                    unlocked: fmt(unlockedMilestonesCount),
                    total: fmt(milestones.length),
                  })}
                  right={
                    <StatusPill
                      tone={unlockedMilestonesCount > 0 ? "good" : "plain"}
                      label={`${fmt(unlockedMilestonesCount)}/${fmt(milestones.length)}`}
                      dot={false}
                    />
                  }
                  className="mb-3"
                />

                <View className="rounded-[16px] border border-line overflow-hidden bg-card">
                  {milestones.map((m, idx) => {
                    const title = language === "en" ? m.titleEn : m.titleId;
                    const daysLeft = Math.max(0, m.days - currentStreak);
                    const isNext = !m.unlocked && m.key === nextMilestoneKey;
                    const progressRatio = Math.min(
                      1,
                      Math.max(0, currentStreak / Math.max(1, m.days))
                    );
                    const targetText =
                      m.days === 1
                        ? t("streak.milestones.dayTargetSingular", { count: fmt(m.days) })
                        : t("streak.milestones.daysTarget", { count: fmt(m.days) });
                    const leftText =
                      daysLeft === 1
                        ? t("streak.milestones.lockedDayLeftSingular", { count: fmt(daysLeft) })
                        : t("streak.milestones.lockedDaysLeft", { count: fmt(daysLeft) });
                    const unlockedDateText = m.unlockedAt
                      ? formatShortDate(m.unlockedAt, language)
                      : "";
                    const metaText =
                      m.unlocked && unlockedDateText
                        ? t("streak.milestones.unlockedOn", { date: unlockedDateText })
                        : targetText;

                    const rowA11y = m.unlocked
                      ? unlockedDateText
                        ? t("streak.milestones.rowA11yUnlocked", {
                            title,
                            target: targetText,
                            date: unlockedDateText,
                          })
                        : t("streak.milestones.rowA11yUnlockedNoDate", {
                            title,
                            target: targetText,
                          })
                      : t("streak.milestones.rowA11yLocked", {
                          title,
                          target: targetText,
                          left: leftText,
                        });

                    return (
                      <View
                        key={m.key}
                        className={`flex-row items-center gap-3 p-3 ${
                          idx > 0 ? "border-t border-line" : ""
                        }`}
                        style={{
                          backgroundColor: isNext ? colors.card2 : colors.card,
                          borderLeftWidth: m.unlocked ? 3 : 0,
                          borderLeftColor: m.unlocked ? colors.primary : "transparent",
                        }}
                        accessibilityLabel={rowA11y}
                      >
                        {tunasMode !== "off" ? (
                          <View style={{ opacity: m.unlocked ? 1 : isNext ? 0.72 : 0.42 }}>
                            <Mascot pose={m.pose} size={isCompact ? 42 : 48} />
                          </View>
                        ) : (
                          <View
                            className="w-10 h-10 rounded-[12px] items-center justify-center flex-shrink-0"
                            style={{
                              backgroundColor: m.unlocked
                                ? colors.goodSoft
                                : isNext
                                  ? colors.card
                                  : colors.card2,
                            }}
                          >
                            <LineIcon
                              name={m.unlocked ? "checkCircle" : "lock"}
                              size={19}
                              color={
                                m.unlocked
                                  ? colors.primary
                                  : isNext
                                    ? colors.ink
                                    : colors.iconMuted
                              }
                            />
                          </View>
                        )}

                        <View className="flex-1 min-w-0">
                          <View className="flex-row items-center flex-wrap gap-x-2 gap-y-1">
                            <AppText
                              weight="semibold"
                              className={`text-[14.5px] leading-5 ${
                                m.unlocked || isNext ? "text-ink" : "text-ink-2"
                              }`}
                            >
                              {title}
                            </AppText>
                            {isNext && (
                              <StatusPill
                                tone="accent"
                                label={t("streak.milestones.nextBadge")}
                                dot={false}
                              />
                            )}
                          </View>

                          <View className="flex-row items-center flex-wrap gap-x-2 gap-y-1 mt-1">
                            <AppText
                              weight="medium"
                              className="text-[12px] text-muted"
                              style={tnum}
                            >
                              {metaText}
                            </AppText>
                            <StatusPill
                              tone={m.unlocked ? "good" : "plain"}
                              label={
                                m.unlocked
                                  ? t("streak.milestones.unlocked")
                                  : leftText
                              }
                              dot={false}
                            />
                          </View>

                          {isNext && (
                            <View className="mt-2 gap-1">
                              <ProgressBar
                                progress={progressRatio}
                                color={colors.primary}
                                height={6}
                              />
                              <AppText
                                weight="medium"
                                className="text-[11px] text-muted"
                                style={tnum}
                              >
                                {t("streak.milestones.progressLabel", {
                                  current: fmt(currentStreak),
                                  target: fmt(m.days),
                                })}
                              </AppText>
                            </View>
                          )}
                        </View>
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
