import React, { useState } from "react";
import { Linking, Platform, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { AnimatedNumber, AppText, Button, Header, Input, ProgressBar, Surface } from "@/components/ui";
import {
  useActivityIdentity,
  useActivityStats,
  useSetStepsMutation,
} from "@/hooks/useActivityQuery";
import { TrackingStatus, useStepTrackerStore } from "@/stores/useStepTrackerStore";

function trackingDescription(
  status: TrackingStatus,
  historyAvailable: boolean,
  error: string | null
) {
  if (Platform.OS === "web")
    return "Sensor langkah tersedia di aplikasi ponsel. Isi total langkah secara manual.";
  if (status === "tracking") {
    if (historyAvailable) {
      return Platform.OS === "ios"
        ? "Sensor aktif. Riwayat hari ini dibaca dari Gerak & Kebugaran saat aplikasi dibuka."
        : "Sensor aktif. Hitungan diperbarui otomatis setiap beberapa detik. Riwayat Health Connect bisa terlambat.";
    }
    return "Sensor aktif selama aplikasi terbuka.";
  }
  if (status === "history-only")
    return "Langkah dibaca dari Health Connect saat aplikasi dibuka. Perbarui untuk membaca data terbaru.";
  if (status === "build-required")
    return "Pelacakan otomatis memerlukan build aplikasi Android.";
  if (status === "unavailable")
    return Platform.OS === "android"
      ? "Sensor tidak tersedia. Izinkan akses ke riwayat Health Connect atau isi total harian manual."
      : "Sensor tidak tersedia. Catat total harian secara manual.";
  if (status === "denied" || status === "blocked")
    return "Izinkan akses aktivitas fisik untuk menghitung langkah otomatis.";
  return (
    error ??
    "Aktifkan penghitung langkah otomatis atau masukkan manual."
  );
}

function ManualStepsForm({ disabled }: { disabled: boolean }) {
  const mutation = useSetStepsMutation();
  const [input, setInput] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);

  const save = async () => {
    if (disabled || mutation.isPending) return;
    setMessage(null);
    const trimmed = input.trim();
    const numeric = Number(trimmed);
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(numeric) || numeric > 200000) {
      setValidation("Isi total langkah dengan angka bulat antara 0 hingga 200.000.");
      return;
    }
    setValidation(null);
    try {
      const updated = await mutation.mutateAsync(numeric);
      setMessage(
        `Tersimpan. Total hari ini ${updated.steps.toLocaleString("id-ID")} langkah.`
      );
    } catch {
      setValidation("Langkah belum tersimpan. Coba simpan lagi.");
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <AppText weight="semibold" className="text-[18px] text-ink">
        Catat total manual
      </AppText>
      <AppText className="text-muted">
        Angka terbesar antara manual dan sensor digunakan.
      </AppText>
      <Input
        label="Total langkah hari ini"
        accessibilityLabel="Total langkah hari ini"
        placeholder="Contoh: 4350"
        keyboardType="number-pad"
        value={input}
        onChangeText={(value) => {
          setInput(value);
          setValidation(null);
          setMessage(null);
        }}
        error={validation ?? undefined}
        editable={!disabled && !mutation.isPending}
        onSubmitEditing={() => void save()}
      />
      <Button
        title="Simpan total langkah"
        variant="outline"
        loading={mutation.isPending}
        disabled={disabled}
        onPress={() => void save()}
      />
      {message && (
        <AppText accessibilityLiveRegion="polite" className="text-primary">
          {message}
        </AppText>
      )}
    </View>
  );
}

export default function StepsScreen() {
  const router = useRouter();
  const activity = useActivityStats();
  const { account, date } = useActivityIdentity();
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
      router.replace("/(app)/(tabs)");
    }
  };

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header
        onBack={handleBack}
        title="Langkah hari ini"
      />
      <ScrollView
        contentContainerStyle={{
          paddingVertical: 12,
          gap: 20,
          width: "100%",
          paddingBottom: 64,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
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
          <AppText weight="semibold" className="text-[18px] text-ink">
            {active ? "Pelacakan aktif" : "Pelacakan otomatis"}
          </AppText>
          <AppText className="text-muted leading-5" accessibilityLiveRegion="polite">
            {busy ? "Memeriksa izin dan sensor…" : description}
          </AppText>
          {!unsupported && (
            <Button
              title={
                status === "blocked"
                  ? "Buka pengaturan izin"
                  : status === "unavailable"
                    ? "Coba Health Connect lagi"
                    : active
                      ? "Perbarui langkah"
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
          <AppText className="text-[12px] text-muted leading-4">
            {Platform.OS === "android"
              ? "Saat aplikasi ditutup, langkah yang terlewat hanya bisa dipulihkan dari riwayat Health Connect."
              : "Data langkah tersimpan per hari."}
          </AppText>
        </Surface>
        <Surface>
          <ManualStepsForm
            key={`${account}-${date}`}
            disabled={activity.isPending || activity.isError}
          />
        </Surface>
      </ScrollView>
    </ScreenWrapper>
  );
}
