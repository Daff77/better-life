import assert from "node:assert/strict";
import { test } from "node:test";
import { notificationScheduler, type ReminderScheduleConfig } from "../notificationScheduler";

test("web reminders repeat across days and weeks until disabled", async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "Notification");
  const fired: string[] = [];
  class FakeNotification {
    static permission = "granted";
    constructor(_title: string, options: { tag: string }) {
      fired.push(options.tag);
    }
  }
  Object.defineProperty(globalThis, "Notification", { configurable: true, value: FakeNotification });
  // Saturday morning, over 24 hours ahead of the weekly Monday reminder.
  const now = new Date(2026, 11, 19, 6, 59);
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const config: ReminderScheduleConfig = {
    masterEnabled: true,
    waterReminderEnabled: false,
    waterIntervalHours: 2,
    waterStartHour: "07:00",
    waterEndHour: "20:00",
    morningWaterEnabled: true,
    morningWaterTime: "07:00",
    weeklyWeightEnabled: true,
    weeklyWeightTime: "07:00",
    eveningJournalEnabled: false,
    eveningJournalTime: "21:00",
    mealSlots: [],
  };
  try {
    const result = await notificationScheduler.syncSchedule(config);
    assert.equal(result.scheduledCount, 2);
    t.mock.timers.tick(60_000);
    assert.deepEqual(fired, ["betterlife-morning-water"]);
    for (let day = 1; day <= 9; day++) t.mock.timers.tick(86_400_000);
    assert.equal(fired.filter((tag) => tag === "betterlife-morning-water").length, 10);
    assert.equal(fired.filter((tag) => tag === "betterlife-weekly-weight-monday").length, 2);
    await notificationScheduler.syncSchedule({ ...config, masterEnabled: false });
    t.mock.timers.tick(7 * 86_400_000);
    assert.equal(fired.length, 12);
  } finally {
    await notificationScheduler.cancelAllNotifications();
    if (original) Object.defineProperty(globalThis, "Notification", original);
    else Reflect.deleteProperty(globalThis, "Notification");
  }
});
