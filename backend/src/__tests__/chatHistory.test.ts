import { closeDatabase, ensureDbReady } from "../db/index.js";
import { assistantChats } from "../db/schema.js";
import { eq } from "drizzle-orm";
after(() => closeDatabase());
import { test, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app } from "../index.js";

test("chat database persists history, isolates accounts, wipes deleted message content, and prevents deleted chats returning", async () => {
  async function register(prefix: string) {
    const r = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Test",
        email: `${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.local`,
        password: "Password123!",
      });
    assert.equal(r.status, 201);
    return { token: r.body.token as string, userId: r.body.user.id as string };
  }

  const a = await register("a");
  const b = await register("b");
  const path = "/api/assistant/history";
  const thread = {
    id: "one",
    title: "Menu",
    updatedAt: new Date().toISOString(),
    messages: [{ id: "m", role: "user", content: "Menu rahasia sarapan?", time: new Date().toISOString() }],
  };

  assert.equal((await request(app).put(`${path}/one`).auth(a.token, { type: "bearer" }).send(thread)).status, 200);
  assert.equal((await request(app).get(path).auth(a.token, { type: "bearer" })).body.threads[0].title, "Menu");
  assert.deepEqual((await request(app).get(path).auth(b.token, { type: "bearer" })).body.threads, []);

  // Account B cannot delete Account A's thread
  await request(app).delete(`${path}/one`).auth(b.token, { type: "bearer" });
  assert.equal((await request(app).get(path).auth(a.token, { type: "bearer" })).body.threads.length, 1);

  // Account A deletes thread: DB must wipe conversation content (data = {}) and keep only tombstone
  const delRes = await request(app).delete(`${path}/one`).auth(a.token, { type: "bearer" });
  assert.equal(delRes.status, 200);

  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(assistantChats)
    .where(eq(assistantChats.id, JSON.stringify([a.userId, "one"])));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].deleted, true);
  assert.deepEqual(rows[0].data, {});

  // Stale device re-uploading deleted thread cannot resurrect it
  await request(app).put(`${path}/one`).auth(a.token, { type: "bearer" }).send(thread);
  assert.deepEqual((await request(app).get(path).auth(a.token, { type: "bearer" })).body.threads, []);

  for (const id of Array.from({ length: 11 }, (_, index) => String(index).padStart(2, "0"))) {
    const saved = await request(app).put(`${path}/${id}`).auth(a.token, { type: "bearer" })
      .send({ ...thread, id });
    assert.equal(saved.status, 200);
  }
  const first = await request(app).get(path).query({ page: "1" }).auth(a.token, { type: "bearer" });
  assert.deepEqual(first.body.threads.map((entry: { id: string }) => entry.id),
    ["00", "01", "02", "03", "04", "05", "06", "07", "08", "09"]);
  assert.equal(first.body.nextCursor, "09");
  const last = await request(app).get(path).query({ page: "1", cursor: first.body.nextCursor })
    .auth(a.token, { type: "bearer" });
  assert.equal(last.body.threads[0]?.id, "10");
  assert.equal(last.body.nextCursor, null);
});
