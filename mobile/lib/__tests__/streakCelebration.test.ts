import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { StreakMilestoneState } from "@better-life/shared";
import { setAccountScope } from "../accountScope";
import type { StreakSummarySnapshot } from "../api/streakApi";
import { translate } from "../i18n";
import {
  evaluateStreakCelebration,
  resetStreakCelebrationState,
} from "../streakCelebration";
import {
  DAILY_TIMELINE,
  MILESTONE_TIMELINE,
  buildCelebrationWeekDays,
  classifyCelebrationDay,
  getCelebrationMode,
  getCelebrationTimeline,
  getEmberFlight,
  getRollStartCount,
  isRealStreakGain,
  shouldTriggerStreakSoundAndHaptic,
} from "../streakCelebrationChoreography";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function readMobile(relPath: string): string {
  return fs.readFileSync(path.join(MOBILE_ROOT, relPath), "utf8");
}

function makeSummary(
  overrides: Partial<StreakSummarySnapshot> = {}
): StreakSummarySnapshot {
  const today = overrides.today ?? "2026-12-29";
  return {
    today,
    todayStatus: "pending",
    currentStreak: 3,
    longestStreak: 7,
    totalActiveDays: 10,
    freezesAvailable: 1,
    freezeCap: 2,
    freezeEarnInterval: 7,
    freezeProgressDays: 3,
    lastActiveDate: "2026-12-28",
    earliestActiveDate: "2026-12-20",
    activeDates: ["2026-12-26", "2026-12-27", "2026-12-28"],
    frozenDates: [],
    dayStatuses: {
      "2026-12-26": "active",
      "2026-12-27": "active",
      "2026-12-28": "active",
      "2026-12-29": "pending",
    },
    days: [],
    todayDetail: {
      date: today,
      status: "pending",
      foodLogged: false,
      waterMet: false,
      stepsMet: false,
      mealCount: 0,
      waterGlasses: 0,
      waterGoal: 8,
      steps: 0,
      stepGoal: 6000,
    },
    milestones: [],
    pendingCelebrations: [],
    source: "server",
    ...overrides,
  };
}

function makeMilestone(days: number, overrides: Partial<StreakMilestoneState> = {}): StreakMilestoneState {
  return {
    days,
    key: `streak_${days}`,
    pose: "celebrate",
    titleId: `Streak ${days} hari`,
    titleEn: `${days}-day streak`,
    unlocked: true,
    unlockedAt: "2026-12-29T10:00:00.000Z",
    acknowledgedAt: null,
    ...overrides,
  };
}

describe("Streak celebration choreography & timelines", () => {
  it("maps daily to 1.5s compact and milestone / daily_milestone to 3.2s fullscreen", () => {
    assert.equal(getCelebrationMode("daily"), "daily");
    assert.equal(getCelebrationMode("milestone"), "milestone");
    assert.equal(getCelebrationMode("daily_milestone"), "milestone");

    assert.equal(getCelebrationTimeline("daily"), DAILY_TIMELINE);
    assert.equal(getCelebrationTimeline("milestone"), MILESTONE_TIMELINE);
    assert.equal(getCelebrationTimeline("daily_milestone"), MILESTONE_TIMELINE);

    assert.equal(DAILY_TIMELINE.totalDurationMs, 1500);
    assert.equal(MILESTONE_TIMELINE.totalDurationMs, 3200);
  });

  it("orders every stage cleanly inside totalDurationMs with Tunas running after burst", () => {
    for (const tl of [DAILY_TIMELINE, MILESTONE_TIMELINE]) {
      assert.ok(tl.dim.start === 0);
      assert.ok(tl.flame.start > tl.dim.start);
      assert.ok(tl.count.start > tl.flame.start);
      assert.ok(tl.burst.start > tl.count.start);
      assert.ok(tl.tunas.start > tl.burst.start);
      assert.ok(tl.calendar.start > tl.tunas.start);
      assert.ok(tl.cta.start > tl.calendar.start);

      assert.ok(tl.dim.start + tl.dim.duration <= tl.totalDurationMs);
      assert.ok(tl.flame.start + tl.flame.duration <= tl.totalDurationMs);
      assert.ok(tl.count.start + tl.count.duration <= tl.totalDurationMs);
      assert.ok(tl.burst.start + tl.burst.duration <= tl.totalDurationMs);
      assert.ok(tl.tunas.start + tl.tunas.duration <= tl.totalDurationMs);
      assert.ok(tl.calendar.start + tl.calendar.duration <= tl.totalDurationMs);
      assert.ok(tl.cta.start + tl.cta.duration <= tl.totalDurationMs);
      assert.equal(
        tl.calendar.staggerMs * 6 + tl.calendar.itemDurationMs <= tl.calendar.duration,
        true,
        `${tl.mode} calendar stagger must fit within calendar window`
      );
    }
  });

  it("lands the count on the burst and the ember on today's check across a year boundary", () => {
    for (const timeline of [DAILY_TIMELINE, MILESTONE_TIMELINE]) {
      const { count, burst, tunas, calendar, cta } = timeline;
      const flight = getEmberFlight(timeline);
      const week = buildCelebrationWeekDays({
        todayDate: "2027-01-01",
        dayStatuses: { "2026-12-31": "frozen", "2027-01-01": "active" },
        timeline,
      });
      assert.equal(count.start + count.duration, burst.start);
      assert.ok(flight.start > tunas.start && flight.start < tunas.start + tunas.duration);
      assert.ok(flight.duration > 0);
      assert.equal(flight.start + flight.duration, week[6].revealDelayMs);
      assert.equal(week[5].kind, "frozen");
      assert.equal(week[6].kind, "active");
      assert.ok(cta.start >= week[6].revealDelayMs);
      assert.equal(week[6].revealDelayMs + calendar.itemDurationMs, calendar.start + calendar.duration);
      assert.equal(cta.start + cta.duration, timeline.totalDurationMs);
    }
  });

  it("enables rolling count strictly when there is a real confirmed gain", () => {
    assert.equal(isRealStreakGain(null, 5), false);
    assert.equal(isRealStreakGain(undefined, 1), false);
    assert.equal(isRealStreakGain(7, 7), false);
    assert.equal(isRealStreakGain(8, 7), false);
    assert.equal(isRealStreakGain(0, 1), true);
    assert.equal(isRealStreakGain(6, 7), true);

    assert.equal(getRollStartCount(null, 5), 5);
    assert.equal(getRollStartCount(7, 7), 7);
    assert.equal(getRollStartCount(8, 7), 7);
    assert.equal(getRollStartCount(0, 1), 0);
    assert.equal(getRollStartCount(6, 7), 6);
  });

  it("builds a real 7-day rolling calendar window with monotonic stagger delays", () => {
    const days = buildCelebrationWeekDays({
      todayDate: "2026-12-29",
      earliestActiveDate: "2026-12-24",
      dayStatuses: {
        "2026-12-24": "active",
        "2026-12-25": "frozen",
        "2026-12-26": "missed",
        "2026-12-27": "active",
        "2026-12-28": "active",
        "2026-12-29": "active",
      },
      timeline: MILESTONE_TIMELINE,
    });

    assert.equal(days.length, 7);
    assert.equal(days[0].dateKey, "2026-12-23");
    assert.equal(days[0].kind, "before");
    assert.equal(days[1].kind, "active");
    assert.equal(days[2].kind, "frozen");
    assert.equal(days[3].kind, "missed");
    assert.equal(days[6].dateKey, "2026-12-29");
    assert.equal(days[6].kind, "active");
    assert.equal(days[6].isToday, true);

    for (let i = 1; i < days.length; i++) {
      assert.equal(
        days[i].revealDelayMs - days[i - 1].revealDelayMs,
        MILESTONE_TIMELINE.calendar.staggerMs
      );
    }

    assert.equal(
      classifyCelebrationDay("2026-12-29", "2026-12-29", "2026-12-20", {}),
      "pending"
    );
  });

  it("gates haptic and sound once per payload and plays sound only on confirmed gain", () => {
    const played = new Set<string>();

    assert.deepEqual(
      shouldTriggerStreakSoundAndHaptic({
        payloadId: "p1",
        playedIds: played,
        canAnimate: false,
        hasRealGain: true,
      }),
      { shouldPlayHaptic: false, shouldPlaySound: false }
    );

    assert.deepEqual(
      shouldTriggerStreakSoundAndHaptic({
        payloadId: "p1",
        playedIds: played,
        canAnimate: true,
        hasRealGain: true,
      }),
      { shouldPlayHaptic: true, shouldPlaySound: true }
    );

    played.add("p1");
    assert.deepEqual(
      shouldTriggerStreakSoundAndHaptic({
        payloadId: "p1",
        playedIds: played,
        canAnimate: true,
        hasRealGain: true,
      }),
      { shouldPlayHaptic: false, shouldPlaySound: false }
    );

    assert.deepEqual(
      shouldTriggerStreakSoundAndHaptic({
        payloadId: "p2",
        playedIds: played,
        canAnimate: true,
        hasRealGain: false,
      }),
      { shouldPlayHaptic: true, shouldPlaySound: false }
    );
  });
});

describe("Streak celebration guards & state transitions", () => {
  it("ignores first hydration, offline/merged snapshots, guest, and backgrounded gains while reporting exact previousStreak", () => {
    resetStreakCelebrationState();
    setAccountScope("streak.test@example.com");

    try {
      // Guest is ignored
      assert.equal(
        evaluateStreakCelebration({
          revision: 1,
          account: "guest",
          todayDate: "2026-12-29",
          appActive: true,
          summary: makeSummary({ todayStatus: "active", currentStreak: 4 }),
        }),
        null
      );

      // Local / merged snapshots are ignored
      assert.equal(
        evaluateStreakCelebration({
          revision: 1,
          account: "streak.test@example.com",
          todayDate: "2026-12-29",
          appActive: true,
          summary: makeSummary({ source: "merged", todayStatus: "pending", currentStreak: 3 }),
        }),
        null
      );

      // First server hydration records baseline silently
      assert.equal(
        evaluateStreakCelebration({
          revision: 1,
          account: "streak.test@example.com",
          todayDate: "2026-12-29",
          appActive: true,
          summary: makeSummary({ todayStatus: "pending", currentStreak: 6 }),
        }),
        null
      );

      // Backgrounded confirmed gain is deferred until foreground
      assert.equal(
        evaluateStreakCelebration({
          revision: 1,
          account: "streak.test@example.com",
          todayDate: "2026-12-29",
          appActive: false,
          summary: makeSummary({
            todayStatus: "active",
            currentStreak: 7,
            pendingCelebrations: [makeMilestone(7)],
          }),
        }),
        null
      );

      // Foreground confirmed pending -> active gain fires once with exact previousStreak & milestone
      const decision = evaluateStreakCelebration({
        revision: 1,
        account: "streak.test@example.com",
        todayDate: "2026-12-29",
        appActive: true,
        summary: makeSummary({
          todayStatus: "active",
          currentStreak: 7,
          pendingCelebrations: [makeMilestone(7)],
        }),
      });
      assert.ok(decision);
      assert.equal(decision.shouldTriggerDaily, true);
      assert.equal(decision.previousStreak, 6);
      assert.equal(decision.currentStreak, 7);
      assert.equal(decision.hasRealGain, true);
      assert.equal(decision.highestMilestone?.days, 7);
      assert.deepEqual(decision.ackMilestoneDays, [7]);

      // Duplicate snapshot is suppressed
      assert.equal(
        evaluateStreakCelebration({
          revision: 1,
          account: "streak.test@example.com",
          todayDate: "2026-12-29",
          appActive: true,
          summary: makeSummary({
            todayStatus: "active",
            currentStreak: 7,
            pendingCelebrations: [makeMilestone(7)],
          }),
        }),
        null
      );

      // Milestone-only arrival without count increase reports hasRealGain = false
      const milestoneOnly = evaluateStreakCelebration({
        revision: 1,
        account: "streak.test@example.com",
        todayDate: "2026-12-29",
        appActive: true,
        summary: makeSummary({
          todayStatus: "active",
          currentStreak: 7,
          pendingCelebrations: [makeMilestone(14)],
        }),
      });
      assert.ok(milestoneOnly);
      assert.equal(milestoneOnly.shouldTriggerDaily, false);
      assert.equal(milestoneOnly.previousStreak, 7);
      assert.equal(milestoneOnly.currentStreak, 7);
      assert.equal(milestoneOnly.hasRealGain, false);
      assert.equal(milestoneOnly.highestMilestone?.days, 14);
    } finally {
      resetStreakCelebrationState();
      setAccountScope(undefined);
    }
  });
});

describe("Streak celebration wiring & bilingual copy", () => {
  it("provides aligned ID/EN strings and wires parent contracts without regressions", () => {
    const keys = [
      "streak.popup.title",
      "streak.popup.days",
      "streak.popup.message",
      "streak.popup.dailyMotivationDay1",
      "streak.popup.milestoneMotivation",
      "streak.popup.weekTitle",
      "streak.popup.continue",
      "streak.popup.view",
      "streak.popup.skip",
      "streak.popup.skipA11y",
      "streak.popup.close",
    ] as const;

    for (const key of keys) {
      const idVal = translate("id", key);
      const enVal = translate("en", key);
      assert.ok(idVal && idVal !== key, `Missing ID translation for ${key}`);
      assert.ok(enVal && enVal !== key, `Missing EN translation for ${key}`);
      assert.equal(idVal.includes("\u2014"), false, `Em-dash in ID key ${key}`);
      assert.equal(enVal.includes("\u2014"), false, `Em-dash in EN key ${key}`);
    }

    const compSrc = readMobile("components/StreakCelebration.tsx");
    assert.ok(compSrc.includes("<StreakTunas"));
    assert.ok(compSrc.includes("days={displayStreakCount}"));
    assert.ok(compSrc.includes("progress={dance}"));
    assert.ok(compSrc.includes('from "@/lib/streakSound"'));
    assert.ok(compSrc.includes("playStreakSound()"));
    assert.ok(compSrc.includes("triggerLightHaptic"));
    assert.ok(compSrc.includes("useLiveReducedMotion"));
    assert.ok(compSrc.includes("useAppActive"));
    assert.ok(compSrc.includes("cancelAnimation"));
    assert.ok(compSrc.includes('variant="fullscreen"'));
    assert.ok(compSrc.includes('variant="dialog"'));
    assert.ok(compSrc.includes('t("streak.popup.continue")'));
    assert.ok(compSrc.includes('t("streak.popup.view")'));
    assert.ok(compSrc.includes('t("streak.popup.skip")'));
    assert.ok(compSrc.includes('t("streak.popup.close")'));

    const sheetSrc = readMobile("components/ui/ModalSheet.tsx");
    assert.ok(sheetSrc.includes('"fullscreen"'));
    assert.ok(sheetSrc.includes("dialogEntrance"));
  });
});
