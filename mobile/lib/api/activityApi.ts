import { accountRevision } from "@/lib/accountScope";
import { fetchApiWithTimeout } from "@/lib/api/transport";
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

async function activitySession(account?: string) {
  const revision = accountRevision();
  const { sessionStorage } = require("@/lib/sessionStorage") as typeof import("@/lib/sessionStorage");
  const session = await sessionStorage.getSession();
  const id = session?.user?.id || session?.user?.email;
  if (!session?.token || !id || (account !== undefined && account !== id) ||
      revision !== accountRevision()) return null;
  return { account: id, legacyEmail: session.user.email.trim().toLowerCase(), token: session.token, revision };
}

async function readWithLegacyAccount(account: string, date: string, legacyEmail?: string) {
  const value = await read(storageKey(account, date));
  if (value !== null || !legacyEmail || account === legacyEmail) return value;
  const legacy = await read(storageKey(legacyEmail, date));
  if (legacy !== null) await write(storageKey(account, date), legacy);
  return legacy;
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
  const session = await activitySession(account);
  const raw = await readWithLegacyAccount(account, date, session?.legacyEmail);
  if (!raw) {
    try {
      const { API_BASE_URL } = require("@/lib/api/config");
      const { notifyUnauthorizedSession } = require("@/lib/authToken");
      if (session && session.revision === accountRevision() && typeof fetch === "function") {
        const res = await fetchApiWithTimeout(`${API_BASE_URL}/activity?date=${encodeURIComponent(date)}`, {
          headers: { Authorization: `Bearer ${session.token}` },
        }, 12_000);
        if (res.status === 401 && session.revision === accountRevision()) {
          await notifyUnauthorizedSession(session.revision);
        } else if (res.ok) {
          const remote = await res.json();
          if (remote && (remote.steps > 0 || remote.waterGlasses > 0)) {
            const hydrated: DailyActivity = {
              stats: ActivityStatsSchema.parse({
                steps: remote.steps ?? 0,
                stepGoal: remote.stepGoal ?? 6000,
                exerciseCalories: remote.exerciseCalories ?? Math.round((remote.steps ?? 0) * 0.04),
                exerciseDurationMinutes: remote.exerciseDurationMinutes ?? Math.round((remote.steps ?? 0) / 100),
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
  try {
    const { API_BASE_URL } = require("@/lib/api/config");
    const { notifyUnauthorizedSession } = require("@/lib/authToken");
    const session = await activitySession(account);
    if (!session || session.revision !== accountRevision() || typeof fetch !== "function" ||
        expectedSeq !== currentActivityWriteSeq(account, date)) return;
    const expectedRev = session.revision;

    const res = await fetchApiWithTimeout(`${API_BASE_URL}/activity`, {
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
    }, 12_000);
    if (res.status === 401 && expectedRev === accountRevision()) {
      await notifyUnauthorizedSession(expectedRev);
      return;
    }
    if (res.ok) {
      await serialized(async () => {
        if (expectedSeq === currentActivityWriteSeq(account, date)) {
          await clearDatePendingSync(account, date);
        }
      });
    }
  } catch {
    // The pending marker remains in storage until the server acknowledges it.
  }
}

// Serialize sensor and manual writes so a late read cannot overwrite newer steps or water.
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.catch(() => undefined);
  return result;
}

let uploadQueue: Promise<unknown> = Promise.resolve();

function serializeUploads<T>(operation: () => Promise<T>): Promise<T> {
  const result = uploadQueue.then(operation);
  uploadQueue = result.catch(() => undefined);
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
    void serializeUploads(() => syncActivityToServer(account, date, day, seq));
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
    serialized(async () => {
      const session = await activitySession(account);
      return (await readWithLegacyAccount(account, "tracking", session?.legacyEmail)) === "true";
    }),
  setTrackingEnabled: (account: string, enabled: boolean) =>
    write(storageKey(account, "tracking"), String(enabled)),
  flushPendingSync: (accountOverride?: string) =>
    serializeUploads(async () => {
      try {
        const session = await activitySession(accountOverride);
        if (!session) return;
        const { account, legacyEmail } = session;
        const pendingDates = await serialized(async () => {
          const dates = await readPendingSyncDates(account);
          if (legacyEmail && legacyEmail !== account) {
            for (const date of await readPendingSyncDates(legacyEmail)) {
              if (!dates.includes(date) && await readWithLegacyAccount(account, date, legacyEmail)) {
                dates.push(date);
              }
            }
            await write(pendingSyncStorageKey(account), JSON.stringify(dates));
            await write(pendingSyncStorageKey(legacyEmail), "[]");
          }
          return dates;
        });
        for (const date of pendingDates) {
          if (session.revision !== accountRevision()) return;
          const snapshot = await serialized(async () => {
            const raw = await read(storageKey(account, date));
            if (!raw) {
              await clearDatePendingSync(account, date);
              return null;
            }
            const day = JSON.parse(raw) as DailyActivity;
            day.stats = ActivityStatsSchema.parse(day.stats);
            return { day, seq: currentActivityWriteSeq(account, date) };
          });
          if (snapshot) await syncActivityToServer(account, date, snapshot.day, snapshot.seq);
        }
      } catch {
        // Pending activity remains scoped to the originating account.
      }
    }),
};
