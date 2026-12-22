import { DailyJournal } from "./schemas";
import { accountStorageKey } from "./accountScope";

const JOURNALS_KEY = "betterlife_journals_v1";
const SECURE_STORE_CHUNK_BYTE_LIMIT = 1800;
const CHUNK_MANIFEST_PREFIX = "__BL_CHUNKED_v1__:";
const MAX_CHUNK_COUNT = 10000;

// In-memory fallback strictly for non-native Node/test environments without localStorage
const memoryStore: Record<string, string> = {};
let lastSecureStoreError: Error | null = null;

export function getLastStorageError(): Error | null {
  return lastSecureStoreError;
}

function codePointUtf8Bytes(cp: number): number {
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

export function utf8ByteLength(value: string): number {
  let total = 0;
  for (const ch of value) {
    total += codePointUtf8Bytes(ch.codePointAt(0) ?? 0);
  }
  return total;
}

export function splitUtf8Chunks(
  value: string,
  maxBytes = SECURE_STORE_CHUNK_BYTE_LIMIT
): string[] {
  if (!value) return [""];
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of value) {
    const chBytes = codePointUtf8Bytes(ch.codePointAt(0) ?? 0);
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function chunkKey(key: string, index: number): string {
  return `${key}__chunk_${index}`;
}

function parseChunkManifestCount(raw: string | null | undefined): number | null {
  if (typeof raw !== "string" || !raw.startsWith(CHUNK_MANIFEST_PREFIX)) {
    return null;
  }
  const count = Number(raw.slice(CHUNK_MANIFEST_PREFIX.length));
  if (!Number.isInteger(count) || count <= 0 || count > MAX_CHUNK_COUNT) {
    return null;
  }
  return count;
}

function getPlatformInfo(): { isWeb: boolean; hasSecureStore: boolean } {
  try {
    const { Platform } = require("react-native");
    if (Platform && Platform.OS === "web") {
      return { isWeb: true, hasSecureStore: false };
    }
    if (Platform && (Platform.OS === "ios" || Platform.OS === "android")) {
      return { isWeb: false, hasSecureStore: true };
    }
  } catch {
    // Node environment or fallback
  }
  return { isWeb: true, hasSecureStore: false };
}

function getSecureStore(): {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync?: (key: string) => Promise<void>;
} | null {
  try {
    return require("expo-secure-store");
  } catch {
    return null;
  }
}

async function cleanupChunkKeys(
  SecureStore: NonNullable<ReturnType<typeof getSecureStore>>,
  key: string,
  fromIndex: number,
  knownPreviousCount: number
): Promise<void> {
  if (typeof SecureStore.deleteItemAsync !== "function") return;
  for (let i = fromIndex; i < knownPreviousCount; i++) {
    try {
      await SecureStore.deleteItemAsync(chunkKey(key, i));
    } catch {
      // ignore cleanup error for individual tail chunk
    }
  }
  // Probe past knownPreviousCount in case an earlier partial write left orphan chunks
  let probe = Math.max(fromIndex, knownPreviousCount);
  let probeLimit = probe + 16;
  while (probe < probeLimit && probe < MAX_CHUNK_COUNT) {
    let existing: string | null = null;
    try {
      existing = await SecureStore.getItemAsync(chunkKey(key, probe));
    } catch {
      break;
    }
    if (existing === null || existing === undefined) break;
    try {
      await SecureStore.deleteItemAsync(chunkKey(key, probe));
    } catch {
      break;
    }
    probe++;
    if (probe === probeLimit) probeLimit += 16;
  }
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

function readWebOrMemoryItem(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    return memoryStore[key] ?? null;
  } catch {
    return memoryStore[key] ?? null;
  }
}

async function readNativeSecureStoreItem(
  SecureStore: NonNullable<ReturnType<typeof getSecureStore>>,
  key: string,
  strict: boolean
): Promise<string | null> {
  let raw: string | null | undefined;
  try {
    raw = await SecureStore.getItemAsync(key);
  } catch (err) {
    lastSecureStoreError = err instanceof Error ? err : new Error(String(err));
    if (strict) throw lastSecureStoreError;
    return null;
  }

  if (raw === null || raw === undefined) {
    lastSecureStoreError = null;
    return null;
  }

  if (!raw.startsWith(CHUNK_MANIFEST_PREFIX)) {
    lastSecureStoreError = null;
    return raw;
  }

  const count = parseChunkManifestCount(raw);
  if (count === null) {
    if (strict) {
      const err = new Error(`Invalid SecureStore chunk manifest for key "${key}"`);
      lastSecureStoreError = err;
      throw err;
    }
    return null;
  }

  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    let part: string | null | undefined;
    try {
      part = await SecureStore.getItemAsync(chunkKey(key, i));
    } catch (err) {
      lastSecureStoreError = err instanceof Error ? err : new Error(String(err));
      if (strict) throw lastSecureStoreError;
      return null;
    }
    if (typeof part !== "string") {
      if (strict) {
        const err = new Error(
          `Missing or invalid SecureStore chunk ${i} of ${count} for key "${key}"`
        );
        lastSecureStoreError = err;
        throw err;
      }
      // Fail safely on missing/corrupt chunk rather than returning truncated JSON
      return null;
    }
    parts.push(part);
  }

  lastSecureStoreError = null;
  return parts.join("");
}

async function getStorageItemUnlocked(key: string): Promise<string | null> {
  const { isWeb, hasSecureStore } = getPlatformInfo();
  const SecureStore = hasSecureStore ? getSecureStore() : null;

  if (!isWeb && SecureStore) {
    return readNativeSecureStoreItem(SecureStore, key, false);
  }

  return readWebOrMemoryItem(key);
}

async function readStorageItemStrictUnlocked(key: string): Promise<string | null> {
  const { isWeb, hasSecureStore } = getPlatformInfo();
  const SecureStore = hasSecureStore ? getSecureStore() : null;

  if (!isWeb && SecureStore) {
    return readNativeSecureStoreItem(SecureStore, key, true);
  }

  return readWebOrMemoryItem(key);
}

async function setStorageItemUnlocked(key: string, value: string): Promise<void> {
  const { isWeb, hasSecureStore } = getPlatformInfo();
  const SecureStore = hasSecureStore ? getSecureStore() : null;

  if (!isWeb && SecureStore) {
    let previousCount = 0;
    try {
      const existingRaw = await SecureStore.getItemAsync(key);
      previousCount = parseChunkManifestCount(existingRaw) ?? 0;
    } catch {
      previousCount = 0;
    }

    try {
      if (utf8ByteLength(value) <= SECURE_STORE_CHUNK_BYTE_LIMIT) {
        await SecureStore.setItemAsync(key, value);
        await cleanupChunkKeys(SecureStore, key, 0, previousCount);
      } else {
        const chunks = splitUtf8Chunks(value, SECURE_STORE_CHUNK_BYTE_LIMIT);
        for (let i = 0; i < chunks.length; i++) {
          await SecureStore.setItemAsync(chunkKey(key, i), chunks[i]);
        }
        await SecureStore.setItemAsync(key, `${CHUNK_MANIFEST_PREFIX}${chunks.length}`);
        await cleanupChunkKeys(SecureStore, key, chunks.length, previousCount);
      }
      lastSecureStoreError = null;
      return;
    } catch (err) {
      lastSecureStoreError = err instanceof Error ? err : new Error(String(err));
      throw lastSecureStoreError;
    }
  }

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
    memoryStore[key] = value;
  } catch {
    memoryStore[key] = value;
  }
}

async function deleteStorageItemUnlocked(key: string): Promise<void> {
  const { isWeb, hasSecureStore } = getPlatformInfo();
  const SecureStore = hasSecureStore ? getSecureStore() : null;

  if (!isWeb && SecureStore) {
    let previousCount = 0;
    try {
      const existingRaw = await SecureStore.getItemAsync(key);
      previousCount = parseChunkManifestCount(existingRaw) ?? 0;
    } catch {
      previousCount = 0;
    }
    try {
      if (typeof SecureStore.deleteItemAsync === "function") {
        await SecureStore.deleteItemAsync(key);
      }
      await cleanupChunkKeys(SecureStore, key, 0, previousCount);
      delete memoryStore[key];
      lastSecureStoreError = null;
      return;
    } catch (err) {
      lastSecureStoreError = err instanceof Error ? err : new Error(String(err));
      throw lastSecureStoreError;
    }
  }

  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
    }
    delete memoryStore[key];
  } catch {
    delete memoryStore[key];
  }
}

export function getStorageItem(key: string): Promise<string | null> {
  return withKeyLock(key, () => getStorageItemUnlocked(key));
}

export function readStorageItemStrict(key: string): Promise<string | null> {
  return withKeyLock(key, () => readStorageItemStrictUnlocked(key));
}

export function setStorageItem(key: string, value: string): Promise<void> {
  return withKeyLock(key, () => setStorageItemUnlocked(key, value));
}

export function deleteStorageItem(key: string): Promise<void> {
  return withKeyLock(key, () => deleteStorageItemUnlocked(key));
}

export const journalStorage = {
  async getJournals(key = accountStorageKey(JOURNALS_KEY)): Promise<Record<string, DailyJournal>> {
    const raw = await getStorageItem(key);
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Record<string, DailyJournal>;
    } catch {
      return {};
    }
  },

  async saveJournals(journals: Record<string, DailyJournal>, key = accountStorageKey(JOURNALS_KEY)): Promise<void> {
    await setStorageItem(key, JSON.stringify(journals));
  },

  async getDailyJournal(date: string): Promise<DailyJournal | null> {
    const journals = await this.getJournals();
    return journals[date] || null;
  },

  async saveDailyJournal(journal: DailyJournal, key = accountStorageKey(JOURNALS_KEY)): Promise<void> {
    await withKeyLock(key, async () => {
      const raw = await getStorageItemUnlocked(key);
      let journals: Record<string, DailyJournal> = {};
      if (raw) {
        try {
          journals = JSON.parse(raw) as Record<string, DailyJournal>;
        } catch {
          journals = {};
        }
      }
      journals[journal.date] = journal;
      await setStorageItemUnlocked(key, JSON.stringify(journals));
    });
  },

  async clearAllJournals(key = accountStorageKey(JOURNALS_KEY)): Promise<void> {
    await deleteStorageItem(key);
  },
};
