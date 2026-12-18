import { useMemo, useSyncExternalStore } from "react";
import { getActivityDateSnapshot, subscribeActivityDate } from "@/lib/activityDateClock";
import { useAuthStore } from "@/stores/useAuthStore";

export function useActivityIdentity(): { account: string; date: string } {
  const account = useAuthStore((s) => s.user?.id || s.user?.email || "guest");
  const date = useSyncExternalStore(
    subscribeActivityDate,
    getActivityDateSnapshot,
    getActivityDateSnapshot
  );

  return useMemo(() => ({ account, date }), [account, date]);
}
