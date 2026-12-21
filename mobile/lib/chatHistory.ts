import { fetchApi } from "@/lib/api/transport";
import { z } from "zod";
import { accountStorageKey } from "./accountScope";
import { getStorageItem, setStorageItem } from "./journalStorage";
import { notifyUnauthorizedSession } from "./authToken";

const msg = (id: string, en: string) => {
  try {
    const { getCurrentLanguage } = require("@/stores/usePreferencesStore");
    return getCurrentLanguage() === "en" ? en : id;
  } catch {
    return id;
  }
};

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(12000),
  time: z.string(),
});

export const ThreadSchema = z.object({
  id: z.string(),
  title: z.string(),
  updatedAt: z.string(),
  messages: z.array(ChatMessageSchema),
  pendingSync: z.boolean().optional(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type ChatThread = z.infer<typeof ThreadSchema>;

export interface ChatSyncResult {
  synced: boolean;
  error?: string;
}

export function chatHistoryKey() {
  return accountStorageKey("assistant_chats_v1");
}

function deletedIdsKey(key: string) {
  return `${key}_deleted_ids_v1`;
}

function stripSyncMeta(thread: ChatThread): Omit<ChatThread, "pendingSync"> {
  return {
    id: thread.id,
    title: thread.title,
    updatedAt: thread.updatedAt,
    messages: thread.messages,
  };
}

const keyLocks = new Map<string, Promise<void>>();

function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = keyLocks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const cleanup = next.then(
    () => undefined,
    () => undefined
  );
  keyLocks.set(key, cleanup);
  void cleanup.then(() => {
    if (keyLocks.get(key) === cleanup) {
      keyLocks.delete(key);
    }
  });
  return next;
}

function threadsMatchSnapshot(latest: ChatThread, uploaded: ChatThread): boolean {
  if (latest.updatedAt !== uploaded.updatedAt) return false;
  if (latest.title !== uploaded.title) return false;
  if (latest.messages.length !== uploaded.messages.length) return false;
  for (let i = 0; i < uploaded.messages.length; i++) {
    const a = latest.messages[i];
    const b = uploaded.messages[i];
    if (a.id !== b.id || a.content !== b.content || a.role !== b.role || a.time !== b.time) {
      return false;
    }
  }
  return true;
}

async function localHistoryUnlocked(key: string): Promise<ChatThread[]> {
  const raw = await getStorageItem(key);
  if (!raw) return [];
  const result = z.array(ThreadSchema).safeParse(JSON.parse(raw));
  if (!result.success) {
    throw new Error(msg("Riwayat chat tidak dapat dibaca.", "Chat history could not be read."));
  }
  return result.data;
}

export function localHistory(key: string): Promise<ChatThread[]> {
  return withKeyLock(key, () => localHistoryUnlocked(key));
}

async function getPendingDeletedIdsUnlocked(key: string): Promise<string[]> {
  const raw = await getStorageItem(deletedIdsKey(key));
  if (!raw) return [];
  try {
    const parsed = z.array(z.string()).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

async function setPendingDeletedIdsUnlocked(key: string, ids: string[]): Promise<void> {
  await setStorageItem(deletedIdsKey(key), JSON.stringify(Array.from(new Set(ids))));
}

async function cloud(
  path: string,
  method = "GET",
  body?: unknown,
  expectedKey?: string
) {
  const { sessionStorage } = await import("./sessionStorage");
  const session = await sessionStorage.getSession();
  if (!session?.token) return null;
  if (expectedKey && expectedKey !== chatHistoryKey()) {
    throw new Error(msg("Sesi telah berubah.", "Session changed."));
  }
  const { API_BASE_URL } = await import("./api/config");
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 15000) : null;
  if (timeoutId && typeof (timeoutId as any)?.unref === "function") {
    (timeoutId as any).unref();
  }
  let response: Response;
  try {
    response = await fetchApi(`${API_BASE_URL}/assistant/history${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${session.token}`,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
  if (response.status === 401) {
    await notifyUnauthorizedSession();
    throw new Error(msg("Sesi Anda telah berakhir.", "Your session expired."));
  }
  if (!response.ok) {
    if (response.status === 409 || response.status === 413) {
      const detail = await response.json().catch(() => null);
      throw new Error(
        detail?.message ||
          msg(
            "Riwayat melebihi batas penyimpanan server.",
            "Chat history exceeds server storage limit."
          )
      );
    }
    throw new Error(
      msg(
        "Riwayat belum tersinkron. Periksa koneksi lalu coba lagi.",
        "History not synced yet. Check your connection and try again."
      )
    );
  }
  return response.json();
}

async function saveLocalChatHistoryUnlocked(
  key: string,
  threads: ChatThread[],
  removedIds: string[] = []
): Promise<void> {
  if (key !== chatHistoryKey()) {
    throw new Error(msg("Sesi telah berubah.", "Session changed."));
  }
  await setStorageItem(key, JSON.stringify(threads));
  if (removedIds.length > 0) {
    const existingDeleted = await getPendingDeletedIdsUnlocked(key);
    await setPendingDeletedIdsUnlocked(key, [...existingDeleted, ...removedIds]);
  }
}

export function saveLocalChatHistory(
  key: string,
  threads: ChatThread[],
  removedIds: string[] = []
): Promise<void> {
  return withKeyLock(key, () => saveLocalChatHistoryUnlocked(key, threads, removedIds));
}

let syncChain: Promise<ChatSyncResult> = Promise.resolve({ synced: true });

export function syncChatHistoryToCloud(key: string): Promise<ChatSyncResult> {
  const run = syncChain.then(async (): Promise<ChatSyncResult> => {
    try {
      if (key !== chatHistoryKey()) {
        return { synced: false, error: msg("Sesi telah berubah.", "Session changed.") };
      }

      const deletedIds = await withKeyLock(key, () => getPendingDeletedIdsUnlocked(key));
      const succeededDeleted = new Set<string>();
      const failedDeleted: string[] = [];

      for (const id of deletedIds) {
        try {
          await cloud("/" + encodeURIComponent(id), "DELETE", undefined, key);
          succeededDeleted.add(id);
        } catch {
          failedDeleted.push(id);
        }
      }

      if (succeededDeleted.size > 0) {
        await withKeyLock(key, async () => {
          if (key !== chatHistoryKey()) return;
          const latestDeleted = await getPendingDeletedIdsUnlocked(key);
          const remaining = latestDeleted.filter((id) => !succeededDeleted.has(id));
          await setPendingDeletedIdsUnlocked(key, remaining);
        });
      }

      const snapshotThreads = await withKeyLock(key, () => localHistoryUnlocked(key));
      let hadThreadError = false;

      for (const thread of snapshotThreads) {
        if (!thread.pendingSync) {
          continue;
        }
        try {
          await cloud(
            "/" + encodeURIComponent(thread.id),
            "PUT",
            stripSyncMeta(thread),
            key
          );

          await withKeyLock(key, async () => {
            if (key !== chatHistoryKey()) return;
            const latestThreads = await localHistoryUnlocked(key);
            const latestDeletedIds = new Set(await getPendingDeletedIdsUnlocked(key));
            if (latestDeletedIds.has(thread.id)) {
              return;
            }
            let changed = false;
            const nextThreads = latestThreads.map((t) => {
              if (
                t.id === thread.id &&
                t.pendingSync &&
                threadsMatchSnapshot(t, thread)
              ) {
                changed = true;
                return stripSyncMeta(t);
              }
              return t;
            });
            if (changed) {
              await setStorageItem(key, JSON.stringify(nextThreads));
            }
          });
        } catch {
          hadThreadError = true;
        }
      }

      if (failedDeleted.length > 0 || hadThreadError) {
        return {
          synced: false,
          error: msg(
            "Riwayat belum tersinkron. Perubahan tetap tersimpan di perangkat.",
            "History not synced yet. Changes remain saved on device."
          ),
        };
      }
      return { synced: true };
    } catch (err) {
      return {
        synced: false,
        error:
          err instanceof Error
            ? err.message
            : msg(
                "Riwayat belum tersinkron. Perubahan tetap tersimpan di perangkat.",
                "History not synced yet. Changes remain saved on device."
              ),
      };
    }
  });

  syncChain = run.catch(() => ({ synced: false }));
  return run;
}

export async function loadChatHistory(key: string): Promise<ChatThread[]> {
  const { local, deletedIds } = await withKeyLock(key, async () => ({
    local: await localHistoryUnlocked(key),
    deletedIds: new Set(await getPendingDeletedIdsUnlocked(key)),
  }));
  try {
    const result = await cloud("?page=1", "GET", undefined, key);
    if (!result) return local.filter((t) => !deletedIds.has(t.id));

    if (!(await getStorageItem(key + "_cloud_migrated"))) {
      for (const thread of local) {
        if (!deletedIds.has(thread.id)) {
          await cloud(
            "/" + encodeURIComponent(thread.id),
            "PUT",
            stripSyncMeta(thread),
            key
          );
        }
      }
      await setStorageItem(key + "_cloud_migrated", "1");
    }

    // Push any pending local edits/deletions first if possible
    await syncChatHistoryToCloud(key);

    const serverThreads: ChatThread[] = [];
    let nextCursor: string | null = null;
    const seenCursors = new Set<string>();
    do {
      const query: string = nextCursor ? `?page=1&cursor=${encodeURIComponent(nextCursor)}` : "?page=1";
      const page = z.object({
        threads: z.array(ThreadSchema),
        nextCursor: z.string().nullable().optional(),
      }).parse(await cloud(query, "GET", undefined, key));
      serverThreads.push(...page.threads);
      nextCursor = page.nextCursor ?? null;
      if (nextCursor) {
        if (seenCursors.has(nextCursor)) {
          throw new Error(
            msg(
              "Server mengembalikan halaman riwayat berulang.",
              "Server returned a repeated chat history page."
            )
          );
        }
        seenCursors.add(nextCursor);
      }
    } while (nextCursor);

    return await withKeyLock(key, async () => {
      if (key !== chatHistoryKey()) throw new Error(msg("Sesi telah berubah.", "Session changed."));
      const afterSyncLocal = await localHistoryUnlocked(key);
      const latestDeletedIds = new Set(await getPendingDeletedIdsUnlocked(key));
      const stillPendingLocal = afterSyncLocal.filter(
        (t) => t.pendingSync && !latestDeletedIds.has(t.id)
      );

      const mergedMap = new Map<string, ChatThread>();
      for (const t of serverThreads) {
        if (!latestDeletedIds.has(t.id)) {
          mergedMap.set(t.id, stripSyncMeta(t));
        }
      }
      for (const t of stillPendingLocal) {
        const existing = mergedMap.get(t.id);
        if (!existing || t.updatedAt >= existing.updatedAt) {
          mergedMap.set(t.id, t);
        }
      }

      const merged = Array.from(mergedMap.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      );
      await setStorageItem(key, JSON.stringify(merged));
      return merged;
    });
  } catch (err) {
    if (key === chatHistoryKey()) {
      try {
        const fallback = await withKeyLock(key, async () => ({
          threads: await localHistoryUnlocked(key),
          deleted: new Set(await getPendingDeletedIdsUnlocked(key)),
        }));
        if (fallback.threads.length) {
          return fallback.threads.filter((t) => !fallback.deleted.has(t.id));
        }
      } catch {
        // Fall back to initial snapshot below
      }
    }
    if (local.length) return local.filter((t) => !deletedIds.has(t.id));
    throw err;
  }
}

let writes = Promise.resolve();

export function saveChatHistory(key: string, threads: ChatThread[]) {
  const write = writes.then(async () => {
    await withKeyLock(key, async () => {
      if (key !== chatHistoryKey()) throw new Error("Sesi telah berubah.");
      const previous = await localHistoryUnlocked(key);
      const removedIds = previous
        .filter((t) => !threads.some((n) => n.id === t.id))
        .map((t) => t.id);

      const markedThreads = threads.map((t) => {
        const prev = previous.find((p) => p.id === t.id);
        const changed =
          !prev ||
          JSON.stringify(stripSyncMeta(prev)) !== JSON.stringify(stripSyncMeta(t));
        return changed ? { ...stripSyncMeta(t), pendingSync: true } : t;
      });

      await saveLocalChatHistoryUnlocked(key, markedThreads, removedIds);
    });
    const syncRes = await syncChatHistoryToCloud(key);
    if (!syncRes.synced && syncRes.error) {
      throw new Error(syncRes.error);
    }
  });
  writes = write.catch(() => {});
  return write;
}
