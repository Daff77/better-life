import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import request from "supertest";
import jwt from "jsonwebtoken";
import { generateKeyPairSync } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { CertificateFormat } from "google-auth-library/build/src/auth/oauth2client.js";
import { app, createExpoWebRouter } from "../index.js";
import { env } from "../config/env.js";
import { googleIdentity } from "../services/googleIdentity.js";

test("Google login verifies signatures, issuer, audience, expiry and email before issuing a session", async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const certs = mock.method(OAuth2Client.prototype, 'getFederatedSignonCertsAsync', async () => ({ certs: { fixture: publicKey.export({ type: 'spki', format: 'pem' }).toString() }, format: CertificateFormat.PEM }));
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: 'google-fixture-sub', email: 'verified-fixture@gmail.com', email_verified: true, name: 'Verified Fixture', iss: 'https://accounts.google.com', aud: env.GOOGLE_CLIENT_IDS.split(',')[0], iat: now, exp: now + 3600 };
  const sign = (change = {}) => jwt.sign({ ...claims, ...change }, privateKey, { algorithm: 'RS256', keyid: 'fixture' });
  try {
    await googleIdentity.verify(sign());
    assert.equal((await request(app).post('/api/auth/google').send({ email: 'daffa@gmail.com' })).status, 400);
    for (const token of ['forged', sign({ aud: 'foreign-app' }), sign({ iss: 'https://attacker.test' }), sign({ iat: now - 7200, exp: now - 3600 }), sign({ email_verified: false }), sign().slice(0, -10) + 'abcdefghij']) {
      assert.equal((await request(app).post('/api/auth/google').send({ idToken: token })).status, 401);
    }
    const accepted = await request(app).post('/api/auth/google').send({ idToken: sign(), email: 'victim@gmail.com', name: 'Forged' });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.user.email, claims.email);
    assert.equal(accepted.body.user.name, claims.name);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${accepted.body.token}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, claims.email);

    const email = "link-fixture@gmail.com";
    const password = "fixture-link-password";
    const existing = await request(app).post("/api/auth/register")
      .send({ name: "Link Fixture", email, password });
    assert.equal(existing.status, 201);
    const linkToken = sign({ email, sub: "google-link-fixture" });
    const linkRequired = await request(app).post("/api/auth/google").send({ idToken: linkToken });
    assert.equal(linkRequired.status, 409);
    assert.equal(linkRequired.body.code, "GOOGLE_LINK_REAUTH_REQUIRED");
    const linked = await request(app).post("/api/auth/google").send({ idToken: linkToken, password });
    assert.equal(linked.status, 200);
    assert.equal(linked.body.user.id, existing.body.user.id);
    assert.equal((await request(app).post("/api/auth/google").send({ idToken: linkToken })).status, 200);
  } finally { certs.mock.restore(); }
});

test("SERVE_EXPO_WEB preserves OAuth popup opener via same-origin-allow-popups while keeping API COOP same-origin", async () => {
  const tempWebRoot = fs.mkdtempSync(path.join(os.tmpdir(), "betterlife-web-coop-"));
  fs.writeFileSync(path.join(tempWebRoot, "index.html"), "<!doctype html><html><body>ok</body></html>", "utf8");
  try {
    const testApp = express();
    testApp.use(helmet());
    testApp.get("/health", (_req, res) => res.json({ status: "ok" }));
    const webRouter = createExpoWebRouter(tempWebRoot);
    testApp.use((req, res, next) => {
      if (/^\/(api|health|live)(\/|$)/i.test(req.path)) return next();
      webRouter(req, res, next);
    });

    const loginPage = await request(testApp).get("/login").set("Accept", "text/html");
    assert.equal(loginPage.status, 200);
    assert.equal(loginPage.headers["cross-origin-opener-policy"], "same-origin-allow-popups");

    const callbackPage = await request(testApp).get("/google-auth-callback").set("Accept", "text/html");
    assert.equal(callbackPage.status, 200);
    assert.equal(callbackPage.headers["cross-origin-opener-policy"], "same-origin-allow-popups");

    const health = await request(testApp).get("/health");
    assert.equal(health.status, 200);
    assert.equal(health.headers["cross-origin-opener-policy"], "same-origin");
  } finally {
    fs.rmSync(tempWebRoot, { recursive: true, force: true });
  }
});
