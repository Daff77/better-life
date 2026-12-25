import { and, eq, gt, inArray, sql } from "drizzle-orm";
import {
  computeStreakSummary,
  formatLocalDateKey,
  isValidDateKey,
  mergeStreakDayInputs,
  shiftCalendarDateKey,
  STREAK_MILESTONES,
  type PersistedStreakMilestone,
  type StreakDayInput,
  type StreakDayRecord,
  type StreakSummary,
} from "@better-life/shared";
import { ensureDbReady } from "../db/index.js";
import * as schema from "../db/schema.js";
import { activityRepository, mealRepository } from "../repositories/index.js";

const MAX_TIMEZONE_LENGTH = 64;
const ALLOWED_MILESTONE_DAYS = new Set(STREAK_MILESTONES.map((m) => m.days));
const UPSERT_CHUNK_SIZE = 100;

export function sanitizeTimezone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_TIMEZONE_LENGTH) return null;
  if (!/^[A-Za-z0-9_./+-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function resolveValidatedTodayDate(rawToday: unknown): {
  ok: true;
  today: string;
} | {
  ok: false;
  message: string;
} {
  const serverUtcToday = new Date().toISOString().slice(0, 10);
  if (rawToday === undefined || rawToday === null || rawToday === "") {
    return { ok: true, today: formatLocalDateKey(new Date()) };
  }
  if (!isValidDateKey(rawToday)) {
    return {
      ok: false,
      message: "Invalid today parameter (expected YYYY-MM-DD).",
    };
  }
  // Allow ±2 days relative to server UTC to cover UTC-12..UTC+14 plus minor clock drift
  const minAllowed = shiftCalendarDateKey(serverUtcToday, -2);
  const maxAllowed = shiftCalendarDateKey(serverUtcToday, 2);
  if (rawToday < minAllowed || rawToday > maxAllowed) {
    return {
      ok: false,
      message: "today parameter is outside the supported local timezone window.",
    };
  }
  return { ok: true, today: rawToday };
}

function buildStreakDayInputs(
  meals: Awaited<ReturnType<typeof mealRepository.listByUser>>,
  activities: Awaited<ReturnType<typeof activityRepository.listByUser>>
): StreakDayInput[] {
  const mealCountsByDate = new Map<string, number>();
  for (const meal of meals) {
    const dateKey =
      meal.dateKey && isValidDateKey(meal.dateKey)
        ? meal.dateKey
        : formatLocalDateKey(meal.loggedAt);
    if (!isValidDateKey(dateKey)) continue;
    mealCountsByDate.set(dateKey, (mealCountsByDate.get(dateKey) ?? 0) + 1);
  }

  const byDate = new Map<string, StreakDayInput>();
  for (const [date, mealCount] of mealCountsByDate.entries()) {
    byDate.set(date, {
      date,
      mealCount,
      waterGlasses: 0,
      waterGoal: 8,
      steps: 0,
      stepGoal: 6000,
    });
  }

  for (const activity of activities) {
    if (!isValidDateKey(activity.date)) continue;
    const existing = byDate.get(activity.date);
    if (existing) {
      existing.waterGlasses = Math.max(existing.waterGlasses ?? 0, activity.waterGlasses);
      existing.waterGoal = activity.waterGoal > 0 ? activity.waterGoal : existing.waterGoal;
      existing.steps = Math.max(existing.steps ?? 0, activity.steps);
      existing.stepGoal = activity.stepGoal > 0 ? activity.stepGoal : existing.stepGoal;
    } else {
      byDate.set(activity.date, {
        date: activity.date,
        mealCount: 0,
        waterGlasses: activity.waterGlasses,
        waterGoal: activity.waterGoal > 0 ? activity.waterGoal : 8,
        steps: activity.steps,
        stepGoal: activity.stepGoal > 0 ? activity.stepGoal : 6000,
      });
    }
  }

  return Array.from(byDate.values());
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

export interface StreakSummaryWithMeta extends StreakSummary {
  timezone: string | null;
  reconciledAt: string;
}

export async function reconcileUserStreak(
  userId: string,
  today: string,
  timezone?: string | null
): Promise<StreakSummaryWithMeta> {
  const safeTz = sanitizeTimezone(timezone);
  const db = await ensureDbReady();

  // Load ALL historical meals and activity records for this user (no 7-day cap)
  const [meals, activities, existingMilestones] = await Promise.all([
    mealRepository.listByUser(userId),
    activityRepository.listByUser(userId),
    db
      .select()
      .from(schema.streakMilestones)
      .where(eq(schema.streakMilestones.userId, userId)),
  ]);

  const dayInputs = buildStreakDayInputs(meals, activities);
  const persistedMilestones: PersistedStreakMilestone[] = existingMilestones.map((m) => ({
    milestoneDays: Number(m.milestoneDays),
    unlockedAt: toIsoOrNull(m.unlockedAt),
    acknowledgedAt: toIsoOrNull(m.acknowledgedAt),
  }));

  const summary = computeStreakSummary({
    today,
    days: dayInputs,
    persistedMilestones,
  });

  const now = new Date();
  const nowIso = now.toISOString();

  await (db as any).transaction(async (tx: any) => {
    // 1. Persist authoritative summary state
    await tx
      .insert(schema.streakStates)
      .values({
        userId,
        currentStreak: summary.currentStreak,
        longestStreak: summary.longestStreak,
        totalActiveDays: summary.totalActiveDays,
        freezesAvailable: summary.freezesAvailable,
        freezeProgressDays: summary.freezeProgressDays,
        todayDate: summary.today,
        todayStatus: summary.todayStatus,
        lastActiveDate: summary.lastActiveDate,
        timezone: safeTz,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: schema.streakStates.userId,
        set: {
          currentStreak: summary.currentStreak,
          longestStreak: summary.longestStreak,
          totalActiveDays: summary.totalActiveDays,
          freezesAvailable: summary.freezesAvailable,
          freezeProgressDays: summary.freezeProgressDays,
          todayDate: summary.today,
          todayStatus: summary.todayStatus,
          lastActiveDate: summary.lastActiveDate,
          timezone: safeTz,
          updatedAt: now,
        },
      });

    // 2. Sync persisted streak_day_logs with active, frozen, and today entries; remove stale rows
    const desiredDates = new Set(summary.days.map((d) => d.date));
    const existingDayRows: Array<{ dateKey: string }> = await tx
      .select({ dateKey: schema.streakDayLogs.dateKey })
      .from(schema.streakDayLogs)
      .where(eq(schema.streakDayLogs.userId, userId));

    const staleDates = existingDayRows
      .map((r) => r.dateKey)
      .filter((dk) => !desiredDates.has(dk));

    for (let i = 0; i < staleDates.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = staleDates.slice(i, i + UPSERT_CHUNK_SIZE);
      await tx
        .delete(schema.streakDayLogs)
        .where(
          and(
            eq(schema.streakDayLogs.userId, userId),
            inArray(schema.streakDayLogs.dateKey, chunk)
          )
        );
    }

    for (let i = 0; i < summary.days.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = summary.days.slice(i, i + UPSERT_CHUNK_SIZE);
      await tx
        .insert(schema.streakDayLogs)
        .values(chunk.map((day) => ({
          userId,
          dateKey: day.date,
          status: day.status,
          foodLogged: day.foodLogged,
          waterMet: day.waterMet,
          stepsMet: day.stepsMet,
          mealCount: day.mealCount,
          waterGlasses: day.waterGlasses,
          waterGoal: day.waterGoal,
          steps: day.steps,
          stepGoal: day.stepGoal,
          updatedAt: now,
        })))
        .onConflictDoUpdate({
          target: [schema.streakDayLogs.userId, schema.streakDayLogs.dateKey],
          set: {
            status: sql`excluded.status`,
            foodLogged: sql`excluded.food_logged`,
            waterMet: sql`excluded.water_met`,
            stepsMet: sql`excluded.steps_met`,
            mealCount: sql`excluded.meal_count`,
            waterGlasses: sql`excluded.water_glasses`,
            waterGoal: sql`excluded.water_goal`,
            steps: sql`excluded.steps`,
            stepGoal: sql`excluded.step_goal`,
            updatedAt: now,
          },
          setWhere: sql`(streak_day_logs.status, streak_day_logs.meal_count,
            streak_day_logs.water_glasses, streak_day_logs.water_goal,
            streak_day_logs.steps, streak_day_logs.step_goal)
            IS DISTINCT FROM (excluded.status, excluded.meal_count,
            excluded.water_glasses, excluded.water_goal, excluded.steps, excluded.step_goal)`,
        });
    }

    // 3. Remove milestones no longer met after history edits/deletions
    await tx
      .delete(schema.streakMilestones)
      .where(
        and(
          eq(schema.streakMilestones.userId, userId),
          gt(schema.streakMilestones.milestoneDays, summary.longestStreak)
        )
      );

    // 4. Insert newly unlocked milestones idempotently (preserving existing unlocked_at & acknowledged_at)
    for (const milestone of summary.milestones) {
      if (!milestone.unlocked) continue;
      await tx
        .insert(schema.streakMilestones)
        .values({
          userId,
          milestoneDays: milestone.days,
          milestoneKey: milestone.key,
          unlockedAt: now,
          acknowledgedAt: null,
        })
        .onConflictDoNothing();
    }
  });

  // Reload milestone rows so newly inserted milestones carry exact persisted timestamps
  const finalMilestones = await db
    .select()
    .from(schema.streakMilestones)
    .where(eq(schema.streakMilestones.userId, userId));
  const finalByDays = new Map(
    finalMilestones.map((m) => [Number(m.milestoneDays), m])
  );

  const hydratedMilestones = summary.milestones.map((m) => {
    const row = finalByDays.get(m.days);
    if (!m.unlocked || !row) {
      return {
        ...m,
        unlockedAt: null,
        acknowledgedAt: null,
      };
    }
    return {
      ...m,
      unlockedAt: toIsoOrNull(row.unlockedAt),
      acknowledgedAt: toIsoOrNull(row.acknowledgedAt),
    };
  });

  return {
    ...summary,
    milestones: hydratedMilestones,
    pendingCelebrations: hydratedMilestones.filter(
      (m) => m.unlocked && !m.acknowledgedAt
    ),
    timezone: safeTz,
    reconciledAt: nowIso,
  };
}

export async function getStreakMonthCalendar(
  userId: string,
  month: string,
  today: string,
  timezone?: string | null
): Promise<{
  month: string;
  summary: StreakSummaryWithMeta;
  monthDays: StreakDayRecord[];
}> {
  const [summary, meals, activities] = await Promise.all([
    reconcileUserStreak(userId, today, timezone),
    mealRepository.listByUser(userId),
    activityRepository.listByUser(userId),
  ]);

  const monthPrefix = `${month}-`;
  const allMerged = mergeStreakDayInputs(buildStreakDayInputs(meals, activities));
  const mergedByDate = new Map(allMerged.map((d) => [d.date, d]));

  const [yStr, mStr] = month.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

  const monthDays: StreakDayRecord[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${monthPrefix}${String(d).padStart(2, "0")}`;
    const raw = mergedByDate.get(dateKey);
    const computedStatus = summary.dayStatuses[dateKey];
    const resolvedStatus =
      computedStatus ??
      (dateKey > today
        ? "pending"
        : summary.earliestActiveDate && dateKey >= summary.earliestActiveDate
          ? "missed"
          : "missed");

    monthDays.push(
      raw
        ? {
            ...raw,
            status: resolvedStatus,
          }
        : {
            date: dateKey,
            status: resolvedStatus,
            foodLogged: false,
            waterMet: false,
            stepsMet: false,
            mealCount: 0,
            waterGlasses: 0,
            waterGoal: 8,
            steps: 0,
            stepGoal: 6000,
          }
    );
  }

  return { month, summary, monthDays };
}

export async function acknowledgeUserMilestone(
  userId: string,
  milestoneDays: number
): Promise<{ ok: boolean; milestoneDays: number; acknowledgedAt: string | null }> {
  if (!ALLOWED_MILESTONE_DAYS.has(milestoneDays)) {
    return { ok: false, milestoneDays, acknowledgedAt: null };
  }
  const db = await ensureDbReady();
  const [existing] = await db
    .select()
    .from(schema.streakMilestones)
    .where(
      and(
        eq(schema.streakMilestones.userId, userId),
        eq(schema.streakMilestones.milestoneDays, milestoneDays)
      )
    )
    .limit(1);

  if (!existing) {
    return { ok: false, milestoneDays, acknowledgedAt: null };
  }

  if (existing.acknowledgedAt) {
    return {
      ok: true,
      milestoneDays,
      acknowledgedAt: toIsoOrNull(existing.acknowledgedAt),
    };
  }

  const now = new Date();
  await db
    .update(schema.streakMilestones)
    .set({ acknowledgedAt: now })
    .where(
      and(
        eq(schema.streakMilestones.userId, userId),
        eq(schema.streakMilestones.milestoneDays, milestoneDays)
      )
    );

  return {
    ok: true,
    milestoneDays,
    acknowledgedAt: now.toISOString(),
  };
}
