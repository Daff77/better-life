import React, { useState } from "react";
import { Linking, Platform, ScrollView, View } from "react-native";
import { Mascot, useTunasMode } from "@/components/ui/Mascot";
import { useStepCelebration } from "@/hooks/useStepCelebration";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AnimatedNumber,
  AppText,
  Button,
  Header,
  LineIcon,
  ListRow,
  ProgressBar,
  RowIcon,
  StatusPill,
  Surface,
} from "@/components/ui";
import { useActivityIdentity, useActivityStats } from "@/hooks/useActivityQuery";
import { TrackingStatus, useStepTrackerStore } from "@/stores/useStepTrackerStore";
import { formatNumber, useTranslation, type TranslationKey } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

function trackingDescription(
  status: TrackingStatus,
  historyAvailable: boolean,
  error: string | null,
  t: (key: TranslationKey) => string
) {
  if (Platform.OS === "web") return t("steps.descWeb");
  if (status === "tracking") {
    if (historyAvailable) {
      return Platform.OS === "ios"
        ? t("steps.descTrackingHistoryIos")
        : t("steps.descTrackingHistoryAndroid");
    }
    return t("steps.descTrackingLive");
  }
  if (status === "history-only") return t("steps.descHistoryOnly");
  if (status === "build-required") return t("steps.descBuildRequired");
  if (status === "unavailable") {
    return Platform.OS === "android"
      ? t("steps.descUnavailableAndroid")
      : t("steps.descUnavailableOther");
  }
  if (status === "denied" || status === "blocked") return t("steps.descDenied");
  return error ?? t("steps.descDefault");
}

export default function StepsScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const activity = useActivityStats();
  const { account, date } = useActivityIdentity();
  const { status, enabled, historyAvailable, error, requestTracking, stopTracking } =
    useStepTrackerStore();
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const tunasMode = useTunasMode();
  const steps = activity.data?.steps ?? 0;
  const goal = activity.data?.stepGoal ?? 6000;
  const stepCelebrationKey = useStepCelebration(steps, goal, activity.isSuccess);
  const reachedGoal = goal > 0 && steps >= goal;
  const stepsBubbleText = reachedGoal
    ? t("tunas.bubble.stepsReached", {
        steps: formatNumber(steps, language),
        goal: formatNumber(goal, language),
      })
    : t("tunas.bubble.stepsProgress", {
        steps: formatNumber(steps, language),
        goal: formatNumber(goal, language),
        remaining: formatNumber(Math.max(0, goal - steps), language),
      });
  const busy = status === "checking";
  const unsupported =
    (status === "unavailable" && Platform.OS !== "android") ||
    status === "build-required" || Platform.OS === "web";
  const active = status === "tracking" || status === "history-only";
  const description = trackingDescription(status, historyAvailable, error, t);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/settings" as any);
    }
  };

  const sensorProviderLabel =
    Platform.OS === "ios"
      ? t("steps.providerIos")
      : Platform.OS === "android"
      ? t("steps.providerAndroid")
      : t("steps.providerWeb");

  const permissionStatusText =
    Platform.OS === "web"
      ? t("steps.statusWeb")
      : status === "build-required"
      ? t("steps.statusUnavailable")
      : status === "tracking"
      ? t("steps.statusTracking")
      : status === "history-only"
      ? t("steps.statusHistoryOnly")
      : status === "denied"
      ? t("steps.statusDenied")
      : status === "blocked"
      ? t("steps.statusBlocked")
      : status === "unavailable"
      ? Platform.OS === "android"
        ? t("steps.statusNeedHc")
        : t("steps.statusUnavailable")
      : status === "checking"
      ? t("steps.statusChecking")
      : t("steps.statusReady");

  const permissionTone =
    active
      ? "good"
      : status === "denied" || status === "blocked"
      ? "bad"
      : status === "unavailable"
      ? "warn"
      : "plain";

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header
        onBack={handleBack}
        title={t("steps.title")}
        rightComponent={<StatusPill label={permissionStatusText} tone={permissionTone} />}
      />
      <ScrollView
        contentContainerStyle={{
          paddingVertical: 12,
          gap: 20,
          width: "100%",
          paddingBottom: 64,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Surface style={{ gap: 12 }}>
          {activity.isPending ? (
            <AppText
              weight="bold"
              className="text-[36px] text-ink"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {t("steps.loading")}
            </AppText>
          ) : (
            <AnimatedNumber
              value={steps}
              accessibilityLabel={t("steps.stepsTodayA11y", { count: formatNumber(steps, language) })}
              formatter={(v) => formatNumber(Math.round(v), language)}
              duration={420}
              weight="bold"
              className="text-[36px] text-ink"
              style={{ fontVariant: ["tabular-nums"] }}
            />
          )}
          <AppText className="text-muted" style={{ fontVariant: ["tabular-nums"] }}>
            {t("steps.dailyGoal", { goal: formatNumber(goal, language) })}
          </AppText>
          <ProgressBar progress={Math.min(100, (steps / Math.max(1, goal)) * 100)} />
          {activity.isError && (
            <>
              <AppText accessibilityRole="alert" className="text-bad text-sm">
                {t("steps.loadError")}
              </AppText>
              <Button
                title={t("steps.reload")}
                variant="outline"
                onPress={() => void activity.refetch()}
              />
            </>
          )}
        </Surface>
        <Surface style={{ gap: 12 }}>
          <View className="flex-row items-center gap-3">
            <View className="flex-1 min-w-0 gap-2">
              <AppText weight="semibold" className="text-[18px] text-ink">
                {active ? t("steps.trackingActive") : t("steps.trackingAuto")}
              </AppText>
              <AppText className="text-muted leading-5" accessibilityLiveRegion="polite">
                {busy ? t("steps.checkingPerms") : description}
              </AppText>
            </View>
            <Mascot
              key={stepCelebrationKey ?? `${account}:${date}:${goal}`}
              pose={reachedGoal ? "reach" : "runner"}
              size={80}
              motion={stepCelebrationKey ? "celebrate" : undefined}
              bubbleText={activity.isSuccess ? stepsBubbleText : undefined}
              bubbleAlign="right"
              touchFeedback
            />
          </View>
          {stepCelebrationKey && tunasMode === "active" && (
            <AppText
              accessibilityLiveRegion="polite"
              weight="semibold"
              className="text-[12.5px] text-primary-text"
            >
              {t("home.stepsGoalCelebration", {
                steps: formatNumber(steps, language),
                goal: formatNumber(goal, language),
              })}
            </AppText>
          )}
          {!unsupported && !active && (
            <Button
              title={
                status === "blocked"
                  ? t("steps.btnOpenPermSettings")
                  : status === "unavailable"
                    ? t("steps.btnRetryHc")
                    : t("steps.btnEnable")
              }
              loading={busy}
              onPress={() => {
                setSettingsError(null);
                if (status === "blocked")
                  void Linking.openSettings().catch(() =>
                    setSettingsError(t("steps.errOpenSettings"))
                  );
                else requestTracking();
              }}
            />
          )}
          {settingsError && (
            <AppText accessibilityRole="alert" className="text-bad text-sm">
              {settingsError}
            </AppText>
          )}
          {enabled && !busy && Platform.OS !== "web" && (
            <Button title={t("steps.btnStop")} variant="ghost" onPress={stopTracking} />
          )}
          {active && Platform.OS === "android" && (
            <AppText className="text-[12px] text-muted leading-4">
              {historyAvailable ? t("steps.hcConnectedNote") : t("steps.hcConnectPrompt")}
            </AppText>
          )}
          {status === "tracking" && !historyAvailable && Platform.OS === "android" && (
            <Button title={t("steps.btnConnectHc")} variant="outline" onPress={requestTracking} />
          )}
        </Surface>

        <Surface dense>
          <AppText weight="semibold" className="text-[15px] text-ink px-4 pt-3 pb-1">
            {t("steps.sectionSensors")}
          </AppText>
          <ListRow
            first
            last={Platform.OS === "web"}
            leading={<RowIcon icon="steps" tone="green" />}
            title={t("steps.sourceTitle")}
            caption={sensorProviderLabel}
          />
          {Platform.OS !== "web" && (
            <>
              <ListRow
                leading={<RowIcon icon="shield" tone={active ? "accent" : "plain"} />}
                title={t("steps.permStatusTitle")}
                caption={permissionStatusText}
              />
              <ListRow
                last
                onPress={() => {
                  setSettingsError(null);
                  void Linking.openSettings().catch(() =>
                    setSettingsError(t("steps.errOpenSettings"))
                  );
                }}
                accessibilityLabel={t("steps.systemSettingsA11y")}
                leading={<RowIcon icon="settings" tone="plain" />}
                title={t("steps.systemSettingsTitle")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />
            </>
          )}
        </Surface>
      </ScrollView>
    </ScreenWrapper>
  );
}
