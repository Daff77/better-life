import {
  shiftCalendarDateKey,
  type StreakDayStatus,
} from "@better-life/shared";
import type { StreakCelebrationKind } from "./streakCelebration";

export type StreakCelebrationMode = "daily" | "milestone";

export interface StageWindow {
  /** Start offset in ms from choreography start. */
  start: number;
  /** Duration in ms. */
  duration: number;
}

export interface StreakCelebrationTimeline {
  mode: StreakCelebrationMode;
  totalDurationMs: number;
  /** Stage 1: backdrop dim + slight neutral blur fade-in. */
  dim: StageWindow;
  /** Stage 2: igniting flame scale/tilt and warm glow. */
  flame: StageWindow;
  /** Stage 3: rolling previous -> current count (only when real gain). */
  count: StageWindow;
  /** Stage 4: radial burst + halo pulse. */
  burst: StageWindow;
  /** Stage 5: Tunas character act (drives `dance` SharedValue 0 -> 1 only during this window). */
  tunas: StageWindow;
  /** Stage 6: weekly calendar strip check reveals (staggered left to right). */
  calendar: StageWindow & { staggerMs: number; itemDurationMs: number };
  /** Stage 7: concise motivation copy + Continue / View streak actions. */
  cta: StageWindow;
}

export const DAILY_TIMELINE: StreakCelebrationTimeline = {
  mode: "daily",
  totalDurationMs: 1500,
  dim: { start: 0, duration: 180 },
  flame: { start: 60, duration: 360 },
  count: { start: 240, duration: 300 },
  burst: { start: 540, duration: 440 },
  tunas: { start: 560, duration: 680 },
  calendar: { start: 960, duration: 390, staggerMs: 40, itemDurationMs: 150 },
  cta: { start: 1240, duration: 260 },
};

export const MILESTONE_TIMELINE: StreakCelebrationTimeline = {
  mode: "milestone",
  totalDurationMs: 3200,
  dim: { start: 0, duration: 260 },
  flame: { start: 110, duration: 690 },
  count: { start: 480, duration: 450 },
  burst: { start: 930, duration: 820 },
  tunas: { start: 970, duration: 1400 },
  calendar: { start: 1920, duration: 820, staggerMs: 95, itemDurationMs: 250 },
  cta: { start: 2850, duration: 350 },
};

// Release the ember as Tunas pushes off for the second jump. Its landing
// follows the final check even if the weekly strip's stagger changes.
export function getEmberFlight({ tunas, calendar }: StreakCelebrationTimeline): StageWindow {
  const start = tunas.start + Math.round(tunas.duration * 0.46);
  return { start, duration: calendar.start + calendar.staggerMs * 6 - start };
}

export function getCelebrationMode(kind: StreakCelebrationKind): StreakCelebrationMode {
  return kind === "daily" ? "daily" : "milestone";
}

export function getCelebrationTimeline(kind: StreakCelebrationKind): StreakCelebrationTimeline {
  return getCelebrationMode(kind) === "milestone" ? MILESTONE_TIMELINE : DAILY_TIMELINE;
}

/**
 * Returns true strictly when there is a confirmed positive gain from a known
 * previous streak count to the current streak count.
 */
export function isRealStreakGain(
  previousStreak: number | null | undefined,
  currentStreak: number | null | undefined
): boolean {
  if (
    previousStreak === null ||
    previousStreak === undefined ||
    !Number.isFinite(previousStreak)
  ) {
    return false;
  }
  if (
    currentStreak === null ||
    currentStreak === undefined ||
    !Number.isFinite(currentStreak)
  ) {
    return false;
  }
  const prev = Math.max(0, Math.round(previousStreak));
  const next = Math.max(0, Math.round(currentStreak));
  return next > prev;
}

/**
 * Computes the starting number for the count display. When there is no real
 * gain, it returns the final count directly so no fake roll ever plays.
 */
export function getRollStartCount(
  previousStreak: number | null | undefined,
  currentStreak: number
): number {
  const safeCurrent = Math.max(0, Math.round(currentStreak || 0));
  if (!isRealStreakGain(previousStreak, safeCurrent)) {
    return safeCurrent;
  }
  return Math.max(0, Math.round(previousStreak as number));
}

export type CelebrationDayKind = "active" | "frozen" | "pending" | "missed" | "before";

export interface CelebrationWeekDay {
  dateKey: string;
  dayNumber: number;
  /** Mon = 0 .. Sun = 6 (ISO weekday index matching Better Life streak screen). */
  isoWeekday: number;
  kind: CelebrationDayKind;
  isToday: boolean;
  /** Delay in ms inside the choreography timeline for this day's check reveal. */
  revealDelayMs: number;
}

export function getIsoWeekdayIndex(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
  const jsDay = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  return (jsDay + 6) % 7;
}

export function classifyCelebrationDay(
  dateKey: string,
  todayDate: string,
  earliestActiveDate: string | null | undefined,
  dayStatuses: Record<string, StreakDayStatus> | undefined
): CelebrationDayKind {
  const status = dayStatuses?.[dateKey];
  if (status === "active") return "active";
  if (status === "frozen") return "frozen";
  if (dateKey === todayDate) return "pending";
  if (!earliestActiveDate || dateKey < earliestActiveDate) return "before";
  return "missed";
}

/**
 * Builds the real 7-day rolling window ending on `todayDate` for the celebration
 * weekly calendar strip, with staggered reveal delays bound to the timeline.
 */
export function buildCelebrationWeekDays(params: {
  todayDate: string;
  dayStatuses?: Record<string, StreakDayStatus>;
  earliestActiveDate?: string | null;
  timeline: StreakCelebrationTimeline;
}): CelebrationWeekDay[] {
  const { todayDate, dayStatuses, earliestActiveDate, timeline } = params;
  const days: CelebrationWeekDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const dateKey = shiftCalendarDateKey(todayDate, -i);
    const index = 6 - i;
    days.push({
      dateKey,
      dayNumber: Number(dateKey.slice(8, 10)) || 0,
      isoWeekday: getIsoWeekdayIndex(dateKey),
      kind: classifyCelebrationDay(dateKey, todayDate, earliestActiveDate, dayStatuses),
      isToday: dateKey === todayDate,
      revealDelayMs: timeline.calendar.start + index * timeline.calendar.staggerMs,
    });
  }
  return days;
}

export function shouldTriggerStreakSoundAndHaptic(params: {
  payloadId: string;
  playedIds: ReadonlySet<string>;
  canAnimate: boolean;
  hasRealGain: boolean;
}): { shouldPlayHaptic: boolean; shouldPlaySound: boolean } {
  if (!params.canAnimate || params.playedIds.has(params.payloadId)) {
    return { shouldPlayHaptic: false, shouldPlaySound: false };
  }
  return {
    shouldPlayHaptic: true,
    shouldPlaySound: params.hasRealGain,
  };
}
