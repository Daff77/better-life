import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { focusManager, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { activityApi, subscribeActivityServerSync } from "@/lib/api/activityApi";
import { analyticsApi } from "@/lib/api/analyticsApi";
import { activityDateKey } from "@/lib/activityDomain";
import { subscribeBackgroundSyncRefresh } from "@/lib/backgroundSync";
import { subscribeJournalServerSync } from "@/lib/journalSync";
import { useAuthStore } from "@/stores/useAuthStore";

export const ACTIVITY_QUERY_KEY = ["activity", "stats"];
export const WEEKLY_SUMMARY_QUERY_KEY = ["analytics", "weekly-summary"];
export const activityQueryKey = (account: string, date: string) => [
  ...ACTIVITY_QUERY_KEY,
  account,
  date,
];
export const weeklySummaryQueryKey = (account: string, date: string) => [
  ...WEEKLY_SUMMARY_QUERY_KEY,
  account,
  date,
];

export function useActivityIdentity() {
  const account = useAuthStore((s) => s.user?.id || s.user?.email || "guest");
  const [date, setDate] = useState(activityDateKey);
  useEffect(() => {
    const refresh = () => setDate(activityDateKey());
    const timer = setInterval(refresh, 1000);
    const subscription = AppState.addEventListener("change", refresh);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  return { account, date };
}

export function useActivityStats() {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();

  useEffect(() => {
    const unsubActivity = subscribeActivityServerSync((syncAccount, syncDate, stats) => {
      client.setQueryData(activityQueryKey(syncAccount, syncDate), stats);
      void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
    });
    const unsubBg = subscribeBackgroundSyncRefresh(() => {
      focusManager.setFocused(true);
      void client.invalidateQueries({ queryKey: ACTIVITY_QUERY_KEY });
      void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
    });
    return () => {
      unsubActivity();
      unsubBg();
    };
  }, [client]);

  return useQuery({
    queryKey: activityQueryKey(account, date),
    queryFn: () => activityApi.getActivityStats(account, date),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useWeeklySummary() {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();

  useEffect(() => {
    const invalidate = () => {
      void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
    };
    const unsubJournal = subscribeJournalServerSync(invalidate);
    const unsubActivity = subscribeActivityServerSync(invalidate);
    return () => {
      unsubJournal();
      unsubActivity();
    };
  }, [client]);

  return useQuery({
    queryKey: weeklySummaryQueryKey(account, date),
    queryFn: () => analyticsApi.getWeeklySummary(),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useSetStepsMutation() {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: { account: string; date: string; total: number }) =>
      activityApi.setManualSteps(input.account, input.date, input.total),
    onSuccess: (stats, input) => {
      client.setQueryData(activityQueryKey(input.account, input.date), stats);
      void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
    },
  });
  return {
    ...mutation,
    mutateAsync: (total: number) => mutation.mutateAsync({ account, date, total }),
  };
}

export function useAddWaterMutation() {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: { account: string; date: string; glasses: number }) =>
      activityApi.addWater(input.account, input.date, input.glasses),
    onSuccess: (stats, input) => {
      client.setQueryData(activityQueryKey(input.account, input.date), stats);
      void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
    },
  });
  return {
    ...mutation,
    mutate: (glasses = 1) => mutation.mutate({ account, date, glasses }),
  };
}
