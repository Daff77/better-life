import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app } from "../index.js";

describe("Backend Profile API Integration", () => {
  let authToken = "";

  before(async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        email: `profile-${Date.now()}@example.com`,
        phone: "081122334455",
        password: "Password123!",
        name: "Profile Tester",
      });
    assert.equal(res.status, 201);
    authToken = res.body.token;
  });

  it("GET /api/profile/me — should reject unauthenticated requests with 401", async () => {
    const res = await request(app).get("/api/profile/me");
    assert.equal(res.status, 401);
  });

  it("GET /api/profile/me — should return user info and null profile if not set yet", async () => {
    const res = await request(app)
      .get("/api/profile/me")
      .set("Authorization", `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.user.name, "Profile Tester");
    assert.equal(res.body.profile, null);
  });

  it("PUT /api/profile/personalization — should validate required fields and reject invalid data with 400", async () => {
    const res = await request(app)
      .put("/api/profile/personalization")
      .set("Authorization", `Bearer ${authToken}`)
      .send({
        goal: "Invalid Goal",
        weight: 15, // below minimum 30
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Validation Error");
  });

  it("PUT /api/profile/personalization — should save valid personalization data", async () => {
    const validData = {
      goal: "Lose weight",
      weight: 75,
      height: 175,
      gender: "Male",
      birthDate: {
        day: 15,
        month: "05",
        year: 1995,
      },
      cookingSkill: "Middle",
      dietType: "High Protein",
      allergies: ["Peanuts"],
      targetCalories: 2150,
    };

    const res = await request(app)
      .put("/api/profile/personalization")
      .set("Authorization", `Bearer ${authToken}`)
      .send(validData);

    assert.equal(res.status, 200);
    assert.equal(res.body.profile.goal, "Lose weight");
    assert.equal(res.body.profile.targetCalories, 2150);
    assert.equal(res.body.profile.onboardingCompleted, true);

    // Verify GET /api/profile/me now returns the saved profile
    const getRes = await request(app)
      .get("/api/profile/me")
      .set("Authorization", `Bearer ${authToken}`);

    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.profile.targetCalories, 2150);
  });

  it("does not restore a meal over newer or equal edits", async () => {
    const authorization = `Bearer ${authToken}`;
    const account = await request(app).get("/api/auth/me").set("Authorization", authorization);
    const meal = {
      id: "restore-version",
      type: "Lunch",
      name: "Lunch",
      calories: 600,
      dateKey: "2026-11-18",
      updatedAt: "2026-11-18T09:00:00.000Z",
    };
    const saved = await request(app).post("/api/meals").set("Authorization", authorization).send(meal);
    assert.equal(saved.status, 201);
    for (const updatedAt of ["2026-11-18T08:00:00.000Z", meal.updatedAt]) {
      const restored = await request(app).post("/api/profile/restore").set("Authorization", authorization)
        .send({ schemaVersion: 1, exportedAt: updatedAt, account: account.body.user, meals: [{ ...meal, calories: 450, updatedAt }] });
      assert.equal(restored.status, 200);
    }
    const observed = await request(app).get("/api/meals").set("Authorization", authorization);
    assert.equal(observed.body.find((item: { id: string }) => item.id === meal.id).calories, 600);
  });

  it("fills missing v1 records and preserves existing account data on repeat restore", async () => {
    const email = `restore-${Date.now()}@example.com`;
    const account = await request(app).post("/api/auth/register").send({
      email, phone: "081122334456", password: "Password123!", name: "Backup Tester",
    });
    assert.equal(account.status, 201);
    const authorization = `Bearer ${account.body.token}`;
    const personalization = {
      goal: "Eat balanced", weight: 70, height: 175, gender: "Male",
      birthDate: { day: 15, month: "05", year: 1995 }, cookingSkill: "Middle",
      dietType: "Omnivore", allergies: [], targetCalories: 2150,
    };
    const reminders = {
      masterEnabled: true, waterReminderEnabled: true, morningWaterEnabled: true,
      morningWaterTime: "07:00", waterIntervalHours: 2, waterStartHour: "08:00",
      waterEndHour: "20:00", eveningJournalEnabled: false, eveningJournalTime: "20:00",
      weeklyWeightEnabled: false, weeklyWeightTime: "08:00",
      mealSlots: [{ id: "breakfast", label: "Sarapan", subtitle: "", time: "07:00", enabled: true }],
    };
    const favorite = { itemId: "test-favorite", title: "Lunch", category: "Lunch", calories: 120 };
    const activity = { date: "2026-11-18", steps: 1200, manualSteps: 1200, waterGlasses: 2 };
    const backup = {
      schemaVersion: 1, exportedAt: "2026-11-18T08:00:00.000Z", account: { email },
      personalization, reminders, favorites: [favorite], activities: [activity],
    };
    const restore = (body: typeof backup) => request(app).post("/api/profile/restore")
      .set("Authorization", authorization).send(body);
    const first = await restore(backup);
    assert.equal(first.status, 200);
    assert.deepEqual(first.body.summary, {
      restoredPersonalization: true, restoredReminders: true,
      restoredMeals: 0, restoredFavorites: 1, restoredActivities: 1,
    });

    for (const res of [
      await request(app).put("/api/profile/personalization").set("Authorization", authorization)
        .send({ ...personalization, weight: 71 }),
      await request(app).put("/api/profile/reminders").set("Authorization", authorization)
        .send({ ...reminders, morningWaterTime: "08:00" }),
      await request(app).post("/api/profile/favorites").set("Authorization", authorization)
        .send({ ...favorite, calories: 220 }),
      await request(app).put("/api/activity").set("Authorization", authorization)
        .send({ ...activity, steps: 3200, manualSteps: 3200, waterGlasses: 5 }),
    ]) {
      assert.ok(res.status === 200 || res.status === 201);
    }

    const mixedBackup = {
      ...backup,
      favorites: [favorite, { ...favorite, itemId: "missing-favorite" }],
      activities: [activity, { ...activity, date: "2026-11-19" }],
    };
    for (const inserted of [1, 0]) {
      const result = await restore(mixedBackup);
      assert.equal(result.status, 200);
      assert.deepEqual(result.body.summary, {
        restoredPersonalization: false, restoredReminders: false,
        restoredMeals: 0, restoredFavorites: inserted, restoredActivities: inserted,
      });
    }

    const foreign = await restore({ ...backup, account: { email: "other@example.com" } });
    assert.equal(foreign.status, 403);
    assert.equal(foreign.body.code, "ACCOUNT_MISMATCH");
    const observed = await request(app).get("/api/profile/backup").set("Authorization", authorization);
    assert.equal(observed.status, 200);
    assert.equal(observed.body.personalization.weight, 71);
    assert.equal(observed.body.reminders.morningWaterTime, "08:00");
    assert.deepEqual(observed.body.favorites.map((item: typeof favorite) => [item.itemId, item.calories]).sort(),
      [["missing-favorite", 120], ["test-favorite", 220]]);
    assert.deepEqual(observed.body.activities.map((item: typeof activity) => [item.date, item.steps, item.waterGlasses]).sort(),
      [["2026-11-18", 3200, 5], ["2026-11-19", 1200, 2]]);
  });
});
