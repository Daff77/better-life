import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

function readIsActive(): boolean {
  if (Platform.OS === "web" && typeof document !== "undefined") {
    return document.visibilityState !== "hidden";
  }
  return AppState.currentState === "active";
}

/**
 * Tracks whether the app is currently foregrounded (AppState active on native,
 * document visible on web). Used to cancel running animations in the background.
 */
export function useAppActive(): boolean {
  const [active, setActive] = useState<boolean>(readIsActive);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setActive(next === "active");
    });

    const onVisibilityChange = () => {
      if (typeof document !== "undefined") {
        setActive(document.visibilityState !== "hidden");
      }
    };

    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    return () => {
      sub.remove();
      if (Platform.OS === "web" && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
    };
  }, []);

  return active;
}
