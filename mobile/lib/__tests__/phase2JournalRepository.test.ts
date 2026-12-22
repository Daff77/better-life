import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { DatabaseSync } from "node:sqlite";
import { shiftCalendarDateKey } from "@better-life/shared";
import type {
  EncryptedJournalDbClient,
  JournalSqliteConnection,
} from "../sqlite/journalDbTypes";

function clearModuleCacheMatching(substrings: string[]) {
  for (const key of Object.keys(require.cache)) {
    if (substrings.some((s) => key.includes(s))) {
      delete require.cache[key];
    }
  }
}

interface SqliteHooks {
  beforeCommit?: (rawDb: DatabaseSync) => void;
  afterCommit?: (rawDb: DatabaseSync) => void;
}

function createNodeSqliteClient(
  rawDb: DatabaseSync,
  hooks?: SqliteHooks
): EncryptedJournalDbClient {
  rawDb.exec("PRAGMA foreign_keys = ON;");
  let queue: Promise<void> = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task, task);
    queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  const conn: JournalSqliteConnection = {
    async execAsync(source: string) {
      rawDb.exec(source);
    },
    async runAsync(source: string, ...params: unknown[]) {
      const stmt = rawDb.prepare(source);
      const res = stmt.run(...(params as any[]));
      return {
        lastInsertRowId: Number(res.lastInsertRowid ?? 0),
        changes: Number(res.changes ?? 0),
      };
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]) {
      const stmt = rawDb.prepare(source);
      const row = stmt.get(...(params as any[]));
      return (row as T | undefined) ?? null;
    },
    async getAllAsync<T>(source: string, ...params: unknown[]) {
      const stmt = rawDb.prepare(source);
      return stmt.all(...(params as any[])) as T[];
    },
    async withTransactionAsync(task: () => Promise<void>) {
      rawDb.exec("BEGIN IMMEDIATE;");
      try {
        await task();
        hooks?.beforeCommit?.(rawDb);
        rawDb.exec("COMMIT;");
      } catch (err) {
        try {
          rawDb.exec("ROLLBACK;");
        } catch {
          // ignore rollback errors
        }
        throw err;
      }
      hooks?.afterCommit?.(rawDb);
    },
    async closeAsync() {
      rawDb.close();
    },
  };

  return {
    cipherVersion: "4.6.1-test",
    runSerialized<T>(fn: (db: JournalSqliteConnection) => Promise<T>): Promise<T> {
      return enqueue(() => fn(conn));
    },
    runInTransaction<T>(fn: (db: JournalSqliteConnection) => Promise<T>): Promise<T> {
      return enqueue(async () => {
        let result!: T;
        await conn.withTransactionAsync(async () => {
          result = await fn(conn);
        });
        return result;
      });
    },
    async close() {
      await enqueue(() => conn.closeAsync());
    },
  };
}

interface TestHarnessOptions {
  os?: "android" | "ios" | "web";
  rawDb?: DatabaseSync;
  sqliteHooks?: SqliteHooks;
  secureStoreErrorOnGet?: (key: string) => Error | null;
  secureStoreErrorOnDelete?: (key: string) => Error | null;
  onOpenDb?: () => void;
}

function setupHarness(options: TestHarnessOptions = {}) {
  const os = options.os ?? "android";
  const rawDb = options.rawDb ?? new DatabaseSync(":memory:");
  let client = createNodeSqliteClient(rawDb, options.sqliteHooks);
  const secureStoreMap = new Map<string, string>();
  const localMap = new Map<string, string>();

  const originalWindow = (globalThis as any).window;
  if (os === "web") {
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => localMap.get(k) ?? null,
        setItem: (k: string, v: string) => localMap.set(k, v),
        removeItem: (k: string) => localMap.delete(k),
      },
    };
  } else {
    delete (globalThis as any).window;
  }

  const secureStore = {
    getItemAsync: async (key: string) => {
      const err = options.secureStoreErrorOnGet?.(key);
      if (err) throw err;
      return secureStoreMap.get(key) ?? null;
    },
    setItemAsync: async (key: string, value: string) => {
      if (Buffer.byteLength(value, "utf8") > 2048 || value.length > 2048) {
        throw new Error(
          `Value being stored in SecureStore is larger than 2048 bytes (${value.length})`
        );
      }
      secureStoreMap.set(key, value);
    },
    deleteItemAsync: async (key: string) => {
      const err = options.secureStoreErrorOnDelete?.(key);
      if (err) throw err;
      secureStoreMap.delete(key);
    },
  };

  const loader = Module as unknown as {
    _load: (name: string, ...args: unknown[]) => unknown;
  };
  const originalLoad = loader._load;
  const moduleMock = mock.method(
    loader,
    "_load",
    function (this: unknown, name: string, ...args: unknown[]) {
      if (name === "react-native") return { Platform: { OS: os } };
      if (name === "expo-secure-store") return secureStore;
      if (name === "expo-constants") return { __esModule: true, default: {} };
      if (
        name === "./sqlite/journalDb" ||
        name === "../sqlite/journalDb" ||
        name === "@/lib/sqlite/journalDb" ||
        name.endsWith("/sqlite/journalDb") ||
        name.endsWith("\\sqlite\\journalDb") ||
        name.endsWith("sqlite/journalDb.ts")
      ) {
        return {
          isNativeEncryptedJournalSupported: () => os === "android" || os === "ios",
          getOrOpenEncryptedJournalDb: async () => {
            options.onOpenDb?.();
            return client;
          },
        };
      }
      return originalLoad.apply(this, [name, ...args]);
    }
  );

  clearModuleCacheMatching(["journalRepository", "journalStorage", "accountScope", "journalDb"]);
  const accountScopeMod = require("../accountScope") as typeof import("../accountScope");
  const journalStorageMod = require("../journalStorage") as typeof import("../journalStorage");
  const repoMod = require("../journalRepository") as typeof import("../journalRepository");

  return {
    rawDb,
    secureStoreMap,
    localMap,
    getClient: () => client,
    replaceClient: (newRawDb?: DatabaseSync, newHooks?: SqliteHooks) => {
      const targetDb = newRawDb ?? rawDb;
      client = createNodeSqliteClient(targetDb, newHooks);
      return client;
    },
    accountScopeMod,
    journalStorageMod,
    repoMod,
    restore: () => {
      moduleMock.mock.restore();
      clearModuleCacheMatching(["journalRepository", "journalStorage", "accountScope", "journalDb"]);
      if (originalWindow === undefined) {
        delete (globalThis as any).window;
      } else {
        (globalThis as any).window = originalWindow;
      }
      try {
        rawDb.close();
      } catch {
        // already closed
      }
    },
  };
}

describe("Phase 2 Journal Repository & SQLite Migration Suite", () => {
  it("1. Creates schema v1 tables/indexes and enforces non-destructive user_version > 1 guard", async () => {
    const h = setupHarness({ os: "android" });
    try {
      h.accountScopeMod.setAccountScope("schema-user@betterlife.test");
      await h.repoMod.journalRepository.ensureReady();

      const uv = h.rawDb.prepare("PRAGMA user_version").get() as { user_version: number };
      assert.equal(uv.user_version, 1);

      const tables = h.rawDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .all()
        .map((r: any) => r.name);
      assert.ok(tables.includes("journal_migrations"));
      assert.ok(tables.includes("journal_days"));
      assert.ok(tables.includes("journal_entries"));

      const indexes = h.rawDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name")
        .all()
        .map((r: any) => r.name);
      assert.ok(indexes.includes("idx_journal_days_account_date"));
      assert.ok(indexes.includes("idx_journal_entries_account_date"));
      assert.ok(indexes.includes("idx_journal_entries_account_logged"));
      assert.ok(indexes.includes("idx_journal_entries_account_id"));

      // Insert a day row then bump user_version to 99 and reopen on fresh module cache
      await h.repoMod.journalRepository.saveDailyJournal({
        date: "2026-12-01",
        targetCalories: 2050,
        entries: [
          {
            id: "keep-me",
            title: "Nasi Uduk",
            category: "Breakfast",
            calories: 380,
            quantity: 1,
            proteinGrams: 12,
            carbsGrams: 52,
            fatGrams: 14,
            fiberGrams: 3,
            loggedAt: "2026-12-01T07:00:00.000Z",
          },
        ],
      });

      h.rawDb.exec("PRAGMA user_version = 99;");
      clearModuleCacheMatching(["journalRepository"]);
      h.replaceClient(h.rawDb);
      const freshRepoMod = require("../journalRepository") as typeof import("../journalRepository");

      let caught: unknown;
      try {
        await freshRepoMod.journalRepository.ensureReady();
      } catch (err) {
        caught = err;
      }
      assert.ok(caught, "Expected schema version > 1 to throw");
      const normalized = freshRepoMod.normalizeJournalStorageError(caught);
      assert.equal(normalized.hasError, true);
      assert.equal(normalized.code, "JOURNAL_SCHEMA_TOO_NEW");
      assert.equal(normalized.retryable, false);

      // Existing data must remain completely intact (non-destructive)
      const countRow = h.rawDb
        .prepare("SELECT COUNT(*) AS cnt FROM journal_entries")
        .get() as { cnt: number };
      assert.equal(countRow.cnt, 1);
    } finally {
      h.restore();
    }
  });

  it("2. Migrates >8KB chunked SecureStore JSON (with UTF-8 and legacy name/type/Drink) and deletes chunks only AFTER commit", async () => {
    let sawChunksInsideTransaction = false;
    let sawUncommittedMigrationInTx = false;
    const h = setupHarness({
      os: "android",
      sqliteHooks: {
        beforeCommit: (db) => {
          const mig = db
            .prepare("SELECT status FROM journal_migrations LIMIT 1")
            .get() as { status: string } | undefined;
          if (mig) {
            sawUncommittedMigrationInTx = true;
            // Verify SecureStore chunks STILL exist prior to SQLite commit
            const chunkCount = [...h.secureStoreMap.keys()].filter((k) =>
              k.includes("__chunk_")
            ).length;
            if (chunkCount >= 4) {
              sawChunksInsideTransaction = true;
            }
          }
        },
      },
    });

    try {
      h.accountScopeMod.setAccountScope("migrator@betterlife.test");
      const legacyPayload: Record<string, any> = {};
      for (let d = 1; d <= 18; d++) {
        const dateKey = `2026-11-${String(d).padStart(2, "0")}`;
        legacyPayload[dateKey] = {
          date: dateKey,
          targetCalories: 2150,
          entries: [
            {
              id: `leg-${d}-0`,
              mealId: `meal-${d}-0`,
              type: d % 2 === 0 ? "Drink" : "Lunch",
              name: `Es Matcha & Nasi Goreng 🍚 #${d} — sangat lezat dan bergizi tinggi`,
              calories: 420,
              baseCalories: 420,
              baseProteinGrams: 18,
              baseCarbsGrams: 54,
              baseFatGrams: 14,
              baseFiberGrams: 5,
              proteinGrams: 18,
              carbsGrams: 54,
              fatGrams: 14,
              fiberGrams: 5,
              estimatedCostIdr: 25000,
              quantity: 1,
              time: "12:15",
              loggedAt: `2026-11-${String(d).padStart(2, "0")}T12:15:00.000Z`,
              updatedAt: `2026-11-${String(d).padStart(2, "0")}T12:15:00.000Z`,
            },
            {
              id: `leg-${d}-1`,
              type: "Dinner",
              name: `Pepes Ikan Kemangi 🐟 Hari ${d}`,
              calories: 360,
              proteinGrams: 28,
              carbsGrams: 20,
              fatGrams: 16,
              fiberGrams: 4,
              quantity: 1,
              loggedAt: `2026-11-${String(d).padStart(2, "0")}T19:00:00.000Z`,
            },
          ],
        };
      }

      const serialized = JSON.stringify(legacyPayload);
      assert.ok(Buffer.byteLength(serialized, "utf8") > 8192);
      await h.journalStorageMod.journalStorage.saveJournals(legacyPayload);
      assert.ok(
        [...h.secureStoreMap.keys()].filter((k) => k.includes("__chunk_")).length >= 4
      );

      await h.repoMod.journalRepository.ensureReady();

      assert.equal(sawUncommittedMigrationInTx, true);
      assert.equal(
        sawChunksInsideTransaction,
        true,
        "Legacy SecureStore chunks must still exist until AFTER SQLite commit"
      );
      assert.equal(
        [...h.secureStoreMap.keys()].filter((k) => k.includes("betterlife_journals_v1")).length,
        0,
        "Legacy SecureStore manifest & chunks must be deleted after commit"
      );

      const status = await h.repoMod.journalRepository.getMigrationStatus();
      assert.equal(status.status, "completed");
      assert.equal(status.daysImported, 18);
      assert.equal(status.entriesImported, 36);

      const importedDay2 = await h.repoMod.journalRepository.getDailyJournal("2026-11-02");
      assert.ok(importedDay2);
      assert.equal(importedDay2.targetCalories, 2150);
      assert.equal(importedDay2.entries[0].category, "Snack"); // Drink -> Snack
      assert.ok(importedDay2.entries[0].title.includes("🍚"));
      assert.equal(importedDay2.entries[0].estimatedCostIdr, 25000);
      assert.equal(importedDay2.entries[0].baseCalories, 420);
    } finally {
      h.restore();
    }
  });

  it("3. Crash mid-transaction rolls back SQLite, preserves SecureStore chunks, and retry imports cleanly with zero duplicates", async () => {
    let shouldCrashBeforeCommit = true;
    const h = setupHarness({
      os: "android",
      sqliteHooks: {
        beforeCommit: (db) => {
          const mig = db
            .prepare("SELECT status FROM journal_migrations LIMIT 1")
            .get() as { status: string } | undefined;
          if (shouldCrashBeforeCommit && mig?.status === "completed") {
            throw new Error("Simulated power-loss crash before commit");
          }
        },
      },
    });

    try {
      h.accountScopeMod.setAccountScope("crash-mid@betterlife.test");
      const legacyPayload: Record<string, any> = {};
      for (let d = 1; d <= 16; d++) {
        const dk = `2026-10-${String(d).padStart(2, "0")}`;
        legacyPayload[dk] = {
          date: dk,
          targetCalories: 2000,
          entries: [
            {
              id: `mid-${d}`,
              title: `Bubur Kacang Hijau ${d} — porsi hangat`,
              category: "Breakfast",
              calories: 290,
              quantity: 1,
              proteinGrams: 11,
              carbsGrams: 46,
              fatGrams: 6,
              fiberGrams: 5,
              loggedAt: `${dk}T07:30:00.000Z`,
            },
          ],
        };
      }
      await h.journalStorageMod.journalStorage.saveJournals(legacyPayload);
      const keysSnapshotBefore = [...h.secureStoreMap.keys()].sort();
      assert.ok(keysSnapshotBefore.length >= 3);

      await assert.rejects(
        () => h.repoMod.journalRepository.ensureReady(),
        /Simulated power-loss crash/
      );

      // SQLite data rolled back and SecureStore chunks 100% preserved
      const daysCount = (
        h.rawDb.prepare("SELECT COUNT(*) AS cnt FROM journal_days").get() as { cnt: number }
      ).cnt;
      const entriesCount = (
        h.rawDb.prepare("SELECT COUNT(*) AS cnt FROM journal_entries").get() as { cnt: number }
      ).cnt;
      assert.equal(daysCount, 0);
      assert.equal(entriesCount, 0);
      assert.deepEqual([...h.secureStoreMap.keys()].sort(), keysSnapshotBefore);

      // Retry without crash -> succeeds with zero duplicates
      shouldCrashBeforeCommit = false;
      await h.repoMod.journalRepository.ensureReady();

      const allJournals = await h.repoMod.journalRepository.getAllJournals();
      assert.equal(Object.keys(allJournals).length, 16);
      assert.equal(
        (
          h.rawDb.prepare("SELECT COUNT(*) AS cnt FROM journal_entries").get() as {
            cnt: number;
          }
        ).cnt,
        16
      );
      assert.equal(
        [...h.secureStoreMap.keys()].filter((k) => k.includes("betterlife_journals_v1")).length,
        0
      );
    } finally {
      h.restore();
    }
  });

  it("4. Crash AFTER SQLite commit BEFORE SecureStore delete cleans up legacy keys on next ensureReady without overwriting newer SQLite edits", async () => {
    let simulatePostCommitCrash = true;
    const h = setupHarness({
      os: "android",
      sqliteHooks: {
        afterCommit: (db) => {
          const mig = db
            .prepare("SELECT status FROM journal_migrations LIMIT 1")
            .get() as { status: string } | undefined;
          if (simulatePostCommitCrash && mig?.status === "completed") {
            simulatePostCommitCrash = false;
            throw new Error("Simulated crash after SQLite commit before SecureStore cleanup");
          }
        },
      },
    });

    try {
      h.accountScopeMod.setAccountScope("crash-post@betterlife.test");
      await h.journalStorageMod.journalStorage.saveJournals({
        "2026-11-10": {
          date: "2026-11-10",
          targetCalories: 2000,
          entries: [
            {
              id: "entry-1",
              title: "Old Legacy Title",
              category: "Lunch",
              calories: 400,
              quantity: 1,
              proteinGrams: 20,
              carbsGrams: 40,
              fatGrams: 15,
              fiberGrams: 3,
              loggedAt: "2026-11-10T12:00:00.000Z",
              updatedAt: "2026-11-10T12:00:00.000Z",
            },
          ],
        },
      });

      await assert.rejects(
        () => h.repoMod.journalRepository.ensureReady(),
        /Simulated crash after SQLite commit/
      );

      // SQLite already committed completed, SecureStore still has legacy key
      const accountKey = h.accountScopeMod.accountStorageKey("betterlife_journals_v1");
      assert.ok(h.secureStoreMap.has(accountKey));

      // Simulate newer SQLite edit before next ensureReady()
      await h.repoMod.journalRepository.upsertEntry(
        "2026-11-10",
        {
          id: "entry-1",
          title: "Newer Edited Title",
          category: "Lunch",
          calories: 550,
          quantity: 1,
          proteinGrams: 30,
          carbsGrams: 50,
          fatGrams: 18,
          fiberGrams: 4,
          loggedAt: "2026-11-10T12:00:00.000Z",
          updatedAt: "2026-11-10T13:00:00.000Z",
        },
        2000
      );

      // Next ensureReady finishes cleaning SecureStore without overwriting SQLite edit
      await h.repoMod.journalRepository.ensureReady();
      assert.equal(h.secureStoreMap.has(accountKey), false);

      const day = await h.repoMod.journalRepository.getDailyJournal("2026-11-10");
      assert.equal(day?.entries[0]?.title, "Newer Edited Title");
      assert.equal(day?.entries[0]?.calories, 550);
    } finally {
      h.restore();
    }
  });

  it("5. Handles transient SecureStore errors, missing chunks, and corrupt JSON non-destructively with clean recovery", async () => {
    let failReadError: Error | null = null;
    const h = setupHarness({
      os: "android",
      secureStoreErrorOnGet: () => failReadError,
    });

    try {
      // A. Transient SecureStore read failure -> retryable=true, chunks preserved, retry succeeds
      h.accountScopeMod.setAccountScope("transient@betterlife.test");
      const validLegacy = {
        "2026-11-12": {
          date: "2026-11-12",
          targetCalories: 1950,
          entries: [
            {
              id: "t-1",
              title: "Sate Ayam " + "x".repeat(2400),
              category: "Dinner" as const,
              calories: 450,
              quantity: 1,
              proteinGrams: 35,
              carbsGrams: 20,
              fatGrams: 22,
              fiberGrams: 2,
              loggedAt: "2026-11-12T19:00:00.000Z",
            },
          ],
        },
      };
      await h.journalStorageMod.journalStorage.saveJournals(validLegacy);
      const transientKeysBefore = [...h.secureStoreMap.keys()].sort();

      failReadError = new Error("SecureStore keystore temporarily locked");
      let transientErr: unknown;
      try {
        await h.repoMod.journalRepository.ensureReady();
      } catch (err) {
        transientErr = err;
      }
      assert.ok(transientErr);
      const transientInfo = h.repoMod.normalizeJournalStorageError(transientErr);
      assert.equal(transientInfo.hasError, true);
      assert.equal(transientInfo.retryable, true);
      assert.equal((await h.repoMod.journalRepository.getMigrationStatus()).status, "failed");
      assert.deepEqual([...h.secureStoreMap.keys()].sort(), transientKeysBefore);

      // SecureStore recovers
      failReadError = null;
      await h.repoMod.journalRepository.ensureReady();
      assert.equal((await h.repoMod.journalRepository.getMigrationStatus()).status, "completed");
      const recovered = await h.repoMod.journalRepository.getDailyJournal("2026-11-12");
      assert.ok(recovered?.entries[0]?.title.startsWith("Sate Ayam"));

      // B. Missing chunk -> readStorageItemStrict throws, non-destructive, never treated as empty
      h.accountScopeMod.setAccountScope("missing-chunk@betterlife.test");
      await h.journalStorageMod.journalStorage.saveJournals(validLegacy);
      const missingKey = h.accountScopeMod.accountStorageKey("betterlife_journals_v1");
      h.secureStoreMap.delete(`${missingKey}__chunk_1`);
      await assert.rejects(
        () => h.repoMod.journalRepository.ensureReady(),
        /Missing or invalid SecureStore chunk/
      );
      assert.ok(h.secureStoreMap.has(missingKey), "Manifest must not be deleted on missing chunk");
      assert.equal((await h.repoMod.journalRepository.getMigrationStatus()).status, "failed");

      // C. Corrupt JSON -> non-retryable, chunks preserved
      h.accountScopeMod.setAccountScope("corrupt-json@betterlife.test");
      const corruptKey = h.accountScopeMod.accountStorageKey("betterlife_journals_v1");
      await h.journalStorageMod.setStorageItem(corruptKey, "{not-valid-json");
      let corruptErr: unknown;
      try {
        await h.repoMod.journalRepository.ensureReady();
      } catch (err) {
        corruptErr = err;
      }
      assert.ok(corruptErr);
      const corruptInfo = h.repoMod.normalizeJournalStorageError(corruptErr);
      assert.equal(corruptInfo.hasError, true);
      assert.equal(corruptInfo.retryable, false);
      assert.equal(h.secureStoreMap.get(corruptKey), "{not-valid-json");
      assert.equal((await h.repoMod.journalRepository.getMigrationStatus()).status, "failed");
    } finally {
      h.restore();
    }
  });

  it("retains the source when only part of a journal can be imported", async () => {
    const h = setupHarness({ os: "android" });
    try {
      h.accountScopeMod.setAccountScope("partial@betterlife.test");
      const key = h.accountScopeMod.accountStorageKey("betterlife_journals_v1");
      const valid = { id: "meal", title: "Lunch" };
      for (const entries of [[valid, null], [valid, valid]]) {
        const raw = JSON.stringify({
          "2026-11-10": { entries: [valid] },
          "2026-11-11": { entries },
        });
        await h.journalStorageMod.setStorageItem(key, raw);
        await assert.rejects(h.repoMod.journalRepository.ensureReady(), { code: "MIGRATION_INVALID_DATA" });
        assert.equal(h.secureStoreMap.get(key), raw);
        assert.equal(h.rawDb.prepare("SELECT * FROM journal_days").all().length, 0);
      }
    } finally {
      h.restore();
    }
  });

  it("6. Enforces strict account isolation (alice/bob/signed-out), ignores unowned global key, and scopes clearAllJournals", async () => {
    const h = setupHarness({ os: "android" });
    try {
      // Plant unowned legacy global key that must NEVER be migrated or deleted
      h.secureStoreMap.set(
        "betterlife_journals_v1",
        JSON.stringify({
          "2026-11-01": {
            date: "2026-11-01",
            targetCalories: 9999,
            entries: [{ id: "unowned", title: "Unowned Global Secret", category: "Lunch", calories: 500, quantity: 1, proteinGrams: 10, carbsGrams: 10, fatGrams: 10, fiberGrams: 1, loggedAt: "2026-11-01T12:00:00.000Z" }],
          },
        })
      );

      // Signed-out account
      h.accountScopeMod.setAccountScope(undefined);
      await h.repoMod.journalRepository.ensureReady();
      await h.repoMod.journalRepository.upsertEntry(
        "2026-12-01",
        {
          id: "so-1",
          title: "Signed-out Meal",
          category: "Breakfast",
          calories: 300,
          quantity: 1,
          proteinGrams: 10,
          carbsGrams: 40,
          fatGrams: 8,
          fiberGrams: 2,
          loggedAt: "2026-12-01T08:00:00.000Z",
        },
        1950
      );

      // Alice
      h.accountScopeMod.setAccountScope("alice@betterlife.test");
      await h.repoMod.journalRepository.upsertEntry(
        "2026-12-01",
        {
          id: "alice-1",
          title: "Alice Meal",
          category: "Lunch",
          calories: 450,
          quantity: 1,
          proteinGrams: 25,
          carbsGrams: 50,
          fatGrams: 15,
          fiberGrams: 5,
          loggedAt: "2026-12-01T12:00:00.000Z",
        },
        2000
      );

      // Bob
      h.accountScopeMod.setAccountScope("bob@betterlife.test");
      await h.repoMod.journalRepository.upsertEntry(
        "2026-12-01",
        {
          id: "bob-1",
          title: "Bob Meal",
          category: "Dinner",
          calories: 600,
          quantity: 1,
          proteinGrams: 35,
          carbsGrams: 60,
          fatGrams: 20,
          fiberGrams: 6,
          loggedAt: "2026-12-01T19:00:00.000Z",
        },
        2300
      );

      // Stale expectedRevision must abort without touching current account
      const staleRev = h.accountScopeMod.accountRevision() - 1;
      await h.repoMod.journalRepository.ensureReady(staleRev);

      // Verify isolation
      const bobJournals = await h.repoMod.journalRepository.getAllJournals();
      assert.deepEqual(
        bobJournals["2026-12-01"]?.entries.map((e) => e.title),
        ["Bob Meal"]
      );

      // clearAllJournals on Alice must leave Bob, Signed-out, and unowned global key intact
      h.accountScopeMod.setAccountScope("alice@betterlife.test");
      await h.repoMod.journalRepository.clearAllJournals();
      assert.deepEqual(await h.repoMod.journalRepository.getAllJournals(), {});

      h.accountScopeMod.setAccountScope("bob@betterlife.test");
      assert.equal((await h.repoMod.journalRepository.getDailyJournal("2026-12-01"))?.entries[0]?.title, "Bob Meal");

      h.accountScopeMod.setAccountScope(undefined);
      assert.equal(
        (await h.repoMod.journalRepository.getDailyJournal("2026-12-01"))?.entries[0]?.title,
        "Signed-out Meal"
      );

      assert.ok(
        h.secureStoreMap.get("betterlife_journals_v1")?.includes("Unowned Global Secret"),
        "Unowned global key must remain untouched"
      );
    } finally {
      h.restore();
    }
  });

  it("7. Serializes concurrent mutations cleanly without clobbering or rewriting unrelated dates", async () => {
    const h = setupHarness({ os: "android" });
    try {
      h.accountScopeMod.setAccountScope("concurrent@betterlife.test");
      await h.repoMod.journalRepository.saveDailyJournal({
        date: "2026-10-01",
        targetCalories: 2000,
        entries: [
          {
            id: "untouched-1",
            title: "Untouched Meal",
            category: "Lunch",
            calories: 400,
            quantity: 1,
            proteinGrams: 20,
            carbsGrams: 40,
            fatGrams: 15,
            fiberGrams: 3,
            loggedAt: "2026-10-01T12:00:00.000Z",
          },
        ],
      });
      const beforeDayRow = h.rawDb
        .prepare("SELECT updated_at FROM journal_days WHERE date_key = '2026-10-01'")
        .get() as { updated_at: string };

      await new Promise((r) => setTimeout(r, 15));

      const makeEntry = (id: string, title: string) => ({
        id,
        title,
        category: "Lunch" as const,
        calories: 350,
        quantity: 1,
        proteinGrams: 20,
        carbsGrams: 40,
        fatGrams: 10,
        fiberGrams: 3,
        loggedAt: "2026-12-05T12:00:00.000Z",
      });

      await Promise.all([
        h.repoMod.journalRepository.ensureReady(),
        h.repoMod.journalRepository.ensureReady(),
        h.repoMod.journalRepository.saveDailyJournal({
          date: "2026-12-02",
          targetCalories: 2100,
          entries: [makeEntry("d2-a", "Day 2 Meal")],
        }),
        h.repoMod.journalRepository.upsertEntry("2026-12-03", makeEntry("d3-a", "Day 3 A"), 2000),
        h.repoMod.journalRepository.upsertEntry("2026-12-03", makeEntry("d3-b", "Day 3 B"), 2000),
        h.repoMod.journalRepository.saveDailyJournal({
          date: "2026-12-04",
          targetCalories: 1900,
          entries: [makeEntry("d4-a", "Temp")],
        }),
      ]);

      await Promise.all([
        h.repoMod.journalRepository.deleteEntry("2026-12-03", "d3-a"),
        h.repoMod.journalRepository.setDailyTarget("2026-12-03", 2300),
        h.repoMod.journalRepository.clearDay("2026-12-04", 1850),
      ]);

      const afterDayRow = h.rawDb
        .prepare("SELECT updated_at FROM journal_days WHERE date_key = '2026-10-01'")
        .get() as { updated_at: string };
      assert.equal(
        afterDayRow.updated_at,
        beforeDayRow.updated_at,
        "Unrelated date 2026-10-01 must not be rewritten by mutations on other dates"
      );

      assert.equal((await h.repoMod.journalRepository.getDailyJournal("2026-12-02"))?.entries.length, 1);
      const day3 = await h.repoMod.journalRepository.getDailyJournal("2026-12-03");
      assert.equal(day3?.targetCalories, 2300);
      assert.deepEqual(
        day3?.entries.map((e) => e.id),
        ["d3-b"]
      );
      const day4 = await h.repoMod.journalRepository.getDailyJournal("2026-12-04");
      assert.equal(day4?.targetCalories, 1850);
      assert.equal(day4?.entries.length, 0);
    } finally {
      h.restore();
    }
  });

  it("8. Bounded hydrateWindow slices to window + adaptive recent logged days while range/date/recent queries access >60d history", async () => {
    const h = setupHarness({ os: "android" });
    try {
      h.accountScopeMod.setAccountScope("window@betterlife.test");
      const refDate = "2026-12-18";
      const batch: any[] = [];

      // 5 days inside 30-day window
      for (let offset = 0; offset < 5; offset++) {
        const dk = shiftCalendarDateKey(refDate, -offset * 5);
        batch.push({
          date: dk,
          targetCalories: 2000,
          entries: [
            {
              id: `win-${offset}`,
              title: `Window Meal ${offset}`,
              category: "Lunch",
              calories: 400 + offset,
              quantity: 1,
              proteinGrams: 20,
              carbsGrams: 45,
              fatGrams: 12,
              fiberGrams: 4,
              loggedAt: `${dk}T12:00:00.000Z`,
            },
          ],
        });
      }

      // 20 older logged days from 65..84 days ago (>60d)
      for (let i = 0; i < 20; i++) {
        const dk = shiftCalendarDateKey(refDate, -(65 + i));
        batch.push({
          date: dk,
          targetCalories: 1900,
          entries: [
            {
              id: `old-${i}`,
              title: `Older Meal ${i}`,
              category: "Dinner",
              calories: 500 + i,
              quantity: 1,
              proteinGrams: 25,
              carbsGrams: 50,
              fatGrams: 16,
              fiberGrams: 5,
              loggedAt: `${dk}T19:00:00.000Z`,
            },
          ],
        });
      }

      // 1 very old empty day (95 days ago) + 1 pending older day (90 days ago)
      const emptyOldDate = shiftCalendarDateKey(refDate, -95);
      const pendingOldDate = shiftCalendarDateKey(refDate, -90);
      batch.push({ date: emptyOldDate, targetCalories: 1950, entries: [] });
      batch.push({
        date: pendingOldDate,
        targetCalories: 1950,
        entries: [
          {
            id: "pending-old",
            title: "Pending Sync Meal",
            category: "Snack",
            calories: 210,
            quantity: 1,
            proteinGrams: 5,
            carbsGrams: 30,
            fatGrams: 7,
            fiberGrams: 2,
            loggedAt: `${pendingOldDate}T15:00:00.000Z`,
          },
        ],
      });

      await h.repoMod.journalRepository.saveDailyJournalsBatch(batch);

      const res = await h.repoMod.journalRepository.hydrateWindow({
        windowDays: 30,
        referenceDate: refDate,
        activeDate: emptyOldDate,
        pendingDateKeys: [pendingOldDate],
        recentLoggedDaysLimit: 10, // 5 in window + 5 most recent older logged days
      });

      assert.equal(res.windowEndDate, refDate);
      assert.equal(res.windowStartDate, shiftCalendarDateKey(refDate, -29));
      assert.equal(res.totalDaysInStore, 27);
      assert.equal(res.hasOlderHistory, true);
      // 5 window + 5 remaining recent logged (65..69d ago) + emptyOldDate (activeDate) + pendingOldDate = 12
      assert.equal(res.hydratedDates.length, 12);
      assert.ok(res.journals[emptyOldDate]);
      assert.ok(res.journals[pendingOldDate]);
      assert.equal(res.journals[shiftCalendarDateKey(refDate, -80)], undefined);

      // Older >60d queries work accurately
      const veryOldDay = await h.repoMod.journalRepository.getDailyJournal(
        shiftCalendarDateKey(refDate, -80)
      );
      assert.equal(veryOldDay?.entries[0]?.id, "old-15");

      const rangeOlder = await h.repoMod.journalRepository.getJournalsInRange(
        shiftCalendarDateKey(refDate, -84),
        shiftCalendarDateKey(refDate, -75)
      );
      assert.equal(Object.keys(rangeOlder).length, 10);

      const byDates = await h.repoMod.journalRepository.getJournalsByDates([
        shiftCalendarDateKey(refDate, -82),
        refDate,
      ]);
      assert.equal(Object.keys(byDates).length, 2);

      const allJournals = await h.repoMod.journalRepository.getAllJournals();
      assert.equal(Object.keys(allJournals).length, 27);

      const recentEntries = await h.repoMod.journalRepository.getRecentEntries(7);
      assert.equal(recentEntries.length, 7);
      assert.equal(recentEntries[0].dateKey, refDate);
      assert.equal(recentEntries[5].dateKey, shiftCalendarDateKey(refDate, -65));
    } finally {
      h.restore();
    }
  });

  it("9. Web platform fallback delegates to journalStorage without touching SQLite", async () => {
    let dbOpenCalls = 0;
    const h = setupHarness({
      os: "web",
      onOpenDb: () => {
        dbOpenCalls++;
      },
    });

    try {
      h.accountScopeMod.setAccountScope("web-user@betterlife.test");
      await h.repoMod.journalRepository.ensureReady();
      assert.equal((await h.repoMod.journalRepository.getMigrationStatus()).status, "completed");

      await h.repoMod.journalRepository.saveDailyJournalsBatch([
        {
          date: "2026-09-01",
          targetCalories: 2000,
          entries: [
            {
              id: "web-old",
              title: "Old Web Meal",
              category: "Breakfast",
              calories: 300,
              quantity: 1,
              proteinGrams: 10,
              carbsGrams: 40,
              fatGrams: 8,
              fiberGrams: 3,
              loggedAt: "2026-09-01T08:00:00.000Z",
            },
          ],
        },
        {
          date: "2026-12-18",
          targetCalories: 2100,
          entries: [],
        },
      ]);

      await h.repoMod.journalRepository.upsertEntry(
        "2026-12-18",
        {
          id: "web-today",
          title: "Today Web Meal",
          category: "Lunch",
          calories: 500,
          quantity: 1,
          proteinGrams: 28,
          carbsGrams: 55,
          fatGrams: 16,
          fiberGrams: 4,
          loggedAt: "2026-12-18T12:30:00.000Z",
        },
        2100
      );

      const hydrated = await h.repoMod.journalRepository.hydrateWindow({
        windowDays: 30,
        referenceDate: "2026-12-18",
        recentLoggedDaysLimit: 0,
      });
      assert.equal(hydrated.totalDaysInStore, 2);
      assert.equal(hydrated.hasOlderHistory, true);
      assert.deepEqual(hydrated.hydratedDates, ["2026-12-18"]);
      assert.equal(hydrated.journals["2026-12-18"]?.entries.length, 1);

      const recent = await h.repoMod.journalRepository.getRecentEntries(5);
      assert.equal(recent[0]?.id, "web-today");
      assert.equal(recent[1]?.id, "web-old");

      assert.equal(await h.repoMod.journalRepository.deleteEntry("2026-12-18", "web-today"), true);
      assert.equal((await h.repoMod.journalRepository.getDailyJournal("2026-12-18"))?.entries.length, 0);

      await h.repoMod.journalRepository.clearDay("2026-09-01", 1800);
      assert.equal((await h.repoMod.journalRepository.getDailyJournal("2026-09-01"))?.targetCalories, 1800);

      await h.repoMod.journalRepository.clearAllJournals();
      assert.deepEqual(await h.repoMod.journalRepository.getAllJournals(), {});

      assert.equal(dbOpenCalls, 0, "Web fallback must never open native SQLite database");
    } finally {
      h.restore();
    }
  });
});
