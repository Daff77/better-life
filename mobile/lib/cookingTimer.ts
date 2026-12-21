import {
  Entitlement,
  isEntitled,
  type MembershipTier,
  type SubscriptionStatus,
} from "./subscriptionDomain";
import type { AppLanguage } from "./i18n/types";

export type CookingTimerStatus = "idle" | "running" | "paused" | "completed";
export type CookingTimerSource = "recipe" | "step";

export interface CookingTimerState {
  id: string;
  recipeId: string;
  source: CookingTimerSource;
  stepNumber: number | null;
  label: string;
  totalMs: number;
  remainingMs: number;
  deadlineMs: number | null;
  status: CookingTimerStatus;
  completedAtMs: number | null;
  updatedAtMs: number;
  isCustomDuration?: boolean;
}

export interface CookingRecipeAccess {
  canCook: boolean;
  isLocked: boolean;
  requiresConnection: boolean;
  reason: "ok" | "premium_required" | "connection_required" | "missing";
}

export const MIN_TIMER_DURATION_MS = 1_000;
export const MIN_ADJUST_DURATION_MS = 60_000;
export const MAX_TIMER_DURATION_MS = 24 * 3600 * 1_000;
export const MAX_TIMER_MINUTES = 1_440;

const VALID_STATUSES = new Set<CookingTimerStatus>(["idle", "running", "paused", "completed"]);
const VALID_SOURCES = new Set<CookingTimerSource>(["recipe", "step"]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampDurationMs(
  durationMs: number,
  minMs = MIN_TIMER_DURATION_MS,
  maxMs = MAX_TIMER_DURATION_MS
): number {
  if (!Number.isFinite(durationMs)) return MIN_ADJUST_DURATION_MS;
  return clamp(Math.round(durationMs), minMs, maxMs);
}

export function resolveCookingRecipeAccess(
  recipe: { isPremium?: boolean; isLocked?: boolean } | null | undefined,
  subscription: {
    tier: MembershipTier;
    status: SubscriptionStatus;
    currentPeriodEnd?: string | null;
  }
): CookingRecipeAccess {
  if (!recipe) {
    return {
      canCook: false,
      isLocked: false,
      requiresConnection: false,
      reason: "missing",
    };
  }

  const entitled = isEntitled(
    subscription.tier,
    subscription.status,
    subscription.currentPeriodEnd,
    Entitlement.PREMIUM_RECIPES
  );
  const isLocked = Boolean(recipe.isPremium === true && !entitled);
  if (isLocked) {
    return {
      canCook: false,
      isLocked: true,
      requiresConnection: false,
      reason: "premium_required",
    };
  }

  const requiresConnection = Boolean(recipe.isLocked === true && !isLocked);
  if (requiresConnection) {
    return {
      canCook: false,
      isLocked: false,
      requiresConnection: true,
      reason: "connection_required",
    };
  }

  return {
    canCook: true,
    isLocked: false,
    requiresConnection: false,
    reason: "ok",
  };
}

export function getRecipeMainTimerId(recipeId: string): string {
  return `recipe:${recipeId}`;
}

export function getStepTimerId(recipeId: string, stepNumber: number): string {
  return `step:${recipeId}:${stepNumber}`;
}

export function getStepDurationMinutes(step: { timerMinutes?: number | null }): number | null {
  const value = step.timerMinutes;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.min(MAX_TIMER_MINUTES, value);
}

export function createTimerState(input: {
  id: string;
  recipeId: string;
  source: CookingTimerSource;
  stepNumber?: number | null;
  label: string;
  durationMs: number;
  nowMs?: number;
}): CookingTimerState {
  const nowMs = input.nowMs ?? Date.now();
  const totalMs = clampDurationMs(input.durationMs);
  return {
    id: input.id,
    recipeId: input.recipeId,
    source: input.source,
    stepNumber: input.source === "step" ? (input.stepNumber ?? null) : null,
    label: input.label,
    totalMs,
    remainingMs: totalMs,
    deadlineMs: null,
    status: "idle",
    completedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function reconcileTimer(
  timer: CookingTimerState,
  nowMs = Date.now()
): CookingTimerState {
  if (timer.status !== "running" || timer.deadlineMs === null) {
    return timer;
  }

  const rawRemaining = timer.deadlineMs - nowMs;
  if (rawRemaining <= 0) {
    return {
      ...timer,
      remainingMs: 0,
      deadlineMs: null,
      status: "completed",
      completedAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }

  if (rawRemaining > timer.totalMs) {
    return {
      ...timer,
      remainingMs: timer.totalMs,
      deadlineMs: nowMs + timer.totalMs,
      updatedAtMs: nowMs,
    };
  }

  const nextRemaining = Math.round(rawRemaining);
  if (nextRemaining === timer.remainingMs) {
    return timer;
  }

  return {
    ...timer,
    remainingMs: nextRemaining,
    updatedAtMs: nowMs,
  };
}

export function startTimer(
  timer: CookingTimerState,
  nowMs = Date.now()
): CookingTimerState {
  if (timer.status === "running") {
    return reconcileTimer(timer, nowMs);
  }

  if (timer.status === "completed" || timer.remainingMs <= 0) {
    return {
      ...timer,
      remainingMs: timer.totalMs,
      deadlineMs: nowMs + timer.totalMs,
      status: "running",
      completedAtMs: null,
      updatedAtMs: nowMs,
    };
  }

  const remainingMs = clamp(timer.remainingMs, 1, timer.totalMs);
  return {
    ...timer,
    remainingMs,
    deadlineMs: nowMs + remainingMs,
    status: "running",
    completedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function pauseTimer(
  timer: CookingTimerState,
  nowMs = Date.now()
): CookingTimerState {
  if (timer.status !== "running") {
    return timer;
  }

  if (timer.deadlineMs === null) {
    const remainingMs = clamp(Math.round(timer.remainingMs), 0, timer.totalMs);
    return {
      ...timer,
      remainingMs,
      deadlineMs: null,
      status: remainingMs === 0 ? "completed" : "paused",
      completedAtMs: remainingMs === 0 ? nowMs : null,
      updatedAtMs: nowMs,
    };
  }

  const rawRemaining = timer.deadlineMs - nowMs;
  const remainingMs = clamp(Math.round(rawRemaining), 0, timer.totalMs);

  if (remainingMs === 0) {
    return {
      ...timer,
      remainingMs: 0,
      deadlineMs: null,
      status: "completed",
      completedAtMs: nowMs,
      updatedAtMs: nowMs,
    };
  }

  return {
    ...timer,
    remainingMs,
    deadlineMs: null,
    status: "paused",
    completedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function resumeTimer(
  timer: CookingTimerState,
  nowMs = Date.now()
): CookingTimerState {
  if (timer.status === "paused" && timer.remainingMs > 0) {
    const remainingMs = clamp(timer.remainingMs, 1, timer.totalMs);
    return {
      ...timer,
      remainingMs,
      deadlineMs: nowMs + remainingMs,
      status: "running",
      completedAtMs: null,
      updatedAtMs: nowMs,
    };
  }

  return startTimer(timer, nowMs);
}

export function resetTimer(
  timer: CookingTimerState,
  nowMs = Date.now()
): CookingTimerState {
  return {
    ...timer,
    remainingMs: timer.totalMs,
    deadlineMs: null,
    status: "idle",
    completedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function adjustTimerDuration(
  timer: CookingTimerState,
  deltaMs: number,
  nowMs = Date.now()
): CookingTimerState {
  if (timer.status === "running" || !Number.isFinite(deltaMs)) {
    return timer;
  }

  const nextTotal = clamp(
    Math.round(timer.totalMs + deltaMs),
    MIN_ADJUST_DURATION_MS,
    MAX_TIMER_DURATION_MS
  );

  return {
    ...timer,
    totalMs: nextTotal,
    remainingMs: nextTotal,
    deadlineMs: null,
    status: "idle",
    completedAtMs: null,
    updatedAtMs: nowMs,
    isCustomDuration: true,
  };
}

export function reconcileTimerMap(
  timers: Record<string, CookingTimerState>,
  nowMs = Date.now()
): { timers: Record<string, CookingTimerState>; changed: boolean } {
  let changed = false;
  let next: Record<string, CookingTimerState> | null = null;

  for (const [id, timer] of Object.entries(timers)) {
    const reconciled = reconcileTimer(timer, nowMs);
    if (reconciled !== timer) {
      if (!next) {
        next = { ...timers };
      }
      next[id] = reconciled;
      changed = true;
    }
  }

  return {
    timers: changed && next ? next : timers,
    changed,
  };
}

export function getTimerDisplaySeconds(timer: CookingTimerState): number {
  if (timer.status === "completed") {
    return 0;
  }
  return Math.ceil(Math.max(0, timer.remainingMs) / 1_000);
}

export function formatTimerDisplay(totalSeconds: number): string {
  const safeSeconds =
    Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;

  if (safeSeconds >= 3_600) {
    const hours = Math.floor(safeSeconds / 3_600);
    const minutes = Math.floor((safeSeconds % 3_600) / 60);
    const seconds = safeSeconds % 60;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function getTimerProgress(timer: CookingTimerState): number {
  if (timer.status === "completed") return 0;
  if (!Number.isFinite(timer.totalMs) || timer.totalMs <= 0) return 0;
  if (!Number.isFinite(timer.remainingMs)) return 0;
  return clamp(timer.remainingMs / timer.totalMs, 0, 1);
}

function resolveTimerLang(lang?: AppLanguage): AppLanguage {
  if (lang) return lang;
  try {
    const { getCurrentLanguage } = require("@/stores/usePreferencesStore") as typeof import("@/stores/usePreferencesStore");
    return getCurrentLanguage();
  } catch {
    return "id";
  }
}

export function getCookingTimerDisplayLabel(
  timer: Pick<CookingTimerState, "source" | "stepNumber" | "label">,
  lang?: AppLanguage
): string {
  const activeLang = resolveTimerLang(lang);
  if (timer.source === "step" && timer.stepNumber !== null) {
    if (/^(Langkah|Step)\s+\d+$/i.test(timer.label.trim())) {
      return activeLang === "en" ? `Step ${timer.stepNumber}` : `Langkah ${timer.stepNumber}`;
    }
    return timer.label;
  }
  if (/^(Timer memasak|Cooking timer)$/i.test(timer.label.trim())) {
    return activeLang === "en" ? "Cooking timer" : "Timer memasak";
  }
  return timer.label;
}

export function formatTimerFinishTime(
  deadlineMs: number | null | undefined,
  lang?: AppLanguage
): string | null {
  if (typeof deadlineMs !== "number" || !Number.isFinite(deadlineMs)) return null;
  const activeLang = resolveTimerLang(lang);
  try {
    return new Date(deadlineMs).toLocaleTimeString(
      activeLang === "en" ? "en-US" : "id-ID",
      { hour: "2-digit", minute: "2-digit", hour12: activeLang === "en" }
    );
  } catch {
    const date = new Date(deadlineMs);
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
}

export function getTimerStatusLabel(
  status: CookingTimerStatus,
  lang?: AppLanguage
): string {
  const activeLang = resolveTimerLang(lang);
  switch (status) {
    case "running":
      return activeLang === "en" ? "Running" : "Berjalan";
    case "paused":
      return activeLang === "en" ? "Paused" : "Dijeda";
    case "completed":
      return activeLang === "en" ? "Done" : "Selesai";
    case "idle":
    default:
      return activeLang === "en" ? "Ready" : "Siap";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sanitizePersistedTimers(
  raw: unknown,
  nowMs = Date.now()
): Record<string, CookingTimerState> {
  if (!isPlainObject(raw)) {
    return {};
  }

  const sourceMap = isPlainObject(raw.timers) ? raw.timers : raw;
  const result: Record<string, CookingTimerState> = {};

  for (const [, value] of Object.entries(sourceMap)) {
    if (!isPlainObject(value)) continue;

    const id = typeof value.id === "string" ? value.id.trim() : "";
    const recipeId = typeof value.recipeId === "string" ? value.recipeId.trim() : "";
    if (!id || id.length > 200 || !recipeId || recipeId.length > 200) continue;

    const source = value.source;
    const status = value.status;
    if (
      typeof source !== "string" ||
      !VALID_SOURCES.has(source as CookingTimerSource) ||
      typeof status !== "string" ||
      !VALID_STATUSES.has(status as CookingTimerStatus)
    ) {
      continue;
    }

    if (typeof value.totalMs !== "number" || !Number.isFinite(value.totalMs) || value.totalMs <= 0) {
      continue;
    }
    if (typeof value.remainingMs !== "number" || !Number.isFinite(value.remainingMs)) {
      continue;
    }

    const totalMs = clamp(Math.round(value.totalMs), MIN_TIMER_DURATION_MS, MAX_TIMER_DURATION_MS);
    const remainingMs = clamp(Math.round(value.remainingMs), 0, totalMs);

    let stepNumber: number | null = null;
    if (source === "step") {
      if (
        typeof value.stepNumber === "number" &&
        Number.isInteger(value.stepNumber) &&
        value.stepNumber > 0
      ) {
        stepNumber = value.stepNumber;
      } else {
        continue;
      }
    }

    let deadlineMs: number | null = null;
    if (status === "running") {
      if (typeof value.deadlineMs !== "number" || !Number.isFinite(value.deadlineMs)) {
        continue;
      }
      deadlineMs = Math.round(value.deadlineMs);
    }

    const completedAtMs =
      status === "completed" &&
      typeof value.completedAtMs === "number" &&
      Number.isFinite(value.completedAtMs)
        ? Math.round(value.completedAtMs)
        : null;

    const updatedAtMs =
      typeof value.updatedAtMs === "number" && Number.isFinite(value.updatedAtMs)
        ? Math.round(value.updatedAtMs)
        : nowMs;

    const fallbackLabel = stepNumber !== null ? `Langkah ${stepNumber}` : "Timer memasak";
    const label =
      typeof value.label === "string" && value.label.trim().length > 0
        ? value.label.trim().slice(0, 80)
        : fallbackLabel;

    const entry: CookingTimerState = {
      id,
      recipeId,
      source: source as CookingTimerSource,
      stepNumber,
      label,
      totalMs,
      remainingMs,
      deadlineMs,
      status: status as CookingTimerStatus,
      completedAtMs,
      updatedAtMs,
      ...(value.isCustomDuration === true ? { isCustomDuration: true } : {}),
    };

    result[id] = reconcileTimer(entry, nowMs);
  }

  return result;
}
