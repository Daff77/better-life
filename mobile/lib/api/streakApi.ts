import {
  computeStreakSummary,
  formatLocalDateKey,
  isValidDateKey,
  mergeStreakDayInputs,
  type PersistedStreakMilestone,
  type StreakDayInput,
  type StreakDayRecord,
  type StreakSummary,
} from "@better-life/shared";
import { accountRevision, accountStorageKey, accountStorageKeyFor } from "@/lib/accountScope";
import { API_BASE_URL } from "@/lib/api/config";
import { fetchApiWithTimeout } from "@/lib/api/transport";
import { notifyUnauthorizedSession } from "@/lib/authToken";
import { getStorageItem, setStorageItem } from "@/lib/journalStorage";
import { journalRepository } from "@/lib/journalRepository";
import { getPendingJournalSyncDateKeys } from "@/lib/journalSync";
import { sessionStorage } from "@/lib/sessionStorage";
import { activityApi } from "./activityApi";

export const STREAK_SNAPSHOT_BASE_KEY = "betterlife_streak_snapshot_v1";
export const STREAK_ACK_BASE_KEY = "betterlife_streak_ack_v1";

export interface StreakSummarySnapshot extends StreakSummary {
  timezone?: string | null;
  reconciledAt?: string;
  source: "server" | "merged" | "local";
}

export interface StreakMonthCalendarResponse {
  month: string;
  summary: StreakSummarySnapshot;
  monthDays: StreakDayRecord[];
}

export function getDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof tz === "string" && tz.trim().length > 0 && tz.length <= 64) {
      return tz.trim();
    }
  } catch {
    // Fallback below
  }
  return "UTC";
}

function getScopedKey(base: string, account?: string): string {
  if (account && account.trim() && account !== "guest") {
    return accountStorageKeyFor(account.trim().toLowerCase(), base);
  }
  return accountStorageKey(base);
}

async function readCachedSnapshot(account?: string): Promise<StreakSummarySnapshot | null> {
  try {
    const raw = await getStorageItem(getScopedKey(STREAK_SNAPSHOT_BASE_KEY, account));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !isValidDateKey(parsed.today)) return null;
    return parsed as StreakSummarySnapshot;
  } catch {
    return null;
  }
}

async function writeCachedSnapshot(
  snapshot: StreakSummarySnapshot,
  account?: string
): Promise<void> {
  try {
    await setStorageItem(
      getScopedKey(STREAK_SNAPSHOT_BASE_KEY, account),
      JSON.stringify(snapshot)
    );
  } catch {
    // Non-fatal cache write failure
  }
}

async function readLocalAckMap(account?: string): Promise<Record<string, string>> {
  try {
    const raw = await getStorageItem(getScopedKey(STREAK_ACK_BASE_KEY, account));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && v) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

async function writeLocalAckMap(
  ackMap: Record<string, string>,
  account?: string
): Promise<void> {
  try {
    await setStorageItem(
      getScopedKey(STREAK_ACK_BASE_KEY, account),
      JSON.stringify(ackMap)
    );
  } catch {
    // Non-fatal cache write failure
  }
}

function applyLocalAcks(
  summary: StreakSummary,
  localAcks: Record<string, string>
): StreakSummary {
  const milestones = summary.milestones.map((m) => {
    if (!m.unlocked) return m;
    const localAck = localAcks[String(m.days)] ?? null;
    const acknowledgedAt = m.acknowledgedAt ?? localAck;
    return {
      ...m,
      acknowledgedAt,
    };
  });
  return {
    ...summary,
    milestones,
    pendingCelebrations: milestones.filter((m) => m.unlocked && !m.acknowledgedAt),
  };
}

function buildPersistedMilestones(
  cached: StreakSummarySnapshot | null,
  localAcks: Record<string, string>
): PersistedStreakMilestone[] {
  const byDays = new Map<number, PersistedStreakMilestone>();
  for (const m of cached?.milestones ?? []) {
    byDays.set(m.days, {
      milestoneDays: m.days,
      unlockedAt: m.unlockedAt,
      acknowledgedAt: m.acknowledgedAt,
    });
  }
  for (const [daysKey, ackAt] of Object.entries(localAcks)) {
    const days = Number(daysKey);
    if (!Number.isFinite(days)) continue;
    const prev = byDays.get(days);
    byDays.set(days, {
      milestoneDays: days,
      unlockedAt: prev?.unlockedAt ?? ackAt,
      acknowledgedAt: prev?.acknowledgedAt ?? ackAt,
    });
  }
  return Array.from(byDays.values());
}

async function gatherLocalStreakDays(
  account: string,
  baseServerDays: StreakDayRecord[],
  pendingJournalDates: Set<string>,
  pendingActivityDates: Set<string>,
  authoritative = false
): Promise<StreakDayInput[]> {
  const [journals, localActivities] = await Promise.all([
    journalRepository.getAllJournals().catch(() => ({})),
    activityApi.listLocalActivityDays(account).catch(() => []),
  ]);

  const byDate = new Map<string, StreakDayInput>();

  // Seed with known authoritative server days (excluding none; we selectively replace pending fields)
  for (const serverDay of baseServerDays) {
    if (!isValidDateKey(serverDay.date)) continue;
    byDate.set(serverDay.date, {
      date: serverDay.date,
      mealCount: serverDay.mealCount,
      waterGlasses: serverDay.waterGlasses,
      waterGoal: serverDay.waterGoal,
      steps: serverDay.steps,
      stepGoal: serverDay.stepGoal,
    });
  }

  // Merge local journal counts.
  // For dates with pending offline mutations (including deletions!), local meal count wins strictly.
  const localMealCounts = new Map<string, number>();
  for (const [dateKey, journal] of Object.entries(journals)) {
    if (!isValidDateKey(dateKey)) continue;
    localMealCounts.set(dateKey, Array.isArray(journal?.entries) ? journal.entries.length : 0);
  }
  for (const dateKey of pendingJournalDates) {
    if (!isValidDateKey(dateKey)) continue;
    const localCount = localMealCounts.get(dateKey) ?? 0;
    const prev = byDate.get(dateKey);
    if (prev) {
      prev.mealCount = localCount;
    } else {
      byDate.set(dateKey, {
        date: dateKey,
        mealCount: localCount,
        waterGlasses: 0,
        waterGoal: 8,
        steps: 0,
        stepGoal: 6000,
      });
    }
  }
  for (const [dateKey, count] of localMealCounts.entries()) {
    if (authoritative) continue;
    if (pendingJournalDates.has(dateKey)) continue;
    const prev = byDate.get(dateKey);
    if (!prev) {
      byDate.set(dateKey, {
        date: dateKey,
        mealCount: count,
        waterGlasses: 0,
        waterGoal: 8,
        steps: 0,
        stepGoal: 6000,
      });
    } else if (baseServerDays.length === 0) {
      prev.mealCount = count;
    } else {
      prev.mealCount = Math.max(prev.mealCount ?? 0, count);
    }
  }

  // Merge local activity records (steps & water).
  const localActivityByDate = new Map(localActivities.map((a) => [a.date, a]));
  for (const act of localActivities) {
    if (!isValidDateKey(act.date)) continue;
    const isPending = pendingActivityDates.has(act.date);
    if (authoritative && !isPending) continue;
    const prev = byDate.get(act.date);
    if (!prev) {
      byDate.set(act.date, {
        date: act.date,
        mealCount: 0,
        waterGlasses: act.waterGlasses,
        waterGoal: act.waterGoal,
        steps: act.steps,
        stepGoal: act.stepGoal,
      });
    } else if (isPending || baseServerDays.length === 0) {
      prev.waterGlasses = act.waterGlasses;
      prev.waterGoal = act.waterGoal;
      prev.steps = act.steps;
      prev.stepGoal = act.stepGoal;
    } else {
      prev.waterGlasses = Math.max(prev.waterGlasses ?? 0, act.waterGlasses);
      prev.waterGoal = act.waterGoal > 0 ? act.waterGoal : prev.waterGoal;
      prev.steps = Math.max(prev.steps ?? 0, act.steps);
      prev.stepGoal = act.stepGoal > 0 ? act.stepGoal : prev.stepGoal;
    }
  }

  // Also ensure any pending activity date missing locally stays clean
  for (const dateKey of pendingActivityDates) {
    if (!isValidDateKey(dateKey) || localActivityByDate.has(dateKey)) continue;
    if (!byDate.has(dateKey)) {
      byDate.set(dateKey, { date: dateKey, mealCount: 0, waterGlasses: 0, waterGoal: 8, steps: 0, stepGoal: 6000 });
    }
  }

  return Array.from(byDate.values());
}

async function safeGetPendingDates(account: string): Promise<{
  journalDates: Set<string>;
  activityDates: Set<string>;
}> {
  const [jDates, aDates] = await Promise.all([
    Promise.resolve(getPendingJournalSyncDateKeys()).catch(() => [] as string[]),
    activityApi.getPendingDates(account).catch(() => [] as string[]),
  ]);
  return {
    journalDates: new Set(jDates),
    activityDates: new Set(aDates),
  };
}

export const streakApi = {
  async computeLocalStreakSummary(
    account: string,
    today: string = formatLocalDateKey(new Date())
  ): Promise<StreakSummarySnapshot> {
    const [cached, localAcks, pending] = await Promise.all([
      readCachedSnapshot(account),
      readLocalAckMap(account),
      safeGetPendingDates(account),
    ]);

    const dayInputs = await gatherLocalStreakDays(
      account,
      cached?.days ?? [],
      pending.journalDates,
      pending.activityDates
    );

    const summary = computeStreakSummary({
      today,
      days: dayInputs,
      persistedMilestones: buildPersistedMilestones(cached, localAcks),
    });

    return {
      ...applyLocalAcks(summary, localAcks),
      timezone: getDeviceTimezone(),
      reconciledAt: cached?.reconciledAt,
      source: "local",
    };
  },

  async getStreakSummary(
    account: string,
    today: string = formatLocalDateKey(new Date())
  ): Promise<StreakSummarySnapshot> {
    const rev = accountRevision();
    const session = await sessionStorage.getSession();
    const token = session?.token;
    const tz = getDeviceTimezone();

    if (token && rev === accountRevision()) {
      try {
        const query = new URLSearchParams({ today, tz });
        const res = await fetchApiWithTimeout(
          `${API_BASE_URL}/streak?${query.toString()}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
          12_000
        );

        if (res.status === 401 && rev === accountRevision()) {
          await notifyUnauthorizedSession(rev);
        } else if (res.ok && rev === accountRevision()) {
          const remote = (await res.json()) as StreakSummary & {
            timezone?: string | null;
            reconciledAt?: string;
          };
          const [localAcks, pending] = await Promise.all([
            readLocalAckMap(account),
            safeGetPendingDates(account),
          ]);
          if (rev !== accountRevision()) {
            return await this.computeLocalStreakSummary(account, today);
          }

          // Reconcile any locally acknowledged milestone that server hasn't received yet
          for (const m of remote.milestones ?? []) {
            if (m.unlocked && !m.acknowledgedAt && localAcks[String(m.days)]) {
              void this.acknowledgeMilestoneOnServerOnly(m.days, rev);
            }
          }

          const hasPendingOfflineWrites =
            pending.journalDates.size > 0 || pending.activityDates.size > 0;

          if (!hasPendingOfflineWrites) {
            const snapshot: StreakSummarySnapshot = {
              ...applyLocalAcks(remote, localAcks),
              timezone: remote.timezone ?? tz,
              reconciledAt: remote.reconciledAt ?? new Date().toISOString(),
              source: "server",
            };
            await writeCachedSnapshot(snapshot, account);
            return snapshot;
          }

          // Overlay pending offline edits on top of server days for immediate honest feedback
          const mergedDays = await gatherLocalStreakDays(
            account,
            remote.days ?? [],
            pending.journalDates,
            pending.activityDates,
            true
          );
          const merged = computeStreakSummary({
            today,
            days: mergedDays,
            persistedMilestones: buildPersistedMilestones(
              { ...remote, source: "server" },
              localAcks
            ),
          });
          const snapshot: StreakSummarySnapshot = {
            ...applyLocalAcks(merged, localAcks),
            timezone: remote.timezone ?? tz,
            reconciledAt: remote.reconciledAt ?? new Date().toISOString(),
            source: "merged",
          };
          if (rev === accountRevision()) await writeCachedSnapshot(snapshot, account);
          return snapshot;
        }
      } catch {
        // Offline or transient error falls back to deterministic local computation
      }
    }

    return await this.computeLocalStreakSummary(account, today);
  },

  async getMonthCalendar(
    account: string,
    month: string,
    today: string = formatLocalDateKey(new Date())
  ): Promise<StreakMonthCalendarResponse> {
    const rev = accountRevision();
    const session = await sessionStorage.getSession();
    const token = session?.token;
    const tz = getDeviceTimezone();

    if (token && rev === accountRevision()) {
      try {
        const query = new URLSearchParams({ month, today, tz });
        const res = await fetchApiWithTimeout(
          `${API_BASE_URL}/streak/calendar?${query.toString()}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
          12_000
        );
        if (res.status === 401 && rev === accountRevision()) {
          await notifyUnauthorizedSession(rev);
        } else if (res.ok && rev === accountRevision()) {
          const remote = (await res.json()) as {
            month: string;
            summary: StreakSummary & { timezone?: string | null; reconciledAt?: string };
            monthDays: StreakDayRecord[];
          };
          const [localAcks, pending] = await Promise.all([
            readLocalAckMap(account),
            safeGetPendingDates(account),
          ]);
          const hasPending = pending.journalDates.size > 0 || pending.activityDates.size > 0;
          if (!hasPending && rev === accountRevision()) {
            const snapshot: StreakSummarySnapshot = {
              ...applyLocalAcks(remote.summary, localAcks),
              timezone: remote.summary.timezone ?? tz,
              reconciledAt: remote.summary.reconciledAt ?? new Date().toISOString(),
              source: "server",
            };
            await writeCachedSnapshot(snapshot, account);
            return {
              month: remote.month,
              summary: snapshot,
              monthDays: remote.monthDays,
            };
          }
        }
      } catch {
        // Fall through to offline month assembly
      }
    }

    const summary = await this.computeLocalStreakSummary(account, today);
    const [yStr, mStr] = month.split("-");
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
    const monthStart = `${month}-01`;
    const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

    const [journals, activities] = await Promise.all([
      journalRepository.getJournalsInRange(monthStart, monthEnd).catch(() => ({})),
      activityApi.listLocalActivityDays(account).catch(() => []),
    ]);

    const dayInputs: StreakDayInput[] = [];
    for (const d of summary.days) {
      if (d.date.startsWith(`${month}-`)) dayInputs.push(d);
    }
    for (const [date, journal] of Object.entries(journals)) {
      if (date.startsWith(`${month}-`)) {
        dayInputs.push({
          date,
          mealCount: Array.isArray(journal?.entries) ? journal.entries.length : 0,
        });
      }
    }
    for (const act of activities) {
      if (act.date.startsWith(`${month}-`)) {
        dayInputs.push(act);
      }
    }

    const mergedByDate = new Map(mergeStreakDayInputs(dayInputs).map((d) => [d.date, d]));
    const monthDays: StreakDayRecord[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${month}-${String(d).padStart(2, "0")}`;
      const raw = mergedByDate.get(dateKey);
      const status =
        summary.dayStatuses[dateKey] ?? (dateKey > today ? "pending" : "missed");
      monthDays.push(
        raw
          ? { ...raw, status }
          : {
              date: dateKey,
              status,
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
  },

  async acknowledgeMilestoneOnServerOnly(
    milestoneDays: number,
    expectedRev: number
  ): Promise<void> {
    try {
      const session = await sessionStorage.getSession();
      if (!session?.token || expectedRev !== accountRevision()) return;
      await fetchApiWithTimeout(
        `${API_BASE_URL}/streak/milestones/${encodeURIComponent(String(milestoneDays))}/ack`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${session.token}` },
        },
        8_000
      );
    } catch {
      // Offline; local ack already prevents double celebration on this device
    }
  },

  async acknowledgeMilestones(account: string, days: number[]): Promise<void> {
    const rev = accountRevision();
    const nowIso = new Date().toISOString();
    const ackMap = await readLocalAckMap(account);
    if (rev !== accountRevision()) return;
    for (const day of days) ackMap[String(day)] ??= nowIso;
    await writeLocalAckMap(ackMap, account);
    const cached = await readCachedSnapshot(account);
    if (cached && rev === accountRevision()) {
      await writeCachedSnapshot(
        { ...applyLocalAcks(cached, ackMap), source: cached.source },
        account
      );
    }
    await Promise.all(days.map((day) => this.acknowledgeMilestoneOnServerOnly(day, rev)));
  },

  async readCachedSnapshot(account: string): Promise<StreakSummarySnapshot | null> {
    return await readCachedSnapshot(account);
  },
};
