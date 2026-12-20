import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Linking,
  Platform,
  View,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  FadeInView,
  Header,
  ModalSheet,
  PressableScale,
  Surface,
  CardHead,
  StatusPill,
  RowIcon,
  PillButton,
  Segmented,
  ToggleSwitch,
  LineIcon,
  ColorBlock,
} from "@/components/ui";
import type { LineIconName } from "@/components/ui/LineIcon";
import { Mascot } from "@/components/ui/Mascot";
import {
  useReminderStore,
  WaterIntervalHours,
  CustomTimeTarget,
} from "@/stores/useReminderStore";
import { useCookingTimerStore } from "@/stores/useCookingTimerStore";
import { useJournalStore } from "@/stores/useJournalStore";
import { computeAdaptiveReminderInsight } from "@/lib/adaptiveReminderDomain";
import {
  formatTimerDisplay,
  getTimerDisplaySeconds,
  getTimerStatusLabel,
} from "@/lib/cookingTimer";

const tnum = { fontVariant: ["tabular-nums" as const] };

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

const ITEM_HEIGHT = 44;
const VISIBLE_ROWS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ROWS;
const WHEEL_PADDING = ITEM_HEIGHT * Math.floor(VISIBLE_ROWS / 2);

const BLUE = "#1e6f9f";

function getDayPhase(time: string): { icon: LineIconName; color: string; bg: string; label: string } {
  const h = parseInt(time.split(":")[0] || "0", 10);
  if (h >= 5 && h < 10) return { icon: "sunrise", color: "#c77d0a", bg: "#fdf1dc", label: "Pagi" };
  if (h >= 10 && h < 15) return { icon: "sun", color: "#d48a00", bg: "#fff4d6", label: "Siang" };
  if (h >= 15 && h < 18) return { icon: "sun", color: "#c2601a", bg: "#fde9dc", label: "Sore" };
  return { icon: "moon", color: "#4b55a8", bg: "#e9ebf8", label: "Malam" };
}

/* ------------------------------------------------------------ WheelColumn */

interface WheelColumnProps {
  values: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  accessibilityLabel: string;
}

const WheelColumn: React.FC<WheelColumnProps> = ({
  values,
  selectedIndex,
  onChange,
  accessibilityLabel,
}) => {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastIndex = useRef(selectedIndex);
  const maxIndex = values.length - 1;

  useEffect(() => {
    const t = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: lastIndex.current * ITEM_HEIGHT, animated: false });
    }, 40);
    return () => {
      clearTimeout(t);
      if (settleTimer.current) clearTimeout(settleTimer.current);
    };
  }, []);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const idx = Math.max(0, Math.min(maxIndex, Math.round(y / ITEM_HEIGHT)));
    if (lastIndex.current !== idx) {
      lastIndex.current = idx;
      onChange(idx);
    }

    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      if (Math.abs(y - idx * ITEM_HEIGHT) > 1) {
        scrollRef.current?.scrollTo({ y: idx * ITEM_HEIGHT, animated: true });
      }
    }, 110);
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1, height: WHEEL_HEIGHT }}
      showsVerticalScrollIndicator={false}
      snapToInterval={ITEM_HEIGHT}
      decelerationRate="fast"
      scrollEventThrottle={16}
      onScroll={handleScroll}
      contentContainerStyle={{ paddingVertical: WHEEL_PADDING }}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="adjustable"
      accessibilityValue={{ min: 0, max: maxIndex, now: selectedIndex, text: values[selectedIndex] }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) => {
        const delta = nativeEvent.actionName === "increment" ? 1 : -1;
        const next = Math.max(0, Math.min(maxIndex, lastIndex.current + delta));
        if (next === lastIndex.current) return;
        if (settleTimer.current) clearTimeout(settleTimer.current);
        lastIndex.current = next;
        scrollRef.current?.scrollTo({ y: next * ITEM_HEIGHT, animated: false });
        onChange(next);
      }}
    >
      {values.map((v, idx) => {
        const distance = Math.abs(idx - selectedIndex);
        const opacity = distance === 0 ? 1 : distance === 1 ? 0.45 : 0.18;
        return (
          <View key={v} style={{ height: ITEM_HEIGHT }} className="items-center justify-center">
            <AppText
              weight={distance === 0 ? "bold" : "medium"}
              className="text-ink"
              style={{
                ...tnum,
                opacity,
                fontSize: distance === 0 ? 28 : 22,
                letterSpacing: -0.5,
              }}
            >
              {v}
            </AppText>
          </View>
        );
      })}
    </ScrollView>
  );
};

/* --------------------------------------------------------------- AlarmRow */

interface AlarmRowProps {
  time: string;
  label: string;
  subtitle?: string;
  enabled: boolean;
  disabled: boolean;
  first?: boolean;
  activeColor?: string;
  onPress: () => void;
  onToggle: (next: boolean) => void;
}

const AlarmRow: React.FC<AlarmRowProps> = ({
  time,
  label,
  subtitle,
  enabled,
  disabled,
  first,
  activeColor,
  onPress,
  onToggle,
}) => {
  const active = enabled && !disabled;
  const phase = getDayPhase(time);
  return (
    <View className={`flex-row items-center gap-3.5 py-3.5 ${first ? "" : "border-t border-line"}`}>
      <View
        className="w-11 h-11 rounded-full items-center justify-center flex-shrink-0"
        style={{ backgroundColor: active ? phase.bg : "#eef1ef" }}
        accessibilityLabel={phase.label}
      >
        <LineIcon name={phase.icon} size={20} color={active ? phase.color : "#9aa39e"} />
      </View>
      <PressableScale
        onPress={onPress}
        disabled={disabled}
        pressedScale={0.985}
        className="flex-1 min-w-0"
        accessibilityRole="button"
        accessibilityLabel={`Ubah jam ${label}, saat ini pukul ${time}`}
      >
        <View className="flex-row items-baseline gap-1.5">
          <AppText
            weight="semibold"
            className={active ? "text-ink" : "text-muted"}
            style={{ ...tnum, fontSize: 30, lineHeight: 34, letterSpacing: -0.8 }}
          >
            {time}
          </AppText>
          <AppText weight="semibold" className="text-[12px] text-muted">
            WIB
          </AppText>
        </View>
        <AppText
          weight="semibold"
          numberOfLines={2}
          className={`text-[14px] leading-[19px] mt-0.5 ${active ? "text-ink" : "text-muted"}`}
        >
          {label}
        </AppText>
        {subtitle && (
          <AppText weight="medium" numberOfLines={2} className="text-[12px] text-muted mt-0.5">
            {subtitle}
          </AppText>
        )}
      </PressableScale>

      <ToggleSwitch
        value={active}
        disabled={disabled}
        activeColor={activeColor}
        onValueChange={onToggle}
        accessibilityLabel={`Sakelar pengingat ${label}`}
      />
    </View>
  );
};

/* ---------------------------------------------------------------- Screen */

export default function RemindersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    masterEnabled,
    waterReminderEnabled,
    morningWaterEnabled,
    morningWaterTime,
    waterIntervalHours,
    waterStartHour,
    waterEndHour,
    mealSlots,
    eveningJournalEnabled,
    eveningJournalTime,
    weeklyWeightEnabled,
    weeklyWeightTime,
    permissionStatus,
    platformSupport,
    scheduledCount,
    requestPermission,
    refreshNotificationStatus,
    setMasterEnabled,
    setWaterReminderEnabled,
    setMorningWaterEnabled,
    setWaterIntervalHours,
    toggleMealSlot,
    setMealSlotTime,
    setOtherReminderTime,
    setEveningJournalEnabled,
    setWeeklyWeightEnabled,
    cookingTimerAlertEnabled,
    setCookingTimerAlertEnabled,
  } = useReminderStore();

  const cookingTimers = useCookingTimerStore((state) => state.timers);
  const hydrateTimers = useCookingTimerStore((state) => state.hydrate);
  const reconcileTimers = useCookingTimerStore((state) => state.reconcileAll);
  const pauseTimerById = useCookingTimerStore((state) => state.pauseTimerById);
  const startOrResumeTimer = useCookingTimerStore((state) => state.startOrResumeTimer);
  const resetTimerById = useCookingTimerStore((state) => state.resetTimerById);

  const journals = useJournalStore((state) => state.journals);

  const [editingTarget, setEditingTarget] = useState<CustomTimeTarget | null>(null);
  const [selectedHour, setSelectedHour] = useState(7);
  const [selectedMinute, setSelectedMinute] = useState(0);
  const [isRequestingPerm, setIsRequestingPerm] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeCookingTimers = useMemo(
    () =>
      Object.values(cookingTimers)
        .filter((t) => t.status === "running" || t.status === "paused")
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [cookingTimers]
  );

  const hasRunningCookingTimer = useMemo(
    () => activeCookingTimers.some((t) => t.status === "running"),
    [activeCookingTimers]
  );

  useEffect(() => {
    void hydrateTimers();
    void refreshNotificationStatus();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshNotificationStatus();
        reconcileTimers(Date.now());
      }
    });
    return () => listener.remove();
  }, [refreshNotificationStatus, hydrateTimers, reconcileTimers]);

  useEffect(() => {
    if (!hasRunningCookingTimer) return;
    const interval = setInterval(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      reconcileTimers(currentNow);
    }, 1000);
    return () => clearInterval(interval);
  }, [hasRunningCookingTimer, reconcileTimers]);

  const adaptiveInsight = useMemo(
    () =>
      computeAdaptiveReminderInsight({
        journals,
        mealSlots,
        masterEnabled,
      }),
    [journals, mealSlots, masterEnabled]
  );

  const activeCount = masterEnabled
    ? (waterReminderEnabled ? 1 : 0) +
      (morningWaterEnabled ? 1 : 0) +
      mealSlots.filter((s) => s.enabled).length +
      (eveningJournalEnabled ? 1 : 0) +
      (weeklyWeightEnabled ? 1 : 0)
    : 0;

  const openPicker = (target: CustomTimeTarget) => {
    const [h, m] = target.time.split(":").map((n) => parseInt(n, 10));
    setSelectedHour(Number.isNaN(h) ? 7 : h);
    setSelectedMinute(Number.isNaN(m) ? 0 : m);
    setEditingTarget(target);
  };

  const closePicker = () => setEditingTarget(null);

  const handleSave = () => {
    if (!editingTarget) return;
    const formatted = `${HOURS[selectedHour]}:${MINUTES[selectedMinute]}`;
    if (editingTarget.kind === "meal") {
      setMealSlotTime(editingTarget.id, formatted);
    } else {
      setOtherReminderTime(editingTarget.key, formatted);
    }
    closePicker();
  };

  const handleRequestPermission = async () => {
    setIsRequestingPerm(true);
    setPermissionError(null);
    try {
      if (permissionStatus === "denied") {
        await Linking.openSettings();
      } else {
        await requestPermission();
      }
    } catch {
      setPermissionError("Buka pengaturan perangkat dan izinkan notifikasi Better Life.");
    } finally {
      setIsRequestingPerm(false);
    }
  };

  const preview = `${HOURS[selectedHour]}:${MINUTES[selectedMinute]}`;

  const permissionLabel =
    permissionStatus === "granted"
      ? `Izin aktif · ${scheduledCount} jadwal`
      : permissionStatus === "denied"
      ? "Izin ditolak"
      : permissionStatus === "unsupported"
      ? "Tidak didukung"
      : "Belum diizinkan";

  const permissionTone =
    permissionStatus === "granted"
      ? "good"
      : permissionStatus === "denied"
      ? "bad"
      : "warn";

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas" testID="reminders-screen">
      <Header
        onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/settings" as any)}
        title="Pengingat"
        rightComponent={
          <StatusPill
            tone={activeCount > 0 ? "good" : "plain"}
            label={activeCount > 0 ? `${activeCount} aktif` : "Nonaktif"}
          />
        }
      />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="gap-3.5">
          {/* Master switch */}
          <FadeInView index={0}>
            <Surface>
              <View className="flex-row items-center gap-3">
                <RowIcon icon="bell" tone={masterEnabled ? "accent" : "plain"} />
                <View className="flex-1 min-w-0">
                  <AppText weight="semibold" className="text-[15px] text-ink">
                    Semua pengingat
                  </AppText>
                  <AppText weight="medium" numberOfLines={2} className="text-[12.5px] text-muted mt-0.5">
                    {masterEnabled
                      ? "Ketuk jam untuk mengubah waktu"
                      : "Semua notifikasi dibatalkan sementara"}
                  </AppText>
                </View>
                <ToggleSwitch
                  value={masterEnabled}
                  onValueChange={setMasterEnabled}
                  accessibilityLabel="Aktifkan semua pengingat"
                />
              </View>

              {/* OS Permission & Platform Support Status */}
              <View className="mt-3.5 pt-3.5 border-t border-line gap-2.5">
                <View className="flex-row items-center justify-between gap-2 flex-wrap">
                  <AppText weight="semibold" className="text-[13px] text-ink flex-1 min-w-0">
                    {platformSupport.headline}
                  </AppText>
                  <StatusPill tone={permissionTone} label={permissionLabel} dot={false} />
                </View>
                {(permissionStatus !== "granted" || !platformSupport.supportsBackgroundDelivery) && (
                  <AppText weight="regular" className="text-[12px] text-muted leading-relaxed">
                    {permissionStatus === "denied" && Platform.OS === "web"
                      ? "Izinkan notifikasi di pengaturan situs browser, lalu muat ulang halaman ini."
                      : permissionError || platformSupport.detail}
                  </AppText>
                )}

                {(permissionStatus === "undetermined" || (permissionStatus === "denied" && Platform.OS !== "web")) && (
                  <View className="self-start mt-1">
                    <PillButton
                      label={
                        isRequestingPerm
                          ? "Meminta izin..."
                          : permissionStatus === "denied"
                          ? "Buka pengaturan"
                          : "Izinkan Notifikasi"
                      }
                      size="sm"
                      variant="primary"
                      icon="bell"
                      onPress={handleRequestPermission}
                      disabled={isRequestingPerm}
                    />
                  </View>
                )}
              </View>
            </Surface>
          </FadeInView>

          {/* Adaptive Reminder Insight Card */}
          {adaptiveInsight && (
            <FadeInView index={1}>
              <ColorBlock tone={adaptiveInsight.kind === "on_track" ? "mist" : "amber"}>
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1 min-w-0">
                    <AppText
                      weight="bold"
                      className="text-[11px] uppercase tracking-wider text-ink/70 mb-1"
                    >
                      Pengingat Adaptif
                    </AppText>
                    <AppText weight="semibold" className="text-[14.5px] text-ink">
                      {adaptiveInsight.title}
                    </AppText>
                    <AppText weight="regular" className="text-[12px] text-ink/80 mt-1 leading-relaxed">
                      {adaptiveInsight.message}
                    </AppText>

                    {adaptiveInsight.actionLabel && (
                      <View className="self-start mt-3">
                        <PillButton
                          label={adaptiveInsight.actionLabel}
                          size="sm"
                          variant="primary"
                          onPress={() => {
                            if (
                              adaptiveInsight.kind === "habit_shift" &&
                              adaptiveInsight.slotId &&
                              adaptiveInsight.suggestedTime
                            ) {
                              setMealSlotTime(adaptiveInsight.slotId, adaptiveInsight.suggestedTime);
                            } else {
                              router.push("/(app)/(tabs)/meals");
                            }
                          }}
                        />
                      </View>
                    )}
                  </View>
                </View>
              </ColorBlock>
            </FadeInView>
          )}

          {/* Hydration */}
          <FadeInView index={2}>
            <Surface style={{ opacity: masterEnabled ? 1 : 0.6 }}>
              <CardHead
                title="Air minum"
                right={<Mascot pose="water" size={64} />}
                caption={`Target 8 gelas · ${waterStartHour} sampai ${waterEndHour} waktu setempat`}
                className="mb-1"
              />

              <View className="py-3.5">
                <View className="flex-row items-center gap-4">
                  <View className="flex-1 min-w-0">
                    <AppText
                      weight="semibold"
                      className={`text-[14px] ${masterEnabled && waterReminderEnabled ? "text-ink" : "text-muted"}`}
                    >
                      Minum berkala
                    </AppText>
                    <AppText weight="medium" numberOfLines={1} className="text-[12px] text-muted mt-0.5">
                      1 gelas (250 ml) setiap {waterIntervalHours} jam
                    </AppText>
                  </View>
                  <ToggleSwitch
                    value={masterEnabled && waterReminderEnabled}
                    disabled={!masterEnabled}
                    activeColor={BLUE}
                    onValueChange={setWaterReminderEnabled}
                    accessibilityLabel="Sakelar pengingat minum berkala"
                  />
                </View>

                {masterEnabled && waterReminderEnabled && (
                  <View className="mt-3">
                    <Segmented<string>
                      stretch
                      value={String(waterIntervalHours)}
                      onChange={(v) => setWaterIntervalHours(Number(v) as WaterIntervalHours)}
                      accessibilityLabel="Frekuensi pengingat minum"
                      options={[
                        { value: "1", label: "1 jam" },
                        { value: "2", label: "2 jam" },
                        { value: "3", label: "3 jam" },
                      ]}
                    />
                  </View>
                )}
              </View>

              <AlarmRow
                time={morningWaterTime}
                label="Bangun tidur"
                enabled={morningWaterEnabled}
                disabled={!masterEnabled}
                activeColor={BLUE}
                onToggle={setMorningWaterEnabled}
                onPress={() =>
                  openPicker({
                    kind: "other",
                    key: "morningWaterTime",
                    label: "Bangun tidur",
                    time: morningWaterTime,
                  })
                }
              />
            </Surface>
          </FadeInView>

          {/* Meals */}
          <FadeInView index={3}>
            <Surface style={{ opacity: masterEnabled ? 1 : 0.6 }}>
              <CardHead title="Jam makan" className="mb-1" />
              {mealSlots.map((slot, index) => (
                <AlarmRow
                  key={slot.id}
                  first={index === 0}
                  time={slot.time}
                  label={slot.label}
                  enabled={slot.enabled}
                  disabled={!masterEnabled}
                  onToggle={() => toggleMealSlot(slot.id)}
                  onPress={() =>
                    openPicker({ kind: "meal", id: slot.id, label: slot.label, time: slot.time })
                  }
                />
              ))}
            </Surface>
          </FadeInView>

          {/* Evaluation */}
          <FadeInView index={4}>
            <Surface style={{ opacity: masterEnabled ? 1 : 0.6 }}>
              <CardHead title="Evaluasi" className="mb-1" />
              <AlarmRow
                first
                time={eveningJournalTime}
                label="Evaluasi jurnal malam"
                enabled={eveningJournalEnabled}
                disabled={!masterEnabled}
                onToggle={setEveningJournalEnabled}
                onPress={() =>
                  openPicker({
                    kind: "other",
                    key: "eveningJournalTime",
                    label: "Evaluasi jurnal malam",
                    time: eveningJournalTime,
                  })
                }
              />
              <AlarmRow
                time={weeklyWeightTime}
                label="Timbang berat badan"
                subtitle="Setiap Senin"
                enabled={weeklyWeightEnabled}
                disabled={!masterEnabled}
                onToggle={setWeeklyWeightEnabled}
                onPress={() =>
                  openPicker({
                    kind: "other",
                    key: "weeklyWeightTime",
                    label: "Timbang berat badan",
                    time: weeklyWeightTime,
                  })
                }
              />
            </Surface>
          </FadeInView>

          {/* Cooking Timer Section */}
          <FadeInView index={5}>
            <Surface>
              <View className="flex-row items-center justify-between gap-3 mb-2">
                <View className="flex-row items-center gap-3 flex-1 min-w-0">
                  <RowIcon icon="clock" tone={cookingTimerAlertEnabled ? "amber" : "plain"} />
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-[15px] text-ink">
                      Timer memasak
                    </AppText>
                    <AppText weight="medium" className="text-[12.5px] text-muted mt-0.5">
                      Notifikasi saat hitungan mundur resep selesai
                    </AppText>
                  </View>
                </View>
                <ToggleSwitch
                  value={cookingTimerAlertEnabled !== false}
                  onValueChange={setCookingTimerAlertEnabled}
                  accessibilityLabel="Aktifkan notifikasi timer memasak"
                />
              </View>

              {activeCookingTimers.length > 0 ? (
                <View className="mt-2 pt-3 border-t border-line gap-2.5">
                  {activeCookingTimers.map((timer) => {
                    const effectiveRemaining =
                      timer.status === "running" && timer.deadlineMs
                        ? Math.max(0, timer.deadlineMs - nowMs)
                        : timer.remainingMs;
                    const display = formatTimerDisplay(
                      getTimerDisplaySeconds({ ...timer, remainingMs: effectiveRemaining })
                    );
                    return (
                      <View
                        key={timer.id}
                        className="p-3 rounded-2xl bg-card-2 border border-line flex-row items-center justify-between gap-2.5"
                      >
                        <PressableScale
                          onPress={() =>
                            router.push({
                              pathname: "/(app)/recipe-detail",
                              params: { id: timer.recipeId },
                            })
                          }
                          className="flex-1 min-w-0 min-h-[44px] justify-center"
                          accessibilityRole="button"
                          accessibilityLabel={`Buka resep ${timer.label}`}
                        >
                          <AppText weight="bold" className="text-[18px] text-ink" style={tnum}>
                            {display}
                          </AppText>
                          <AppText weight="medium" className="text-xs text-muted" numberOfLines={1}>
                            {timer.label} · {getTimerStatusLabel(timer.status)}
                          </AppText>
                        </PressableScale>

                        <View className="flex-row items-center gap-1.5">
                          <PillButton
                            size="sm"
                            variant="soft"
                            icon={timer.status === "running" ? "pause" : "play"}
                            label={timer.status === "running" ? "Jeda" : "Lanjut"}
                            onPress={() =>
                              timer.status === "running"
                                ? pauseTimerById(timer.id)
                                : startOrResumeTimer(timer.id)
                            }
                            accessibilityLabel={
                              timer.status === "running"
                                ? `Jeda ${timer.label}`
                                : `Lanjutkan ${timer.label}`
                            }
                          />
                          <PillButton
                            size="sm"
                            variant="plain"
                            icon="refresh"
                            label="Reset"
                            onPress={() => resetTimerById(timer.id)}
                            accessibilityLabel={`Reset ${timer.label}`}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View className="mt-2 pt-3 border-t border-line flex-row items-center justify-between gap-3">
                  <AppText weight="medium" className="text-xs text-muted flex-1">
                    Belum ada timer memasak yang berjalan.
                  </AppText>
                  <PillButton
                    size="sm"
                    variant="soft"
                    label="Buka resep"
                    onPress={() => router.push("/(app)/(tabs)/recipes")}
                  />
                </View>
              )}
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>

      {/* Wheel time picker */}
      <ModalSheet
        visible={editingTarget !== null}
        onClose={closePicker}
        variant="sheet"
        accessibilityLabel={editingTarget?.label || "Pengatur waktu"}
        contentClassName="w-full max-w-md bg-card rounded-t-[28px] sm:rounded-[28px] border border-line overflow-hidden"
      >
        {editingTarget && (
          <ScrollView
            style={{ flexShrink: 1, minHeight: 0 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: Platform.OS === "web" ? 20 : Math.max(insets.bottom, 20),
            }}
          >
            <View className="items-center mb-4">
              {(() => {
                const phase = getDayPhase(preview);
                return (
                  <View
                    className="flex-row items-center gap-1.5 px-3 py-1 rounded-full mb-2"
                    style={{ backgroundColor: phase.bg }}
                  >
                    <LineIcon name={phase.icon} size={14} color={phase.color} />
                    <AppText weight="semibold" className="text-[12px]" style={{ color: phase.color }}>
                      {phase.label}
                    </AppText>
                  </View>
                );
              })()}
              <AppText weight="medium" className="text-[13px] text-muted">
                {editingTarget.label}
              </AppText>
              <AppText
                weight="semibold"
                className="text-ink mt-1"
                style={{ ...tnum, fontSize: 40, lineHeight: 46, letterSpacing: -1 }}
              >
                {preview}
              </AppText>
            </View>

            {/* Wheels */}
            <View
              className="bg-card-2 border border-line rounded-[20px] overflow-hidden flex-row items-center px-6"
              style={{ height: WHEEL_HEIGHT }}
            >
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 12,
                  right: 12,
                  top: WHEEL_PADDING,
                  height: ITEM_HEIGHT,
                  borderRadius: 12,
                  backgroundColor: "rgba(14, 122, 82, 0.09)",
                }}
              />
              <WheelColumn
                key={`h-${editingTarget.label}`}
                values={HOURS}
                selectedIndex={selectedHour}
                onChange={setSelectedHour}
                accessibilityLabel="Pilih jam"
              />
              <AppText weight="bold" className="text-[26px] text-ink px-2" style={{ marginTop: -4 }}>
                :
              </AppText>
              <WheelColumn
                key={`m-${editingTarget.label}`}
                values={MINUTES}
                selectedIndex={selectedMinute}
                onChange={setSelectedMinute}
                accessibilityLabel="Pilih menit"
              />
            </View>

            <View className="flex-row justify-around mt-2 mb-5 px-6">
              <AppText weight="semibold" className="text-[11px] text-muted">
                JAM
              </AppText>
              <AppText weight="semibold" className="text-[11px] text-muted">
                MENIT
              </AppText>
            </View>

            <View className="flex-row gap-2.5">
              <PillButton label="Batal" onPress={closePicker} className="flex-1" />
              <PillButton
                label="Simpan"
                variant="primary"
                icon="check"
                onPress={handleSave}
                className="flex-1"
              />
            </View>
          </ScrollView>
        )}
      </ModalSheet>
    </ScreenWrapper>
  );
}
