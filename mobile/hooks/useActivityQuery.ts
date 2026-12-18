import { useEffect, useRef } from "react";
import {
  focusManager,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
  UseQueryResult,
} from "@tanstack/react-query";
import { activityApi, subscribeActivityServerSync } from "@/lib/api/activityApi";
import { withSteps } from "@/lib/activityDomain";
import { analyticsApi } from "@/lib/api/analyticsApi";
import { subscribeBackgroundSyncRefresh } from "@/lib/backgroundSync";
import { subscribeJournalServerSync } from "@/lib/journalSync";
import { ActivityStats } from "@/lib/schemas";
import { useActivityIdentity } from "./useActivityIdentity";

export { useActivityIdentity };

export const ACTIVITY_QUERY_KEY = ["activity", "stats"];
export const WEEKLY_SUMMARY_QUERY_KEY = ["analytics", "weekly-summary"];
export const WEEKLY_SUMMARY_STALE_TIME_MS = 45_000;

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

interface QueryBridgeEntry {
  refCount: number;
  cleanup: () => void;
}

const queryBridges = new WeakMap<QueryClient, QueryBridgeEntry>();

export function attachActivitySyncBridge(client: QueryClient): () => void {
  let entry = queryBridges.get(client);
  if (!entry) {
    const unsubActivity = subscribeActivityServerSync((syncAccount, syncDate, stats, meta) => {
      client.setQueryData(
        activityQueryKey(syncAccount, syncDate),
        (previous: ActivityStats | undefined) => {
          const next =
            meta?.source === "sensor" && previous && previous.steps > stats.steps
              ? withSteps(stats, previous.steps)
              : stats;
          if (
            previous &&
            previous.steps === next.steps &&
            previous.stepGoal === next.stepGoal &&
            previous.exerciseCalories === next.exerciseCalories &&
            previous.exerciseDurationMinutes === next.exerciseDurationMinutes &&
            previous.waterGlasses === next.waterGlasses &&
            previous.waterGoal === next.waterGoal
          ) {
            return previous;
          }
          return next;
        }
      );
      if (meta?.affectsWeeklySummary !== false) {
        void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
      }
    });
    const unsubJournal = subscribeJournalServerSync(() => {
      void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
    });
    const unsubBg = subscribeBackgroundSyncRefresh(() => {
      focusManager.setFocused(true);
      void client.invalidateQueries({ queryKey: ACTIVITY_QUERY_KEY });
      void client.invalidateQueries({ queryKey: WEEKLY_SUMMARY_QUERY_KEY });
    });
    entry = {
      refCount: 0,
      cleanup: () => {
        unsubActivity();
        unsubJournal();
        unsubBg();
      },
    };
    queryBridges.set(client, entry);
  }

  entry.refCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = queryBridges.get(client);
    if (!current) return;
    current.refCount -= 1;
    if (current.refCount <= 0) {
      queryBridges.delete(client);
      current.cleanup();
    }
  };
}

export function useActivityStats(): UseQueryResult<ActivityStats, Error>;
export function useActivityStats<TData>(
  select: (data: ActivityStats) => TData
): UseQueryResult<TData, Error>;
export function useActivityStats<TData = ActivityStats>(
  select?: (data: ActivityStats) => TData
) {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();

  useEffect(() => attachActivitySyncBridge(client), [client]);

  return useQuery({
    queryKey: activityQueryKey(account, date),
    queryFn: () => activityApi.getActivityStats(account, date),
    select,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useWeeklySummary() {
  const { account, date } = useActivityIdentity();
  const client = useQueryClient();

  useEffect(() => attachActivitySyncBridge(client), [client]);

  return useQuery({
    queryKey: weeklySummaryQueryKey(account, date),
    queryFn: () => analyticsApi.getWeeklySummary(date),
    staleTime: WEEKLY_SUMMARY_STALE_TIME_MS,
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

/**
 * Triggers a deduplicated weekly-summary refetch only when nutrition inputs
 * (`journals` or `targetCalories`) change after initial mount.
 */
export function useRefetchWeeklySummaryOnNutritionChange(
  refetchWeeklySummary: (options?: { cancelRefetch?: boolean }) => Promise<unknown>,
  journals: unknown,
  targetCalories: number | undefined
): void {
  const prevDepsRef = useRef<{
    journals: unknown;
    targetCalories: number | undefined;
  } | null>(null);

  useEffect(() => {
    if (!prevDepsRef.current) {
      prevDepsRef.current = { journals, targetCalories };
      return;
    }
    const changed =
      prevDepsRef.current.journals !== journals ||
      prevDepsRef.current.targetCalories !== targetCalories;
    prevDepsRef.current = { journals, targetCalories };
    if (changed) {
      void refetchWeeklySummary({ cancelRefetch: false });
    }
  }, [journals, targetCalories, refetchWeeklySummary]);
}
