import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatLocalDateKey } from "@better-life/shared";
import { streakApi, type StreakSummarySnapshot } from "@/lib/api/streakApi";
import { notificationScheduler } from "@/lib/notificationScheduler";
import { useReminderStore } from "@/stores/useReminderStore";
import { useJournalStore } from "@/stores/useJournalStore";
import { getCurrentLanguage } from "@/lib/i18n";
import { accountRevision } from "@/lib/accountScope";
import {
  attachActivitySyncBridge,
  STREAK_QUERY_KEY,
  useActivityIdentity,
} from "./useActivityQuery";

export { STREAK_QUERY_KEY };

export const STREAK_STALE_TIME_MS = 30_000;

export const streakQueryKey = (account: string, date: string) => [
  ...STREAK_QUERY_KEY,
  "summary",
  account,
  date,
];

export const streakCalendarQueryKey = (account: string, month: string, date: string) => [
  ...STREAK_QUERY_KEY,
  "calendar",
  account,
  month,
  date,
];

let lastKnownTodayStatus: {
  todayDate: string;
  todayCompleted: boolean;
  currentStreak: number;
} | null = null;

export function syncSmartStreakReminderFromSummary(summary: {
  today: string;
  todayStatus: "active" | "pending";
  currentStreak: number;
}): void {
  lastKnownTodayStatus = {
    todayDate: summary.today,
    todayCompleted: summary.todayStatus === "active",
    currentStreak: summary.currentStreak,
  };
  const reminder = useReminderStore.getState();
  void notificationScheduler.syncStreakReminder({
    masterEnabled: reminder.masterEnabled,
    enabled: Boolean(reminder.streakReminderEnabled),
    time: reminder.streakReminderTime || "20:00",
    todayCompleted: summary.todayStatus === "active",
    todayDate: summary.today,
    currentStreak: summary.currentStreak,
    lang: getCurrentLanguage(),
  });
}

export async function triggerStreakReminderReconcile(): Promise<void> {
  const revision = accountRevision();
  const reminder = useReminderStore.getState();
  const todayDate = formatLocalDateKey(new Date());
  if (!reminder.masterEnabled || !reminder.streakReminderEnabled) {
    await notificationScheduler.cancelStreakReminder();
    return;
  }
  if (lastKnownTodayStatus && lastKnownTodayStatus.todayDate === todayDate) {
    await notificationScheduler.syncStreakReminder({
      masterEnabled: reminder.masterEnabled,
      enabled: true,
      time: reminder.streakReminderTime || "20:00",
      todayCompleted: lastKnownTodayStatus.todayCompleted,
      todayDate,
      currentStreak: lastKnownTodayStatus.currentStreak,
      lang: getCurrentLanguage(),
    });
    return;
  }
  try {
    const { useAuthStore } = require("@/stores/useAuthStore") as typeof import("@/stores/useAuthStore");
    const user = useAuthStore.getState().user;
    const account = user?.id || user?.email;
    if (!account) {
      await notificationScheduler.cancelStreakReminder();
      return;
    }
    const localSummary = await streakApi.computeLocalStreakSummary(account, todayDate);
    if (revision === accountRevision()) syncSmartStreakReminderFromSummary(localSummary);
  } catch {
    // Non-fatal
  }
}

export function resetStreakReminderCache(): void {
  lastKnownTodayStatus = null;
}

export function useStreakSummary() {
  const { account, date } = useActivityIdentity();
  return useQuery<StreakSummarySnapshot>({
    queryKey: streakQueryKey(account, date),
    queryFn: () => streakApi.getStreakSummary(account, date),
    networkMode: "always",
    staleTime: STREAK_STALE_TIME_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

// Mount once in the authenticated layout. Screens only subscribe to the query.
export function useStreakEffects() {
  const query = useStreakSummary();
  const { date } = useActivityIdentity();
  const client = useQueryClient();
  const journals = useJournalStore((s) => s.journals);
  const masterEnabled = useReminderStore((s) => s.masterEnabled);
  const streakReminderEnabled = useReminderStore((s) => Boolean(s.streakReminderEnabled));
  const streakReminderTime = useReminderStore((s) => s.streakReminderTime || "20:00");
  const prevJournalsRef = useRef(journals);

  useEffect(() => attachActivitySyncBridge(client), [client]);

  // Refresh streak promptly after local meal add/edit/delete/clear operations
  useEffect(() => {
    if (prevJournalsRef.current === journals) return;
    prevJournalsRef.current = journals;
    void client.invalidateQueries({ queryKey: STREAK_QUERY_KEY });
  }, [journals, client]);

  // Keep smart opt-in streak reminder synchronized with settings & today's status
  useEffect(() => {
    if (!query.data || query.data.today !== date) return;
    syncSmartStreakReminderFromSummary(query.data);
  }, [
    query.data,
    date,
    masterEnabled,
    streakReminderEnabled,
    streakReminderTime,
  ]);

  return query;
}

export function useStreakMonthCalendar(month: string) {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();

  useEffect(() => attachActivitySyncBridge(client), [client]);

  return useQuery({
    queryKey: streakCalendarQueryKey(account, month, date),
    queryFn: () => streakApi.getMonthCalendar(account, month, date),
    networkMode: "always",
    staleTime: STREAK_STALE_TIME_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}
