import React, { useState } from "react";
import { Linking, Platform, ScrollView, View } from "react-native";
import { Mascot } from "@/components/ui/Mascot";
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
import { useActivityStats } from "@/hooks/useActivityQuery";
import { TrackingStatus, useStepTrackerStore } from "@/stores/useStepTrackerStore";

function trackingDescription(
  status: TrackingStatus,
  historyAvailable: boolean,
  error: string | null
) {
  if (Platform.OS === "web")
    return "Aktifkan pelacakan di aplikasi Better Life di HP. Langkah akan muncul otomatis di sini.";
  if (status === "tracking") {
    if (historyAvailable) {
      return Platform.OS === "ios"
        ? "Sensor aktif. Riwayat hari ini dibaca dari Gerak & Kebugaran saat aplikasi dibuka."
        : "Sensor aktif. Hitungan diperbarui otomatis setiap beberapa detik. Riwayat Health Connect bisa terlambat.";
    }
    return "Sensor aktif selama aplikasi terbuka.";
  }
  if (status === "history-only")
    return "Langkah diperbarui otomatis dari Health Connect.";
  if (status === "build-required")
    return "Buka Better Life di aplikasi Android untuk menghitung langkah.";
  if (status === "unavailable")
    return Platform.OS === "android"
      ? "Izinkan Better Life membaca langkah dari Health Connect."
      : "Penghitung langkah tidak tersedia di perangkat ini.";
  if (status === "denied" || status === "blocked")
    return "Izinkan akses aktivitas fisik untuk menghitung langkah otomatis.";
  return (
    error ??
    "Izinkan Better Life membaca aktivitas fisik untuk menghitung langkah harian."
  );
}

export default function StepsScreen() {
  const router = useRouter();
  const activity = useActivityStats();
  const { status, enabled, historyAvailable, error, requestTracking, stopTracking } =
    useStepTrackerStore();
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const steps = activity.data?.steps ?? 0;
  const goal = activity.data?.stepGoal ?? 6000;
  const busy = status === "checking";
  const unsupported =
    (status === "unavailable" && Platform.OS !== "android") ||
    status === "build-required" || Platform.OS === "web";
  const active = status === "tracking" || status === "history-only";
  const description = trackingDescription(status, historyAvailable, error);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/settings" as any);
    }
  };

  const sensorProviderLabel =
    Platform.OS === "ios"
      ? "Apple CoreMotion (Gerak & Kebugaran)"
      : Platform.OS === "android"
      ? "Pedometer perangkat & Health Connect"
      : "Peramban web (ringkasan dari ponsel)";

  const permissionStatusText =
    status === "tracking"
      ? "Aktif otomatis"
      : status === "history-only"
      ? "Health Connect aktif"
      : status === "denied"
      ? "Izin ditolak"
      : status === "blocked"
      ? "Izin diblokir di OS"
      : status === "unavailable"
      ? Platform.OS === "android"
        ? "Perlu izin Health Connect"
        : "Tidak tersedia"
      : status === "checking"
      ? "Memeriksa..."
      : "Siap diaktifkan";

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
        title="Langkah dan perangkat"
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
              Memuat…
            </AppText>
          ) : (
            <AnimatedNumber
              value={steps}
              accessibilityLabel={`${steps.toLocaleString("id-ID")} langkah hari ini`}
              formatter={(v) => Math.round(v).toLocaleString("id-ID")}
              duration={420}
              weight="bold"
              className="text-[36px] text-ink"
              style={{ fontVariant: ["tabular-nums"] }}
            />
          )}
          <AppText className="text-muted" style={{ fontVariant: ["tabular-nums"] }}>
            Target {goal.toLocaleString("id-ID")} langkah per hari
          </AppText>
          <ProgressBar progress={Math.min(100, (steps / Math.max(1, goal)) * 100)} />
          {activity.isError && (
            <>
              <AppText accessibilityRole="alert" className="text-bad text-sm">
                Data belum bisa dimuat.
              </AppText>
              <Button
                title="Muat ulang"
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
                {active ? "Pelacakan aktif" : "Pelacakan otomatis"}
              </AppText>
              <AppText className="text-muted leading-5" accessibilityLiveRegion="polite">
                {busy ? "Memeriksa izin dan sensor…" : description}
              </AppText>
            </View>
            <Mascot pose={goal > 0 && steps >= goal ? "reach" : "runner"} size={80} />
          </View>
          {!unsupported && !active && (
            <Button
              title={
                status === "blocked"
                  ? "Buka pengaturan izin"
                  : status === "unavailable"
                    ? "Coba Health Connect lagi"
                    : "Aktifkan pelacakan langkah"
              }
              loading={busy}
              onPress={() => {
                setSettingsError(null);
                if (status === "blocked")
                  void Linking.openSettings().catch(() =>
                    setSettingsError(
                      "Pengaturan tidak bisa dibuka. Buka izin Better Life dari pengaturan HP."
                    )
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
            <Button title="Hentikan pelacakan" variant="ghost" onPress={stopTracking} />
          )}
          {active && Platform.OS === "android" && (
            <AppText className="text-[12px] text-muted leading-4">
              {historyAvailable
                ? "Saat aplikasi dibuka kembali, langkah yang tercatat di Health Connect ikut dihitung."
                : "Hubungkan Health Connect untuk melengkapi langkah saat aplikasi ditutup."}
            </AppText>
          )}
          {status === "tracking" && !historyAvailable && Platform.OS === "android" && (
            <Button title="Hubungkan Health Connect" variant="outline" onPress={requestTracking} />
          )}
        </Surface>

        <Surface dense>
          <AppText weight="semibold" className="text-[15px] text-ink px-4 pt-3 pb-1">
            Sensor & izin perangkat
          </AppText>
          <ListRow
            first
            leading={<RowIcon icon="steps" tone="green" />}
            title="Sumber langkah"
            caption={sensorProviderLabel}
          />
          <ListRow
            leading={<RowIcon icon="shield" tone={active ? "accent" : "plain"} />}
            title="Status izin aktivitas"
            caption={permissionStatusText}
          />
          <ListRow
            last
            onPress={() => {
              setSettingsError(null);
              if (Platform.OS === "web") {
                setSettingsError(
                  "Buka pengaturan situs browser atau aplikasi Better Life di HP untuk mengatur izin sensor langkah."
                );
                return;
              }
              void Linking.openSettings().catch(() =>
                setSettingsError(
                  "Pengaturan tidak bisa dibuka. Buka izin Better Life dari pengaturan HP."
                )
              );
            }}
            accessibilityLabel="Buka pengaturan izin perangkat"
            leading={<RowIcon icon="settings" tone="plain" />}
            title="Pengaturan izin sistem"
            trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
          />
        </Surface>
      </ScrollView>
    </ScreenWrapper>
  );
}
