import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";
import { generateKeyPairSync } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { CertificateFormat } from "google-auth-library/build/src/auth/oauth2client.js";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { app, createExpoWebRouter } from "../index.js";
import { env } from "../config/env.js";
import { ensureDbReady } from "../db/index.js";
import * as schema from "../db/schema.js";
import { subscriptionService } from "../services/subscriptionService.js";
import { webAccountDeletionRouter } from "../routes/accountDeletionWeb.js";

function extractCookieValue(setCookieHeader: string[] | string | undefined, name: string): string | null {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const raw of list) {
    const part = raw.split(";")[0]?.trim() || "";
    if (part.startsWith(`${name}=`)) {
      return raw;
    }
  }
  return null;
}

describe("Account Deletion (Web & Mobile Auth), Subscriptions, and Profile Photo/Prefs Integration", () => {
  it("serves /hapus-akun & /delete-account assets with scoped CSP and priority over SERVE_EXPO_WEB", async () => {
    const pageRes = await request(app).get("/hapus-akun");
    assert.equal(pageRes.status, 200);
    assert.match(pageRes.headers["cache-control"] || "", /no-store/);
    assert.equal(pageRes.headers["x-robots-tag"], "noindex");
    assert.match(pageRes.headers["content-security-policy"] || "", /default-src 'none'/);
    assert.ok(pageRes.text.includes("Permintaan Penghapusan Akun"));
    assert.ok(pageRes.text.includes("HAPUS AKUN"));
    assert.ok(pageRes.text.includes("Masuk dengan Google"));
    assert.ok(pageRes.text.includes('data-google-client-id="'));

    const aliasRes = await request(app).get("/delete-account");
    assert.equal(aliasRes.status, 200);
    assert.ok(aliasRes.text.includes("Permintaan Penghapusan Akun"));

    const cssRes = await request(app).get("/hapus-akun-web.css");
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers["content-type"] || "", /text\/css/);

    const jsRes = await request(app).get("/hapus-akun-web.js");
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers["content-type"] || "", /javascript/);
    assert.ok(jsRes.text.includes("X-Better-Life-Session"));
    assert.ok(jsRes.text.includes("existingOnly: true"));
    assert.ok(jsRes.text.includes("googleIdToken"));

    // Scoped CSP must NOT leak onto unrelated endpoints like /api/auth/account/deletion-info (which keeps base-uri 'self')
    assert.match(pageRes.headers["content-security-policy"] || "", /base-uri 'none'/);
    const infoRes = await request(app).get("/api/auth/account/deletion-info");
    assert.equal(infoRes.status, 200);
    assert.equal(infoRes.body.confirmationPhrase, "HAPUS AKUN");
    assert.doesNotMatch(infoRes.headers["content-security-policy"] || "", /base-uri 'none'/);

    // SERVE_EXPO_WEB ordering: deletion routes win over Expo SPA catch-all
    const tempWebRoot = fs.mkdtempSync(path.join(os.tmpdir(), "betterlife-del-web-"));
    fs.writeFileSync(
      path.join(tempWebRoot, "index.html"),
      "<!doctype html><html><body>expo-spa-shell</body></html>",
      "utf8"
    );
    try {
      const testApp = express();
      testApp.use(webAccountDeletionRouter);
      const expoWeb = createExpoWebRouter(tempWebRoot);
      testApp.use((req, res, next) => {
        if (/^\/(api|health|live)(\/|$)/i.test(req.path)) return next();
        expoWeb(req, res, next);
      });

      const delHtml = await request(testApp).get("/hapus-akun").set("Accept", "text/html");
      assert.equal(delHtml.status, 200);
      assert.ok(delHtml.text.includes("Permintaan Penghapusan Akun"));

      const loginHtml = await request(testApp).get("/login").set("Accept", "text/html");
      assert.equal(loginHtml.status, 200);
      assert.ok(loginHtml.text.includes("expo-spa-shell"));
    } finally {
      fs.rmSync(tempWebRoot, { recursive: true, force: true });
    }
  });

  it("authenticates web cookie sessions for /api/auth/me and deletes password accounts cleanly with full cascade and PII anonymization", async () => {
    const unique = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `delete.pw.${unique}@betterlife.test`;
    const password = "StrongDeletePass123!";

    const reg = await request(app).post("/api/auth/register").send({
      name: "Delete Full Cascade",
      email,
      phone: "081200011122",
      password,
    });
    assert.equal(reg.status, 201);
    const userId = reg.body.user.id as string;

    // Web cookie login (simulates /hapus-akun-web.js)
    const loginCookieRes = await request(app)
      .post("/api/auth/login")
      .set("X-Better-Life-Session", "cookie")
      .send({ email, password });
    assert.equal(loginCookieRes.status, 200);
    const sessionCookie = extractCookieValue(loginCookieRes.headers["set-cookie"], "betterlife_session");
    assert.ok(sessionCookie, "Expected HttpOnly session cookie");

    const meCookieRes = await request(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie.split(";")[0])
      .set("X-Better-Life-Session", "cookie");
    assert.equal(meCookieRes.status, 200);
    assert.equal(meCookieRes.body.user.id, userId);

    // Populate every user-owned DB table
    const db = await ensureDbReady();
    const tinyPng = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 30, g: 140, b: 90 } },
    })
      .png()
      .toBuffer();
    const pngDataUri = `data:image/png;base64,${tinyPng.toString("base64")}`;

    await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${reg.body.token}`)
      .send({ photoUrl: pngDataUri });

    await request(app)
      .put("/api/profile/personalization")
      .set("Authorization", `Bearer ${reg.body.token}`)
      .send({
        goal: "Lose weight",
        weight: 72,
        targetWeight: 66,
        height: 172,
        gender: "Male",
        birthDate: { day: 29, month: "February", year: 2004 },
        cookingSkill: "Middle",
        dietType: "Vegetarian",
        allergies: ["Seafood", "terasi"],
        targetCalories: 1980,
      });

    await db.insert(schema.loggedMeals).values({
      id: `meal-${unique}`,
      userId,
      type: "Lunch",
      name: "Gado-gado",
      calories: 450,
      dateKey: "2026-04-01",
      time: "12:30",
    });
    await db.insert(schema.activityStats).values({
      id: `act-${unique}`,
      userId,
      date: "2026-04-01",
      steps: 4000,
    });
    await db.insert(schema.mealPlans).values({
      id: `mp-${unique}`,
      userId,
      title: "Minggu 1",
      preferences: { dietaryRestrictions: ["Vegetarian"] },
      days: [],
      summary: {},
      shoppingList: [],
    });
    await db.insert(schema.reminderSettings).values({
      userId,
      settings: { masterEnabled: false, cookingTimerAlertEnabled: true },
    });
    await db.insert(schema.userFavorites).values({
      id: `fav-${unique}`,
      userId,
      itemId: "r-1",
      title: "Tempe Bowl",
      category: "Lunch",
      calories: 400,
    });
    await db.insert(schema.assistantChats).values({
      id: `chat-${unique}`,
      userId,
      threadId: `th-${unique}`,
      data: { messages: [] },
      updatedAt: new Date().toISOString(),
    });
    await db.insert(schema.foodPosts).values({
      id: `post-${unique}`,
      authorId: userId,
      content: {
        kind: "meal",
        title: "Pecel",
        caption: "Enak",
        serving: "1 porsi",
        calories: 320,
        nutrition: {
          proteinGrams: 12,
          carbsGrams: 38,
          fatGrams: 10,
          fiberGrams: 6,
        },
        ingredients: "",
        steps: "",
      },
      photo: pngDataUri,
      createdAt: new Date(),
    });
    await db.insert(schema.postComments).values({
      id: `c-${unique}`,
      postId: `post-${unique}`,
      authorId: userId,
      body: "Segar",
    });
    await db.insert(schema.postRatings).values({
      postId: `post-${unique}`,
      userId,
      rating: 5,
    });
    await db.insert(schema.postReports).values({
      id: `rep-${unique}`,
      postId: `post-${unique}`,
      reporterId: userId,
      reason: "test",
    });
    await db.insert(schema.emailVerifications).values({
      email,
      codeDigest: "abc123",
      expiresAt: new Date(Date.now() + 600_000),
      resendAfter: new Date(Date.now() + 60_000),
    });
    await db.insert(schema.subscriptions).values({
      id: `sub-${userId}`,
      userId,
      tier: "premium",
      status: "premium_active",
      planId: "monthly",
      billingProvider: "stripe",
      externalSubscriptionId: "sub_stripe_recurring_123",
      externalCustomerId: "cus_stripe_123",
    });
    await db.insert(schema.paymentEvents).values({
      id: `pe-${unique}`,
      eventId: `evt_${unique}`,
      provider: "stripe",
      eventType: "invoice.paid",
      userId,
      subscriptionId: `sub-${userId}`,
      payload: {
        planId: "monthly",
        email,
        customerEmail: email,
        customer_details: {
          email,
          name: "Delete Full Cascade",
          phone: "081200011122",
        },
        amountPaid: 49000,
      },
    });

    const cancelSpy = mock.method(
      subscriptionService,
      "cancelSubscription",
      async () => ({ subscription: {} as any, message: "canceled" })
    );

    try {
      // Wrong phrase rejected with 400 and preserves account
      const badPhrase = await request(app)
        .delete("/api/auth/account")
        .set("Cookie", sessionCookie.split(";")[0])
        .set("X-Better-Life-Session", "cookie")
        .send({ confirmation: "BATAL", password });
      assert.equal(badPhrase.status, 400);

      // Wrong password rejected with 401 REAUTH_REQUIRED
      const badPass = await request(app)
        .delete("/api/auth/account")
        .set("Cookie", sessionCookie.split(";")[0])
        .set("X-Better-Life-Session", "cookie")
        .send({ confirmation: "HAPUS AKUN", password: "WrongPassword999!" });
      assert.equal(badPass.status, 401);
      assert.equal(badPass.body.code, "REAUTH_REQUIRED");

      // Valid deletion via web cookie session succeeds
      const delRes = await request(app)
        .delete("/api/auth/account")
        .set("Cookie", sessionCookie.split(";")[0])
        .set("X-Better-Life-Session", "cookie")
        .send({ confirmation: "HAPUS AKUN", password });
      assert.equal(delRes.status, 200);
      assert.equal(delRes.body.deleted, true);
      assert.ok(Array.isArray(delRes.body.retainedData));

      // Recurring Stripe subscription was canceled
      assert.equal(cancelSpy.mock.callCount(), 1);
      assert.equal(cancelSpy.mock.calls[0].arguments[0], userId);
    } finally {
      cancelSpy.mock.restore();
    }

    // Old Bearer & cookie are revoked immediately
    const meAfterBearer = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${reg.body.token}`);
    assert.equal(meAfterBearer.status, 401);

    const meAfterCookie = await request(app)
      .get("/api/auth/me")
      .set("Cookie", sessionCookie.split(";")[0])
      .set("X-Better-Life-Session", "cookie");
    assert.equal(meAfterCookie.status, 401);

    // Every personal row purged; retained paymentEvents anonymized recursively
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
    const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
    const [m] = await db.select().from(schema.loggedMeals).where(eq(schema.loggedMeals.userId, userId));
    const [fp] = await db.select().from(schema.foodPosts).where(eq(schema.foodPosts.authorId, userId));
    const [sub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, userId));
    const [ev] = await db.select().from(schema.emailVerifications).where(eq(schema.emailVerifications.email, email));
    assert.equal(u, undefined);
    assert.equal(p, undefined);
    assert.equal(m, undefined);
    assert.equal(fp, undefined);
    assert.equal(sub, undefined);
    assert.equal(ev, undefined);

    const [pe] = await db.select().from(schema.paymentEvents).where(eq(schema.paymentEvents.id, `pe-${unique}`));
    assert.ok(pe);
    assert.equal(pe.userId, null);
    assert.equal((pe.payload as any).email, undefined);
    assert.equal((pe.payload as any).customerEmail, undefined);
    assert.equal((pe.payload as any).customer_details?.email, undefined);
    assert.equal((pe.payload as any).customer_details?.name, undefined);
    assert.equal((pe.payload as any).customer_details?.phone, undefined);
    assert.equal((pe.payload as any).amountPaid, 49000);
  });

  it("supports Google-only account deletion via googleIdToken & confirmEmail, rejects phantom existingOnly logins, and skips Stripe cancel for lifetime plan", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const certs = mock.method(OAuth2Client.prototype, "getFederatedSignonCertsAsync", async () => ({
      certs: { fixture: publicKey.export({ type: "spki", format: "pem" }).toString() },
      format: CertificateFormat.PEM,
    }));
    const now = Math.floor(Date.now() / 1000);
    const sign = (sub: string, email: string, name: string) =>
      jwt.sign(
        {
          sub,
          email,
          email_verified: true,
          name,
          iss: "https://accounts.google.com",
          aud: env.GOOGLE_CLIENT_IDS.split(",")[0].trim(),
          iat: now,
          exp: now + 3600,
        },
        privateKey,
        { algorithm: "RS256", keyid: "fixture" }
      );

    const cancelSpy = mock.method(
      subscriptionService,
      "cancelSubscription",
      async () => ({ subscription: {} as any, message: "canceled" })
    );

    try {
      // 1. existingOnly must NOT create phantom accounts for unregistered Google emails
      const missingRes = await request(app)
        .post("/api/auth/google")
        .send({ idToken: sign("g-missing-sub", "ghost.google@example.test", "Ghost"), existingOnly: true });
      assert.equal(missingRes.status, 404);
      assert.equal(missingRes.body.code, "ACCOUNT_NOT_FOUND");

      // 2. Register Google-only user #1 with a lifetime Stripe purchase
      const email1 = `google.del1.${Date.now()}@example.test`;
      const tok1 = sign("g-sub-del-1", email1, "Google Lifetimer");
      const gLogin1 = await request(app).post("/api/auth/google").send({ idToken: tok1 });
      assert.equal(gLogin1.status, 200);
      assert.equal(gLogin1.body.user.hasPassword, false);

      const db = await ensureDbReady();
      await db.insert(schema.subscriptions).values({
        id: `sub-${gLogin1.body.user.id}`,
        userId: gLogin1.body.user.id,
        tier: "premium",
        status: "premium_active",
        planId: "lifetime",
        billingProvider: "stripe",
        externalSubscriptionId: "cs_test_lifetime_session",
        externalCustomerId: "cus_life_1",
      });

      // Verify existingOnly re-login from web works and deletes cleanly using googleIdToken
      const gReauth = await request(app)
        .post("/api/auth/google")
        .send({ idToken: tok1, existingOnly: true });
      assert.equal(gReauth.status, 200);

      // Mismatched confirmEmail rejected without deleting
      const wrongConfirm = await request(app)
        .delete("/api/auth/account")
        .set("Authorization", `Bearer ${gReauth.body.token}`)
        .send({ confirmation: "HAPUS AKUN", confirmEmail: "other@example.test" });
      assert.equal(wrongConfirm.status, 401);

      const delByGoogle = await request(app)
        .delete("/api/auth/account")
        .set("Authorization", `Bearer ${gReauth.body.token}`)
        .send({ confirmation: "HAPUS AKUN", googleIdToken: tok1 });
      assert.equal(delByGoogle.status, 200);
      assert.equal(delByGoogle.body.deleted, true);
      // Lifetime Checkout session is NOT a recurring sub_..., so Stripe cancel must NOT run
      assert.equal(cancelSpy.mock.callCount(), 0);

      // 3. Register Google-only user #2 and delete via case-insensitive confirmEmail fallback (POST alias)
      const email2 = `google.del2.${Date.now()}@example.test`;
      const tok2 = sign("g-sub-del-2", email2, "Google ConfirmEmail");
      const gLogin2 = await request(app).post("/api/auth/google").send({ idToken: tok2 });
      assert.equal(gLogin2.status, 200);

      const delByEmail = await request(app)
        .post("/api/auth/account/delete")
        .set("Authorization", `Bearer ${gLogin2.body.token}`)
        .send({ confirmation: "hapus akun", confirmEmail: email2.toUpperCase() });
      assert.equal(delByEmail.status, 200);
      assert.equal(delByEmail.body.deleted, true);
    } finally {
      cancelSpy.mock.restore();
      certs.mock.restore();
    }
  });

  it("sanitizes uploaded PNG/JPEG/WebP avatar photos via sharp, rejects spoofed binaries, clears photoUrl, and rejects invalid Feb 29 birth dates", async () => {
    const email = `avatar.${Date.now()}@betterlife.test`;
    const reg = await request(app).post("/api/auth/register").send({
      name: "Avatar Tester",
      email,
      password: "Password123!",
    });
    assert.equal(reg.status, 201);
    const token = reg.body.token as string;

    const webpBuf = await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r: 10, g: 120, b: 80 } },
    })
      .webp()
      .toBuffer();
    const webpUri = `data:image/webp;base64,${webpBuf.toString("base64")}`;

    const upRes = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ photoUrl: webpUri });
    assert.equal(upRes.status, 200);
    assert.match(upRes.body.user.photoUrl, /^data:image\/jpeg;base64,/);

    // Confirm /api/auth/me & /api/profile/me expose sanitized photoUrl
    const meRes = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.photoUrl, upRes.body.user.photoUrl);

    // Spoofed text bytes pretending to be PNG must fail cleanly with 400
    const spoofed = `data:image/png;base64,${Buffer.from("not-a-real-png").toString("base64")}`;
    const badPhoto = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ photoUrl: spoofed });
    assert.equal(badPhoto.status, 400);

    // Clearing photoUrl removes photo from user record
    const clearRes = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ photoUrl: null });
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.body.user.photoUrl, undefined);

    // Non-leap year Feb 29 rejected on backend schema
    const badLeap = await request(app)
      .put("/api/profile/personalization")
      .set("Authorization", `Bearer ${token}`)
      .send({
        goal: "Eat balanced",
        weight: 65,
        height: 170,
        gender: "Female",
        birthDate: { day: 29, month: "February", year: 2001 },
        targetCalories: 1900,
      });
    assert.equal(badLeap.status, 400);

    // Leap year Feb 29 accepted on backend schema and reminder cookingTimerAlertEnabled persists
    const goodLeap = await request(app)
      .put("/api/profile/personalization")
      .set("Authorization", `Bearer ${token}`)
      .send({
        goal: "Eat balanced",
        weight: 65,
        targetWeight: 62,
        height: 170,
        gender: "Female",
        birthDate: { day: 29, month: "February", year: 2004 },
        dietType: "Vegan",
        allergies: ["Nuts", "terasi"],
        targetCalories: 1900,
      });
    assert.equal(goodLeap.status, 200);
    assert.equal(goodLeap.body.profile.dietType, "Vegan");
    assert.deepEqual(goodLeap.body.profile.allergies, ["Nuts", "terasi"]);

    const remPut = await request(app)
      .put("/api/profile/reminders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        masterEnabled: false,
        waterReminderEnabled: false,
        morningWaterEnabled: false,
        morningWaterTime: "07:00",
        waterIntervalHours: 2,
        waterStartHour: "07:00",
        waterEndHour: "21:00",
        mealSlots: [
          { id: "breakfast", label: "Sarapan", subtitle: "Pagi", time: "07:00", enabled: false },
          { id: "lunch", label: "Siang", subtitle: "Siang", time: "12:00", enabled: false },
          { id: "snack", label: "Sore", subtitle: "Sore", time: "16:00", enabled: false },
          { id: "dinner", label: "Malam", subtitle: "Malam", time: "19:00", enabled: false },
        ],
        eveningJournalEnabled: false,
        eveningJournalTime: "21:00",
        weeklyWeightEnabled: false,
        weeklyWeightTime: "07:00",
        cookingTimerAlertEnabled: false,
      });
    assert.equal(remPut.status, 200);
    assert.equal(remPut.body.settings.cookingTimerAlertEnabled, false);
  });
});
