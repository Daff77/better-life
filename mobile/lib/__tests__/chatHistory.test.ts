import { test, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { setAccountScope } from "../accountScope";
import {
  chatHistoryKey,
  loadChatHistory,
  localHistory,
  saveChatHistory,
  saveLocalChatHistory,
  syncChatHistoryToCloud,
} from "../chatHistory";

test("history survives reload, separates accounts, preserves write order and deletes", async () => {
  setAccountScope("alice-chat@test.local");
  const key = chatHistoryKey();
  const thread = {
    id: "one",
    title: "Sarapan?",
    updatedAt: new Date().toISOString(),
    messages: [
      {
        id: "m1",
        role: "user" as const,
        content: "Sarapan?",
        time: new Date().toISOString(),
      },
    ],
  };
  await saveChatHistory(key, [thread]);
  assert.deepEqual(await loadChatHistory(key), [thread]);
  setAccountScope("bob-chat@test.local");
  assert.deepEqual(await loadChatHistory(chatHistoryKey()), []);
  assert.notEqual(chatHistoryKey(), key);
  setAccountScope("alice-chat@test.local");
  await Promise.all([saveChatHistory(key, [thread]), saveChatHistory(key, [])]);
  assert.deepEqual(await loadChatHistory(key), []);
});

test("chat sync failure keeps local reply, retries without duplicates, and honors cross-device deletion", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
  };

  const originalWindow = (globalThis as any).window;
  const originalFetch = globalThis.fetch;
  (globalThis as any).window = { localStorage: storage };

  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const originalLoad = loader._load;
  const moduleMock = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: { OS: "web" } };
      if (name === "expo-constants") return { __esModule: true, default: {} };
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  try {
    const email = "chat-resilience@test.local";
    setAccountScope(email);
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ userId: "u-chat", email, exp: Math.floor(Date.now() / 1000) + 3600 })
    ).toString("base64url");
    values.set(
      "betterlife_session_v2",
      JSON.stringify({
        user: { id: "u-chat", name: "Tester", email },
        isAuthenticated: true,
        onboardingCompleted: true,
        token: `${header}.${payload}.sig`,
      })
    );

    const key = chatHistoryKey();
    const now = new Date().toISOString();
    const thread = {
      id: "thread-sync-1",
      title: "Menu tinggi protein",
      updatedAt: now,
      pendingSync: true,
      messages: [
        { id: "m-u1", role: "user" as const, content: "Ide sarapan?", time: now },
        { id: "m-a1", role: "assistant" as const, content: "Telur dadar + bayam.", time: now },
      ],
    };

    // 1. Save locally (simulating AI reply received while history cloud endpoint is down)
    await saveLocalChatHistory(key, [thread]);

    let putCalls = 0;
    let shouldFailCloud = true;
    let serverThreads: any[] = [];

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.includes("/assistant/history/") && init?.method === "PUT") {
        putCalls += 1;
        if (shouldFailCloud) {
          return new Response(JSON.stringify({ message: "Server down" }), { status: 500 });
        }
        const uploaded = JSON.parse(String(init.body));
        serverThreads = [uploaded];
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (target.includes("/assistant/history?page=1") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify({ threads: serverThreads }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    // Cloud sync fails -> local thread and both messages stay intact with pendingSync: true
    const failedSync = await syncChatHistoryToCloud(key);
    assert.equal(failedSync.synced, false);
    const localAfterFail = await localHistory(key);
    assert.equal(localAfterFail.length, 1);
    assert.equal(localAfterFail[0].messages.length, 2);
    assert.equal(localAfterFail[0].pendingSync, true);

    // 2. Retry when server recovers -> succeeds and does not duplicate messages
    shouldFailCloud = false;
    const retrySync = await syncChatHistoryToCloud(key);
    assert.equal(retrySync.synced, true);
    assert.equal(putCalls, 2);
    assert.equal(serverThreads.length, 1);
    assert.equal(serverThreads[0].messages.length, 2);

    const localAfterRetry = await localHistory(key);
    assert.equal(localAfterRetry[0].pendingSync, undefined);
    assert.equal(localAfterRetry[0].messages.length, 2);

    // 3. Cross-device deletion: another device deleted thread-sync-1 from server
    serverThreads = [];
    values.set(`${key}_cloud_migrated`, "1");
    const afterRemoteDelete = await loadChatHistory(key);
    assert.deepEqual(afterRemoteDelete, []);
  } finally {
    moduleMock.mock.restore();
    globalThis.fetch = originalFetch;
    (globalThis as any).window = originalWindow;
  }
});
