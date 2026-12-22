import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  NOTIFICATION_ACCENT_COLOR,
  WEB_NOTIFICATION_ICON_PATH,
  notificationScheduler,
  resolveNotificationTarget,
  type ReminderScheduleConfig,
} from "../notificationScheduler";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function readPngHeader(filePath: string): {
  width: number;
  height: number;
  colorType: number;
} {
  const buf = fs.readFileSync(filePath);
  // PNG signature is 8 bytes; IHDR chunk starts at byte 8 (length 4 + 'IHDR' 4 + data)
  assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `Invalid PNG: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    colorType: buf.readUInt8(25), // 6 = RGBA
  };
}

describe("Notification mascot icons and tap routing", () => {
  it("configures expo-notifications with transparent square mascot icons, accent color, and default channel", () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(MOBILE_ROOT, "app.json"), "utf8"));
    const notifPlugin = (appJson.expo.plugins as any[]).find(
      (entry) => Array.isArray(entry) && entry[0] === "expo-notifications"
    );
    assert.ok(notifPlugin, "expo-notifications plugin must be configured as a tuple with options");
    const opts = notifPlugin[1];
    assert.equal(opts.icon, "./assets/notification-icon.png");
    assert.equal(opts.largeIcon, "./assets/notification-large-icon.png");
    assert.equal(opts.color, NOTIFICATION_ACCENT_COLOR);
    assert.equal(opts.defaultChannel, "betterlife-reminders");

    const smallPng = readPngHeader(path.join(MOBILE_ROOT, "assets/notification-icon.png"));
    assert.equal(smallPng.width, smallPng.height, "small notification icon must be square");
    assert.equal(smallPng.colorType, 6, "small notification icon must be RGBA with alpha mask");

    const largePng = readPngHeader(path.join(MOBILE_ROOT, "assets/notification-large-icon.png"));
    assert.equal(largePng.width, largePng.height, "large notification icon must be square");
    assert.equal(largePng.colorType, 6, "large notification icon must be RGBA");

    const webPng = readPngHeader(path.join(MOBILE_ROOT, "public/notification-icon.png"));
    assert.equal(webPng.width, webPng.height);
    assert.equal(webPng.colorType, 6);
  });

  it("resolves notification taps to the screen matching each reminder function", () => {
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "morning-water" }),
      { pathname: "/(app)/(tabs)" }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "water-interval-09-00" }),
      { pathname: "/(app)/(tabs)" }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "meal-breakfast" }),
      { pathname: "/(app)/(tabs)/meals", params: { slot: "Breakfast" } }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "meal-lunch" }),
      { pathname: "/(app)/(tabs)/meals", params: { slot: "Lunch" } }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "meal-snack" }),
      { pathname: "/(app)/(tabs)/meals", params: { slot: "Snack" } }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "meal-dinner" }),
      { pathname: "/(app)/(tabs)/meals", params: { slot: "Dinner" } }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "evening-journal" }),
      { pathname: "/(app)/(tabs)" }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "reminder", reminderKey: "weekly-weight-monday" }),
      { pathname: "/(app)/analytics" }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "cooking_timer", timerId: "t1", recipeId: "r-42" }),
      { pathname: "/(app)/recipe-detail", params: { id: "r-42" } }
    );
    assert.deepEqual(
      resolveNotificationTarget({ kind: "cooking_timer", timerId: "t1" }),
      { pathname: "/(app)/reminders" }
    );
    assert.deepEqual(resolveNotificationTarget(null), { pathname: "/(app)/reminders" });
  });

  it("includes mascot icon when firing web notifications", async (t) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "Notification");
    const fired: Array<{ tag?: string; icon?: string }> = [];
    class FakeNotification {
      static permission = "granted";
      onclick: (() => void) | null = null;
      constructor(_title: string, options: { tag?: string; icon?: string }) {
        fired.push(options);
      }
    }
    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      value: FakeNotification,
    });
    const now = new Date(2026, 11, 21, 6, 59);
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
    const config: ReminderScheduleConfig = {
      masterEnabled: true,
      waterReminderEnabled: false,
      waterIntervalHours: 2,
      waterStartHour: "07:00",
      waterEndHour: "20:00",
      morningWaterEnabled: true,
      morningWaterTime: "07:00",
      weeklyWeightEnabled: false,
      weeklyWeightTime: "07:00",
      eveningJournalEnabled: false,
      eveningJournalTime: "21:00",
      mealSlots: [],
    };
    try {
      await notificationScheduler.syncSchedule(config);
      t.mock.timers.tick(60_000);
      assert.equal(fired.length, 1);
      assert.equal(fired[0].tag, "betterlife-morning-water");
      assert.equal(fired[0].icon, WEB_NOTIFICATION_ICON_PATH);
    } finally {
      await notificationScheduler.cancelAllNotifications();
      if (original) Object.defineProperty(globalThis, "Notification", original);
      else Reflect.deleteProperty(globalThis, "Notification");
    }
  });

  it("wires NotificationResponseEffects, recipeId scheduling, and meals slot param", () => {
    const appLayout = fs.readFileSync(path.join(MOBILE_ROOT, "app/(app)/_layout.tsx"), "utf8");
    assert.ok(appLayout.includes("<NotificationResponseEffects />"));

    const timerStore = fs.readFileSync(
      path.join(MOBILE_ROOT, "stores/useCookingTimerStore.ts"),
      "utf8"
    );
    assert.ok(timerStore.includes("timer.recipeId"));

    const mealsScreen = fs.readFileSync(
      path.join(MOBILE_ROOT, "app/(app)/(tabs)/meals.tsx"),
      "utf8"
    );
    assert.ok(mealsScreen.includes("useLocalSearchParams"));
    assert.ok(mealsScreen.includes("slotParam"));
  });
});
