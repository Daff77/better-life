import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import type { TunasMode } from "@/lib/schemas";

export interface HapticGateOptions {
  tunasMode: TunasMode;
  reducedMotion: boolean | null;
}

export function canTriggerTunasHaptic({ tunasMode, reducedMotion }: HapticGateOptions): boolean {
  if (Platform.OS === "web") return false;
  return tunasMode === "active" && reducedMotion === false;
}

/**
 * Fires a single light impact haptic for confirmed user-initiated milestones
 * (e.g., confirmed water add). Never throws on unsupported hardware or web.
 */
export function triggerLightHaptic(options: HapticGateOptions): void {
  if (!canTriggerTunasHaptic(options)) return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // Non-fatal on devices without haptic hardware
  }
}
