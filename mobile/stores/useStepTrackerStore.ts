import { create } from "zustand";
import { StepAccess } from "@/lib/stepSensor";

export type TrackingStatus =
  StepAccess | "idle" | "checking" | "tracking" | "paused" | "error";

export const useStepTrackerStore = create<{
  status: TrackingStatus;
  enabled: boolean;
  historyAvailable: boolean;
  error: string | null;
  requestVersion: number;
  refreshVersion: number;
  command: "enable" | "disable";
  requestTracking: () => void;
  stopTracking: () => void;
}>((set) => ({
  status: "idle",
  enabled: false,
  historyAvailable: false,
  error: null,
  requestVersion: 0,
  refreshVersion: 0,
  command: "enable",
  requestTracking: () =>
    set((s) => s.status === "tracking" && s.historyAvailable
      ? { refreshVersion: s.refreshVersion + 1 }
      : { requestVersion: s.requestVersion + 1, command: "enable" }),
  stopTracking: () =>
    set((s) => ({ requestVersion: s.requestVersion + 1, command: "disable" })),
}));
