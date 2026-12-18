export type EncryptedDbErrorCode =
  | "PLATFORM_UNSUPPORTED"
  | "SQLCIPHER_UNAVAILABLE"
  | "KEY_STORAGE_UNAVAILABLE"
  | "KEY_VERIFICATION_FAILED"
  | "KEY_MISSING_FOR_EXISTING_DB"
  | "DB_DECRYPT_FAILED"
  | "DB_OPEN_FAILED";

export class EncryptedDbError extends Error {
  readonly code: EncryptedDbErrorCode;
  readonly retryable: boolean;
  readonly cause?: unknown;
  constructor(
    code: EncryptedDbErrorCode,
    message: string,
    options?: { retryable?: boolean; cause?: unknown }
  ) {
    super(message);
    this.name = "EncryptedDbError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.cause = options?.cause;
  }
}

export interface SqliteRunResult {
  lastInsertRowId: number;
  changes: number;
}

export interface JournalSqliteConnection {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: unknown[]): Promise<SqliteRunResult>;
  getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  closeAsync(): Promise<void>;
}

export interface EncryptedJournalDbClient {
  readonly cipherVersion: string;
  runSerialized<T>(fn: (db: JournalSqliteConnection) => Promise<T>): Promise<T>;
  runInTransaction<T>(fn: (db: JournalSqliteConnection) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
