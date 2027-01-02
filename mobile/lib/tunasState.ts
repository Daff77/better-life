import { accountStorageKey } from "@/lib/accountScope";
import { getStorageItem, setStorageItem } from "@/lib/journalStorage";
import type { TunasMode } from "@/lib/schemas";

export const TUNAS_CELEBRATIONS_BASE_KEY = "betterlife_tunas_celebrations_v1";

export type TunasGoalKind = "water" | "steps";

type CelebrationMap = Record<string, true>;

const memoryCelebrationsByKey = new Map<string, CelebrationMap>();
const hydratedStorageKeys = new Set<string>();
const inflightHydrations = new Map<string, Promise<CelebrationMap>>();

const sessionWavesPlayed = new Set<string>();

export function buildCelebrationKey(
  kind: TunasGoalKind,
  date: string,
  goal: number
): string {
  const safeGoal = Number.isFinite(goal) ? Math.max(0, Math.round(goal)) : 0;
  return `${kind}:${date}:${safeGoal}`;
}

export function canAnimateTunas(params: {
  tunasMode: TunasMode;
  reducedMotion: boolean | null;
  appActive: boolean;
  screenFocused: boolean;
}): boolean {
  return (
    params.tunasMode === "active" &&
    params.reducedMotion === false &&
    params.appActive &&
    params.screenFocused
  );
}

export function canCelebrateTunas(params: {
  tunasMode: TunasMode;
  reducedMotion: boolean | null;
}): boolean {
  return params.tunasMode === "active" && params.reducedMotion === false;
}

export function shouldShowTunasBubble(tunasMode: TunasMode): boolean {
  return tunasMode === "active";
}

export function shouldCelebrateGoalTransition(params: {
  previousValue: number | null;
  nextValue: number;
  goal: number;
  alreadyCelebrated: boolean;
}): boolean {
  const { previousValue, nextValue, goal, alreadyCelebrated } = params;
  if (alreadyCelebrated) return false;
  if (!Number.isFinite(goal) || goal <= 0) return false;
  if (previousValue === null || !Number.isFinite(previousValue)) return false;
  if (!Number.isFinite(nextValue)) return false;
  return previousValue < goal && nextValue >= goal;
}

function getStorageKey(): string {
  return accountStorageKey(TUNAS_CELEBRATIONS_BASE_KEY);
}

function parseCelebrationMap(raw: string | null): CelebrationMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: CelebrationMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === true && typeof k === "string" && k.length > 0 && k.length <= 120) {
        out[k] = true;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function hydrateTunasCelebrations(): Promise<CelebrationMap> {
  const storageKey = getStorageKey();
  if (hydratedStorageKeys.has(storageKey)) {
    return memoryCelebrationsByKey.get(storageKey) ?? {};
  }
  const existing = inflightHydrations.get(storageKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const raw = await getStorageItem(storageKey);
      const parsed = parseCelebrationMap(raw);
      const current = memoryCelebrationsByKey.get(storageKey) ?? {};
      const merged: CelebrationMap = { ...parsed, ...current };
      memoryCelebrationsByKey.set(storageKey, merged);
      hydratedStorageKeys.add(storageKey);
      return merged;
    } catch {
      const current = memoryCelebrationsByKey.get(storageKey) ?? {};
      memoryCelebrationsByKey.set(storageKey, current);
      hydratedStorageKeys.add(storageKey);
      return current;
    } finally {
      inflightHydrations.delete(storageKey);
    }
  })();

  inflightHydrations.set(storageKey, task);
  return task;
}

export function hasCelebratedGoalSync(
  kind: TunasGoalKind,
  date: string,
  goal: number
): boolean {
  const storageKey = getStorageKey();
  const map = memoryCelebrationsByKey.get(storageKey);
  if (!map) return false;
  return Boolean(map[buildCelebrationKey(kind, date, goal)]);
}

export async function hasCelebratedGoal(
  kind: TunasGoalKind,
  date: string,
  goal: number
): Promise<boolean> {
  const map = await hydrateTunasCelebrations();
  return Boolean(map[buildCelebrationKey(kind, date, goal)]);
}

export async function markGoalCelebrated(
  kind: TunasGoalKind,
  date: string,
  goal: number
): Promise<boolean> {
  const storageKey = getStorageKey();
  await hydrateTunasCelebrations();
  if (storageKey !== getStorageKey()) return false;
  // Claim against the latest map, including other completions during hydration.
  const map = memoryCelebrationsByKey.get(storageKey) ?? {};
  const key = buildCelebrationKey(kind, date, goal);
  if (map[key]) return false;
  const next: CelebrationMap = { ...map, [key]: true };
  // Keep only the most recent 60 celebration keys per account to stay tiny.
  const entries = Object.keys(next);
  if (entries.length > 60) {
    for (const staleKey of entries.slice(0, entries.length - 60)) {
      delete next[staleKey];
    }
  }
  memoryCelebrationsByKey.set(storageKey, next);
  try {
    await setStorageItem(storageKey, JSON.stringify(next));
  } catch {
    // Non-fatal persistence failure; in-memory guard still prevents repeat in this session
  }
  return true;
}

export function hasPlayedHomeWave(accountKey: string): boolean {
  return sessionWavesPlayed.has(accountKey || "signed-out");
}

export function markHomeWavePlayed(accountKey: string): void {
  sessionWavesPlayed.add(accountKey || "signed-out");
}

export function resetTunasSessionState(): void {
  sessionWavesPlayed.clear();
  memoryCelebrationsByKey.clear();
  hydratedStorageKeys.clear();
  inflightHydrations.clear();
}
