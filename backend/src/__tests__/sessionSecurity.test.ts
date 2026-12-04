import assert from "node:assert/strict";
import { test } from "node:test";
import request from "supertest";
import { app } from "../index.js";

test("email verification is required and browser sessions use a revocable HttpOnly cookie", async (t) => {
  process.env.RESEND_API_KEY = "email_fixture_key";
  process.env.EMAIL_VERIFICATION_FROM = "verify@example.test";
  t.after(() => {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_VERIFICATION_FROM;
  });
  const credentials = { email: "session-fixture@example.test", password: "fixture-password", name: "Session Fixture" };
  let code = "";
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.resend.com/emails");
    const message = JSON.parse(String(init.body));
    assert.deepEqual(message.to, [credentials.email]);
    code = message.text.match(/\b[0-9A-F]{12}\b/)?.[0] ?? "";
    return Response.json({ id: "fixture-email" });
  });
  assert.equal((await request(app).post("/api/auth/register").send(credentials)).status, 400);
  assert.equal((await request(app).post("/api/auth/email-verification").send({ email: credentials.email })).status, 202);
  assert.match(code, /^[0-9A-F]{12}$/);
  const browser = request.agent(app);
  const registered = await browser.post("/api/auth/register").set("X-Better-Life-Session", "cookie")
    .send({ ...credentials, verificationCode: code });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.token, "cookie-session");
  const cookie = registered.get("Set-Cookie")?.[0];
  assert.match(cookie ?? "", /HttpOnly/i);
  assert.equal((await browser.get("/api/auth/me")).status, 401);
  assert.equal((await browser.get("/api/auth/me").set("X-Better-Life-Session", "cookie")).status, 200);
  assert.equal((await browser.post("/api/auth/logout").set("X-Better-Life-Session", "cookie")).status, 204);
  const revoked = await request(app).get("/api/auth/me").set("X-Better-Life-Session", "cookie")
    .set("Cookie", cookie!.split(";")[0]);
  assert.equal(revoked.status, 401);
});
