import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import fs from "node:fs";
import path from "node:path";

function clearSqliteModulesFromCache() {
  for (const key of Object.keys(require.cache)) {
    if (
      key.endsWith("journalDb.ts") ||
      key.endsWith("journalDb.native.ts") ||
      key.endsWith("journalDb.web.ts") ||
      key.endsWith("journalDbTypes.ts")
    ) {
      delete require.cache[key];
    }
  }
}

interface MockDbOptions {
  cipherVersion?: string | null;
  cipherThrows?: Error;
  pragmaKeyThrows?: Error;
  sqliteMasterThrows?: Error;
  pragmasThrow?: Error;
}

function createMockSqliteEnv(options: MockDbOptions = {}) {
  const calls: Array<{ method: string; sql?: string }> = [];
  let openCalls = 0;
  let closeCalls = 0;
  let exclusiveTxnCalls = 0;
  let deleteDatabaseCalls = 0;
  let inTransaction = false;

  const db = {
    async execAsync(source: string) {
      calls.push({ method: "execAsync", sql: source });
      if (source.startsWith("PRAGMA key") && options.pragmaKeyThrows) {
        throw options.pragmaKeyThrows;
      }
      if (source.includes("PRAGMA foreign_keys") && options.pragmasThrow) {
        throw options.pragmasThrow;
      }
    },
    async runAsync(source: string) {
      calls.push({ method: "runAsync", sql: source });
      return { lastInsertRowId: 1, changes: 1 };
    },
    async getFirstAsync<T>(source: string): Promise<T | null> {
      calls.push({ method: "getFirstAsync", sql: source });
      if (source.includes("PRAGMA cipher_version")) {
        if (options.cipherThrows) {
          throw options.cipherThrows;
        }
        if (options.cipherVersion === null) {
          return null;
        }
        return {
          cipher_version:
            options.cipherVersion !== undefined
              ? options.cipherVersion
              : "4.6.1 community",
        } as unknown as T;
      }
      if (source.includes("sqlite_master")) {
        if (options.sqliteMasterThrows) {
          throw options.sqliteMasterThrows;
        }
        return { cnt: 0 } as unknown as T;
      }
      return null;
    },
    async getAllAsync<T>(source: string): Promise<T[]> {
      calls.push({ method: "getAllAsync", sql: source });
      return [];
    },
    async withTransactionAsync(task: () => Promise<void>) {
      calls.push({ method: "withTransactionAsync" });
      inTransaction = true;
      try {
        await task();
      } finally {
        inTransaction = false;
      }
    },
    async withExclusiveTransactionAsync() {
      exclusiveTxnCalls += 1;
      throw new Error(
        "withExclusiveTransactionAsync must never be used with SQLCipher"
      );
    },
    async closeAsync() {
      closeCalls += 1;
      calls.push({ method: "closeAsync" });
    },
  };

  return {
    db,
    calls,
    getCounts: () => ({
      openCalls,
      closeCalls,
      exclusiveTxnCalls,
      deleteDatabaseCalls,
      inTransaction,
    }),
    sqliteModule: {
      defaultDatabaseDirectory: "/data/user/0/com.daff77.betterlife/files/SQLite",
      openDatabaseAsync: async (_name: string) => {
        openCalls += 1;
        return db;
      },
      deleteDatabaseAsync: async () => {
        deleteDatabaseCalls += 1;
      },
    },
  };
}

function makeFixedBytes(seed = 0x10): Uint8Array {
  return Uint8Array.from({ length: 32 }, (_, idx) => (seed + idx) & 0xff);
}

describe("Phase 2 Encrypted SQLite / SQLCipher Infrastructure", () => {
  it("1. Creates 64-char hex key via expo-crypto, verifies read-back, passes AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY on iOS, and reuses key on reopen", async () => {
    const storeMap = new Map<string, string>();
    const setOptionsSeen: unknown[] = [];
    let getCalls = 0;
    let setCalls = 0;
    let cryptoCalls = 0;

    const secureStore = {
      AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 4,
      getItemAsync: async (key: string) => {
        getCalls += 1;
        return storeMap.get(key) ?? null;
      },
      setItemAsync: async (
        key: string,
        value: string,
        options?: Record<string, unknown>
      ) => {
        setCalls += 1;
        setOptionsSeen.push(options);
        storeMap.set(key, value);
      },
    };

    const cryptoMock = {
      getRandomBytesAsync: async (byteCount: number) => {
        cryptoCalls += 1;
        assert.equal(byteCount, 32);
        return makeFixedBytes(0xa0);
      },
    };

    const sqliteEnv = createMockSqliteEnv({ cipherVersion: " 4.6.1 community " });
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "ios" } };
        if (name === "expo-secure-store") return secureStore;
        if (name === "expo-crypto") return cryptoMock;
        if (name === "expo-sqlite") return sqliteEnv.sqliteModule;
        if (name === "expo-file-system") {
          return {
            File: class {
              exists = false;
              size = 0;
            },
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearSqliteModulesFromCache();
      const mod = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");
      assert.equal(mod.isNativeEncryptedJournalSupported(), true);

      const client = await mod.getOrOpenEncryptedJournalDb();
      assert.equal(client.cipherVersion, "4.6.1 community");

      const storedKey = storeMap.get("betterlife_journal_sqlcipher_key_v1");
      assert.ok(storedKey, "Key must be persisted in SecureStore");
      assert.match(storedKey, /^[0-9a-f]{64}$/);
      assert.equal(cryptoCalls, 1);
      assert.equal(setCalls, 1);
      assert.equal(getCalls, 2, "Must read before generate and read back after set");
      assert.deepEqual(setOptionsSeen[0], { keychainAccessible: 4 });

      // Calling again while open returns cached client without reopening
      const sameClient = await mod.getOrOpenEncryptedJournalDb();
      assert.equal(sameClient, client);
      assert.equal(sqliteEnv.getCounts().openCalls, 1);

      // Close and reopen -> reuses existing key without regenerating
      await mod.closeEncryptedJournalDb();
      assert.equal(sqliteEnv.getCounts().closeCalls, 1);

      const reopened = await mod.getOrOpenEncryptedJournalDb();
      assert.notEqual(reopened, client);
      assert.equal(cryptoCalls, 1, "Must not regenerate key when key exists");
      assert.equal(setCalls, 1, "Must not overwrite key on reopen");
      assert.equal(sqliteEnv.getCounts().openCalls, 2);

      // Verify read-back mismatch rejects with KEY_VERIFICATION_FAILED
      await mod.closeEncryptedJournalDb();
      storeMap.clear();
      let forceMismatchRead = false;
      const mismatchStore = {
        getItemAsync: async (key: string) => {
          if (forceMismatchRead) return "0".repeat(64);
          return storeMap.get(key) ?? null;
        },
        setItemAsync: async (key: string, value: string) => {
          forceMismatchRead = true;
          storeMap.set(key, value);
        },
      };
      moduleMock.mock.restore();
      const mismatchMock = mock.method(
        loader,
        "_load",
        function (this: unknown, name: string, ...args: unknown[]) {
          if (name === "react-native") return { Platform: { OS: "android" } };
          if (name === "expo-secure-store") return mismatchStore;
          if (name === "expo-crypto") return cryptoMock;
          if (name === "expo-sqlite") return sqliteEnv.sqliteModule;
          if (name === "expo-file-system") {
            return {
              File: class {
                exists = false;
                size = 0;
              },
            };
          }
          return originalLoad.apply(this, [name, ...args]);
        }
      );
      try {
        clearSqliteModulesFromCache();
        const mod2 = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");
        await assert.rejects(
          () => mod2.getOrOpenEncryptedJournalDb(),
          (err: unknown) => {
            assert.ok(err instanceof mod2.EncryptedDbError);
            assert.equal(err.code, "KEY_VERIFICATION_FAILED");
            assert.equal(err.retryable, false);
            assert.equal(err.message.includes(storedKey), false);
            return true;
          }
        );
        assert.equal(sqliteEnv.getCounts().openCalls, 2, "Must not open DB if key verification fails");

        // Invalid existing key in SecureStore -> KEY_VERIFICATION_FAILED, non-destructive
        forceMismatchRead = false;
        storeMap.set("betterlife_journal_sqlcipher_key_v1", "not-valid-hex-key");
        await assert.rejects(
          () => mod2.getOrOpenEncryptedJournalDb(),
          (err: unknown) => {
            assert.ok(err instanceof mod2.EncryptedDbError);
            assert.equal(err.code, "KEY_VERIFICATION_FAILED");
            assert.equal(err.retryable, false);
            assert.equal(err.message.includes("not-valid-hex-key"), false);
            return true;
          }
        );
        assert.equal(
          storeMap.get("betterlife_journal_sqlcipher_key_v1"),
          "not-valid-hex-key",
          "Invalid stored key must not be overwritten"
        );
      } finally {
        mismatchMock.mock.restore();
      }
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("2. Missing PRAGMA cipher_version throws SQLCIPHER_UNAVAILABLE, closes DB, and never falls back to unencrypted SQLite", async () => {
    for (const badCipher of [null, "", "   "] as const) {
      const storeMap = new Map<string, string>([
        ["betterlife_journal_sqlcipher_key_v1", "ab".repeat(32)],
      ]);
      const sqliteEnv = createMockSqliteEnv({ cipherVersion: badCipher });
      const loader = Module as unknown as {
        _load: (name: string, ...args: unknown[]) => unknown;
      };
      const originalLoad = loader._load;
      const moduleMock = mock.method(
        loader,
        "_load",
        function (this: unknown, name: string, ...args: unknown[]) {
          if (name === "react-native") return { Platform: { OS: "android" } };
          if (name === "expo-secure-store") {
            return {
              getItemAsync: async (k: string) => storeMap.get(k) ?? null,
              setItemAsync: async (k: string, v: string) => {
                storeMap.set(k, v);
              },
            };
          }
          if (name === "expo-crypto") {
            return { getRandomBytesAsync: async () => makeFixedBytes() };
          }
          if (name === "expo-sqlite") return sqliteEnv.sqliteModule;
          return originalLoad.apply(this, [name, ...args]);
        }
      );

      try {
        clearSqliteModulesFromCache();
        const mod = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");
        await assert.rejects(
          () => mod.getOrOpenEncryptedJournalDb(),
          (err: unknown) => {
            assert.ok(err instanceof mod.EncryptedDbError);
            assert.equal(err.code, "SQLCIPHER_UNAVAILABLE");
            assert.equal(err.retryable, false);
            return true;
          }
        );

        assert.equal(sqliteEnv.getCounts().closeCalls, 1, "Must close DB when SQLCipher is missing");
        assert.equal(
          sqliteEnv.calls.some((c) => c.sql?.includes("PRAGMA key")),
          false,
          "Must not continue applying pragmas when SQLCipher is unavailable"
        );
        assert.equal(
          sqliteEnv.calls.some((c) => c.sql?.includes("sqlite_master")),
          false
        );
      } finally {
        moduleMock.mock.restore();
      }
    }

    // Also verify throwing PRAGMA cipher_version throws SQLCIPHER_UNAVAILABLE cleanly
    const throwingEnv = createMockSqliteEnv({
      cipherThrows: new Error("no such pragma: cipher_version"),
    });
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const throwMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "ios" } };
        if (name === "expo-secure-store") {
          return {
            getItemAsync: async () => "ab".repeat(32),
            setItemAsync: async () => {},
          };
        }
        if (name === "expo-crypto") {
          return { getRandomBytesAsync: async () => makeFixedBytes() };
        }
        if (name === "expo-sqlite") return throwingEnv.sqliteModule;
        return originalLoad.apply(this, [name, ...args]);
      }
    );
    try {
      clearSqliteModulesFromCache();
      const mod = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");
      await assert.rejects(
        () => mod.getOrOpenEncryptedJournalDb(),
        (err: unknown) => {
          assert.ok(err instanceof mod.EncryptedDbError);
          assert.equal(err.code, "SQLCIPHER_UNAVAILABLE");
          assert.equal(err.retryable, false);
          return true;
        }
      );
      assert.equal(throwingEnv.getCounts().closeCalls, 1);
    } finally {
      throwMock.mock.restore();
    }
  });

  it("3. Applies PRAGMA key before sqlite_master and connection pragmas; decryption failure throws DB_DECRYPT_FAILED non-destructively and retry succeeds", async () => {
    const fixedHex = "cd".repeat(32);
    const storeMap = new Map<string, string>([
      ["betterlife_journal_sqlcipher_key_v1", fixedHex],
    ]);
    let failDecrypt = true;

    const sqliteEnv = createMockSqliteEnv({
      cipherVersion: "4.6.1",
    });
    const origGetFirst = sqliteEnv.db.getFirstAsync.bind(sqliteEnv.db);
    sqliteEnv.db.getFirstAsync = async <T>(source: string): Promise<T | null> => {
      if (source.includes("sqlite_master") && failDecrypt) {
        sqliteEnv.calls.push({ method: "getFirstAsync", sql: source });
        throw new Error("file is not a database");
      }
      return origGetFirst<T>(source);
    };

    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "ios" } };
        if (name === "expo-secure-store") {
          return {
            getItemAsync: async (k: string) => storeMap.get(k) ?? null,
            setItemAsync: async (k: string, v: string) => {
              storeMap.set(k, v);
            },
          };
        }
        if (name === "expo-crypto") {
          return { getRandomBytesAsync: async () => makeFixedBytes() };
        }
        if (name === "expo-sqlite") return sqliteEnv.sqliteModule;
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearSqliteModulesFromCache();
      const mod = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");

      await assert.rejects(
        () => mod.getOrOpenEncryptedJournalDb(),
        (err: unknown) => {
          assert.ok(err instanceof mod.EncryptedDbError);
          assert.equal(err.code, "DB_DECRYPT_FAILED");
          assert.equal(err.retryable, true);
          assert.equal(err.message.includes(fixedHex), false);
          return true;
        }
      );

      assert.equal(sqliteEnv.getCounts().closeCalls, 1, "Failed decrypt must close handle");
      assert.equal(sqliteEnv.getCounts().deleteDatabaseCalls, 0, "Must never delete DB file");
      assert.equal(storeMap.get("betterlife_journal_sqlcipher_key_v1"), fixedHex);

      // Retry after transient error clears -> succeeds and enforces pragma ordering
      failDecrypt = false;
      const beforeRetryIndex = sqliteEnv.calls.length;
      const client = await mod.getOrOpenEncryptedJournalDb();
      assert.equal(client.cipherVersion, "4.6.1");

      const retrySqlSequence = sqliteEnv.calls
        .slice(beforeRetryIndex)
        .map((c) => `${c.method}:${c.sql}`);
      assert.deepEqual(retrySqlSequence, [
        "getFirstAsync:PRAGMA cipher_version;",
        `execAsync:PRAGMA key = "x'${fixedHex}'";`,
        "getFirstAsync:SELECT count(*) AS cnt FROM sqlite_master;",
        "execAsync:PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;",
      ]);

      await mod.closeEncryptedJournalDb();
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("4. SecureStore read error throws retryable KEY_STORAGE_UNAVAILABLE without overwriting key; existing non-empty DB with null key throws KEY_MISSING_FOR_EXISTING_DB", async () => {
    const storeMap = new Map<string, string>();
    let throwSecureRead = true;
    let setCalls = 0;
    let cryptoCalls = 0;
    let existingDbSize = 0;
    let existingDbExists = false;

    const sqliteEnv = createMockSqliteEnv();
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "android" } };
        if (name === "expo-secure-store") {
          return {
            getItemAsync: async (k: string) => {
              if (throwSecureRead) {
                throw new Error("Keystore temporarily locked");
              }
              return storeMap.get(k) ?? null;
            },
            setItemAsync: async (k: string, v: string) => {
              setCalls += 1;
              storeMap.set(k, v);
            },
          };
        }
        if (name === "expo-crypto") {
          return {
            getRandomBytesAsync: async () => {
              cryptoCalls += 1;
              return makeFixedBytes(0x33);
            },
          };
        }
        if (name === "expo-sqlite") return sqliteEnv.sqliteModule;
        if (name === "expo-file-system") {
          return {
            File: class {
              exists = existingDbExists;
              size = existingDbSize;
            },
          };
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearSqliteModulesFromCache();
      const mod = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");

      // A. SecureStore read failure -> retryable KEY_STORAGE_UNAVAILABLE, no key generated or DB opened
      await assert.rejects(
        () => mod.getOrOpenEncryptedJournalDb(),
        (err: unknown) => {
          assert.ok(err instanceof mod.EncryptedDbError);
          assert.equal(err.code, "KEY_STORAGE_UNAVAILABLE");
          assert.equal(err.retryable, true);
          return true;
        }
      );
      assert.equal(cryptoCalls, 0);
      assert.equal(setCalls, 0);
      assert.equal(sqliteEnv.getCounts().openCalls, 0);

      // B. Key missing (null) while non-empty DB already exists on disk -> KEY_MISSING_FOR_EXISTING_DB
      throwSecureRead = false;
      existingDbExists = true;
      existingDbSize = 16384;

      await assert.rejects(
        () => mod.getOrOpenEncryptedJournalDb(),
        (err: unknown) => {
          assert.ok(err instanceof mod.EncryptedDbError);
          assert.equal(err.code, "KEY_MISSING_FOR_EXISTING_DB");
          assert.equal(err.retryable, false);
          return true;
        }
      );
      assert.equal(cryptoCalls, 0);
      assert.equal(setCalls, 0);
      assert.equal(sqliteEnv.getCounts().openCalls, 0);
      assert.equal(sqliteEnv.getCounts().deleteDatabaseCalls, 0);

      // C. Zero-byte leftover file (size === 0) allows fresh key generation cleanly
      existingDbSize = 0;
      const client = await mod.getOrOpenEncryptedJournalDb();
      assert.ok(client.cipherVersion);
      assert.equal(cryptoCalls, 1);
      assert.equal(setCalls, 1);

      await mod.closeEncryptedJournalDb();
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("5. Serialized mutex executes concurrent runInTransaction and runSerialized sequentially without withExclusiveTransactionAsync", async () => {
    const storeMap = new Map<string, string>([
      ["betterlife_journal_sqlcipher_key_v1", "ef".repeat(32)],
    ]);
    const sqliteEnv = createMockSqliteEnv({ cipherVersion: "4.6.1" });
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "android" } };
        if (name === "expo-secure-store") {
          return {
            getItemAsync: async (k: string) => storeMap.get(k) ?? null,
            setItemAsync: async (k: string, v: string) => {
              storeMap.set(k, v);
            },
          };
        }
        if (name === "expo-crypto") {
          return { getRandomBytesAsync: async () => makeFixedBytes() };
        }
        if (name === "expo-sqlite") return sqliteEnv.sqliteModule;
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearSqliteModulesFromCache();
      const mod = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");

      // Concurrent open calls share one single database connection
      const [c1, c2, c3] = await Promise.all([
        mod.getOrOpenEncryptedJournalDb(),
        mod.getOrOpenEncryptedJournalDb(),
        mod.getOrOpenEncryptedJournalDb(),
      ]);
      assert.equal(c1, c2);
      assert.equal(c2, c3);
      assert.equal(sqliteEnv.getCounts().openCalls, 1);

      const events: string[] = [];
      let activeWorkers = 0;
      let maxConcurrentWorkers = 0;

      const p1 = c1.runInTransaction(async (db) => {
        activeWorkers += 1;
        maxConcurrentWorkers = Math.max(maxConcurrentWorkers, activeWorkers);
        events.push("start:tx1");
        await db.runAsync("INSERT INTO t VALUES (?)", 1);
        await new Promise((r) => setTimeout(r, 15));
        events.push("end:tx1");
        activeWorkers -= 1;
        return "tx1-ok";
      });

      const p2 = c1.runSerialized(async (db) => {
        activeWorkers += 1;
        maxConcurrentWorkers = Math.max(maxConcurrentWorkers, activeWorkers);
        events.push("start:ser2");
        await db.getAllAsync("SELECT * FROM t");
        await new Promise((r) => setTimeout(r, 10));
        events.push("end:ser2");
        activeWorkers -= 1;
        return "ser2-ok";
      });

      const p3 = c1.runInTransaction(async () => {
        activeWorkers += 1;
        maxConcurrentWorkers = Math.max(maxConcurrentWorkers, activeWorkers);
        events.push("start:tx3-fail");
        await new Promise((r) => setTimeout(r, 5));
        activeWorkers -= 1;
        throw new Error("boom-tx3");
      });

      const p4 = c1.runSerialized(async (db) => {
        activeWorkers += 1;
        maxConcurrentWorkers = Math.max(maxConcurrentWorkers, activeWorkers);
        events.push("start:ser4");
        await db.getFirstAsync("SELECT 1");
        events.push("end:ser4");
        activeWorkers -= 1;
        return "ser4-ok";
      });

      const settled = await Promise.allSettled([p1, p2, p3, p4]);
      assert.deepEqual(settled[0], { status: "fulfilled", value: "tx1-ok" });
      assert.deepEqual(settled[1], { status: "fulfilled", value: "ser2-ok" });
      assert.equal(settled[2].status, "rejected");
      assert.deepEqual(settled[3], { status: "fulfilled", value: "ser4-ok" });

      assert.equal(maxConcurrentWorkers, 1, "Mutex must strictly serialize operations");
      assert.deepEqual(events, [
        "start:tx1",
        "end:tx1",
        "start:ser2",
        "end:ser2",
        "start:tx3-fail",
        "start:ser4",
        "end:ser4",
      ]);
      assert.equal(sqliteEnv.getCounts().exclusiveTxnCalls, 0);

      // Verify test override & reset helpers
      const fakeOverride: import("../sqlite/journalDbTypes").EncryptedJournalDbClient = {
        cipherVersion: "override",
        runSerialized: async (fn) => fn(sqliteEnv.db),
        runInTransaction: async (fn) => fn(sqliteEnv.db),
        close: async () => {},
      };
      mod.setEncryptedJournalDbOverrideForTests(fakeOverride);
      assert.equal(await mod.getOrOpenEncryptedJournalDb(), fakeOverride);

      await mod.resetEncryptedJournalDbForTests();
      assert.equal(sqliteEnv.getCounts().closeCalls, 1);
      assert.notEqual(await mod.getOrOpenEncryptedJournalDb(), fakeOverride);
      await mod.closeEncryptedJournalDb();
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("6. Web separation: Platform.OS === 'web' and journalDb.web.ts never require native modules", async () => {
    const forbiddenLoads: string[] = [];
    const loader = Module as unknown as {
      _load: (name: string, ...args: unknown[]) => unknown;
    };
    const originalLoad = loader._load;
    const moduleMock = mock.method(
      loader,
      "_load",
      function (this: unknown, name: string, ...args: unknown[]) {
        if (name === "react-native") return { Platform: { OS: "web" } };
        if (
          name === "expo-sqlite" ||
          name === "expo-secure-store" ||
          name === "expo-crypto" ||
          name === "expo-file-system"
        ) {
          forbiddenLoads.push(name);
          throw new Error(`Forbidden native module load on web: ${name}`);
        }
        return originalLoad.apply(this, [name, ...args]);
      }
    );

    try {
      clearSqliteModulesFromCache();
      const journalDb = require("../sqlite/journalDb") as typeof import("../sqlite/journalDb");
      assert.equal(journalDb.isNativeEncryptedJournalSupported(), false);
      await assert.rejects(
        () => journalDb.getOrOpenEncryptedJournalDb(),
        (err: unknown) => {
          assert.ok(err instanceof journalDb.EncryptedDbError);
          assert.equal(err.code, "PLATFORM_UNSUPPORTED");
          assert.equal(err.retryable, false);
          return true;
        }
      );
      await journalDb.closeEncryptedJournalDb();
      assert.deepEqual(forbiddenLoads, []);

      clearSqliteModulesFromCache();
      const webDb = require("../sqlite/journalDb.web") as typeof import("../sqlite/journalDb.web");
      assert.equal(webDb.isNativeEncryptedJournalSupported(), false);
      await assert.rejects(
        () => webDb.getOrOpenEncryptedJournalDb(),
        (err: unknown) => {
          assert.ok(err instanceof webDb.EncryptedDbError);
          assert.equal(err.code, "PLATFORM_UNSUPPORTED");
          return true;
        }
      );
      await webDb.closeEncryptedJournalDb();
      await webDb.resetEncryptedJournalDbForTests();
      assert.deepEqual(forbiddenLoads, []);

      // Static source check: journalDb.web.ts must never import SQLite, SecureStore, Crypto, or FileSystem
      const sqliteDir = path.resolve(__dirname, "../sqlite");
      const webSource = fs.readFileSync(path.join(sqliteDir, "journalDb.web.ts"), "utf8");
      assert.doesNotMatch(webSource, /expo-sqlite/);
      assert.doesNotMatch(webSource, /expo-secure-store/);
      assert.doesNotMatch(webSource, /expo-crypto/);
      assert.doesNotMatch(webSource, /expo-file-system/);
      assert.doesNotMatch(webSource, /react-native/);

      const nativeSource = fs.readFileSync(
        path.join(sqliteDir, "journalDb.native.ts"),
        "utf8"
      );
      assert.doesNotMatch(nativeSource, /\.withExclusiveTransactionAsync\s*\(/);
    } finally {
      moduleMock.mock.restore();
    }
  });

  it("7. Static verification of app.json (useSQLCipher: true, allowBackup: false), package.json, and package-lock.json", () => {
    const mobileRoot = path.resolve(__dirname, "../..");

    const appJson = JSON.parse(
      fs.readFileSync(path.join(mobileRoot, "app.json"), "utf8")
    );
    assert.equal(appJson.expo?.android?.allowBackup, false);

    const plugins: unknown[] = appJson.expo?.plugins ?? [];
    assert.ok(
      plugins.includes("expo-secure-store"),
      "app.json must keep expo-secure-store plugin"
    );
    const sqlitePlugin = plugins.find(
      (entry) => Array.isArray(entry) && entry[0] === "expo-sqlite"
    ) as [string, { useSQLCipher?: boolean }] | undefined;
    assert.ok(sqlitePlugin, "app.json must configure expo-sqlite plugin tuple");
    assert.equal(sqlitePlugin[1]?.useSQLCipher, true);

    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(mobileRoot, "package.json"), "utf8")
    );
    assert.match(String(pkgJson.dependencies?.["expo-sqlite"] ?? ""), /^~?58\./);

    const lockJson = JSON.parse(
      fs.readFileSync(path.join(mobileRoot, "package-lock.json"), "utf8")
    );
    assert.equal(lockJson.lockfileVersion, 3);
    assert.ok(lockJson.packages?.[""]?.dependencies?.["expo-sqlite"]);
    assert.match(
      String(lockJson.packages?.["node_modules/expo-sqlite"]?.version ?? ""),
      /^58\./
    );
  });
});
