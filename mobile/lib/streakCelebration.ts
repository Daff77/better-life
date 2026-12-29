import { isValidDateKey, type StreakMilestoneState } from "@better-life/shared";
import { accountRevision, accountStorageKey, accountStorageKeyFor } from "@/lib/accountScope";
import type { StreakSummarySnapshot } from "@/lib/api/streakApi";
import { getStorageItem, setStorageItem } from "@/lib/journalStorage";

export const STREAK_POPUP_SEEN_BASE_KEY = "betterlife_streak_popup_seen_v1";
const MAX_STORED_DATES = 30;
const MAX_SESSION_SCOPES = 16;

export type StreakCelebrationKind = "daily" | "daily_milestone" | "milestone";

export interface StreakCelebrationPayload {
  id: string;
  kind: StreakCelebrationKind;
  account: string;
  date: string;
  previousStreak: number | null;
  currentStreak: number;
  hasRealGain: boolean;
  milestone: StreakMilestoneState | null;
  ackMilestoneDays: number[];
}

export interface StreakCelebrationDecision {
  shouldTriggerDaily: boolean;
  previousStreak: number | null;
  currentStreak: number;
  hasRealGain: boolean;
  highestMilestone: StreakMilestoneState | null;
  ackMilestoneDays: number[];
}

interface AccountSessionState {
  lastConfirmedStatus: "active" | "pending" | null;
  lastConfirmedStreak: number | null;
  dailyClaimed: boolean;
  claimedMilestones: Set<number>;
}

type SeenDateMap = Record<string, true>;

const sessionStateByScope = new Map<string, AccountSessionState>();
const seenByStorageKey = new Map<string, SeenDateMap>();
const hydratedStorageKeys = new Set<string>();
const inflightHydrations = new Map<string, Promise<SeenDateMap>>();

function normalizeAccount(account?: string): string {
  return account?.trim().toLowerCase() || "";
}

function getScopedKey(account?: string): string {
  const normalized = normalizeAccount(account);
  if (normalized && normalized !== "guest") {
    return accountStorageKeyFor(normalized, STREAK_POPUP_SEEN_BASE_KEY);
  }
  return accountStorageKey(STREAK_POPUP_SEEN_BASE_KEY);
}

function getScopeKey(revision: number, account: string, date: string): string {
  return `${revision}:${normalizeAccount(account)}:${date}`;
}

function getOrCreateSessionState(scopeKey: string): AccountSessionState {
  const existing = sessionStateByScope.get(scopeKey);
  if (existing) return existing;

  if (sessionStateByScope.size >= MAX_SESSION_SCOPES) {
    const oldestKey = sessionStateByScope.keys().next().value;
    if (oldestKey !== undefined) sessionStateByScope.delete(oldestKey);
  }

  const created: AccountSessionState = {
    lastConfirmedStatus: null,
    lastConfirmedStreak: null,
    dailyClaimed: false,
    claimedMilestones: new Set<number>(),
  };
  sessionStateByScope.set(scopeKey, created);
  return created;
}

function parseSeenDateMap(raw: string | null): SeenDateMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: SeenDateMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === true && isValidDateKey(k)) {
        out[k] = true;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function hydrateStreakPopupSeen(account: string): Promise<SeenDateMap> {
  const storageKey = getScopedKey(account);
  if (hydratedStorageKeys.has(storageKey)) {
    return seenByStorageKey.get(storageKey) ?? {};
  }
  const existing = inflightHydrations.get(storageKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const raw = await getStorageItem(storageKey);
      const parsed = parseSeenDateMap(raw);
      const current = seenByStorageKey.get(storageKey) ?? {};
      const merged: SeenDateMap = { ...parsed, ...current };
      seenByStorageKey.set(storageKey, merged);
      hydratedStorageKeys.add(storageKey);
      return merged;
    } catch {
      const current = seenByStorageKey.get(storageKey) ?? {};
      seenByStorageKey.set(storageKey, current);
      hydratedStorageKeys.add(storageKey);
      return current;
    } finally {
      inflightHydrations.delete(storageKey);
    }
  })();

  inflightHydrations.set(storageKey, task);
  return task;
}

export async function markStreakPopupSeen(
  account: string,
  date: string,
  expectedRevision: number
): Promise<boolean> {
  if (!isValidDateKey(date) || expectedRevision !== accountRevision()) return false;
  const storageKey = getScopedKey(account);
  await hydrateStreakPopupSeen(account);
  if (expectedRevision !== accountRevision() || storageKey !== getScopedKey(account)) {
    return false;
  }

  const current = seenByStorageKey.get(storageKey) ?? {};
  if (current[date]) return false;

  const next: SeenDateMap = { ...current, [date]: true };
  const sortedDates = Object.keys(next).sort();
  if (sortedDates.length > MAX_STORED_DATES) {
    for (const staleDate of sortedDates.slice(0, sortedDates.length - MAX_STORED_DATES)) {
      delete next[staleDate];
    }
  }

  seenByStorageKey.set(storageKey, next);
  try {
    await setStorageItem(storageKey, JSON.stringify(next));
  } catch {
    // Non-fatal persistence error; in-memory guard prevents duplicate replay this session
  }
  return true;
}

/**
 * Evaluates a streak summary update for a signed-in account and local date.
 * - Only server-confirmed snapshots matching todayDate advance the baseline or trigger popups.
 * - First hydration records the baseline without firing a spurious daily celebration.
 * - Pending offline/merged updates never swallow the subsequent confirmed pending -> active gain.
 * - Backgrounded updates never claim or trigger a celebration while the app is hidden.
 * - Unacknowledged confirmed milestones are picked up and claimed once across sessions.
 */
export function evaluateStreakCelebration(params: {
  revision: number;
  account: string;
  todayDate: string;
  appActive: boolean;
  summary: StreakSummarySnapshot | undefined;
}): StreakCelebrationDecision | null {
  const { revision, account, todayDate, appActive, summary } = params;
  const normalized = normalizeAccount(account);
  if (!normalized || normalized === "guest") return null;
  if (!summary || summary.source !== "server" || summary.today !== todayDate) return null;

  const state = getOrCreateSessionState(getScopeKey(revision, normalized, todayDate));
  const previousStatus = state.lastConfirmedStatus;
  const previousStreak = state.lastConfirmedStreak;
  const nextStatus = summary.todayStatus;
  const nextStreak = Math.max(0, Math.round(summary.currentStreak || 0));

  const unacknowledged = (summary.pendingCelebrations ?? [])
    .filter((m) => m.unlocked && !m.acknowledgedAt && !state.claimedMilestones.has(m.days))
    .sort((a, b) => b.days - a.days);

  const hasRealGain =
    previousStreak !== null &&
    Number.isFinite(previousStreak) &&
    nextStreak > previousStreak;

  const isDailyGain =
    previousStatus === "pending" &&
    nextStatus === "active" &&
    hasRealGain &&
    !state.dailyClaimed;

  // Record first hydration baseline even if the app just resumed, so existing history never replays.
  if (previousStatus === null) {
    state.lastConfirmedStatus = nextStatus;
    state.lastConfirmedStreak = nextStreak;
    for (const m of unacknowledged) state.claimedMilestones.add(m.days);
    return null;
  }

  // Defer claiming while backgrounded so a confirmed transition can present cleanly in foreground.
  if (!appActive) {
    if (!isDailyGain && unacknowledged.length === 0) {
      state.lastConfirmedStatus = nextStatus;
      state.lastConfirmedStreak = nextStreak;
    }
    return null;
  }

  state.lastConfirmedStatus = nextStatus;
  state.lastConfirmedStreak = nextStreak;

  if (!isDailyGain && unacknowledged.length === 0) {
    return null;
  }

  if (isDailyGain) state.dailyClaimed = true;
  for (const m of unacknowledged) state.claimedMilestones.add(m.days);

  return {
    shouldTriggerDaily: isDailyGain,
    previousStreak,
    currentStreak: nextStreak,
    hasRealGain,
    highestMilestone: unacknowledged[0] ?? null,
    ackMilestoneDays: unacknowledged.map((m) => m.days),
  };
}

export function resetStreakCelebrationState(): void {
  sessionStateByScope.clear();
  seenByStorageKey.clear();
  hydratedStorageKeys.clear();
  inflightHydrations.clear();
}
