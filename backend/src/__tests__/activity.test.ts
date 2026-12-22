import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app } from "../index.js";

describe("Backend Activity API Integration", () => {
  let authToken = "";

  before(async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        email: `activity-${Date.now()}@example.com`,
        phone: "08129876543",
        password: "Password123!",
        name: "Activity Tester",
      });
    assert.equal(res.status, 201);
    authToken = res.body.token;
  });

  it("GET /api/activity — should reject unauthenticated requests with 401", async () => {
    const res = await request(app).get("/api/activity");
    assert.equal(res.status, 401);
  });

  it("GET /api/activity — should return default activity stats when authenticated", async () => {
    const res = await request(app)
      .get("/api/activity")
      .set("Authorization", `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.ok(typeof res.body.steps === "number");
    assert.ok(typeof res.body.stepGoal === "number");
    assert.ok(typeof res.body.exerciseCalories === "number");
  });

  it("POST /api/activity/steps — should reject invalid step input with 400", async () => {
    const res = await request(app)
      .post("/api/activity/steps")
      .set("Authorization", `Bearer ${authToken}`)
      .send({ steps: -100 });

    assert.equal(res.status, 400);
    assert.equal(res.body.error, "Validation Error");
  });

  it("POST /api/activity/steps — should increment steps and calculate exercise metrics", async () => {
    const res = await request(app)
      .post("/api/activity/steps")
      .set("Authorization", `Bearer ${authToken}`)
      .send({ steps: 2000 });

    assert.equal(res.status, 200);
    assert.ok(res.body.steps >= 2000);
    assert.equal(res.body.exerciseCalories, Math.round(res.body.steps * 0.04));
    assert.equal(res.body.exerciseDurationMinutes, Math.round(res.body.steps / 100));
  });

  it("keeps simultaneous water deltas and an independent step edit", async () => {
    const date = "2026-11-18";
    const headers = { Authorization: `Bearer ${authToken}` };
    const updates = await Promise.all([
      ...Array.from({ length: 4 }, () =>
        request(app).post("/api/activity/water").set(headers).send({ date, glasses: 1 })),
      request(app).post("/api/activity/steps").set(headers).send({ date, steps: 1234 }),
    ]);
    assert.ok(updates.every((response) => response.status === 200));
    const result = await request(app).get("/api/activity").set(headers).query({ date });
    assert.equal(result.body.steps, 1234);
    assert.equal(result.body.waterGlasses, 4);
  });

  it("preserves water and sensor steps on partial PUT /api/activity manualSteps update", async () => {
    const date = "2026-11-19";
    const headers = { Authorization: `Bearer ${authToken}` };
    const seed = await request(app)
      .put("/api/activity")
      .set(headers)
      .send({ date, sensorSteps: 500, manualSteps: 600, steps: 600, waterGlasses: 3 });
    assert.equal(seed.status, 200);

    const partial = await request(app)
      .put("/api/activity")
      .set(headers)
      .send({ date, manualSteps: 950 });
    assert.equal(partial.status, 200);
    assert.equal(partial.body.steps, 950);
    assert.equal(partial.body.manualSteps, 950);
    assert.equal(partial.body.sensorSteps, 500);
    assert.equal(partial.body.waterGlasses, 3);
  });

  it("keeps the highest daily sensor reading across delayed uploads and manual corrections", async () => {
    const date = "2026-11-20";
    const headers = { Authorization: `Bearer ${authToken}` };
    const update = (values: Record<string, number>) =>
      request(app).put("/api/activity").set(headers).send({ date, ...values }).expect(200);
    await update({ sensorSteps: 6200 });
    const stale = await update({ sensorSteps: 4800, steps: 4800 });
    assert.equal(stale.body.steps, 6200);
    assert.equal(stale.body.sensorSteps, 6200);
    assert.equal(stale.body.exerciseCalories, 248);
    assert.equal((await update({ manualSteps: 7000 })).body.steps, 7000);
    assert.equal((await update({ manualSteps: 100 })).body.steps, 6200);
    const increment = await request(app).post("/api/activity/steps").set(headers)
      .send({ date, steps: 120 }).expect(200);
    assert.equal(increment.body.steps, 6320);
    assert.equal((await update({ sensorSteps: 6210 })).body.steps, 6320);
  });
});
