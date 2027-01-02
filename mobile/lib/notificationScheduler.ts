import { accountRevision } from "./accountScope";
import type { AppLanguage } from "./i18n/types";

function getSchedulerLanguage(): AppLanguage {
  try {
    const { getCurrentLanguage } = require("@/stores/usePreferencesStore") as typeof import("@/stores/usePreferencesStore");
    return getCurrentLanguage();
  } catch {
    return "id";
  }
}

const DEFAULT_MEAL_SLOT_EN: Record<SchedulableMealSlot["id"], { label: string; subtitle: string }> = {
  breakfast: { label: "Breakfast", subtitle: "Fuel your morning & log your first meal" },
  lunch: { label: "Lunch", subtitle: "Meet afternoon protein & carb targets" },
  snack: { label: "Afternoon Snack", subtitle: "Light fruit or high-fiber option" },
  dinner: { label: "Dinner", subtitle: "Balanced dinner 2-3 hours before sleep" },
};

function getPlatformOS(): "ios" | "android" | "web" {
  try {
    const os = require("react-native")?.Platform?.OS;
    if (os === "ios" || os === "android" || os === "web") return os;
  } catch {
    // Fallback to web in Node test runners
  }
  return "web";
}

export interface SchedulableMealSlot {
  id: "breakfast" | "lunch" | "snack" | "dinner";
  label: string;
  subtitle: string;
  time: string;
  enabled: boolean;
}

export interface ReminderScheduleConfig {
  masterEnabled: boolean;
  waterReminderEnabled: boolean;
  morningWaterEnabled: boolean;
  morningWaterTime: string;
  waterIntervalHours: 1 | 2 | 3;
  waterStartHour: string;
  waterEndHour: string;
  mealSlots: SchedulableMealSlot[];
  eveningJournalEnabled: boolean;
  eveningJournalTime: string;
  weeklyWeightEnabled: boolean;
  weeklyWeightTime: string;
  cookingTimerAlertEnabled?: boolean;
  streakReminderEnabled?: boolean;
  streakReminderTime?: string;
}

export type NotificationPermissionState = "granted" | "denied" | "undetermined" | "unsupported";

export interface PlatformNotificationSupport {
  platform: "ios" | "android" | "web";
  mode: "native_os" | "native_expo_go" | "web_browser" | "unsupported";
  supportsBackgroundDelivery: boolean;
  headline: string;
  detail: string;
}

export interface ScheduledNotificationSpec {
  key: string;
  title: string;
  body: string;
  kind: "daily" | "weekly";
  hour: number;
  minute: number;
  /** 1 = Minggu, 2 = Senin (sesuai standar kalender expo-notifications) */
  weekday?: number;
}

export interface NotificationTargetRoute {
  pathname: string;
  params?: Record<string, string>;
}

export const NOTIFICATION_ACCENT_COLOR = "#0e7a52";
export const WEB_NOTIFICATION_ICON_PATH = "/notification-icon.png";

const MEAL_REMINDER_SLOT_MAP: Record<string, string> = {
  "meal-breakfast": "Breakfast",
  "meal-lunch": "Lunch",
  "meal-snack": "Snack",
  "meal-dinner": "Dinner",
};

/**
 * Resolves the destination screen when a user taps a scheduled notification.
 */
export function resolveNotificationTarget(data: unknown): NotificationTargetRoute {
  if (!data || typeof data !== "object") {
    return { pathname: "/(app)/reminders" };
  }
  const payload = data as Record<string, unknown>;
  const kind = typeof payload.kind === "string" ? payload.kind : "";

  if (kind === "cooking_timer") {
    const recipeId = typeof payload.recipeId === "string" ? payload.recipeId.trim() : "";
    if (recipeId) {
      return { pathname: "/(app)/recipe-detail", params: { id: recipeId } };
    }
    return { pathname: "/(app)/reminders" };
  }

  const reminderKey = typeof payload.reminderKey === "string" ? payload.reminderKey : "";
  const mealSlot = MEAL_REMINDER_SLOT_MAP[reminderKey];
  if (mealSlot) {
    return { pathname: "/(app)/(tabs)/meals", params: { slot: mealSlot } };
  }
  if (
    reminderKey === "morning-water" ||
    reminderKey.startsWith("water-interval-") ||
    reminderKey === "evening-journal"
  ) {
    return { pathname: "/(app)/(tabs)" };
  }
  if (reminderKey === "weekly-weight-monday") {
    return { pathname: "/(app)/analytics" };
  }
  if (reminderKey === "streak-today" || kind === "streak_reminder") {
    return { pathname: "/(app)/streak" };
  }

  return { pathname: "/(app)/reminders" };
}

export interface NotificationAdapter {
  getPlatformSupport: () => PlatformNotificationSupport;
  getPermissionStatus: () => Promise<NotificationPermissionState>;
  requestPermission: () => Promise<NotificationPermissionState>;
  cancelAll: () => Promise<void>;
  scheduleSpecs: (specs: ScheduledNotificationSpec[]) => Promise<number>;
  scheduleCookingTimer?: (
    timerId: string,
    label: string,
    delayMs: number,
    recipeId?: string
  ) => Promise<void>;
  cancelCookingTimer?: (timerId: string) => Promise<void>;
  cancelAllCookingTimers?: () => Promise<void>;
  scheduleStreakReminder?: (spec: {
    title: string;
    body: string;
    delayMs: number;
    date: string;
  }) => Promise<void>;
  cancelStreakReminder?: () => Promise<void>;
}

function parseTimeString(value: string): { hour: number; minute: number } {
  const [rawH, rawM] = (value || "07:00").split(":");
  const hour = Math.max(0, Math.min(23, parseInt(rawH || "7", 10) || 0));
  const minute = Math.max(0, Math.min(59, parseInt(rawM || "0", 10) || 0));
  return { hour, minute };
}

/**
 * Pure schedule builder tested directly by unit tests.
 * Produces deterministic daily & weekly notification triggers from reminder settings.
 */
export function buildNotificationSpecs(
  config: ReminderScheduleConfig,
  lang: AppLanguage = getSchedulerLanguage()
): ScheduledNotificationSpec[] {
  if (!config.masterEnabled) {
    return [];
  }

  const isEn = lang === "en";
  const specs: ScheduledNotificationSpec[] = [];
  const morningTime = parseTimeString(config.morningWaterTime);

  if (config.morningWaterEnabled) {
    specs.push({
      key: "morning-water",
      title: isEn ? "Time for morning water" : "Waktunya minum air pagi",
      body: isEn
        ? "Start your day with 1 glass of water (250 ml) for steady hydration."
        : "Awali hari dengan 1 gelas air putih (250 ml) untuk hidrasi optimal.",
      kind: "daily",
      hour: morningTime.hour,
      minute: morningTime.minute,
    });
  }

  if (config.waterReminderEnabled) {
    const start = parseTimeString(config.waterStartHour);
    const end = parseTimeString(config.waterEndHour);
    const step = config.waterIntervalHours;
    for (let h = start.hour; h <= end.hour; h += step) {
      const collidesWithMorning =
        config.morningWaterEnabled && h === morningTime.hour && start.minute === morningTime.minute;
      if (collidesWithMorning) continue;
      specs.push({
        key: `water-interval-${String(h).padStart(2, "0")}-${String(start.minute).padStart(2, "0")}`,
        title: isEn ? "Hydration reminder" : "Pengingat minum berkala",
        body: isEn
          ? "Drink 1 glass of water (250 ml) to stay on track with your daily goal."
          : "Minum 1 gelas air (250 ml) agar target hidrasi harian tercapai.",
        kind: "daily",
        hour: h,
        minute: start.minute,
      });
    }
  }

  for (const slot of config.mealSlots) {
    if (!slot.enabled) continue;
    const t = parseTimeString(slot.time);
    const enSlot = DEFAULT_MEAL_SLOT_EN[slot.id];
    const slotLabel = isEn && enSlot ? enSlot.label : slot.label;
    const slotSubtitle = isEn && enSlot ? enSlot.subtitle : slot.subtitle;
    specs.push({
      key: `meal-${slot.id}`,
      title: isEn ? `${slotLabel} reminder` : `Pengingat ${slotLabel}`,
      body: isEn
        ? `${slotSubtitle}. Don't forget to log your serving in Better Life.`
        : `${slotSubtitle}. Jangan lupa catat porsinya di Jurnal Better Life.`,
      kind: "daily",
      hour: t.hour,
      minute: t.minute,
    });
  }

  if (config.eveningJournalEnabled) {
    const t = parseTimeString(config.eveningJournalTime);
    specs.push({
      key: "evening-journal",
      title: isEn ? "Evening journal check" : "Evaluasi jurnal malam",
      body: isEn
        ? "Review today's logged meals before winding down for sleep."
        : "Periksa kelengkapan catatan makan hari ini sebelum istirahat.",
      kind: "daily",
      hour: t.hour,
      minute: t.minute,
    });
  }

  if (config.weeklyWeightEnabled) {
    const t = parseTimeString(config.weeklyWeightTime);
    specs.push({
      key: "weekly-weight-monday",
      title: isEn ? "Weekly weigh-in" : "Timbang berat badan mingguan",
      body: isEn
        ? "Log your latest weight to track progress toward your target."
        : "Catat berat badan terbaru untuk memantau progres menuju target Anda.",
      kind: "weekly",
      weekday: 2, // Senin / Monday
      hour: t.hour,
      minute: t.minute,
    });
  }

  return specs;
}

/* --------------------------------------------------- Web In-Tab Timer Pool */

const activeWebTimers = new Set<ReturnType<typeof setTimeout>>();

function clearWebTimers() {
  for (const handle of activeWebTimers) {
    clearTimeout(handle);
  }
  activeWebTimers.clear();
}

function msUntilNextOccurrence(spec: ScheduledNotificationSpec, now = new Date()): number {
  const target = new Date(now);
  target.setSeconds(0, 0);
  target.setHours(spec.hour, spec.minute, 0, 0);

  if (spec.kind === "weekly" && spec.weekday !== undefined) {
    // JS getDay(): 0 = Sunday, 1 = Monday ... whereas spec.weekday: 1 = Sunday, 2 = Monday
    const desiredJsDay = (spec.weekday - 1 + 7) % 7;
    const currentJsDay = now.getDay();
    let dayDiff = (desiredJsDay - currentJsDay + 7) % 7;
    if (dayDiff === 0 && target.getTime() <= now.getTime()) {
      dayDiff = 7;
    }
    target.setDate(target.getDate() + dayDiff);
  } else if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  return Math.max(1000, target.getTime() - now.getTime());
}

function scheduleWebReminder(spec: ScheduledNotificationSpec) {
  const timer = setTimeout(() => {
    if (!activeWebTimers.delete(timer) || globalThis.Notification?.permission !== "granted") return;
    try {
      const notif = new globalThis.Notification(spec.title, {
        body: spec.body,
        tag: `betterlife-${spec.key}`,
        icon: WEB_NOTIFICATION_ICON_PATH,
      });
      notif.onclick = () => {
        try {
          globalThis.window?.focus?.();
        } catch {
          // Ignore focus restrictions
        }
      };
    } catch {
      // Browsers can suppress individual notifications even when permission is granted.
    }
    scheduleWebReminder(spec);
  }, msUntilNextOccurrence(spec));
  activeWebTimers.add(timer);
}

/* -------------------------------------------------- Default Runtime Adapter */

let handlerConfigured = false;
const ANDROID_CHANNEL_ID = "betterlife-reminders";
const ANDROID_COOKING_CHANNEL_ID = "betterlife-cooking-timers";
export const COOKING_TIMER_NOTIFICATION_PREFIX = "betterlife-cook-";
export const STREAK_REMINDER_NOTIFICATION_ID = "betterlife-streak-today";
const trackedReminderNotificationIds = new Set<string>();

async function ensureAndroidNotificationChannel(
  Notifications: any,
  channelId: string,
  name: string,
  vibrationPattern: number[]
): Promise<void> {
  if (getPlatformOS() !== "android" || !Notifications?.setNotificationChannelAsync) return;
  await Notifications.setNotificationChannelAsync(channelId, {
    name,
    importance: Notifications.AndroidImportance?.HIGH ?? 4,
    vibrationPattern,
    sound: "default",
    lightColor: NOTIFICATION_ACCENT_COLOR,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
  }).catch(() => undefined);
}

function isCookingTimerNotificationEntry(item: any): boolean {
  const id = typeof item?.identifier === "string" ? item.identifier : "";
  const kind = item?.content?.data?.kind;
  return id.startsWith(COOKING_TIMER_NOTIFICATION_PREFIX) || kind === "cooking_timer";
}

function isStreakReminderNotificationEntry(item: any): boolean {
  const id = typeof item?.identifier === "string" ? item.identifier : "";
  const kind = item?.content?.data?.kind;
  const key = item?.content?.data?.reminderKey;
  return id === STREAK_REMINDER_NOTIFICATION_ID || kind === "streak_reminder" || key === "streak-today";
}

function loadExpoNotifications(): any | null {
  if (getPlatformOS() === "web") return null;
  try {
    const mod = require("expo-notifications");
    if (!handlerConfigured && mod?.setNotificationHandler) {
      mod.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      handlerConfigured = true;
    }
    return mod;
  } catch {
    return null;
  }
}

function isRunningInExpoGo(): boolean {
  try {
    const Constants = require("expo-constants")?.default ?? require("expo-constants");
    return (
      Constants?.executionEnvironment === "storeClient" || Constants?.appOwnership === "expo"
    );
  } catch {
    return false;
  }
}

const defaultAdapter: NotificationAdapter = {
  getPlatformSupport(): PlatformNotificationSupport {
    const isEn = getSchedulerLanguage() === "en";
    const currentOS = getPlatformOS();
    if (currentOS === "web") {
      const hasWebNotification =
        typeof globalThis !== "undefined" && "Notification" in globalThis;
      if (!hasWebNotification) {
        return {
          platform: "web",
          mode: "unsupported",
          supportsBackgroundDelivery: false,
          headline: isEn
            ? "Notifications unavailable in this browser"
            : "Notifikasi tidak tersedia di browser ini",
          detail: isEn
            ? "Your schedule is saved. Use the Better Life mobile app to receive alerts."
            : "Jadwal Anda tetap tersimpan. Gunakan aplikasi di HP untuk menerima pengingat.",
        };
      }
      return {
        platform: "web",
        mode: "web_browser",
        supportsBackgroundDelivery: false,
        headline: isEn ? "Browser reminders" : "Pengingat di browser",
        detail: isEn
          ? "Keep the Better Life tab open to receive scheduled reminders."
          : "Biarkan tab Better Life terbuka untuk menerima pengingat.",
      };
    }

    const platform = currentOS === "ios" ? "ios" : "android";
    if (isRunningInExpoGo()) {
      return {
        platform,
        mode: "native_expo_go",
        supportsBackgroundDelivery: false,
        headline: isEn ? "Device reminders" : "Pengingat di perangkat ini",
        detail: isEn
          ? "Reminders may be delayed while the app is closed."
          : "Pengingat mungkin tertunda saat aplikasi ditutup.",
      };
    }

    return {
      platform,
      mode: "native_os",
      supportsBackgroundDelivery: true,
      headline: isEn ? "Device reminders" : "Pengingat di perangkat ini",
      detail: isEn
        ? "Notifications follow your selected schedule."
        : "Notifikasi mengikuti jadwal yang Anda pilih.",
    };
  },

  async getPermissionStatus(): Promise<NotificationPermissionState> {
    const currentOS = getPlatformOS();
    if (currentOS === "web") {
      if (typeof globalThis === "undefined" || !("Notification" in globalThis)) {
        return "unsupported";
      }
      const perm = globalThis.Notification.permission;
      if (perm === "granted") return "granted";
      if (perm === "denied") return "denied";
      return "undetermined";
    }

    const Notifications = loadExpoNotifications();
    if (!Notifications) return "unsupported";
    try {
      const settings = await Notifications.getPermissionsAsync();
      if (settings.granted || (settings.ios?.status != null && settings.ios.status === Notifications.IosAuthorizationStatus?.PROVISIONAL)) {
        return "granted";
      }
      if (settings.canAskAgain === false || settings.status === "denied") {
        return "denied";
      }
      return "undetermined";
    } catch {
      return "unsupported";
    }
  },

  async requestPermission(): Promise<NotificationPermissionState> {
    const currentOS = getPlatformOS();
    if (currentOS === "web") {
      if (typeof globalThis === "undefined" || !("Notification" in globalThis)) {
        return "unsupported";
      }
      try {
        const result = await globalThis.Notification.requestPermission();
        if (result === "granted") return "granted";
        if (result === "denied") return "denied";
        return "undetermined";
      } catch {
        return "denied";
      }
    }

    const Notifications = loadExpoNotifications();
    if (!Notifications) return "unsupported";
    try {
      if (currentOS === "android") {
        const channelName =
          getSchedulerLanguage() === "en"
            ? "Better Life Daily Reminders"
            : "Pengingat Harian Better Life";
        await ensureAndroidNotificationChannel(
          Notifications,
          ANDROID_CHANNEL_ID,
          channelName,
          [0, 200, 120, 200]
        );
      }
      const res = await Notifications.requestPermissionsAsync();
      if (res.granted || (res.ios?.status != null && res.ios.status === Notifications.IosAuthorizationStatus?.PROVISIONAL)) {
        return "granted";
      }
      return res.status === "denied" ? "denied" : "undetermined";
    } catch {
      return "unsupported";
    }
  },

  async cancelAll(): Promise<void> {
    clearWebTimers();
    if (getPlatformOS() === "web") return;
    const Notifications = loadExpoNotifications();
    if (!Notifications) return;
    try {
      if (
        typeof Notifications.getAllScheduledNotificationsAsync === "function" &&
        typeof Notifications.cancelScheduledNotificationAsync === "function"
      ) {
        const scheduled = await Notifications.getAllScheduledNotificationsAsync();
        const idsToCancel = new Set<string>(trackedReminderNotificationIds);
        if (Array.isArray(scheduled)) {
          for (const item of scheduled) {
            if (
              !isCookingTimerNotificationEntry(item) &&
              !isStreakReminderNotificationEntry(item) &&
              typeof item?.identifier === "string" &&
              item.identifier
            ) {
              idsToCancel.add(item.identifier);
            }
          }
        }
        trackedReminderNotificationIds.clear();
        for (const id of idsToCancel) {
          await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
        }
        return;
      }
      if (typeof Notifications.cancelScheduledNotificationAsync === "function" && trackedReminderNotificationIds.size > 0) {
        const ids = Array.from(trackedReminderNotificationIds);
        trackedReminderNotificationIds.clear();
        for (const id of ids) {
          await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
        }
        return;
      }
      await Notifications.cancelAllScheduledNotificationsAsync?.();
    } catch {
      // Ignore if native module unavailable in test runner
    }
  },

  async scheduleSpecs(specs: ScheduledNotificationSpec[]): Promise<number> {
    await this.cancelAll();
    if (specs.length === 0) return 0;

    const currentOS = getPlatformOS();
    if (currentOS === "web") {
      if (typeof globalThis === "undefined" || !("Notification" in globalThis)) return 0;
      if (globalThis.Notification.permission !== "granted") return 0;

      for (const spec of specs) scheduleWebReminder(spec);
      return specs.length;
    }

    const Notifications = loadExpoNotifications();
    if (!Notifications) return 0;

    if (currentOS === "android") {
      const channelName =
        getSchedulerLanguage() === "en"
          ? "Better Life Daily Reminders"
          : "Pengingat Harian Better Life";
      await ensureAndroidNotificationChannel(
        Notifications,
        ANDROID_CHANNEL_ID,
        channelName,
        [0, 200, 120, 200]
      );
    }

    const TriggerTypes = Notifications.SchedulableTriggerInputTypes ?? {
      DAILY: "daily",
      WEEKLY: "weekly",
    };

    let scheduled = 0;
    for (const spec of specs) {
      try {
        const trigger =
          spec.kind === "weekly" && spec.weekday !== undefined
            ? {
                type: TriggerTypes.WEEKLY,
                weekday: spec.weekday,
                hour: spec.hour,
                minute: spec.minute,
                channelId: currentOS === "android" ? ANDROID_CHANNEL_ID : undefined,
              }
            : {
                type: TriggerTypes.DAILY,
                hour: spec.hour,
                minute: spec.minute,
                channelId: currentOS === "android" ? ANDROID_CHANNEL_ID : undefined,
              };

        const scheduledId = await Notifications.scheduleNotificationAsync({
          identifier: `betterlife-${spec.key}`,
          content: {
            title: spec.title,
            body: spec.body,
            sound: "default",
            color: NOTIFICATION_ACCENT_COLOR,
            data: { reminderKey: spec.key, kind: "reminder" },
          },
          trigger,
        });
        trackedReminderNotificationIds.add(
          typeof scheduledId === "string" && scheduledId ? scheduledId : `betterlife-${spec.key}`
        );
        scheduled++;
      } catch {
        // Continue scheduling remaining items if one trigger fails on specific OS version
      }
    }
    return scheduled;
  },
};

let activeAdapter: NotificationAdapter = defaultAdapter;

/** Override adapter in automated tests without mocking React Native internals. */
export function setNotificationAdapterForTests(adapter: NotificationAdapter | null) {
  activeAdapter = adapter ?? defaultAdapter;
}

let scheduleChain: Promise<unknown> = Promise.resolve();
const activeCookingNotificationIds = new Map<string, string>();
const activeCookingWebTimers = new Map<string, ReturnType<typeof setTimeout>>();
let cookingGlobalSeq = 0;
const cookingTimerOpSeq = new Map<string, number>();
let activeStreakWebTimer: ReturnType<typeof setTimeout> | null = null;
let activeStreakNativeId: string | null = null;
let streakReminderSeq = 0;

function clearStreakWebTimer() {
  if (activeStreakWebTimer) {
    clearTimeout(activeStreakWebTimer);
    activeStreakWebTimer = null;
  }
}

export const notificationScheduler = {
  getPlatformSupport(): PlatformNotificationSupport {
    return activeAdapter.getPlatformSupport();
  },

  async getPermissionStatus(): Promise<NotificationPermissionState> {
    return activeAdapter.getPermissionStatus();
  },

  async requestPermission(): Promise<NotificationPermissionState> {
    return activeAdapter.requestPermission();
  },

  async scheduleCookingTimerAlert(
    timerId: string,
    label: string,
    delayMs: number,
    recipeId?: string
  ): Promise<void> {
    const rev = accountRevision();
    const opSeq = (cookingTimerOpSeq.get(timerId) ?? 0) + 1;
    cookingTimerOpSeq.set(timerId, opSeq);
    const globalSeq = cookingGlobalSeq;
    const isStale = () =>
      rev !== accountRevision() ||
      globalSeq !== cookingGlobalSeq ||
      cookingTimerOpSeq.get(timerId) !== opSeq;

    // Clear prior alert without bumping opSeq again
    const existingWeb = activeCookingWebTimers.get(timerId);
    if (existingWeb) {
      clearTimeout(existingWeb);
      activeCookingWebTimers.delete(timerId);
    }
    if (typeof activeAdapter.cancelCookingTimer === "function") {
      await activeAdapter.cancelCookingTimer(timerId).catch(() => undefined);
    } else {
      const prevNativeId = activeCookingNotificationIds.get(timerId);
      activeCookingNotificationIds.delete(timerId);
      const Notifications = loadExpoNotifications();
      if (Notifications?.cancelScheduledNotificationAsync) {
        if (prevNativeId) {
          await Notifications.cancelScheduledNotificationAsync(prevNativeId).catch(() => undefined);
        }
        await Notifications.cancelScheduledNotificationAsync(
          `${COOKING_TIMER_NOTIFICATION_PREFIX}${timerId}`
        ).catch(() => undefined);
      }
    }

    if (isStale() || !Number.isFinite(delayMs) || delayMs < 500) return;

    if (typeof activeAdapter.scheduleCookingTimer === "function") {
      await activeAdapter
        .scheduleCookingTimer(timerId, label, delayMs, recipeId)
        .catch(() => undefined);
      if (isStale() && typeof activeAdapter.cancelCookingTimer === "function") {
        await activeAdapter.cancelCookingTimer(timerId).catch(() => undefined);
      }
      return;
    }

    const activeLang = (() => {
      try {
        const { getCurrentLanguage } = require("@/stores/usePreferencesStore") as typeof import("@/stores/usePreferencesStore");
        return getCurrentLanguage();
      } catch {
        return "id";
      }
    })();
    const localizedLabel =
      /^(Timer memasak|Cooking timer)$/i.test(label.trim())
        ? activeLang === "en"
          ? "Cooking timer"
          : "Timer memasak"
        : /^(Langkah|Step)\s+(\d+)$/i.test(label.trim())
        ? label.trim().replace(/^(Langkah|Step)\s+/i, activeLang === "en" ? "Step " : "Langkah ")
        : label;
    const notifTitle = activeLang === "en" ? "Cooking Timer Complete" : "Timer Memasak Selesai";
    const notifBody =
      activeLang === "en" ? `${localizedLabel} is done.` : `${localizedLabel} sudah selesai.`;
    const channelName =
      activeLang === "en" ? "Better Life Cooking Timer" : "Timer Memasak Better Life";

    const currentOS = getPlatformOS();
    if (currentOS === "web") {
      if (
        typeof globalThis !== "undefined" &&
        "Notification" in globalThis &&
        globalThis.Notification?.permission === "granted"
      ) {
        const handle = setTimeout(() => {
          if (activeCookingWebTimers.get(timerId) === handle) {
            activeCookingWebTimers.delete(timerId);
          }
          if (isStale() || globalThis.Notification?.permission !== "granted") return;
          try {
            const notif = new globalThis.Notification(notifTitle, {
              body: notifBody,
              tag: `${COOKING_TIMER_NOTIFICATION_PREFIX}${timerId}`,
              icon: WEB_NOTIFICATION_ICON_PATH,
            });
            notif.onclick = () => {
              try {
                globalThis.window?.focus?.();
              } catch {
                // Ignore focus restrictions
              }
            };
          } catch {
            // Browser suppressed notification
          }
        }, delayMs);
        activeCookingWebTimers.set(timerId, handle);
      }
      return;
    }

    const permission = await this.getPermissionStatus();
    if (isStale() || permission !== "granted") return;

    const Notifications = loadExpoNotifications();
    if (!Notifications?.scheduleNotificationAsync) return;

    try {
      if (currentOS === "android") {
        await ensureAndroidNotificationChannel(
          Notifications,
          ANDROID_COOKING_CHANNEL_ID,
          channelName,
          [0, 250, 120, 250]
        );
        if (isStale()) return;
      }

      const deterministicId = `${COOKING_TIMER_NOTIFICATION_PREFIX}${timerId}`;
      const id = await Notifications.scheduleNotificationAsync({
        identifier: deterministicId,
        content: {
          title: notifTitle,
          body: notifBody,
          sound: true,
          color: NOTIFICATION_ACCENT_COLOR,
          data: {
            kind: "cooking_timer",
            timerId,
            ...(recipeId ? { recipeId } : {}),
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes?.TIME_INTERVAL ?? "timeInterval",
          seconds: Math.max(1, Math.ceil(delayMs / 1000)),
          repeats: false,
          ...(currentOS === "android" ? { channelId: ANDROID_COOKING_CHANNEL_ID } : {}),
        },
      });
      const resolvedId = typeof id === "string" && id ? id : deterministicId;
      if (isStale()) {
        await Notifications.cancelScheduledNotificationAsync?.(resolvedId).catch(() => undefined);
        await Notifications.cancelScheduledNotificationAsync?.(deterministicId).catch(() => undefined);
        return;
      }
      activeCookingNotificationIds.set(timerId, resolvedId);
    } catch {
      // Non-fatal
    }
  },

  async cancelCookingTimerAlert(timerId: string): Promise<void> {
    cookingTimerOpSeq.set(timerId, (cookingTimerOpSeq.get(timerId) ?? 0) + 1);
    const webHandle = activeCookingWebTimers.get(timerId);
    if (webHandle) {
      clearTimeout(webHandle);
      activeCookingWebTimers.delete(timerId);
    }
    if (typeof activeAdapter.cancelCookingTimer === "function") {
      await activeAdapter.cancelCookingTimer(timerId).catch(() => undefined);
      return;
    }
    const nativeId = activeCookingNotificationIds.get(timerId);
    activeCookingNotificationIds.delete(timerId);
    const Notifications = loadExpoNotifications();
    if (Notifications?.cancelScheduledNotificationAsync) {
      if (nativeId) {
        await Notifications.cancelScheduledNotificationAsync(nativeId).catch(() => undefined);
      }
      await Notifications.cancelScheduledNotificationAsync(
        `${COOKING_TIMER_NOTIFICATION_PREFIX}${timerId}`
      ).catch(() => undefined);
    }
  },

  async cancelAllCookingTimerAlerts(): Promise<void> {
    cookingGlobalSeq += 1;
    for (const [id, webHandle] of Array.from(activeCookingWebTimers.entries())) {
      clearTimeout(webHandle);
      activeCookingWebTimers.delete(id);
    }
    if (typeof activeAdapter.cancelAllCookingTimers === "function") {
      await activeAdapter.cancelAllCookingTimers().catch(() => undefined);
      return;
    }
    const idsToCancel = new Set<string>(activeCookingNotificationIds.values());
    for (const timerId of activeCookingNotificationIds.keys()) {
      idsToCancel.add(`${COOKING_TIMER_NOTIFICATION_PREFIX}${timerId}`);
    }
    activeCookingNotificationIds.clear();

    const Notifications = loadExpoNotifications();
    if (!Notifications?.cancelScheduledNotificationAsync) return;
    try {
      if (typeof Notifications.getAllScheduledNotificationsAsync === "function") {
        const scheduled = await Notifications.getAllScheduledNotificationsAsync();
        if (Array.isArray(scheduled)) {
          for (const item of scheduled) {
            if (isCookingTimerNotificationEntry(item) && typeof item?.identifier === "string" && item.identifier) {
              idsToCancel.add(item.identifier);
            }
          }
        }
      }
      for (const id of idsToCancel) {
        await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
      }
    } catch {
      // Non-fatal
    }
  },

  async cancelStreakReminder(): Promise<void> {
    streakReminderSeq += 1;
    clearStreakWebTimer();
    if (typeof activeAdapter.cancelStreakReminder === "function") {
      await activeAdapter.cancelStreakReminder().catch(() => undefined);
      return;
    }
    const prevId = activeStreakNativeId;
    activeStreakNativeId = null;
    if (getPlatformOS() === "web") return;
    const Notifications = loadExpoNotifications();
    if (!Notifications?.cancelScheduledNotificationAsync) return;
    try {
      if (prevId) {
        await Notifications.cancelScheduledNotificationAsync(prevId).catch(() => undefined);
      }
      await Notifications.cancelScheduledNotificationAsync(STREAK_REMINDER_NOTIFICATION_ID).catch(
        () => undefined
      );
      if (typeof Notifications.getAllScheduledNotificationsAsync === "function") {
        const scheduled = await Notifications.getAllScheduledNotificationsAsync();
        if (Array.isArray(scheduled)) {
          for (const item of scheduled) {
            if (isStreakReminderNotificationEntry(item) && typeof item?.identifier === "string") {
              await Notifications.cancelScheduledNotificationAsync(item.identifier).catch(
                () => undefined
              );
            }
          }
        }
      }
    } catch {
      // Non-fatal
    }
  },

  async syncStreakReminder(params: {
    enabled: boolean;
    masterEnabled: boolean;
    time: string;
    todayCompleted: boolean;
    todayDate: string;
    currentStreak?: number;
    lang?: AppLanguage;
  }): Promise<{ scheduled: boolean; reason: string }> {
    const rev = accountRevision();
    const opSeq = ++streakReminderSeq;
    const isStale = () => rev !== accountRevision() || opSeq !== streakReminderSeq;

    const run = async () => {
      clearStreakWebTimer();
      if (typeof activeAdapter.cancelStreakReminder === "function") {
        await activeAdapter.cancelStreakReminder().catch(() => undefined);
      } else if (getPlatformOS() !== "web") {
        const Notifications = loadExpoNotifications();
        if (Notifications?.cancelScheduledNotificationAsync) {
          if (activeStreakNativeId) {
            await Notifications.cancelScheduledNotificationAsync(activeStreakNativeId).catch(
              () => undefined
            );
            activeStreakNativeId = null;
          }
          await Notifications.cancelScheduledNotificationAsync(
            STREAK_REMINDER_NOTIFICATION_ID
          ).catch(() => undefined);
        }
      }

      if (isStale()) return { scheduled: false, reason: "stale" };
      if (!params.masterEnabled || !params.enabled) {
        return { scheduled: false, reason: "disabled" };
      }
      if (params.todayCompleted) {
        return { scheduled: false, reason: "completed" };
      }

      const now = new Date();
      const { hour, minute } = parseTimeString(params.time || "20:00");
      const target = new Date(now);
      target.setHours(hour, minute, 0, 0);
      const delayMs = target.getTime() - now.getTime();
      if (!Number.isFinite(delayMs) || delayMs < 1000) {
        return { scheduled: false, reason: "time_passed" };
      }

      const lang = params.lang ?? getSchedulerLanguage();
      const isEn = lang === "en";
      const streak = Math.max(0, Math.round(params.currentStreak ?? 0));
      const title = isEn
        ? streak > 0
          ? `Keep your ${streak}-day streak going`
          : "Start today's streak"
        : streak > 0
          ? `Pertahankan streak ${streak} hari`
          : "Mulai streak hari ini";
      const body = isEn
        ? "Log one meal or hit your water or step goal to keep today active."
        : "Catat satu makanan atau penuhi target air atau langkah hari ini.";

      if (typeof activeAdapter.scheduleStreakReminder === "function") {
        const permission = await this.getPermissionStatus();
        if (isStale() || permission !== "granted") {
          return { scheduled: false, reason: "permission_denied" };
        }
        await activeAdapter
          .scheduleStreakReminder({ title, body, delayMs, date: params.todayDate })
          .catch(() => undefined);
        return { scheduled: !isStale(), reason: "scheduled" };
      }

      if (getPlatformOS() === "web") {
        if (
          typeof globalThis === "undefined" ||
          !("Notification" in globalThis) ||
          globalThis.Notification?.permission !== "granted"
        ) {
          return { scheduled: false, reason: "permission_denied" };
        }
        activeStreakWebTimer = setTimeout(() => {
          activeStreakWebTimer = null;
          if (isStale() || globalThis.Notification?.permission !== "granted") return;
          try {
            const notif = new globalThis.Notification(title, {
              body,
              tag: STREAK_REMINDER_NOTIFICATION_ID,
              icon: WEB_NOTIFICATION_ICON_PATH,
            });
            notif.onclick = () => {
              try {
                globalThis.window?.focus?.();
              } catch {
                // ignore
              }
            };
          } catch {
            // Browser suppressed notification
          }
        }, delayMs);
        return { scheduled: true, reason: "scheduled" };
      }

      const permission = await this.getPermissionStatus();
      if (isStale() || permission !== "granted") {
        return { scheduled: false, reason: "permission_denied" };
      }
      const Notifications = loadExpoNotifications();
      if (!Notifications?.scheduleNotificationAsync) {
        return { scheduled: false, reason: "unsupported" };
      }

      try {
        if (getPlatformOS() === "android") {
          const channelName = isEn
            ? "Better Life Daily Reminders"
            : "Pengingat Harian Better Life";
          await ensureAndroidNotificationChannel(
            Notifications,
            ANDROID_CHANNEL_ID,
            channelName,
            [0, 200, 120, 200]
          );
          if (isStale()) return { scheduled: false, reason: "stale" };
        }
        const scheduledId = await Notifications.scheduleNotificationAsync({
          identifier: STREAK_REMINDER_NOTIFICATION_ID,
          content: {
            title,
            body,
            sound: "default",
            color: NOTIFICATION_ACCENT_COLOR,
            data: {
              reminderKey: "streak-today",
              kind: "streak_reminder",
              date: params.todayDate,
            },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes?.TIME_INTERVAL ?? "timeInterval",
            seconds: Math.max(1, Math.ceil(delayMs / 1000)),
            repeats: false,
            ...(getPlatformOS() === "android" ? { channelId: ANDROID_CHANNEL_ID } : {}),
          },
        });
        const resolvedId =
          typeof scheduledId === "string" && scheduledId
            ? scheduledId
            : STREAK_REMINDER_NOTIFICATION_ID;
        if (isStale()) {
          await Notifications.cancelScheduledNotificationAsync?.(resolvedId).catch(() => undefined);
          return { scheduled: false, reason: "stale" };
        }
        activeStreakNativeId = resolvedId;
        return { scheduled: true, reason: "scheduled" };
      } catch {
        return { scheduled: false, reason: "error" };
      }
    };

    const op = scheduleChain.then(run);
    scheduleChain = op.catch(() => undefined);
    return op;
  },

  async cancelReminderNotifications(): Promise<void> {
    await this.cancelStreakReminder();
    const op = scheduleChain.then(() => activeAdapter.cancelAll());
    scheduleChain = op.catch(() => undefined);
    return op;
  },

  async cancelAllNotifications(): Promise<void> {
    await this.cancelAllCookingTimerAlerts();
    await this.cancelStreakReminder();
    const op = scheduleChain.then(() => activeAdapter.cancelAll());
    scheduleChain = op.catch(() => undefined);
    return op;
  },

  async syncSchedule(config: ReminderScheduleConfig): Promise<{
    permissionStatus: NotificationPermissionState;
    scheduledCount: number;
    specs: ScheduledNotificationSpec[];
  }> {
    const run = async () => {
      const specs = buildNotificationSpecs(config);
      if (!config.masterEnabled || specs.length === 0) {
        await activeAdapter.cancelAll();
        const permissionStatus = await activeAdapter.getPermissionStatus();
        return { permissionStatus, scheduledCount: 0, specs: [] };
      }

      const permissionStatus = await activeAdapter.getPermissionStatus();
      if (permissionStatus !== "granted") {
        await activeAdapter.cancelAll();
        return { permissionStatus, scheduledCount: 0, specs };
      }

      const scheduledCount = await activeAdapter.scheduleSpecs(specs);
      return { permissionStatus, scheduledCount, specs };
    };

    const op = scheduleChain.then(run);
    scheduleChain = op.catch(() => undefined);
    return op;
  },
};
