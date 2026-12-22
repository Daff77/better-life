import { Platform } from "react-native";
import Constants from "expo-constants";
import { Pedometer } from "expo-sensors";

export type StepAccess =
  "ready" | "denied" | "blocked" | "unavailable" | "build-required" | "history-only";

export async function stepAccess(request: boolean): Promise<StepAccess> {
  if (Platform.OS === "web") return "unavailable";
  if (Platform.OS === "android" && Constants.executionEnvironment === "storeClient")
    return "build-required";
  if (!(await Pedometer.isAvailableAsync())) {
    // Health Connect can still provide steps from a paired wearable.
    return Platform.OS === "android" ? "history-only" : "unavailable";
  }
  const existing = await Pedometer.getPermissionsAsync();
  const permission = request && !existing.granted && existing.canAskAgain
    ? await Pedometer.requestPermissionsAsync()
    : existing;
  if (!permission.granted) return permission.canAskAgain ? "denied" : "blocked";
  return "ready";
}

export async function readStepHistory(
  start: Date,
  end: Date,
  request = false
): Promise<number | null> {
  if (Platform.OS === "ios") return (await Pedometer.getStepCountAsync(start, end)).steps;
  if (Platform.OS !== "android" || Constants.executionEnvironment === "storeClient")
    return null;
  // Load only on Android: this module requires a native Health Connect build.
  const health =
    require("react-native-health-connect") as typeof import("react-native-health-connect");
  if (!(await health.initialize())) return null;
  const canReadSteps = (p: { accessType: string; recordType: string }) =>
    p.accessType === "read" && p.recordType === "Steps";
  if (!(await health.getGrantedPermissions()).some(canReadSteps)) {
    if (!request) return null;
    const granted = await health.requestPermission([{ accessType: "read", recordType: "Steps" }]);
    if (!granted.some(canReadSteps)) return null;
  }
  const result = await health.aggregateRecord({
    recordType: "Steps",
    timeRangeFilter: {
      operator: "between",
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    },
  });
  return result.COUNT_TOTAL ?? 0;
}

export function watchSteps(callback: (steps: number) => void) {
  let lastSteps = 0;
  // Expo Sensors 58 maps the Android counter's initial snapshot to 1 on each
  // subscription. Exclude that offset so a refresh while stationary adds zero.
  const offset = Platform.OS === "android" ? 1 : 0;
  return Pedometer.watchStepCount((result) => {
    const steps = result?.steps - offset;
    if (!Number.isSafeInteger(steps) || steps <= lastSteps) return;
    lastSteps = steps;
    callback(steps);
  });
}
