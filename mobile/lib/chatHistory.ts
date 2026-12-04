import { fetchApi } from "@/lib/api/transport";
import { z } from "zod";
import { accountStorageKey } from "./accountScope";
import { getStorageItem, setStorageItem } from "./journalStorage";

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

export async function localHistory(key: string): Promise<ChatThread[]> {
  const raw = await getStorageItem(key);
  if (!raw) return [];
  const result = z.array(ThreadSchema).safeParse(JSON.parse(raw));
  if (!result.success) throw new Error("Riwayat chat tidak dapat dibaca.");
  return result.data;
}

async function getPendingDeletedIds(key: string): Promise<string[]> {
  const raw = await getStorageItem(deletedIdsKey(key));
  if (!raw) return [];
  try {
    const parsed = z.array(z.string()).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

async function setPendingDeletedIds(key: string, ids: string[]): Promise<void> {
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
    throw new Error("Sesi telah berubah.");
  }
  const { API_BASE_URL } = await import("./api/config");
  const response = await fetchApi(`${API_BASE_URL}/assistant/history${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${session.token}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    if (response.status === 409 || response.status === 413) {
      const detail = await response.json().catch(() => null);
      throw new Error(detail?.message || "Riwayat melebihi batas penyimpanan server.");
    }
    throw new Error("Riwayat belum tersinkron. Periksa koneksi lalu coba lagi.");
  }
  return response.json();
}

export async function saveLocalChatHistory(
  key: string,
  threads: ChatThread[],
  removedIds: string[] = []
): Promise<void> {
  if (key !== chatHistoryKey()) throw new Error("Sesi telah berubah.");
  await setStorageItem(key, JSON.stringify(threads));
  if (removedIds.length > 0) {
    const existingDeleted = await getPendingDeletedIds(key);
    await setPendingDeletedIds(key, [...existingDeleted, ...removedIds]);
  }
}

let syncChain: Promise<ChatSyncResult> = Promise.resolve({ synced: true });

export function syncChatHistoryToCloud(key: string): Promise<ChatSyncResult> {
  const run = syncChain.then(async (): Promise<ChatSyncResult> => {
    try {
      if (key !== chatHistoryKey()) {
        return { synced: false, error: "Sesi telah berubah." };
      }

      const deletedIds = await getPendingDeletedIds(key);
      const remainingDeleted: string[] = [];

      for (const id of deletedIds) {
        try {
          await cloud("/" + encodeURIComponent(id), "DELETE", undefined, key);
        } catch {
          remainingDeleted.push(id);
        }
      }
      await setPendingDeletedIds(key, remainingDeleted);

      const currentThreads = await localHistory(key);
      let hadThreadError = false;
      const updatedThreads: ChatThread[] = [];

      for (const thread of currentThreads) {
        if (!thread.pendingSync) {
          updatedThreads.push(thread);
          continue;
        }
        try {
          await cloud(
            "/" + encodeURIComponent(thread.id),
            "PUT",
            stripSyncMeta(thread),
            key
          );
          updatedThreads.push(stripSyncMeta(thread));
        } catch {
          hadThreadError = true;
          updatedThreads.push(thread);
        }
      }

      if (key === chatHistoryKey()) {
        await setStorageItem(key, JSON.stringify(updatedThreads));
      }

      if (remainingDeleted.length > 0 || hadThreadError) {
        return {
          synced: false,
          error: "Riwayat belum tersinkron. Perubahan tetap tersimpan di perangkat.",
        };
      }
      return { synced: true };
    } catch (err) {
      return {
        synced: false,
        error:
          err instanceof Error
            ? err.message
            : "Riwayat belum tersinkron. Perubahan tetap tersimpan di perangkat.",
      };
    }
  });

  syncChain = run.catch(() => ({ synced: false }));
  return run;
}

export async function loadChatHistory(key: string): Promise<ChatThread[]> {
  const local = await localHistory(key);
  const deletedIds = new Set(await getPendingDeletedIds(key));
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
        if (seenCursors.has(nextCursor)) throw new Error("Server mengembalikan halaman riwayat berulang.");
        seenCursors.add(nextCursor);
      }
    } while (nextCursor);
    const afterSyncLocal = await localHistory(key);
    const stillPendingLocal = afterSyncLocal.filter(
      (t) => t.pendingSync && !deletedIds.has(t.id)
    );

    const mergedMap = new Map<string, ChatThread>();
    for (const t of serverThreads) {
      if (!deletedIds.has(t.id)) {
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
  } catch (err) {
    if (local.length) return local.filter((t) => !deletedIds.has(t.id));
    throw err;
  }
}

let writes = Promise.resolve();

export function saveChatHistory(key: string, threads: ChatThread[]) {
  const write = writes.then(async () => {
    if (key !== chatHistoryKey()) throw new Error("Sesi telah berubah.");
    const previous = await localHistory(key);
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

    await saveLocalChatHistory(key, markedThreads, removedIds);
    const syncRes = await syncChatHistoryToCloud(key);
    if (!syncRes.synced && syncRes.error) {
      throw new Error(syncRes.error);
    }
  });
  writes = write.catch(() => {});
  return write;
}
