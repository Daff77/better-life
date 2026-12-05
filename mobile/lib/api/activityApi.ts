import { fetchApi } from "@/lib/api/transport";
import { ActivityStatsSchema } from "@/lib/schemas";
import { getStorageItem, setStorageItem } from "@/lib/journalStorage";
import {
  activityDateKey,
  DailyActivity,
  emptyActivity,
  updateStepSource,
} from "@/lib/activityDomain";

function storageKey(account: string, date: string) {
  return `betterlife_activity_v2_${Array.from(account.trim().toLowerCase())
    .map((c) => c.codePointAt(0)!.toString(16))
    .join("-")}_${date}`;
}

function pendingSyncStorageKey(account: string) {
  return `betterlife_activity_pending_sync_v1_${Array.from(account.trim().toLowerCase())
    .map((c) => c.codePointAt(0)!.toString(16))
    .join("-")}`;
}

async function read(key: string): Promise<string | null> {
  const { Platform } = require("react-native");
  if (Platform.OS === "web") {
    const ls =
      typeof localStorage !== "undefined"
        ? localStorage
        : (globalThis as any)?.window?.localStorage;
    return ls ? ls.getItem(key) : null;
  }
  return getStorageItem(key);
}

async function write(key: string, value: string): Promise<void> {
  const { Platform } = require("react-native");
  if (Platform.OS === "web") {
    const ls =
      typeof localStorage !== "undefined"
        ? localStorage
        : (globalThis as any)?.window?.localStorage;
    if (!ls) throw new Error("Penyimpanan tidak tersedia.");
    ls.setItem(key, value);
  } else {
    await setStorageItem(key, value);
  }
}

async function readPendingSyncDates(account: string): Promise<string[]> {
  try {
    const raw = await read(pendingSyncStorageKey(account));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((d): d is string => typeof d === "string" && d.length > 0)
      : [];
  } catch {
    return [];
  }
}

async function writePendingSyncDates(account: string, dates: string[]): Promise<void> {
  try {
    const unique = Array.from(new Set(dates));
    await write(pendingSyncStorageKey(account), JSON.stringify(unique));
  } catch {
    // Non-fatal pending marker error
  }
}

async function markDatePendingSync(account: string, date: string): Promise<void> {
  const existing = await readPendingSyncDates(account);
  if (!existing.includes(date)) {
    await writePendingSyncDates(account, [...existing, date]);
  }
}

async function clearDatePendingSync(account: string, date: string): Promise<void> {
  const existing = await readPendingSyncDates(account);
  if (existing.includes(date)) {
    await writePendingSyncDates(
      account,
      existing.filter((d) => d !== date)
    );
  }
}

async function load(account: string, date: string): Promise<DailyActivity> {
  const raw = await read(storageKey(account, date));
  if (!raw) {
    try {
      const { sessionStorage } = require("@/lib/sessionStorage");
      const { API_BASE_URL } = require("@/lib/api/config");
      const { notifyUnauthorizedSession } = require("@/lib/authToken");
      const session = await sessionStorage.getSession();
      if (
        session?.token &&
        session.user?.email?.trim().toLowerCase() === account.trim().toLowerCase() &&
        typeof fetch === "function"
      ) {
        const res = await fetchApi(`${API_BASE_URL}/activity?date=${encodeURIComponent(date)}`, {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (res.status === 401) {
          await notifyUnauthorizedSession("Sesi berakhir. Silakan masuk kembali.");
        } else if (res.ok) {
          const remote = await res.json();
          if (remote && (remote.steps > 0 || remote.waterGlasses > 0)) {
            const hydrated: DailyActivity = {
              stats: ActivityStatsSchema.parse({
                steps: remote.steps ?? 0,
                stepGoal: remote.stepGoal ?? 6000,
                waterGlasses: remote.waterGlasses ?? 0,
                waterGoal: remote.waterGoal ?? 8,
              }),
              sensorSteps: remote.sensorSteps ?? 0,
              manualSteps: remote.manualSteps ?? 0,
            };
            await write(storageKey(account, date), JSON.stringify(hydrated));
            return hydrated;
          }
        }
      }
    } catch {
      // Offline or unmocked environment returns empty activity safely
    }
    return { stats: emptyActivity(), sensorSteps: 0, manualSteps: 0 };
  }
  const day = JSON.parse(raw) as DailyActivity;
  day.stats = ActivityStatsSchema.parse(day.stats);
  if (![day.sensorSteps, day.manualSteps].every((n) => Number.isSafeInteger(n) && n >= 0))
    throw new Error("Data langkah tersimpan tidak valid.");
  return day;
}

const activityWriteSeq = new Map<string, number>();

function nextActivityWriteSeq(account: string, date: string): number {
  const k = `${account.trim().toLowerCase()}::${date}`;
  const next = (activityWriteSeq.get(k) ?? 0) + 1;
  activityWriteSeq.set(k, next);
  return next;
}

function currentActivityWriteSeq(account: string, date: string): number {
  return activityWriteSeq.get(`${account.trim().toLowerCase()}::${date}`) ?? 0;
}

async function syncActivityToServer(
  account: string,
  date: string,
  day: DailyActivity,
  expectedSeq: number
): Promise<void> {
  let hasSession = false;
  try {
    const { sessionStorage } = require("@/lib/sessionStorage");
    const { API_BASE_URL } = require("@/lib/api/config");
    const { notifyUnauthorizedSession } = require("@/lib/authToken");
    const { accountRevision } = require("@/lib/accountScope");
    const expectedRev = accountRevision();
    const session = await sessionStorage.getSession();
    if (!session?.token || expectedRev !== accountRevision()) return;
    if (session.user?.email?.trim().toLowerCase() !== account.trim().toLowerCase()) return;
    if (typeof fetch !== "function") return;
    hasSession = true;

    const res = await fetchApi(`${API_BASE_URL}/activity`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${session.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        date,
        steps: day.stats.steps,
        stepGoal: day.stats.stepGoal,
        sensorSteps: day.sensorSteps,
        manualSteps: day.manualSteps,
        waterGlasses: day.stats.waterGlasses,
        waterGoal: day.stats.waterGoal,
      }),
    });
    if (res.status === 401 && expectedRev === accountRevision()) {
      await markDatePendingSync(account, date);
      await notifyUnauthorizedSession(expectedRev);
      return;
    }
    if (res.ok) {
      if (expectedSeq === currentActivityWriteSeq(account, date)) {
        await clearDatePendingSync(account, date);
      }
    } else if (res.status >= 500 || res.status === 429) {
      await markDatePendingSync(account, date);
    } else if (expectedSeq === currentActivityWriteSeq(account, date)) {
      // Permanent 4xx payload rejection shouldn't stay stuck
      await clearDatePendingSync(account, date);
    }
  } catch {
    // Offline safe: preserve dirty date so background sync retries silently
    if (hasSession) {
      await markDatePendingSync(account, date);
    }
  }
}

// Serialize sensor and manual writes so a late read cannot overwrite newer steps or water.
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.catch(() => undefined);
  return result;
}

function update(
  account: string,
  date: string,
  change: (day: DailyActivity) => DailyActivity
) {
  return serialized(async () => {
    const day = change(await load(account, date));
    await write(storageKey(account, date), JSON.stringify(day));
    const seq = nextActivityWriteSeq(account, date);
    await markDatePendingSync(account, date);
    void syncActivityToServer(account, date, day, seq);
    return day.stats;
  });
}

export const activityApi = {
  getActivityStats: (account: string, date = activityDateKey()) =>
    serialized(async () => (await load(account, date)).stats),
  getSensorSteps: (account: string, date: string) =>
    serialized(async () => (await load(account, date)).sensorSteps),
  setSensorSteps: (account: string, date: string, total: number) =>
    update(account, date, (day) =>
      updateStepSource(day, "sensor", Math.max(day.sensorSteps, total))
    ),
  setManualSteps: (account: string, date: string, total: number) =>
    update(account, date, (day) => updateStepSource(day, "manual", total)),
  addWater: (account: string, date: string, glasses = 1) =>
    update(account, date, (day) => ({
      ...day,
      stats: {
        ...day.stats,
        waterGlasses: Math.max(0, Math.min(16, day.stats.waterGlasses + glasses)),
      },
    })),
  getTrackingEnabled: (account: string) =>
    read(storageKey(account, "tracking")).then((value) => value === "true"),
  setTrackingEnabled: (account: string, enabled: boolean) =>
    write(storageKey(account, "tracking"), String(enabled)),
  flushPendingSync: (accountOverride?: string) =>
    serialized(async () => {
      try {
        const { sessionStorage } = require("@/lib/sessionStorage");
        const session = await sessionStorage.getSession();
        const account = (accountOverride ?? session?.user?.email ?? "").trim().toLowerCase();
        if (!account || !session?.token) return;
        const pendingDates = await readPendingSyncDates(account);
        for (const date of pendingDates) {
          const raw = await read(storageKey(account, date));
          if (!raw) {
            await clearDatePendingSync(account, date);
            continue;
          }
          const day = JSON.parse(raw) as DailyActivity;
          day.stats = ActivityStatsSchema.parse(day.stats);
          await syncActivityToServer(account, date, day, currentActivityWriteSeq(account, date));
        }
      } catch {
        // Silent background flush
      }
    }),
};
