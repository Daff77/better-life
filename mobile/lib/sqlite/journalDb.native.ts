import {
  EncryptedDbError,
  type EncryptedJournalDbClient,
  type JournalSqliteConnection,
} from "./journalDbTypes";

export * from "./journalDbTypes";

const JOURNAL_DB_FILENAME = "betterlife_journal_v2.db";
const SQLCIPHER_KEY_STORAGE_KEY = "betterlife_journal_sqlcipher_key_v1";
const HEX_64_KEY_REGEX = /^[0-9a-f]{64}$/i;
const CONNECTION_PRAGMAS_SQL =
  "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;";

interface SecureStoreModule {
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY?: number;
  getItemAsync(
    key: string,
    options?: Record<string, unknown>
  ): Promise<string | null>;
  setItemAsync(
    key: string,
    value: string,
    options?: Record<string, unknown>
  ): Promise<void>;
}

interface CryptoModule {
  getRandomBytesAsync(byteCount: number): Promise<Uint8Array>;
}

interface SqliteModule {
  defaultDatabaseDirectory?: string | null;
  openDatabaseAsync(databaseName: string): Promise<JournalSqliteConnection>;
}

interface FileSystemFileLike {
  exists?: boolean;
  size?: number;
  info?: () =>
    | { exists?: boolean; size?: number }
    | Promise<{ exists?: boolean; size?: number }>;
}

interface FileSystemModule {
  File?: new (...uris: unknown[]) => FileSystemFileLike;
  Paths?: { document?: unknown };
  documentDirectory?: string | null;
  getInfoAsync?: (
    uri: string
  ) => Promise<{ exists?: boolean; size?: number }>;
}

let cachedClient: EncryptedJournalDbClient | null = null;
let openingPromise: Promise<EncryptedJournalDbClient> | null = null;
let closingPromise: Promise<void> | null = null;
let testOverrideClient: EncryptedJournalDbClient | null = null;
let lifecycleEpoch = 0;

function getPlatformOs(): string | null {
  try {
    const rn = require("react-native") as { Platform?: { OS?: string } };
    return typeof rn?.Platform?.OS === "string" ? rn.Platform.OS : null;
  } catch {
    return null;
  }
}

export function isNativeEncryptedJournalSupported(): boolean {
  const os = getPlatformOs();
  return os === "ios" || os === "android";
}

function loadNativeModule<T>(
  load: () => T,
  errorCode: "KEY_STORAGE_UNAVAILABLE" | "DB_OPEN_FAILED",
  message: string
): T {
  try {
    return load();
  } catch (err) {
    throw new EncryptedDbError(errorCode, message, {
      retryable: false,
      cause: err,
    });
  }
}

function toFileUriDirectory(rawDir: string): string {
  const trimmed = rawDir.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("file://")) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return `file://${trimmed}`;
  }
  return trimmed;
}

async function doesNonEmptyDatabaseFileExist(
  sqlite: SqliteModule
): Promise<boolean> {
  let fsMod: FileSystemModule;
  try {
    fsMod = require("expo-file-system") as FileSystemModule;
  } catch {
    return false;
  }

  try {
    const rawDir =
      typeof sqlite.defaultDatabaseDirectory === "string" &&
      sqlite.defaultDatabaseDirectory.trim().length > 0
        ? sqlite.defaultDatabaseDirectory
        : null;

    if (typeof fsMod.File === "function") {
      let file: FileSystemFileLike | null = null;
      if (rawDir) {
        file = new fsMod.File(toFileUriDirectory(rawDir), JOURNAL_DB_FILENAME);
      } else if (fsMod.Paths?.document) {
        file = new fsMod.File(
          fsMod.Paths.document,
          "SQLite",
          JOURNAL_DB_FILENAME
        );
      }
      if (!file) {
        return false;
      }
      if (typeof file.exists === "boolean") {
        if (!file.exists) {
          return false;
        }
        if (typeof file.size === "number") {
          return file.size > 0;
        }
      }
      if (typeof file.info === "function") {
        const info = await Promise.resolve(file.info());
        return (
          Boolean(info?.exists) &&
          typeof info?.size === "number" &&
          info.size > 0
        );
      }
      return false;
    }

    if (typeof fsMod.getInfoAsync === "function") {
      const baseDir = rawDir
        ? toFileUriDirectory(rawDir)
        : typeof fsMod.documentDirectory === "string" &&
            fsMod.documentDirectory.trim().length > 0
          ? `${toFileUriDirectory(fsMod.documentDirectory)}/SQLite`
          : null;
      if (!baseDir) {
        return false;
      }
      const info = await fsMod.getInfoAsync(`${baseDir}/${JOURNAL_DB_FILENAME}`);
      return (
        Boolean(info?.exists) &&
        typeof info?.size === "number" &&
        info.size > 0
      );
    }

    return false;
  } catch {
    return false;
  }
}

function bytesToLowerHex(bytes: Uint8Array): string {
  if (!bytes || bytes.length !== 32) {
    throw new EncryptedDbError(
      "KEY_VERIFICATION_FAILED",
      "Generated database key bytes did not match 256-bit length.",
      { retryable: false }
    );
  }
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    const byte = Number(bytes[i]);
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new EncryptedDbError(
        "KEY_VERIFICATION_FAILED",
        "Generated database key contained invalid byte values.",
        { retryable: false }
      );
    }
    hex += byte.toString(16).padStart(2, "0");
  }
  if (!HEX_64_KEY_REGEX.test(hex)) {
    throw new EncryptedDbError(
      "KEY_VERIFICATION_FAILED",
      "Generated database key failed hex validation.",
      { retryable: false }
    );
  }
  return hex.toLowerCase();
}

async function loadOrCreateNormalizedHexKey(
  SecureStore: SecureStoreModule,
  Crypto: CryptoModule,
  SQLite: SqliteModule
): Promise<string> {
  let existingKey: string | null | undefined;
  try {
    existingKey = await SecureStore.getItemAsync(SQLCIPHER_KEY_STORAGE_KEY);
  } catch (err) {
    throw new EncryptedDbError(
      "KEY_STORAGE_UNAVAILABLE",
      "Unable to read the database encryption key from secure storage.",
      { retryable: true, cause: err }
    );
  }

  if (existingKey !== null && existingKey !== undefined) {
    if (typeof existingKey !== "string" || !HEX_64_KEY_REGEX.test(existingKey)) {
      throw new EncryptedDbError(
        "KEY_VERIFICATION_FAILED",
        "Stored database encryption key failed format validation.",
        { retryable: false }
      );
    }
    return existingKey.toLowerCase();
  }

  if (await doesNonEmptyDatabaseFileExist(SQLite)) {
    throw new EncryptedDbError(
      "KEY_MISSING_FOR_EXISTING_DB",
      "Existing journal database found on disk without an encryption key.",
      { retryable: false }
    );
  }

  let randomBytes: Uint8Array;
  try {
    randomBytes = await Crypto.getRandomBytesAsync(32);
  } catch (err) {
    throw new EncryptedDbError(
      "KEY_STORAGE_UNAVAILABLE",
      "Unable to generate cryptographic random bytes for the database key.",
      { retryable: true, cause: err }
    );
  }

  const normalizedHex = bytesToLowerHex(randomBytes);
  const accessibleConstant = SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY;
  const setOptions =
    getPlatformOs() === "ios" &&
    accessibleConstant !== undefined &&
    accessibleConstant !== null
      ? { keychainAccessible: accessibleConstant }
      : undefined;

  try {
    if (setOptions) {
      await SecureStore.setItemAsync(
        SQLCIPHER_KEY_STORAGE_KEY,
        normalizedHex,
        setOptions
      );
    } else {
      await SecureStore.setItemAsync(SQLCIPHER_KEY_STORAGE_KEY, normalizedHex);
    }
  } catch (err) {
    throw new EncryptedDbError(
      "KEY_STORAGE_UNAVAILABLE",
      "Unable to store the database encryption key in secure storage.",
      { retryable: true, cause: err }
    );
  }

  let readBack: string | null | undefined;
  try {
    readBack = await SecureStore.getItemAsync(SQLCIPHER_KEY_STORAGE_KEY);
  } catch (err) {
    throw new EncryptedDbError(
      "KEY_STORAGE_UNAVAILABLE",
      "Unable to verify the database encryption key in secure storage.",
      { retryable: true, cause: err }
    );
  }

  if (readBack !== normalizedHex) {
    throw new EncryptedDbError(
      "KEY_VERIFICATION_FAILED",
      "Database encryption key read-back verification did not match.",
      { retryable: false }
    );
  }

  return normalizedHex;
}

function createSerializedClient(
  db: JournalSqliteConnection,
  cipherVersion: string
): EncryptedJournalDbClient {
  let mutexTail: Promise<void> = Promise.resolve();
  let closeRequested = false;
  let closed = false;
  let clientClosePromise: Promise<void> | null = null;

  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    if (closeRequested || closed) {
      return Promise.reject(
        new EncryptedDbError(
          "DB_OPEN_FAILED",
          "Encrypted journal database connection is closing or closed.",
          { retryable: true }
        )
      );
    }
    const run = mutexTail.then(async () => {
      if (closed) {
        throw new EncryptedDbError(
          "DB_OPEN_FAILED",
          "Encrypted journal database connection is already closed.",
          { retryable: true }
        );
      }
      return await fn();
    });
    mutexTail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  const client: EncryptedJournalDbClient = {
    cipherVersion,
    runSerialized<T>(fn: (conn: JournalSqliteConnection) => Promise<T>): Promise<T> {
      return enqueue(() => fn(db));
    },
    runInTransaction<T>(
      fn: (conn: JournalSqliteConnection) => Promise<T>
    ): Promise<T> {
      return enqueue(async () => {
        let result!: T;
        // Must use withTransactionAsync on the keyed connection; withExclusiveTransactionAsync
        // opens an unkeyed connection in expo-sqlite and breaks SQLCipher.
        await db.withTransactionAsync(async () => {
          result = await fn(db);
        });
        return result;
      });
    },
    close(): Promise<void> {
      if (clientClosePromise) {
        return clientClosePromise;
      }
      closeRequested = true;
      clientClosePromise = (async () => {
        try {
          await mutexTail;
        } finally {
          closed = true;
          if (cachedClient === client) {
            cachedClient = null;
          }
          await db.closeAsync();
        }
      })();
      return clientClosePromise;
    },
  };

  return client;
}

async function openEncryptedJournalDbInternal(
  epoch: number
): Promise<EncryptedJournalDbClient> {
  const SecureStore = loadNativeModule<SecureStoreModule>(
    () => require("expo-secure-store"),
    "KEY_STORAGE_UNAVAILABLE",
    "expo-secure-store is unavailable on this device."
  );
  const Crypto = loadNativeModule<CryptoModule>(
    () => require("expo-crypto"),
    "KEY_STORAGE_UNAVAILABLE",
    "expo-crypto is unavailable on this device."
  );
  const SQLite = loadNativeModule<SqliteModule>(
    () => require("expo-sqlite"),
    "DB_OPEN_FAILED",
    "expo-sqlite is unavailable on this device."
  );

  const normalizedHex = await loadOrCreateNormalizedHexKey(
    SecureStore,
    Crypto,
    SQLite
  );

  if (!HEX_64_KEY_REGEX.test(normalizedHex)) {
    throw new EncryptedDbError(
      "KEY_VERIFICATION_FAILED",
      "Database encryption key failed final hex validation.",
      { retryable: false }
    );
  }

  let db: JournalSqliteConnection;
  try {
    db = await SQLite.openDatabaseAsync(JOURNAL_DB_FILENAME);
  } catch (err) {
    throw new EncryptedDbError(
      "DB_OPEN_FAILED",
      "Unable to open the encrypted journal database.",
      { retryable: true, cause: err }
    );
  }

  if (lifecycleEpoch !== epoch) {
    await db.closeAsync().catch(() => undefined);
    throw new EncryptedDbError(
      "DB_OPEN_FAILED",
      "Journal database open was interrupted by close.",
      { retryable: true }
    );
  }

  let cipherRow: { cipher_version?: string } | null = null;
  try {
    cipherRow = await db.getFirstAsync<{ cipher_version?: string }>(
      "PRAGMA cipher_version;"
    );
  } catch (err) {
    await db.closeAsync().catch(() => undefined);
    throw new EncryptedDbError(
      "SQLCIPHER_UNAVAILABLE",
      "SQLCipher encryption is not active in this native build.",
      { retryable: false, cause: err }
    );
  }

  const cipherVersion =
    typeof cipherRow?.cipher_version === "string"
      ? cipherRow.cipher_version.trim()
      : "";
  if (!cipherVersion) {
    await db.closeAsync().catch(() => undefined);
    throw new EncryptedDbError(
      "SQLCIPHER_UNAVAILABLE",
      "SQLCipher encryption is not active in this native build.",
      { retryable: false }
    );
  }

  try {
    await db.execAsync(`PRAGMA key = "x'${normalizedHex}'";`);
  } catch (err) {
    await db.closeAsync().catch(() => undefined);
    throw new EncryptedDbError(
      "DB_DECRYPT_FAILED",
      "Failed to apply the SQLCipher key to the journal database.",
      { retryable: true, cause: err }
    );
  }

  try {
    await db.getFirstAsync<{ cnt?: number }>(
      "SELECT count(*) AS cnt FROM sqlite_master;"
    );
  } catch (err) {
    await db.closeAsync().catch(() => undefined);
    throw new EncryptedDbError(
      "DB_DECRYPT_FAILED",
      "Failed to decrypt the journal database with the stored key.",
      { retryable: true, cause: err }
    );
  }

  try {
    await db.execAsync(CONNECTION_PRAGMAS_SQL);
  } catch (err) {
    await db.closeAsync().catch(() => undefined);
    throw new EncryptedDbError(
      "DB_OPEN_FAILED",
      "Failed to configure SQLite connection pragmas.",
      { retryable: true, cause: err }
    );
  }

  if (lifecycleEpoch !== epoch) {
    await db.closeAsync().catch(() => undefined);
    throw new EncryptedDbError(
      "DB_OPEN_FAILED",
      "Journal database open was interrupted by close.",
      { retryable: true }
    );
  }

  return createSerializedClient(db, cipherVersion);
}

export async function getOrOpenEncryptedJournalDb(): Promise<EncryptedJournalDbClient> {
  if (testOverrideClient !== null) {
    return testOverrideClient;
  }

  if (!isNativeEncryptedJournalSupported()) {
    throw new EncryptedDbError(
      "PLATFORM_UNSUPPORTED",
      "Encrypted native SQLite storage is only supported on iOS and Android.",
      { retryable: false }
    );
  }

  if (cachedClient !== null) {
    return cachedClient;
  }

  if (openingPromise !== null) {
    return openingPromise;
  }

  const epoch = lifecycleEpoch;
  const pending = (async () => {
    if (closingPromise !== null) {
      await closingPromise.catch(() => undefined);
    }
    const client = await openEncryptedJournalDbInternal(epoch);
    if (lifecycleEpoch !== epoch) {
      await client.close().catch(() => undefined);
      throw new EncryptedDbError(
        "DB_OPEN_FAILED",
        "Journal database open was interrupted by close.",
        { retryable: true }
      );
    }
    cachedClient = client;
    return client;
  })();

  openingPromise = pending;
  try {
    return await pending;
  } finally {
    if (openingPromise === pending) {
      openingPromise = null;
    }
  }
}

export async function closeEncryptedJournalDb(): Promise<void> {
  lifecycleEpoch += 1;
  const previousClose = closingPromise;
  const inFlightOpen = openingPromise;
  const active = cachedClient;
  openingPromise = null;
  cachedClient = null;

  const work = (async () => {
    if (previousClose) {
      await previousClose.catch(() => undefined);
    }
    if (inFlightOpen) {
      try {
        const opened = await inFlightOpen;
        if (opened !== active) {
          await opened.close();
        }
      } catch {
        // Ignore open failure when closing.
      }
    }
    if (active) {
      await active.close();
    }
  })();

  closingPromise = work;
  try {
    await work;
  } finally {
    if (closingPromise === work) {
      closingPromise = null;
    }
  }
}

export function setEncryptedJournalDbOverrideForTests(
  client: EncryptedJournalDbClient | null
): void {
  testOverrideClient = client;
}

export async function resetEncryptedJournalDbForTests(): Promise<void> {
  testOverrideClient = null;
  await closeEncryptedJournalDb();
}
