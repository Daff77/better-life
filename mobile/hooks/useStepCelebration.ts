import { useEffect, useRef, useState } from "react";
import { useIsFocused } from "expo-router";
import { useActivityIdentity } from "./useActivityQuery";
import { useAppActive } from "./useAppActive";
import { useLiveReducedMotion } from "./useLiveReducedMotion";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { canAnimateTunas, markGoalCelebrated, shouldCelebrateGoalTransition } from "@/lib/tunasState";

// Only the visible screen can claim a crossing. A restored total is a baseline.
export function useStepCelebration(steps: number, goal: number, ready: boolean) {
  const { account, date } = useActivityIdentity();
  const identity = JSON.stringify([account, date, goal]);
  const visible = canAnimateTunas({
    tunasMode: usePreferencesStore(s => s.preferences.tunasMode),
    reducedMotion: useLiveReducedMotion(),
    screenFocused: useIsFocused(),
    appActive: useAppActive(),
  }) && ready;
  const previous = useRef<number | null>(null);
  const [winner, setWinner] = useState<string | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    previous.current = null;
    setWinner(null);
    return () => { generation.current++; };
  }, [identity, visible]);

  useEffect(() => {
    if (!visible) return;
    const before = previous.current;
    previous.current = steps;
    if (!shouldCelebrateGoalTransition({
      previousValue: before, nextValue: steps, goal, alreadyCelebrated: false,
    })) return;
    const current = generation.current;
    void markGoalCelebrated("steps", date, goal).then(claimed => {
      if (claimed && current === generation.current) setWinner(identity);
    });
  }, [visible, steps, goal, date, identity]);

  return visible && steps >= goal && winner === identity ? identity : null;
}
