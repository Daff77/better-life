import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

// Share one system listener across all visible illustrations. Unknown stays still.
let reduced: boolean | null = null;
const listeners = new Set<() => void>();
let subscription: ReturnType<typeof AccessibilityInfo.addEventListener> | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    const update = (value: boolean) => {
      reduced = value;
      listeners.forEach((notify) => notify());
    };
    const current = AccessibilityInfo.addEventListener("reduceMotionChanged", update);
    subscription = current;
    const initialize = (value: boolean) => {
      if (subscription === current && reduced === null) update(value);
    };
    AccessibilityInfo.isReduceMotionEnabled().then(initialize, () => initialize(true));
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      subscription?.remove();
      subscription = undefined;
      reduced = null;
    }
  };
}

export function useLiveReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => reduced,
    () => null
  );
}
