import { accountRevision } from "@/lib/accountScope";
import { fetchApiWithTimeout } from "@/lib/api/transport";
import { ActivityStatsSchema } from "@/lib/schemas";
import { deleteStorageItem, getStorageItem, setStorageItem } from "@/lib/journalStorage";
import { shiftCalendarDateKey } from "@better-life/shared";
import {
  activityDateKey,
  DailyActivity,
  emptyActivity,
  MAX_WATER_GLASSES,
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

function pendingPatchStorageKey(account: string) {
  return `betterlife_activity_pending_patch_v1_${Array.from(account.trim().toLowerCase())
    .map((c) => c.codePointAt(0)!.toString(16))
    .join("-")}`;
}

function activityDatesIndexKey(account: string) {
  return `betterlife_activity_dates_v1_${Array.from(account.trim().toLowerCase())
    .map((c) => c.codePointAt(0)!.toString(16))
    .join("-")}`;
}

const DATE_KEY_SUFFIX_RE = /(\d{4}-\d{2}-\d{2})$/;
const knownActivityDatesByAccount = new Map<string, Set<string>>();

async function recordActivityDateInIndex(account: string, date: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const clean = account.trim().toLowerCase();
  if (!clean) return;
  let set = knownActivityDatesByAccount.get(clean);
  if (!set) {
    set = new Set<string>();
    try {
      const raw = await read(activityDatesIndexKey(clean));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const d of parsed) {
            if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
              set.add(d);
            }
          }
        }
      }
    } catch {
      // Non-fatal index read error
    }
    knownActivityDatesByAccount.set(clean, set);
  }
  if (set.has(date)) return;
  set.add(date);
  try {
    await write(activityDatesIndexKey(clean), JSON.stringify(Array.from(set).sort()));
  } catch {
    // Non-fatal index write error
  }
}

async function readActivityDatesIndex(account: string): Promise<string[]> {
  const clean = account.trim().toLowerCase();
  if (!clean) return [];
  const dates = new Set<string>(knownActivityDatesByAccount.get(clean) ?? []);
  try {
    const raw = await read(activityDatesIndexKey(clean));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const d of parsed) {
          if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
            dates.add(d);
          }
        }
      }
    }
  } catch {
    // Non-fatal index read error
  }
  const encoded = Array.from(clean)
    .map((c) => c.codePointAt(0)!.toString(16))
    .join("-");
  const prefix = `betterlife_activity_v2_${encoded}_`;
  for (const k of recordedActivityKeys) {
    if (k.startsWith(prefix)) {
      const match = DATE_KEY_SUFFIX_RE.exec(k.slice(prefix.length));
      if (match) dates.add(match[1]);
    }
  }
  const ls =
    typeof localStorage !== "undefined"
      ? localStorage
      : (globalThis as any)?.window?.localStorage;
  if (ls && typeof ls.length === "number" && typeof ls.key === "function") {
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (typeof k === "string" && k.startsWith(prefix)) {
        const match = DATE_KEY_SUFFIX_RE.exec(k.slice(prefix.length));
        if (match) dates.add(match[1]);
      }
    }
  }
  return Array.from(dates).sort();
}

interface PendingActivityPatch {
  waterDelta?: number;
  manualSteps?: number;
  sensorSteps?: number;
  stepGoal?: number;
  waterGoal?: number;
}

function hasPendingPatch(patch?: PendingActivityPatch | null): boolean {
  if (!patch) return false;
  return Boolean(
    (patch.waterDelta && patch.waterDelta !== 0) ||
      patch.manualSteps !== undefined ||
      patch.sensorSteps !== undefined ||
      patch.stepGoal !== undefined ||
      patch.waterGoal !== undefined
  );
}

export type ActivitySyncSource = "sensor" | "manual" | "water" | "recovery" | "mixed";

export interface ActivitySyncMeta {
  source: ActivitySyncSource;
  affectsWeeklySummary: boolean;
}

type ActivitySyncListener = (
  account: string,
  date: string,
  stats: DailyActivity["stats"],
  meta?: ActivitySyncMeta
) => void;
const activitySyncListeners = new Set<ActivitySyncListener>();

const DEFAULT_SENSOR_SYNC_THROTTLE_MS = 20_000;
let sensorSyncThrottleMs = DEFAULT_SENSOR_SYNC_THROTTLE_MS;

interface ScheduledSensorSync {
  timer: ReturnType<typeof setTimeout>;
  revision: number;
  account: string;
}

const pendingSensorSyncTimers = new Map<string, ScheduledSensorSync>();

function sensorSyncTimerKey(account: string, date: string): string {
  return `${account.trim().toLowerCase()}::${date}`;
}

function clearSensorSyncTimer(account: string, date: string): void {
  const key = sensorSyncTimerKey(account, date);
  const existing = pendingSensorSyncTimers.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    pendingSensorSyncTimers.delete(key);
  }
}

function clearAllSensorSyncTimersForAccount(account?: string): void {
  const normalized = account?.trim().toLowerCase();
  const rev = accountRevision();
  for (const [key, entry] of pendingSensorSyncTimers.entries()) {
    if (!normalized || entry.account.trim().toLowerCase() === normalized || entry.revision !== rev) {
      clearTimeout(entry.timer);
      pendingSensorSyncTimers.delete(key);
    }
  }
}

export function configureActivitySyncForTests(options?: {
  sensorSyncThrottleMs?: number;
}): void {
  if (options?.sensorSyncThrottleMs !== undefined) {
    sensorSyncThrottleMs = Math.max(0, options.sensorSyncThrottleMs);
  }
}

export function resetActivitySyncForTests(): void {
  clearAllSensorSyncTimersForAccount();
  sensorSyncThrottleMs = DEFAULT_SENSOR_SYNC_THROTTLE_MS;
}

export function subscribeActivityServerSync(listener: ActivitySyncListener): () => void {
  activitySyncListeners.add(listener);
  return () => {
    activitySyncListeners.delete(listener);
  };
}

function notifyActivityQueryListeners(
  account: string,
  date: string,
  day: DailyActivity,
  meta?: ActivitySyncMeta
): void {
  for (const listener of activitySyncListeners) {
    try {
      listener(account, date, day.stats, meta);
    } catch {
      // Listener errors must never disrupt sync
    }
  }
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

const recordedActivityKeys = new Set<string>();

async function write(key: string, value: string): Promise<void> {
  if (key.startsWith("betterlife_activity_")) {
    recordedActivityKeys.add(key);
  }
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

async function readPendingPatchMap(account: string): Promise<Record<string, PendingActivityPatch>> {
  try {
    const raw = await read(pendingPatchStorageKey(account));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, PendingActivityPatch>)
      : {};
  } catch {
    return {};
  }
}

async function writePendingPatchMap(
  account: string,
  patches: Record<string, PendingActivityPatch>
): Promise<void> {
  try {
    await write(pendingPatchStorageKey(account), JSON.stringify(patches));
  } catch {
    // Non-fatal pending marker error
  }
}

async function readPendingPatch(account: string, date: string): Promise<PendingActivityPatch | null> {
  const patches = await readPendingPatchMap(account);
  const patch = patches[date];
  return hasPendingPatch(patch) ? patch : null;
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

async function clearDatePendingSync(account: string, date: string): Promise<void> {
  const existing = await readPendingSyncDates(account);
  if (existing.includes(date)) {
    await writePendingSyncDates(
      account,
      existing.filter((d) => d !== date)
    );
  }
}

function parseLocalDay(raw: string | null): DailyActivity {
  if (!raw) return { stats: emptyActivity(), sensorSteps: 0, manualSteps: 0 };
  const day = JSON.parse(raw) as DailyActivity;
  day.stats = ActivityStatsSchema.parse(day.stats);
  if (![day.sensorSteps, day.manualSteps].every((n) => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error("Data langkah tersimpan tidak valid.");
  }
  return day;
}

function hydrateDayFromRemote(remote: any, fallback?: DailyActivity): DailyActivity {
  const sensorSteps = Math.max(
    fallback?.sensorSteps ?? 0,
    Math.round(Number(remote?.sensorSteps ?? 0))
  );
  const manualSteps = Math.max(
    0,
    Math.round(Number(remote?.manualSteps ?? fallback?.manualSteps ?? 0))
  );
  const reportedSteps = Math.round(Number(remote?.steps ?? 0));
  const steps = Math.max(sensorSteps, manualSteps, reportedSteps);
  const waterGlasses = Math.max(
    0,
    Math.min(MAX_WATER_GLASSES, Math.round(Number(remote?.waterGlasses ?? fallback?.stats.waterGlasses ?? 0)))
  );
  return {
    stats: ActivityStatsSchema.parse({
      steps,
      stepGoal: remote?.stepGoal ?? fallback?.stats.stepGoal ?? 6000,
      exerciseCalories: steps === reportedSteps && remote?.exerciseCalories != null
        ? remote.exerciseCalories : Math.round(steps * 0.04),
      exerciseDurationMinutes: steps === reportedSteps && remote?.exerciseDurationMinutes != null
        ? remote.exerciseDurationMinutes : Math.round(steps / 100),
      waterGlasses,
      waterGoal: remote?.waterGoal ?? fallback?.stats.waterGoal ?? 8,
    }),
    sensorSteps,
    manualSteps,
  };
}

function applyPendingPatch(base: DailyActivity, patch?: PendingActivityPatch | null): DailyActivity {
  if (!patch) return base;
  let next = base;
  if (patch.sensorSteps !== undefined) {
    next = updateStepSource(next, "sensor", Math.max(next.sensorSteps, patch.sensorSteps));
  }
  if (patch.manualSteps !== undefined) {
    next = updateStepSource(next, "manual", patch.manualSteps);
  }
  if (
    (patch.waterDelta && patch.waterDelta !== 0) ||
    patch.stepGoal !== undefined ||
    patch.waterGoal !== undefined
  ) {
    next = {
      ...next,
      stats: ActivityStatsSchema.parse({
        ...next.stats,
        ...(patch.stepGoal !== undefined ? { stepGoal: patch.stepGoal } : {}),
        ...(patch.waterGoal !== undefined ? { waterGoal: patch.waterGoal } : {}),
        waterGlasses: Math.max(
          0,
          Math.min(MAX_WATER_GLASSES, next.stats.waterGlasses + (patch.waterDelta ?? 0))
        ),
      }),
    };
  }
  return next;
}

async function fetchRemoteActivity(
  account: string,
  date: string,
  session: NonNullable<Awaited<ReturnType<typeof activitySession>>>
): Promise<any | null> {
  const { API_BASE_URL } = require("@/lib/api/config");
  const { notifyUnauthorizedSession } = require("@/lib/authToken");
  const res = await fetchApiWithTimeout(
    `${API_BASE_URL}/activity?date=${encodeURIComponent(date)}`,
    {
      headers: { Authorization: `Bearer ${session.token}` },
    },
    12_000
  );
  if (res.status === 401 && session.revision === accountRevision()) {
    await notifyUnauthorizedSession(session.revision);
    return null;
  }
  if (!res.ok) return null;
  return await res.json();
}

async function load(account: string, date: string, refreshFromServer = false): Promise<DailyActivity> {
  const preflight = await serialized(async () => {
    const session = await activitySession(account);
    const raw = await readWithLegacyAccount(account, date, session?.legacyEmail);
    const localDay = parseLocalDay(raw);
    const pending = refreshFromServer && await readPendingPatch(account, date);
    const legacyDates = refreshFromServer ? await readPendingSyncDates(account) : [];
    const hasPending = Boolean(pending) || legacyDates.includes(date);
    return {
      session,
      localDay,
      hasPending,
      seqBefore: currentActivityWriteSeq(account, date),
    };
  });

  const { session, localDay, hasPending, seqBefore } = preflight;
  const shouldFetch =
    Boolean(session) &&
    session!.revision === accountRevision() &&
    typeof fetch === "function" &&
    !hasPending &&
    refreshFromServer;

  if (!shouldFetch || !session) {
    return localDay;
  }

  try {
    const remote = await fetchRemoteActivity(account, date, session);
    if (!remote || typeof remote !== "object") return localDay;

    return await serialized(async () => {
      if (
        session.revision !== accountRevision() ||
        currentActivityWriteSeq(account, date) !== seqBefore
      ) {
        return parseLocalDay(await readWithLegacyAccount(account, date, session.legacyEmail));
      }
      const latestPending = await readPendingPatch(account, date);
      const latestLegacy = await readPendingSyncDates(account);
      if (latestPending || latestLegacy.includes(date)) {
        return parseLocalDay(await readWithLegacyAccount(account, date, session.legacyEmail));
      }
      const hydrated = hydrateDayFromRemote(remote, localDay);
      await write(storageKey(account, date), JSON.stringify(hydrated));
      await recordActivityDateInIndex(account, date);
      return hydrated;
    });
  } catch {
    return localDay;
  }
}

const activityWriteSeq = new Map<string, number>();
const immediateWriteSeq = new Map<string, number>();

function nextActivityWriteSeq(account: string, date: string): number {
  const k = `${account.trim().toLowerCase()}::${date}`;
  const next = (activityWriteSeq.get(k) ?? 0) + 1;
  activityWriteSeq.set(k, next);
  return next;
}

function currentActivityWriteSeq(account: string, date: string): number {
  return activityWriteSeq.get(`${account.trim().toLowerCase()}::${date}`) ?? 0;
}

function nextImmediateWriteSeq(account: string, date: string): number {
  const k = `${account.trim().toLowerCase()}::${date}`;
  const next = (immediateWriteSeq.get(k) ?? 0) + 1;
  immediateWriteSeq.set(k, next);
  return next;
}

function currentImmediateWriteSeq(account: string, date: string): number {
  return immediateWriteSeq.get(`${account.trim().toLowerCase()}::${date}`) ?? 0;
}

function scheduleSensorSync(account: string, date: string): void {
  const rev = accountRevision();
  const key = sensorSyncTimerKey(account, date);
  const existing = pendingSensorSyncTimers.get(key);
  if (existing) {
    if (existing.revision === rev) {
      return;
    }
    clearTimeout(existing.timer);
    pendingSensorSyncTimers.delete(key);
  }

  if (sensorSyncThrottleMs <= 0) {
    void serializeUploads(() => syncActivityToServer(account, date, undefined, "sensor"));
    return;
  }

  const timer = setTimeout(() => {
    const current = pendingSensorSyncTimers.get(key);
    if (current?.timer === timer) {
      pendingSensorSyncTimers.delete(key);
    }
    if (rev !== accountRevision()) return;
    void serializeUploads(() => syncActivityToServer(account, date, undefined, "sensor"));
  }, sensorSyncThrottleMs);
  if (typeof (timer as any)?.unref === "function") {
    (timer as any).unref();
  }
  pendingSensorSyncTimers.set(key, { timer, revision: rev, account });
}

async function applyRemoteAndUpdateLocal(
  account: string,
  date: string,
  remote: any,
  legacyEmail?: string
): Promise<DailyActivity> {
  const raw = await readWithLegacyAccount(account, date, legacyEmail);
  const localDay = parseLocalDay(raw);
  const remainingPatch = await readPendingPatch(account, date);
  const merged = applyPendingPatch(hydrateDayFromRemote(remote, localDay), remainingPatch);
  await write(storageKey(account, date), JSON.stringify(merged));
  return merged;
}

async function syncActivityToServer(
  account: string,
  date: string,
  expectedImmediateSeq?: number,
  reason: "sensor" | "immediate" | "recovery" = "immediate"
): Promise<void> {
  try {
    const { API_BASE_URL } = require("@/lib/api/config");
    const { notifyUnauthorizedSession } = require("@/lib/authToken");
    const session = await activitySession(account);
    if (!session || session.revision !== accountRevision() || typeof fetch !== "function") return;
    if (
      expectedImmediateSeq !== undefined &&
      expectedImmediateSeq !== currentImmediateWriteSeq(account, date)
    ) {
      return;
    }
    const expectedRev = session.revision;

    const snapshot = await serialized(async () => {
      if (expectedRev !== accountRevision()) return null;
      const patch = await readPendingPatch(account, date);
      const legacyDates = await readPendingSyncDates(account);
      const hasLegacySnapshot = !patch && legacyDates.includes(date);
      if (!patch && !hasLegacySnapshot) return null;
      const raw = await readWithLegacyAccount(account, date, session.legacyEmail);
      const localDay = parseLocalDay(raw);
      return { patch, hasLegacySnapshot, localDay };
    });

    if (!snapshot) return;

    let latestMerged: DailyActivity | null = null;
    const { patch, hasLegacySnapshot, localDay } = snapshot;

    const hasManual = patch?.manualSteps !== undefined;
    const hasGoals = patch?.stepGoal !== undefined || patch?.waterGoal !== undefined;
    const hasWater = Boolean(patch?.waterDelta && patch.waterDelta !== 0);
    const hasSensor = patch?.sensorSteps !== undefined;
    const isSensorOnly =
      reason !== "recovery" &&
      !hasLegacySnapshot &&
      hasSensor &&
      !hasManual &&
      !hasGoals &&
      !hasWater;
    const syncSource: ActivitySyncSource =
      reason === "recovery"
        ? "recovery"
        : isSensorOnly
        ? "sensor"
        : hasWater && !hasManual && !hasSensor && !hasGoals
        ? "water"
        : hasManual && !hasWater && !hasSensor && !hasGoals
        ? "manual"
        : "mixed";
    const syncMeta: ActivitySyncMeta = {
      source: syncSource,
      affectsWeeklySummary: !isSensorOnly,
    };

    // 1. Sync explicit step/goal fields (or legacy full snapshot) without touching waterGlasses
    const hasPutFields =
      hasLegacySnapshot ||
      patch?.manualSteps !== undefined ||
      patch?.sensorSteps !== undefined ||
      patch?.stepGoal !== undefined ||
      patch?.waterGoal !== undefined;

    if (hasPutFields) {
      const putBody: Record<string, unknown> = hasLegacySnapshot
        ? {
            date,
            steps: localDay.stats.steps,
            stepGoal: localDay.stats.stepGoal,
            sensorSteps: localDay.sensorSteps,
            manualSteps: localDay.manualSteps,
            waterGlasses: localDay.stats.waterGlasses,
            waterGoal: localDay.stats.waterGoal,
          }
        : {
            date,
            ...(patch?.manualSteps !== undefined ? { manualSteps: patch.manualSteps } : {}),
            ...(patch?.sensorSteps !== undefined ? { sensorSteps: patch.sensorSteps } : {}),
            ...(patch?.stepGoal !== undefined ? { stepGoal: patch.stepGoal } : {}),
            ...(patch?.waterGoal !== undefined ? { waterGoal: patch.waterGoal } : {}),
          };

      const res = await fetchApiWithTimeout(
        `${API_BASE_URL}/activity`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${session.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(putBody),
        },
        12_000
      );

      if (res.status === 401 && expectedRev === accountRevision()) {
        await notifyUnauthorizedSession(expectedRev);
        return;
      }
      if (!res.ok) return;

      const remote = typeof res.json === "function" ? await res.json().catch(() => null) : null;
      latestMerged = await serialized(async () => {
        if (expectedRev !== accountRevision()) return null;
        if (hasLegacySnapshot) {
          await clearDatePendingSync(account, date);
        }
        const patches = await readPendingPatchMap(account);
        const current = patches[date];
        if (current && patch) {
          if (current.manualSteps === patch.manualSteps) delete current.manualSteps;
          if (current.sensorSteps === patch.sensorSteps) delete current.sensorSteps;
          if (current.stepGoal === patch.stepGoal) delete current.stepGoal;
          if (current.waterGoal === patch.waterGoal) delete current.waterGoal;
          if (hasPendingPatch(current)) {
            patches[date] = current;
          } else {
            delete patches[date];
          }
          await writePendingPatchMap(account, patches);
        }
        return remote ? await applyRemoteAndUpdateLocal(account, date, remote, session.legacyEmail) : null;
      });
    }

    // 2. Sync water delta atomically via POST /api/activity/water so concurrent step edits are preserved
    let remainingWater = patch?.waterDelta ?? 0;
    if (!Number.isSafeInteger(remainingWater) || Math.abs(remainingWater) > MAX_WATER_GLASSES) return;
    while (remainingWater !== 0) {
      if (expectedRev !== accountRevision()) return;
      // The API accepts at most 16 glasses per request, including offline replay.
      const sentDelta = Math.max(-16, Math.min(16, remainingWater));
      remainingWater -= sentDelta;
      const res = await fetchApiWithTimeout(
        `${API_BASE_URL}/activity/water`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ date, glasses: sentDelta }),
        },
        12_000
      );

      if (res.status === 401 && expectedRev === accountRevision()) {
        await notifyUnauthorizedSession(expectedRev);
        return;
      }
      if (!res.ok) return;

      const remote = typeof res.json === "function" ? await res.json().catch(() => null) : null;
      latestMerged = await serialized(async () => {
        if (expectedRev !== accountRevision()) return null;
        const patches = await readPendingPatchMap(account);
        const current = patches[date];
        if (current && typeof current.waterDelta === "number") {
          const remainingDelta = current.waterDelta - sentDelta;
          if (remainingDelta === 0) {
            delete current.waterDelta;
          } else {
            current.waterDelta = remainingDelta;
          }
          if (hasPendingPatch(current)) {
            patches[date] = current;
          } else {
            delete patches[date];
          }
          await writePendingPatchMap(account, patches);
        }
        return remote ? await applyRemoteAndUpdateLocal(account, date, remote, session.legacyEmail) : null;
      });
    }

    if (latestMerged && expectedRev === accountRevision()) {
      notifyActivityQueryListeners(account, date, latestMerged, syncMeta);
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
  change: (day: DailyActivity) => { day: DailyActivity; patch: PendingActivityPatch }
) {
  return serialized(async () => {
    const session = await activitySession(account);
    const current = parseLocalDay(await readWithLegacyAccount(account, date, session?.legacyEmail));
    const { day, patch } = change(current);
    await write(storageKey(account, date), JSON.stringify(day));
    await recordActivityDateInIndex(account, date);
    nextActivityWriteSeq(account, date);
    if (hasPendingPatch(patch)) {
      const immediateSeq = nextImmediateWriteSeq(account, date);
      const patches = await readPendingPatchMap(account);
      const prev = patches[date] ?? {};
      patches[date] = {
        ...prev,
        ...(patch.manualSteps !== undefined ? { manualSteps: patch.manualSteps } : {}),
        ...(patch.sensorSteps !== undefined ? { sensorSteps: patch.sensorSteps } : {}),
        ...(patch.stepGoal !== undefined ? { stepGoal: patch.stepGoal } : {}),
        ...(patch.waterGoal !== undefined ? { waterGoal: patch.waterGoal } : {}),
        ...(patch.waterDelta
          ? { waterDelta: (prev.waterDelta ?? 0) + patch.waterDelta }
          : {}),
      };
      await writePendingPatchMap(account, patches);
      clearSensorSyncTimer(account, date);
      void serializeUploads(() => syncActivityToServer(account, date, immediateSeq, "immediate"));
    }
    return day.stats;
  });
}

export const activityApi = {
  getActivityStats: async (account: string, date = activityDateKey()) =>
    (await load(account, date, true)).stats,
  getLocalActivityStats: async (account: string, date = activityDateKey()) =>
    (await load(account, date, false)).stats,
  getPendingDates: async (account: string): Promise<string[]> => {
    const [patches, legacy] = await Promise.all([
      readPendingPatchMap(account).catch(() => ({} as Record<string, PendingActivityPatch>)),
      readPendingSyncDates(account).catch(() => [] as string[]),
    ]);
    const out = new Set<string>(legacy);
    for (const [d, p] of Object.entries(patches)) {
      if (hasPendingPatch(p)) out.add(d);
    }
    return Array.from(out).sort();
  },
  listLocalActivityDays: async (
    account: string
  ): Promise<
    Array<{
      date: string;
      steps: number;
      stepGoal: number;
      waterGlasses: number;
      waterGoal: number;
    }>
  > => {
    const session = await activitySession(account);
    const [indexedDates, pendingPatches, legacyDates] = await Promise.all([
      readActivityDatesIndex(account),
      readPendingPatchMap(account).catch(() => ({} as Record<string, PendingActivityPatch>)),
      readPendingSyncDates(account).catch(() => [] as string[]),
    ]);
    const allDates = new Set<string>([
      ...indexedDates,
      ...Object.keys(pendingPatches),
      ...legacyDates,
    ]);
    const results: Array<{
      date: string;
      steps: number;
      stepGoal: number;
      waterGlasses: number;
      waterGoal: number;
    }> = [];
    for (const date of Array.from(allDates).sort()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      try {
        const raw = await readWithLegacyAccount(account, date, session?.legacyEmail);
        if (!raw) continue;
        const parsed = parseLocalDay(raw);
        results.push({
          date,
          steps: parsed.stats.steps,
          stepGoal: parsed.stats.stepGoal,
          waterGlasses: parsed.stats.waterGlasses,
          waterGoal: parsed.stats.waterGoal,
        });
      } catch {
        // Ignore corrupted individual day entry
      }
    }
    return results;
  },
  getSensorSteps: async (account: string, date: string) =>
    (await load(account, date, false)).sensorSteps,
  setSensorSteps: (
    account: string,
    date: string,
    total: number,
    options?: { flushServerSync?: boolean }
  ) =>
    serialized(async () => {
      const session = await activitySession(account);
      const current = parseLocalDay(
        await readWithLegacyAccount(account, date, session?.legacyEmail)
      );
      if (!Number.isFinite(total)) {
        if (options?.flushServerSync) {
          clearSensorSyncTimer(account, date);
          const pending = await readPendingPatch(account, date);
          if (pending && session && session.revision === accountRevision() && typeof fetch === "function") {
            void serializeUploads(() => syncActivityToServer(account, date, undefined, "sensor"));
          }
        }
        return current.stats;
      }

      const normalized = Math.max(0, Math.round(total));
      if (!Number.isSafeInteger(normalized) || normalized <= current.sensorSteps) {
        if (options?.flushServerSync) {
          clearSensorSyncTimer(account, date);
          const pending = await readPendingPatch(account, date);
          if (pending && session && session.revision === accountRevision() && typeof fetch === "function") {
            void serializeUploads(() => syncActivityToServer(account, date, undefined, "sensor"));
          }
        }
        return current.stats;
      }

      const day = updateStepSource(current, "sensor", normalized);
      await write(storageKey(account, date), JSON.stringify(day));
      await recordActivityDateInIndex(account, date);
      nextActivityWriteSeq(account, date);

      const patches = await readPendingPatchMap(account);
      const prev = patches[date] ?? {};
      patches[date] = {
        ...prev,
        sensorSteps: day.sensorSteps,
      };
      await writePendingPatchMap(account, patches);

      if (session && session.revision === accountRevision() && typeof fetch === "function") {
        if (options?.flushServerSync) {
          clearSensorSyncTimer(account, date);
          void serializeUploads(() => syncActivityToServer(account, date, undefined, "sensor"));
        } else {
          scheduleSensorSync(account, date);
        }
      }
      return day.stats;
    }),
  setManualSteps: (account: string, date: string, total: number) =>
    update(account, date, (current) => {
      const day = updateStepSource(current, "manual", total);
      return { day, patch: { manualSteps: day.manualSteps } };
    }),
  addWater: (account: string, date: string, glasses = 1) =>
    update(account, date, (current) => {
      const nextWater = Math.max(0, Math.min(MAX_WATER_GLASSES, current.stats.waterGlasses + glasses));
      const actualDelta = nextWater - current.stats.waterGlasses;
      const day: DailyActivity = {
        ...current,
        stats: {
          ...current.stats,
          waterGlasses: nextWater,
        },
      };
      return {
        day,
        patch: actualDelta !== 0 ? { waterDelta: actualDelta } : {},
      };
    }),
  getTrackingEnabled: (account: string) =>
    serialized(async () => {
      const session = await activitySession(account);
      return (await readWithLegacyAccount(account, "tracking", session?.legacyEmail)) === "true";
    }),
  setTrackingEnabled: (account: string, enabled: boolean) =>
    write(storageKey(account, "tracking"), String(enabled)),
  flushSensorSync: (accountOverride?: string) =>
    serializeUploads(async () => {
      try {
        const session = await activitySession(accountOverride);
        if (!session) return;
        const { account } = session;
        clearAllSensorSyncTimersForAccount(account);
        const pendingDates = await serialized(async () => {
          const patchMap = await readPendingPatchMap(account);
          return Object.keys(patchMap).filter((d) => hasPendingPatch(patchMap[d]));
        });
        for (const date of pendingDates) {
          if (session.revision !== accountRevision()) return;
          await syncActivityToServer(account, date, undefined, "sensor");
        }
      } catch {
        // Pending activity remains scoped to the originating account.
      }
    }),
  flushPendingSync: (accountOverride?: string) =>
    serializeUploads(async () => {
      try {
        const session = await activitySession(accountOverride);
        if (!session) return;
        const { account, legacyEmail } = session;
        clearAllSensorSyncTimersForAccount(account);
        const pendingDates = await serialized(async () => {
          const patchMap = await readPendingPatchMap(account);
          const legacyDates = await readPendingSyncDates(account);
          if (legacyEmail && legacyEmail !== account) {
            const legacyPatches = await readPendingPatchMap(legacyEmail);
            for (const [d, p] of Object.entries(legacyPatches)) {
              if (!patchMap[d] && hasPendingPatch(p)) {
                patchMap[d] = p;
              }
            }
            await writePendingPatchMap(account, patchMap);
            await writePendingPatchMap(legacyEmail, {});

            for (const date of await readPendingSyncDates(legacyEmail)) {
              if (!legacyDates.includes(date) && await readWithLegacyAccount(account, date, legacyEmail)) {
                legacyDates.push(date);
              }
            }
            await writePendingSyncDates(account, legacyDates);
            await writePendingSyncDates(legacyEmail, []);
          }
          return Array.from(new Set([...Object.keys(patchMap), ...legacyDates]));
        });
        for (const date of pendingDates) {
          if (session.revision !== accountRevision()) return;
          await syncActivityToServer(account, date, undefined, "recovery");
        }
      } catch {
        // Pending activity remains scoped to the originating account.
      }
    }),
  clearLocalAccountData: async (account: string): Promise<void> => {
    const clean = account.trim().toLowerCase();
    if (!clean) return;
    clearAllSensorSyncTimersForAccount(clean);
    const encoded = Array.from(clean)
      .map((c) => c.codePointAt(0)!.toString(16))
      .join("-");
    const prefix = `betterlife_activity_v2_${encoded}_`;

    const keysToDelete = new Set<string>([
      pendingSyncStorageKey(clean),
      pendingPatchStorageKey(clean),
      activityDatesIndexKey(clean),
      storageKey(clean, "tracking"),
    ]);
    knownActivityDatesByAccount.delete(clean);

    const [pendingDates, pendingPatches] = await Promise.all([
      readPendingSyncDates(clean).catch(() => []),
      readPendingPatchMap(clean).catch(() => ({})),
    ]);
    for (const date of pendingDates) {
      keysToDelete.add(storageKey(clean, date));
    }
    for (const date of Object.keys(pendingPatches)) {
      keysToDelete.add(storageKey(clean, date));
    }

    const ls =
      typeof localStorage !== "undefined"
        ? localStorage
        : (globalThis as any)?.window?.localStorage;
    if (ls && typeof ls.length === "number" && typeof ls.key === "function") {
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (typeof k === "string" && k.startsWith(prefix)) {
          keysToDelete.add(k);
        }
      }
    }

    for (const k of recordedActivityKeys) {
      if (k.startsWith(prefix)) {
        keysToDelete.add(k);
        recordedActivityKeys.delete(k);
      }
    }

    const today = activityDateKey();
    for (let i = 0; i <= 731; i++) {
      keysToDelete.add(storageKey(clean, shiftCalendarDateKey(today, -i)));
    }

    await serialized(async () => {
      const allKeys = Array.from(keysToDelete);
      if (ls && typeof ls.removeItem === "function") {
        for (const k of allKeys) {
          try {
            ls.removeItem(k);
          } catch {
            // ignore
          }
        }
      }
      for (let i = 0; i < allKeys.length; i += 32) {
        await Promise.allSettled(
          allKeys.slice(i, i + 32).map((k) => deleteStorageItem(k))
        );
      }
    });
  },
};
