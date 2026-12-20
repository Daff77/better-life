import { formatLocalDateKey, isValidDateKey, shiftCalendarDateKey } from "@better-life/shared";
import { accountRevision, accountStorageKey, accountStorageKeyFor } from "./accountScope";
import {
  deleteStorageItem,
  journalStorage,
  readStorageItemStrict,
} from "./journalStorage";
import {
  DailyJournal,
  JournalCategory,
  JournalEntry,
  JournalEntrySchema,
} from "./schemas";
import {
  getOrOpenEncryptedJournalDb,
  isNativeEncryptedJournalSupported,
} from "./sqlite/journalDb";
import type {
  EncryptedJournalDbClient,
  JournalSqliteConnection,
} from "./sqlite/journalDbTypes";

export const DEFAULT_JOURNAL_HYDRATION_DAYS = 30;
export const DEFAULT_ADAPTIVE_RECENT_DAYS = 14;

const JOURNALS_BASE_KEY = "betterlife_journals_v1";
const JOURNAL_SCHEMA_VERSION = 1;
const DEFAULT_TARGET_CALORIES = 1950;
const SQLITE_IN_CHUNK_SIZE = 400;

export interface JournalHydrationWindowOptions {
  windowDays?: number;
  referenceDate?: string;
  activeDate?: string;
  pendingDateKeys?: string[];
  recentLoggedDaysLimit?: number;
}

export interface JournalHydrationResult {
  journals: Record<string, DailyJournal>;
  hydratedDates: string[];
  windowStartDate: string;
  windowEndDate: string;
  totalDaysInStore: number;
  hasOlderHistory: boolean;
}

export interface RecentLoggedEntryRecord extends JournalEntry {
  dateKey: string;
}

export interface JournalMigrationStatus {
  accountScope: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  daysImported: number;
  entriesImported: number;
  lastError?: string | null;
}

export interface JournalStorageErrorInfo {
  hasError: boolean;
  retryable: boolean;
  code: string;
  message: string;
}

interface MigrationRow {
  account_scope: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  source_key: string;
  days_imported: number;
  entries_imported: number;
  started_at: string;
  completed_at: string | null;
  last_error: string | null;
}

interface JournalDayRow {
  date_key: string;
  target_calories: number;
}

interface JournalEntryRow {
  date_key: string;
  id: string;
  meal_id: string | null;
  title: string;
  category: string;
  calories: number;
  base_calories: number | null;
  base_protein_grams: number | null;
  base_carbs_grams: number | null;
  base_fat_grams: number | null;
  base_fiber_grams: number | null;
  quantity: number;
  protein_grams: number;
  carbs_grams: number;
  fat_grams: number;
  fiber_grams: number;
  estimated_cost_idr: number | null;
  logged_at: string;
  updated_at: string | null;
}

class RepositoryError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly cause?: unknown;

  constructor(
    code: string,
    message: string,
    options?: { retryable?: boolean; cause?: unknown }
  ) {
    super(message);
    this.name = "JournalRepositoryError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.cause = options?.cause;
  }
}

class AbortMigrationError extends Error {
  constructor() {
    super("Migration aborted due to account scope revision change");
    this.name = "AbortMigrationError";
  }
}

const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS journal_migrations (
  account_scope TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  source_key TEXT NOT NULL,
  days_imported INTEGER NOT NULL DEFAULT 0,
  entries_imported INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS journal_days (
  account_scope TEXT NOT NULL,
  date_key TEXT NOT NULL,
  target_calories INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_scope, date_key)
);

CREATE TABLE IF NOT EXISTS journal_entries (
  account_scope TEXT NOT NULL,
  id TEXT NOT NULL,
  date_key TEXT NOT NULL,
  meal_id TEXT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  calories INTEGER NOT NULL,
  base_calories REAL,
  base_protein_grams REAL,
  base_carbs_grams REAL,
  base_fat_grams REAL,
  base_fiber_grams REAL,
  quantity REAL NOT NULL,
  protein_grams REAL NOT NULL,
  carbs_grams REAL NOT NULL,
  fat_grams REAL NOT NULL,
  fiber_grams REAL NOT NULL,
  estimated_cost_idr INTEGER,
  logged_at TEXT NOT NULL,
  updated_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_scope, date_key, id),
  FOREIGN KEY (account_scope, date_key) REFERENCES journal_days (account_scope, date_key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_journal_days_account_date
  ON journal_days (account_scope, date_key DESC);

CREATE INDEX IF NOT EXISTS idx_journal_entries_account_date
  ON journal_entries (account_scope, date_key, sort_order ASC, logged_at ASC);

CREATE INDEX IF NOT EXISTS idx_journal_entries_account_logged
  ON journal_entries (account_scope, logged_at DESC);

CREATE INDEX IF NOT EXISTS idx_journal_entries_account_id
  ON journal_entries (account_scope, id);
`;

const initializedDbInstances = new WeakSet<EncryptedJournalDbClient>();
const inFlightSchemaInit = new WeakMap<EncryptedJournalDbClient, Promise<void>>();
const inFlightMigrations = new Map<string, Promise<void>>();
const migratedAccounts = new WeakMap<EncryptedJournalDbClient, Set<string>>();
const webAccountLocks = new Map<string, Promise<void>>();

function isNativeSupported(): boolean {
  return isNativeEncryptedJournalSupported();
}

function currentAccountScope(): string {
  return accountStorageKey(JOURNALS_BASE_KEY);
}

function withWebAccountLock<T>(accountScope: string, fn: () => Promise<T>): Promise<T> {
  const prev = webAccountLocks.get(accountScope) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const cleanup = next.then(
    () => undefined,
    () => undefined
  );
  webAccountLocks.set(accountScope, cleanup);
  void cleanup.then(() => {
    if (webAccountLocks.get(accountScope) === cleanup) {
      webAccountLocks.delete(accountScope);
    }
  });
  return next;
}

function isRetryableErrorMessage(code: string, message: string): boolean {
  if (
    code === "JOURNAL_SCHEMA_TOO_NEW" ||
    code === "MIGRATION_INVALID_JSON" ||
    code === "MIGRATION_INVALID_DATA" ||
    code === "PLATFORM_UNSUPPORTED"
  ) {
    return false;
  }
  return /busy|locked|timeout|timed out|eagain|unavailable|transient|securestore|keystore/i.test(
    message
  );
}

export function normalizeJournalStorageError(err: unknown): JournalStorageErrorInfo {
  if (err === null || err === undefined) {
    return {
      hasError: false,
      retryable: false,
      code: "NONE",
      message: "",
    };
  }

  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && "message" in err && (err as { message?: unknown }).message != null
        ? String((err as { message?: unknown }).message)
        : String(err);

  if (
    typeof err === "object" &&
    "code" in err &&
    typeof (err as { code?: unknown }).code === "string"
  ) {
    const code = (err as { code: string }).code;
    const explicitRetryable =
      "retryable" in err && typeof (err as { retryable?: unknown }).retryable === "boolean"
        ? (err as { retryable: boolean }).retryable
        : undefined;
    return {
      hasError: true,
      retryable:
        explicitRetryable !== undefined
          ? explicitRetryable
          : isRetryableErrorMessage(code, message),
      code,
      message,
    };
  }

  if (err instanceof SyntaxError) {
    return {
      hasError: true,
      retryable: false,
      code: "MIGRATION_INVALID_JSON",
      message,
    };
  }

  if (/JOURNAL_SCHEMA_TOO_NEW|schema version/i.test(message)) {
    return {
      hasError: true,
      retryable: false,
      code: "JOURNAL_SCHEMA_TOO_NEW",
      message,
    };
  }

  if (/securestore|keystore|keychain|chunk/i.test(message)) {
    return {
      hasError: true,
      retryable: true,
      code: "LEGACY_STORAGE_READ_FAILED",
      message,
    };
  }

  if (/busy|locked|timeout|timed out|eagain|unavailable|transient/i.test(message)) {
    return {
      hasError: true,
      retryable: true,
      code: "SQLITE_TRANSIENT_ERROR",
      message,
    };
  }

  return {
    hasError: true,
    retryable: false,
    code: "JOURNAL_STORAGE_ERROR",
    message,
  };
}

function normalizeCategory(rawCategory: unknown): JournalCategory {
  const value = String(rawCategory ?? "").trim().toLowerCase();
  switch (value) {
    case "breakfast":
      return "Breakfast";
    case "lunch":
      return "Lunch";
    case "dinner":
      return "Dinner";
    case "snack":
    case "drink":
    default:
      return "Snack";
  }
}

function finiteNonNeg(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return num;
}

function finitePositive(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return num;
}

function normalizeLoggedAt(rawEntry: Record<string, unknown>, dateKey: string): string {
  if (typeof rawEntry.loggedAt === "string" && rawEntry.loggedAt.trim().length > 0) {
    return rawEntry.loggedAt.trim();
  }
  if (typeof rawEntry.time === "string") {
    const match = /^(\d{1,2}):(\d{2})/.exec(rawEntry.time.trim());
    if (match) {
      const hh = match[1].padStart(2, "0");
      const mm = match[2];
      return `${dateKey}T${hh}:${mm}:00.000Z`;
    }
  }
  return `${dateKey}T12:00:00.000Z`;
}

function normalizeLegacyEntry(
  rawEntry: unknown,
  dateKey: string,
  index: number
): JournalEntry | null {
  if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
    return null;
  }
  const e = rawEntry as Record<string, unknown>;
  const id =
    typeof e.id === "string" && e.id.trim().length > 0
      ? e.id.trim()
      : `legacy-${dateKey}-${index}`;
  const title = String(e.title ?? e.name ?? "").trim() || "Logged Meal";
  const category = normalizeCategory(e.category ?? e.type);
  const quantity = finitePositive(e.quantity) ?? 1;
  const calories = Math.max(0, Math.round(finiteNonNeg(e.calories) ?? 0));
  const proteinGrams = finiteNonNeg(e.proteinGrams) ?? 0;
  const carbsGrams = finiteNonNeg(e.carbsGrams) ?? 0;
  const fatGrams = finiteNonNeg(e.fatGrams) ?? 0;
  const fiberGrams = finiteNonNeg(e.fiberGrams) ?? 0;
  const baseCalories = finiteNonNeg(e.baseCalories);
  const baseProteinGrams = finiteNonNeg(e.baseProteinGrams);
  const baseCarbsGrams = finiteNonNeg(e.baseCarbsGrams);
  const baseFatGrams = finiteNonNeg(e.baseFatGrams);
  const baseFiberGrams = finiteNonNeg(e.baseFiberGrams);
  const estimatedCostRaw = finiteNonNeg(e.estimatedCostIdr);
  const estimatedCostIdr =
    estimatedCostRaw !== undefined ? Math.max(0, Math.round(estimatedCostRaw)) : undefined;
  const mealId =
    typeof e.mealId === "string" && e.mealId.trim().length > 0 ? e.mealId.trim() : undefined;
  const loggedAt = normalizeLoggedAt(e, dateKey);
  const updatedAt =
    typeof e.updatedAt === "string" && e.updatedAt.trim().length > 0
      ? e.updatedAt.trim()
      : undefined;

  const candidate = {
    id,
    ...(mealId !== undefined ? { mealId } : {}),
    title,
    category,
    calories,
    ...(baseCalories !== undefined ? { baseCalories } : {}),
    ...(baseProteinGrams !== undefined ? { baseProteinGrams } : {}),
    ...(baseCarbsGrams !== undefined ? { baseCarbsGrams } : {}),
    ...(baseFatGrams !== undefined ? { baseFatGrams } : {}),
    ...(baseFiberGrams !== undefined ? { baseFiberGrams } : {}),
    quantity,
    proteinGrams,
    carbsGrams,
    fatGrams,
    fiberGrams,
    ...(estimatedCostIdr !== undefined ? { estimatedCostIdr } : {}),
    loggedAt,
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };

  const parsed = JournalEntrySchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function parseLegacyJournalPayload(raw: string): DailyJournal[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new RepositoryError(
      "MIGRATION_INVALID_JSON",
      err instanceof Error ? err.message : "Invalid legacy journal JSON payload.",
      { retryable: false, cause: err }
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new RepositoryError(
      "MIGRATION_INVALID_JSON",
      "Legacy journal payload must be a JSON object.",
      { retryable: false }
    );
  }

  const record = parsed as Record<string, unknown>;
  const rawKeys = Object.keys(record);
  if (rawKeys.length === 0) {
    return [];
  }

  // Cleanup deletes the entire legacy blob after commit. Reject a partial import
  // so an unreadable day or duplicate entry cannot silently disappear.
  const invalidData = () => new RepositoryError(
    "MIGRATION_INVALID_DATA",
    "Legacy journal contains an unreadable or duplicate record.",
    { retryable: false }
  );
  const daysByDate = new Map<string, DailyJournal>();
  for (const rawKey of rawKeys) {
    const rawDay = record[rawKey];
    if (!rawDay || typeof rawDay !== "object" || Array.isArray(rawDay)) {
      throw invalidData();
    }
    const dayObj = rawDay as Record<string, unknown>;
    const dateKey = isValidDateKey(dayObj.date)
      ? dayObj.date
      : isValidDateKey(rawKey)
        ? rawKey
        : null;
    if (!dateKey || daysByDate.has(dateKey) || !Array.isArray(dayObj.entries)) {
      throw invalidData();
    }

    const targetRaw = finiteNonNeg(dayObj.targetCalories);
    const targetCalories =
      targetRaw !== undefined ? Math.max(0, Math.round(targetRaw)) : DEFAULT_TARGET_CALORIES;
    const rawEntries = dayObj.entries;
    const entries: JournalEntry[] = [];
    const ids = new Set<string>();
    for (let i = 0; i < rawEntries.length; i++) {
      const normalized = normalizeLegacyEntry(rawEntries[i], dateKey, i);
      if (!normalized || ids.has(normalized.id)) throw invalidData();
      ids.add(normalized.id);
      entries.push(normalized);
    }

    daysByDate.set(dateKey, {
      date: dateKey,
      targetCalories,
      entries,
    });
  }

  return Array.from(daysByDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function mapRowToEntry(row: JournalEntryRow): JournalEntry {
  const entry: JournalEntry = {
    id: row.id,
    title: row.title,
    category: normalizeCategory(row.category),
    calories: Math.max(0, Math.round(Number(row.calories) || 0)),
    quantity: Number(row.quantity) > 0 ? Number(row.quantity) : 1,
    proteinGrams: Math.max(0, Number(row.protein_grams) || 0),
    carbsGrams: Math.max(0, Number(row.carbs_grams) || 0),
    fatGrams: Math.max(0, Number(row.fat_grams) || 0),
    fiberGrams: Math.max(0, Number(row.fiber_grams) || 0),
    loggedAt: row.logged_at,
  };

  if (row.meal_id != null) entry.mealId = row.meal_id;
  if (row.base_calories != null) entry.baseCalories = Number(row.base_calories);
  if (row.base_protein_grams != null) entry.baseProteinGrams = Number(row.base_protein_grams);
  if (row.base_carbs_grams != null) entry.baseCarbsGrams = Number(row.base_carbs_grams);
  if (row.base_fat_grams != null) entry.baseFatGrams = Number(row.base_fat_grams);
  if (row.base_fiber_grams != null) entry.baseFiberGrams = Number(row.base_fiber_grams);
  if (row.estimated_cost_idr != null) {
    entry.estimatedCostIdr = Math.max(0, Math.round(Number(row.estimated_cost_idr)));
  }
  if (row.updated_at != null) entry.updatedAt = row.updated_at;

  return entry;
}

function entryBindParams(
  accountScope: string,
  dateKey: string,
  entry: JournalEntry,
  sortOrder: number
): unknown[] {
  return [
    accountScope,
    entry.id,
    dateKey,
    entry.mealId ?? null,
    entry.title,
    normalizeCategory(entry.category),
    Math.max(0, Math.round(entry.calories)),
    entry.baseCalories ?? null,
    entry.baseProteinGrams ?? null,
    entry.baseCarbsGrams ?? null,
    entry.baseFatGrams ?? null,
    entry.baseFiberGrams ?? null,
    entry.quantity,
    entry.proteinGrams,
    entry.carbsGrams,
    entry.fatGrams,
    entry.fiberGrams,
    entry.estimatedCostIdr !== undefined && entry.estimatedCostIdr !== null
      ? Math.max(0, Math.round(entry.estimatedCostIdr))
      : null,
    entry.loggedAt,
    entry.updatedAt ?? null,
    sortOrder,
  ];
}

async function upsertEntryRow(
  conn: JournalSqliteConnection,
  accountScope: string,
  dateKey: string,
  entry: JournalEntry,
  sortOrder: number,
  guardNewerTimestamp: boolean
): Promise<void> {
  const guardClause = guardNewerTimestamp
    ? `WHERE COALESCE(julianday(COALESCE(journal_entries.updated_at, journal_entries.logged_at)), 0)
         <= COALESCE(julianday(COALESCE(excluded.updated_at, excluded.logged_at)), 0)`
    : "";

  await conn.runAsync(
    `INSERT INTO journal_entries (
       account_scope, id, date_key, meal_id, title, category, calories,
       base_calories, base_protein_grams, base_carbs_grams, base_fat_grams, base_fiber_grams,
       quantity, protein_grams, carbs_grams, fat_grams, fiber_grams,
       estimated_cost_idr, logged_at, updated_at, sort_order
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(account_scope, date_key, id) DO UPDATE SET
       meal_id = excluded.meal_id,
       title = excluded.title,
       category = excluded.category,
       calories = excluded.calories,
       base_calories = excluded.base_calories,
       base_protein_grams = excluded.base_protein_grams,
       base_carbs_grams = excluded.base_carbs_grams,
       base_fat_grams = excluded.base_fat_grams,
       base_fiber_grams = excluded.base_fiber_grams,
       quantity = excluded.quantity,
       protein_grams = excluded.protein_grams,
       carbs_grams = excluded.carbs_grams,
       fat_grams = excluded.fat_grams,
       fiber_grams = excluded.fiber_grams,
       estimated_cost_idr = excluded.estimated_cost_idr,
       logged_at = excluded.logged_at,
       updated_at = excluded.updated_at,
       sort_order = excluded.sort_order
     ${guardClause}`,
    ...entryBindParams(accountScope, dateKey, entry, sortOrder)
  );
}

async function upsertMigrationRow(
  conn: JournalSqliteConnection,
  row: {
    accountScope: string;
    status: MigrationRow["status"];
    sourceKey: string;
    daysImported: number;
    entriesImported: number;
    startedAt: string;
    completedAt: string | null;
    lastError: string | null;
  }
): Promise<void> {
  await conn.runAsync(
    `INSERT INTO journal_migrations (
       account_scope, status, source_key, days_imported, entries_imported,
       started_at, completed_at, last_error
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(account_scope) DO UPDATE SET
       status = excluded.status,
       source_key = excluded.source_key,
       days_imported = excluded.days_imported,
       entries_imported = excluded.entries_imported,
       started_at = excluded.started_at,
       completed_at = excluded.completed_at,
       last_error = excluded.last_error`,
    row.accountScope,
    row.status,
    row.sourceKey,
    row.daysImported,
    row.entriesImported,
    row.startedAt,
    row.completedAt,
    row.lastError
  );
}

async function recordMigrationFailureBestEffort(
  db: EncryptedJournalDbClient,
  accountScope: string,
  err: unknown
): Promise<void> {
  const nowIso = new Date().toISOString();
  const message = err instanceof Error ? err.message : String(err);
  try {
    await db.runInTransaction(async (conn) => {
      const existing = await conn.getFirstAsync<MigrationRow>(
        `SELECT status, days_imported, entries_imported, started_at
         FROM journal_migrations
         WHERE account_scope = ?`,
        accountScope
      );
      if (existing?.status === "completed") {
        return;
      }
      await upsertMigrationRow(conn, {
        accountScope,
        status: "failed",
        sourceKey: accountScope,
        daysImported: existing?.days_imported ?? 0,
        entriesImported: existing?.entries_imported ?? 0,
        startedAt: existing?.started_at ?? nowIso,
        completedAt: null,
        lastError: message,
      });
    });
  } catch {
    // Do not mask the primary migration error if recording failure also fails
  }
}

async function ensureSchemaInitialized(db: EncryptedJournalDbClient): Promise<void> {
  if (initializedDbInstances.has(db)) {
    return;
  }

  const inflight = inFlightSchemaInit.get(db);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    const versionRow = await db.runSerialized((conn) =>
      conn.getFirstAsync<{ user_version: number }>("PRAGMA user_version")
    );
    const currentVersion = Number(versionRow?.user_version ?? 0);

    if (currentVersion > JOURNAL_SCHEMA_VERSION) {
      throw new RepositoryError(
        "JOURNAL_SCHEMA_TOO_NEW",
        `Journal database schema version ${currentVersion} is newer than supported version ${JOURNAL_SCHEMA_VERSION}.`,
        { retryable: false }
      );
    }

    if (currentVersion < JOURNAL_SCHEMA_VERSION) {
      await db.runInTransaction(async (conn) => {
        const txRow = await conn.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
        const txVersion = Number(txRow?.user_version ?? 0);
        if (txVersion > JOURNAL_SCHEMA_VERSION) {
          throw new RepositoryError(
            "JOURNAL_SCHEMA_TOO_NEW",
            `Journal database schema version ${txVersion} is newer than supported version ${JOURNAL_SCHEMA_VERSION}.`,
            { retryable: false }
          );
        }
        if (txVersion < JOURNAL_SCHEMA_VERSION) {
          await conn.execAsync(SCHEMA_DDL);
          await conn.execAsync(`PRAGMA user_version = ${JOURNAL_SCHEMA_VERSION};`);
        }
      });
    }

    initializedDbInstances.add(db);
  })().finally(() => {
    inFlightSchemaInit.delete(db);
  });

  inFlightSchemaInit.set(db, promise);
  return promise;
}

async function openAndInitDb(): Promise<EncryptedJournalDbClient> {
  const db = await getOrOpenEncryptedJournalDb();
  await ensureSchemaInitialized(db);
  return db;
}

async function runEnsureAccountReady(
  accountScope: string,
  expectedRevision?: number
): Promise<void> {
  if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
    return;
  }

  const db = await openAndInitDb();

  if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
    return;
  }

  let ready = migratedAccounts.get(db);
  if (!ready) {
    ready = new Set<string>();
    migratedAccounts.set(db, ready);
  }
  if (ready.has(accountScope)) return;

  const existing = await db.runSerialized((conn) =>
    conn.getFirstAsync<MigrationRow>(
      `SELECT account_scope, status, source_key, days_imported, entries_imported,
              started_at, completed_at, last_error
       FROM journal_migrations
       WHERE account_scope = ?`,
      accountScope
    )
  );

  if (existing?.status === "completed") {
    let hasLingeringLegacy = false;
    try {
      hasLingeringLegacy = (await readStorageItemStrict(accountScope)) !== null;
    } catch {
      hasLingeringLegacy = true;
    }
    if (hasLingeringLegacy) {
      if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
        return;
      }
      const removed = await deleteStorageItem(accountScope).then(() => true, () => false);
      if (!removed) return;
    }
    ready.add(accountScope);
    return;
  }

  let rawLegacy: string | null;
  try {
    rawLegacy = await readStorageItemStrict(accountScope);
  } catch (err) {
    await recordMigrationFailureBestEffort(db, accountScope, err);
    throw err;
  }

  if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
    return;
  }

  if (rawLegacy === null) {
    const nowIso = new Date().toISOString();
    try {
      await db.runInTransaction(async (conn) => {
        if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
          throw new AbortMigrationError();
        }
        await upsertMigrationRow(conn, {
          accountScope,
          status: "completed",
          sourceKey: accountScope,
          daysImported: 0,
          entriesImported: 0,
          startedAt: existing?.started_at ?? nowIso,
          completedAt: nowIso,
          lastError: null,
        });
      });
    } catch (err) {
      if (err instanceof AbortMigrationError) return;
      throw err;
    }
    ready.add(accountScope);
    return;
  }

  let daysToImport: DailyJournal[];
  try {
    daysToImport = parseLegacyJournalPayload(rawLegacy);
  } catch (err) {
    await recordMigrationFailureBestEffort(db, accountScope, err);
    throw err;
  }

  if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
    return;
  }

  const startedAt = existing?.started_at ?? new Date().toISOString();
  const importTimestamp = new Date().toISOString();
  const totalEntries = daysToImport.reduce((sum, d) => sum + d.entries.length, 0);

  try {
    await db.runInTransaction(async (conn) => {
      if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
        throw new AbortMigrationError();
      }

      // A concurrent clear can mark the account complete while we read the legacy blob.
      const current = await conn.getFirstAsync<{ status: string }>(
        "SELECT status FROM journal_migrations WHERE account_scope = ?",
        accountScope
      );
      if (current?.status === "completed") return;

      await upsertMigrationRow(conn, {
        accountScope,
        status: "in_progress",
        sourceKey: accountScope,
        daysImported: 0,
        entriesImported: 0,
        startedAt,
        completedAt: null,
        lastError: null,
      });

      for (const day of daysToImport) {
        await conn.runAsync(
          `INSERT INTO journal_days (account_scope, date_key, target_calories, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(account_scope, date_key) DO UPDATE SET
             target_calories = excluded.target_calories,
             updated_at = excluded.updated_at
           WHERE journal_days.updated_at <= excluded.updated_at`,
          accountScope,
          day.date,
          Math.max(0, Math.round(day.targetCalories)),
          importTimestamp
        );

        for (let sortOrder = 0; sortOrder < day.entries.length; sortOrder++) {
          await upsertEntryRow(conn, accountScope, day.date, day.entries[sortOrder], sortOrder, true);
        }
      }

      await upsertMigrationRow(conn, {
        accountScope,
        status: "completed",
        sourceKey: accountScope,
        daysImported: daysToImport.length,
        entriesImported: totalEntries,
        startedAt,
        completedAt: new Date().toISOString(),
        lastError: null,
      });
    });
  } catch (err) {
    if (err instanceof AbortMigrationError) {
      return;
    }
    await recordMigrationFailureBestEffort(db, accountScope, err);
    throw err;
  }

  if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
    return;
  }
  const removed = await deleteStorageItem(accountScope).then(() => true, () => false);
  if (removed) ready.add(accountScope);
}

function ensureAccountReady(accountScope: string, expectedRevision?: number): Promise<void> {
  if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
    return Promise.resolve();
  }

  const inflight = inFlightMigrations.get(accountScope);
  if (inflight) {
    return inflight;
  }

  const promise = runEnsureAccountReady(accountScope, expectedRevision).finally(() => {
    if (inFlightMigrations.get(accountScope) === promise) {
      inFlightMigrations.delete(accountScope);
    }
  });

  inFlightMigrations.set(accountScope, promise);
  return promise;
}

async function writeDailyJournalTx(
  conn: JournalSqliteConnection,
  accountScope: string,
  journal: DailyJournal,
  nowIso: string
): Promise<void> {
  await conn.runAsync(
    `INSERT INTO journal_days (account_scope, date_key, target_calories, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(account_scope, date_key) DO UPDATE SET
       target_calories = excluded.target_calories,
       updated_at = excluded.updated_at`,
    accountScope,
    journal.date,
    Math.max(0, Math.round(journal.targetCalories)),
    nowIso
  );

  await conn.runAsync(
    `DELETE FROM journal_entries WHERE account_scope = ? AND date_key = ?`,
    accountScope,
    journal.date
  );

  for (let i = 0; i < journal.entries.length; i++) {
    await upsertEntryRow(conn, accountScope, journal.date, journal.entries[i], i, false);
  }
}

function assembleJournalsFromRows(
  dayRows: JournalDayRow[],
  entryRows: JournalEntryRow[]
): Record<string, DailyJournal> {
  const result: Record<string, DailyJournal> = {};
  for (const day of dayRows) {
    result[day.date_key] = {
      date: day.date_key,
      targetCalories: Math.max(0, Math.round(Number(day.target_calories) || DEFAULT_TARGET_CALORIES)),
      entries: [],
    };
  }
  for (const row of entryRows) {
    const day = result[row.date_key];
    if (day) {
      day.entries.push(mapRowToEntry(row));
    }
  }
  return result;
}

async function queryDaysAndEntriesByDateList(
  conn: JournalSqliteConnection,
  accountScope: string,
  dateKeys: string[]
): Promise<{ dayRows: JournalDayRow[]; entryRows: JournalEntryRow[] }> {
  const dayRows: JournalDayRow[] = [];
  const entryRows: JournalEntryRow[] = [];

  for (let i = 0; i < dateKeys.length; i += SQLITE_IN_CHUNK_SIZE) {
    const chunk = dateKeys.slice(i, i + SQLITE_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => "?").join(", ");
    const days = await conn.getAllAsync<JournalDayRow>(
      `SELECT date_key, target_calories
       FROM journal_days
       WHERE account_scope = ? AND date_key IN (${placeholders})`,
      accountScope,
      ...chunk
    );
    dayRows.push(...days);

    if (days.length > 0) {
      const entries = await conn.getAllAsync<JournalEntryRow>(
        `SELECT
           date_key, id, meal_id, title, category, calories,
           base_calories, base_protein_grams, base_carbs_grams, base_fat_grams, base_fiber_grams,
           quantity, protein_grams, carbs_grams, fat_grams, fiber_grams,
           estimated_cost_idr, logged_at, updated_at
         FROM journal_entries
         WHERE account_scope = ? AND date_key IN (${placeholders})
         ORDER BY date_key ASC, sort_order ASC, logged_at ASC`,
        accountScope,
        ...chunk
      );
      entryRows.push(...entries);
    }
  }

  return { dayRows, entryRows };
}

function deduplicateRecentEntries(
  records: RecentLoggedEntryRecord[],
  limit: number
): RecentLoggedEntryRecord[] {
  const seen = new Set<string>();
  const unique: RecentLoggedEntryRecord[] = [];
  for (const record of records) {
    const dedupeKey = `${record.title.trim().toLowerCase()}::${record.category}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      unique.push(record);
      if (unique.length >= limit) {
        break;
      }
    }
  }
  return unique;
}

function resolveHydrationBounds(options?: JournalHydrationWindowOptions) {
  const windowDays = Math.max(
    1,
    Math.floor(
      typeof options?.windowDays === "number" && Number.isFinite(options.windowDays)
        ? options.windowDays
        : DEFAULT_JOURNAL_HYDRATION_DAYS
    )
  );
  const windowEndDate = isValidDateKey(options?.referenceDate)
    ? options.referenceDate
    : formatLocalDateKey(new Date());
  const windowStartDate = shiftCalendarDateKey(windowEndDate, -(windowDays - 1));
  const recentLoggedDaysLimit = Math.max(
    0,
    Math.floor(
      typeof options?.recentLoggedDaysLimit === "number" &&
        Number.isFinite(options.recentLoggedDaysLimit)
        ? options.recentLoggedDaysLimit
        : DEFAULT_ADAPTIVE_RECENT_DAYS
    )
  );

  const extraDateKeys = new Set<string>();
  if (isValidDateKey(options?.activeDate)) {
    if (options.activeDate < windowStartDate || options.activeDate > windowEndDate) {
      extraDateKeys.add(options.activeDate);
    }
  }
  if (Array.isArray(options?.pendingDateKeys)) {
    for (const dk of options.pendingDateKeys) {
      if (isValidDateKey(dk) && (dk < windowStartDate || dk > windowEndDate)) {
        extraDateKeys.add(dk);
      }
    }
  }

  return {
    windowStartDate,
    windowEndDate,
    recentLoggedDaysLimit,
    extraDateKeys,
  };
}

export const journalRepository = {
  async ensureReady(expectedRevision?: number): Promise<void> {
    if (!isNativeSupported()) {
      return;
    }
    const accountScope = currentAccountScope();
    await ensureAccountReady(accountScope, expectedRevision);
  },

  async hydrateWindow(options?: JournalHydrationWindowOptions): Promise<JournalHydrationResult> {
    const {
      windowStartDate,
      windowEndDate,
      recentLoggedDaysLimit,
      extraDateKeys,
    } = resolveHydrationBounds(options);

    if (!isNativeSupported()) {
      const allJournals = await journalStorage.getJournals();
      const allKeys = Object.keys(allJournals);
      const totalDaysInStore = allKeys.length;
      const selectedKeys = new Set<string>();

      for (const dk of allKeys) {
        if (dk >= windowStartDate && dk <= windowEndDate) {
          selectedKeys.add(dk);
        }
      }
      if (isValidDateKey(options?.activeDate) && allJournals[options.activeDate]) {
        selectedKeys.add(options.activeDate);
      }
      if (Array.isArray(options?.pendingDateKeys)) {
        for (const dk of options.pendingDateKeys) {
          if (isValidDateKey(dk) && allJournals[dk]) {
            selectedKeys.add(dk);
          }
        }
      }
      if (recentLoggedDaysLimit > 0) {
        const recentLogged = allKeys
          .filter((dk) => (allJournals[dk]?.entries?.length ?? 0) > 0)
          .sort((a, b) => b.localeCompare(a))
          .slice(0, recentLoggedDaysLimit);
        for (const dk of recentLogged) {
          selectedKeys.add(dk);
        }
      }

      const hydratedDates = Array.from(selectedKeys).sort((a, b) => a.localeCompare(b));
      const journals: Record<string, DailyJournal> = {};
      for (const dk of hydratedDates) {
        if (allJournals[dk]) {
          journals[dk] = allJournals[dk];
        }
      }

      return {
        journals,
        hydratedDates,
        windowStartDate,
        windowEndDate,
        totalDaysInStore,
        hasOlderHistory: totalDaysInStore > hydratedDates.length,
      };
    }

    const accountScope = currentAccountScope();
    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();

    return db.runSerialized(async (conn) => {
      if (recentLoggedDaysLimit > 0) {
        const recentDayRows = await conn.getAllAsync<{ date_key: string }>(
          `SELECT d.date_key
           FROM journal_days d
           WHERE d.account_scope = ?
             AND EXISTS (
               SELECT 1 FROM journal_entries e
               WHERE e.account_scope = d.account_scope
                 AND e.date_key = d.date_key
             )
           ORDER BY d.date_key DESC
           LIMIT ?`,
          accountScope,
          recentLoggedDaysLimit
        );
        for (const r of recentDayRows) {
          if (r.date_key < windowStartDate || r.date_key > windowEndDate) {
            extraDateKeys.add(r.date_key);
          }
        }
      }

      const rangeDayRows = await conn.getAllAsync<JournalDayRow>(
        `SELECT date_key, target_calories
         FROM journal_days
         WHERE account_scope = ? AND date_key >= ? AND date_key <= ?
         ORDER BY date_key ASC`,
        accountScope,
        windowStartDate,
        windowEndDate
      );

      const rangeEntryRows =
        rangeDayRows.length > 0
          ? await conn.getAllAsync<JournalEntryRow>(
              `SELECT
                 date_key, id, meal_id, title, category, calories,
                 base_calories, base_protein_grams, base_carbs_grams, base_fat_grams, base_fiber_grams,
                 quantity, protein_grams, carbs_grams, fat_grams, fiber_grams,
                 estimated_cost_idr, logged_at, updated_at
               FROM journal_entries
               WHERE account_scope = ? AND date_key >= ? AND date_key <= ?
               ORDER BY date_key ASC, sort_order ASC, logged_at ASC`,
              accountScope,
              windowStartDate,
              windowEndDate
            )
          : [];

      const extraList = Array.from(extraDateKeys);
      const extraResult =
        extraList.length > 0
          ? await queryDaysAndEntriesByDateList(conn, accountScope, extraList)
          : { dayRows: [], entryRows: [] };

      const combinedDays = [...rangeDayRows, ...extraResult.dayRows];
      const combinedEntries = [...rangeEntryRows, ...extraResult.entryRows];
      const journals = assembleJournalsFromRows(combinedDays, combinedEntries);
      const hydratedDates = Object.keys(journals).sort((a, b) => a.localeCompare(b));

      const countRow = await conn.getFirstAsync<{ total: number }>(
        `SELECT COUNT(*) AS total FROM journal_days WHERE account_scope = ?`,
        accountScope
      );
      const totalDaysInStore = Number(countRow?.total ?? hydratedDates.length);

      return {
        journals,
        hydratedDates,
        windowStartDate,
        windowEndDate,
        totalDaysInStore,
        hasOlderHistory: totalDaysInStore > hydratedDates.length,
      };
    });
  },

  async getDailyJournal(dateKey: string): Promise<DailyJournal | null> {
    if (!isNativeSupported()) {
      return journalStorage.getDailyJournal(dateKey);
    }

    const accountScope = currentAccountScope();
    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();

    return db.runSerialized(async (conn) => {
      const dayRow = await conn.getFirstAsync<JournalDayRow>(
        `SELECT date_key, target_calories
         FROM journal_days
         WHERE account_scope = ? AND date_key = ?`,
        accountScope,
        dateKey
      );
      if (!dayRow) {
        return null;
      }

      const entryRows = await conn.getAllAsync<JournalEntryRow>(
        `SELECT
           date_key, id, meal_id, title, category, calories,
           base_calories, base_protein_grams, base_carbs_grams, base_fat_grams, base_fiber_grams,
           quantity, protein_grams, carbs_grams, fat_grams, fiber_grams,
           estimated_cost_idr, logged_at, updated_at
         FROM journal_entries
         WHERE account_scope = ? AND date_key = ?
         ORDER BY sort_order ASC, logged_at ASC`,
        accountScope,
        dateKey
      );

      return {
        date: dayRow.date_key,
        targetCalories: Math.max(
          0,
          Math.round(Number(dayRow.target_calories) || DEFAULT_TARGET_CALORIES)
        ),
        entries: entryRows.map(mapRowToEntry),
      };
    });
  },

  async getJournalsInRange(
    startDateKey: string,
    endDateKey: string
  ): Promise<Record<string, DailyJournal>> {
    if (startDateKey > endDateKey) {
      return {};
    }

    if (!isNativeSupported()) {
      const all = await journalStorage.getJournals();
      const filtered: Record<string, DailyJournal> = {};
      for (const [dk, day] of Object.entries(all)) {
        if (dk >= startDateKey && dk <= endDateKey) {
          filtered[dk] = day;
        }
      }
      return filtered;
    }

    const accountScope = currentAccountScope();
    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();

    return db.runSerialized(async (conn) => {
      const dayRows = await conn.getAllAsync<JournalDayRow>(
        `SELECT date_key, target_calories
         FROM journal_days
         WHERE account_scope = ? AND date_key >= ? AND date_key <= ?
         ORDER BY date_key ASC`,
        accountScope,
        startDateKey,
        endDateKey
      );
      if (dayRows.length === 0) {
        return {};
      }

      const entryRows = await conn.getAllAsync<JournalEntryRow>(
        `SELECT
           date_key, id, meal_id, title, category, calories,
           base_calories, base_protein_grams, base_carbs_grams, base_fat_grams, base_fiber_grams,
           quantity, protein_grams, carbs_grams, fat_grams, fiber_grams,
           estimated_cost_idr, logged_at, updated_at
         FROM journal_entries
         WHERE account_scope = ? AND date_key >= ? AND date_key <= ?
         ORDER BY date_key ASC, sort_order ASC, logged_at ASC`,
        accountScope,
        startDateKey,
        endDateKey
      );

      return assembleJournalsFromRows(dayRows, entryRows);
    });
  },

  async getJournalsByDates(dateKeys: string[]): Promise<Record<string, DailyJournal>> {
    const uniqueDates = Array.from(
      new Set(dateKeys.filter((dk) => typeof dk === "string" && dk.length > 0))
    );
    if (uniqueDates.length === 0) {
      return {};
    }

    if (!isNativeSupported()) {
      const all = await journalStorage.getJournals();
      const selected: Record<string, DailyJournal> = {};
      for (const dk of uniqueDates) {
        if (all[dk]) {
          selected[dk] = all[dk];
        }
      }
      return selected;
    }

    const accountScope = currentAccountScope();
    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();

    return db.runSerialized(async (conn) => {
      const { dayRows, entryRows } = await queryDaysAndEntriesByDateList(
        conn,
        accountScope,
        uniqueDates
      );
      return assembleJournalsFromRows(dayRows, entryRows);
    });
  },

  async getAllJournals(): Promise<Record<string, DailyJournal>> {
    if (!isNativeSupported()) {
      return journalStorage.getJournals();
    }

    const accountScope = currentAccountScope();
    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();

    return db.runSerialized(async (conn) => {
      const dayRows = await conn.getAllAsync<JournalDayRow>(
        `SELECT date_key, target_calories
         FROM journal_days
         WHERE account_scope = ?
         ORDER BY date_key ASC`,
        accountScope
      );
      if (dayRows.length === 0) {
        return {};
      }

      const entryRows = await conn.getAllAsync<JournalEntryRow>(
        `SELECT
           date_key, id, meal_id, title, category, calories,
           base_calories, base_protein_grams, base_carbs_grams, base_fat_grams, base_fiber_grams,
           quantity, protein_grams, carbs_grams, fat_grams, fiber_grams,
           estimated_cost_idr, logged_at, updated_at
         FROM journal_entries
         WHERE account_scope = ?
         ORDER BY date_key ASC, sort_order ASC, logged_at ASC`,
        accountScope
      );

      return assembleJournalsFromRows(dayRows, entryRows);
    });
  },

  async getRecentEntries(limit = 6): Promise<RecentLoggedEntryRecord[]> {
    const safeLimit = Math.max(0, Math.floor(limit));
    if (safeLimit === 0) {
      return [];
    }

    if (!isNativeSupported()) {
      const all = await journalStorage.getJournals();
      const allRecords: RecentLoggedEntryRecord[] = [];
      for (const [dateKey, day] of Object.entries(all)) {
        for (const entry of day.entries || []) {
          allRecords.push({ ...entry, dateKey: day.date || dateKey });
        }
      }
      allRecords.sort((a, b) => (Date.parse(b.loggedAt) || 0) - (Date.parse(a.loggedAt) || 0));
      return deduplicateRecentEntries(allRecords, safeLimit);
    }

    const accountScope = currentAccountScope();
    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();
    const sqlLimit = Math.max(safeLimit * 6, 60);

    return db.runSerialized(async (conn) => {
      const rows = await conn.getAllAsync<JournalEntryRow>(
        `SELECT
           date_key, id, meal_id, title, category, calories,
           base_calories, base_protein_grams, base_carbs_grams, base_fat_grams, base_fiber_grams,
           quantity, protein_grams, carbs_grams, fat_grams, fiber_grams,
           estimated_cost_idr, logged_at, updated_at
         FROM journal_entries
         WHERE account_scope = ?
         ORDER BY logged_at DESC, sort_order DESC
         LIMIT ?`,
        accountScope,
        sqlLimit
      );

      const mapped: RecentLoggedEntryRecord[] = rows.map((row) => ({
        ...mapRowToEntry(row),
        dateKey: row.date_key,
      }));
      return deduplicateRecentEntries(mapped, safeLimit);
    });
  },

  async saveDailyJournal(journal: DailyJournal): Promise<void> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      await withWebAccountLock(accountScope, () =>
        journalStorage.saveDailyJournal(journal, accountScope)
      );
      return;
    }

    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();
    const nowIso = new Date().toISOString();

    await db.runInTransaction((conn) =>
      writeDailyJournalTx(conn, accountScope, journal, nowIso)
    );
  },

  async setDailyTarget(dateKey: string, targetCalories: number): Promise<void> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      await withWebAccountLock(accountScope, async () => {
        const journals = await journalStorage.getJournals(accountScope);
        await journalStorage.saveDailyJournal({
          date: dateKey,
          entries: journals[dateKey]?.entries ?? [],
          targetCalories,
        }, accountScope);
      });
      return;
    }

    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();
    await db.runSerialized((conn) =>
      conn.runAsync(
        `INSERT INTO journal_days (account_scope, date_key, target_calories, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(account_scope, date_key) DO UPDATE SET
           target_calories = excluded.target_calories,
           updated_at = excluded.updated_at`,
        accountScope,
        dateKey,
        Math.max(0, Math.round(targetCalories)),
        new Date().toISOString()
      )
    );
  },

  async upsertEntry(
    dateKey: string,
    entry: JournalEntry,
    targetCalories: number
  ): Promise<void> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      await withWebAccountLock(accountScope, async () => {
        const all = await journalStorage.getJournals(accountScope);
        const existingDay = all[dateKey] ?? {
          date: dateKey,
          targetCalories: Math.max(0, Math.round(targetCalories)),
          entries: [],
        };
        const idx = existingDay.entries.findIndex((e) => e.id === entry.id);
        const nextEntries =
          idx >= 0
            ? existingDay.entries.map((e, i) => (i === idx ? entry : e))
            : [...existingDay.entries, entry];
        await journalStorage.saveJournals(
          {
            ...all,
            [dateKey]: {
              ...existingDay,
              entries: nextEntries,
            },
          },
          accountScope
        );
      });
      return;
    }

    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();
    const nowIso = new Date().toISOString();

    await db.runInTransaction(async (conn) => {
      await conn.runAsync(
        `INSERT INTO journal_days (account_scope, date_key, target_calories, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(account_scope, date_key) DO UPDATE SET
           updated_at = excluded.updated_at`,
        accountScope,
        dateKey,
        Math.max(0, Math.round(targetCalories)),
        nowIso
      );

      const existingOrderRow = await conn.getFirstAsync<{ sort_order: number }>(
        `SELECT sort_order FROM journal_entries WHERE account_scope = ? AND date_key = ? AND id = ?`,
        accountScope,
        dateKey,
        entry.id
      );

      let sortOrder: number;
      if (existingOrderRow && typeof existingOrderRow.sort_order === "number") {
        sortOrder = existingOrderRow.sort_order;
      } else {
        const maxOrderRow = await conn.getFirstAsync<{ max_order: number | null }>(
          `SELECT MAX(sort_order) AS max_order FROM journal_entries WHERE account_scope = ? AND date_key = ?`,
          accountScope,
          dateKey
        );
        sortOrder =
          typeof maxOrderRow?.max_order === "number" ? maxOrderRow.max_order + 1 : 0;
      }

      await upsertEntryRow(conn, accountScope, dateKey, entry, sortOrder, false);
    });
  },

  async deleteEntry(dateKey: string, entryId: string): Promise<boolean> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      return withWebAccountLock(accountScope, async () => {
        const all = await journalStorage.getJournals(accountScope);
        const day = all[dateKey];
        if (!day) {
          return false;
        }
        const filtered = day.entries.filter((e) => e.id !== entryId);
        if (filtered.length === day.entries.length) {
          return false;
        }
        await journalStorage.saveJournals(
          {
            ...all,
            [dateKey]: {
              ...day,
              entries: filtered,
            },
          },
          accountScope
        );
        return true;
      });
    }

    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();

    const result = await db.runSerialized((conn) =>
      conn.runAsync(
        `DELETE FROM journal_entries WHERE account_scope = ? AND date_key = ? AND id = ?`,
        accountScope,
        dateKey,
        entryId
      )
    );
    return (result?.changes ?? 0) > 0;
  },

  async clearDay(dateKey: string, targetCalories?: number): Promise<void> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      await withWebAccountLock(accountScope, async () => {
        const all = await journalStorage.getJournals(accountScope);
        const existing = all[dateKey];
        const resolvedTarget =
          targetCalories !== undefined
            ? Math.max(0, Math.round(targetCalories))
            : existing?.targetCalories ?? DEFAULT_TARGET_CALORIES;
        await journalStorage.saveJournals(
          {
            ...all,
            [dateKey]: {
              date: dateKey,
              targetCalories: resolvedTarget,
              entries: [],
            },
          },
          accountScope
        );
      });
      return;
    }

    await ensureAccountReady(accountScope);
    const db = await openAndInitDb();
    const nowIso = new Date().toISOString();

    await db.runInTransaction(async (conn) => {
      await conn.runAsync(
        `DELETE FROM journal_entries WHERE account_scope = ? AND date_key = ?`,
        accountScope,
        dateKey
      );

      if (targetCalories !== undefined) {
        await conn.runAsync(
          `INSERT INTO journal_days (account_scope, date_key, target_calories, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(account_scope, date_key) DO UPDATE SET
             target_calories = excluded.target_calories,
             updated_at = excluded.updated_at`,
          accountScope,
          dateKey,
          Math.max(0, Math.round(targetCalories)),
          nowIso
        );
      } else {
        await conn.runAsync(
          `INSERT INTO journal_days (account_scope, date_key, target_calories, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(account_scope, date_key) DO UPDATE SET
             updated_at = excluded.updated_at`,
          accountScope,
          dateKey,
          DEFAULT_TARGET_CALORIES,
          nowIso
        );
      }
    });
  },

  async saveDailyJournalsBatch(journals: DailyJournal[]): Promise<void> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      await withWebAccountLock(accountScope, async () => {
        if (journals.length === 0) return;
        const all = await journalStorage.getJournals(accountScope);
        const next = { ...all };
        for (const day of journals) {
          next[day.date] = day;
        }
        await journalStorage.saveJournals(next, accountScope);
      });
      return;
    }

    await ensureAccountReady(accountScope);
    if (journals.length === 0) {
      return;
    }

    const db = await openAndInitDb();
    const nowIso = new Date().toISOString();

    await db.runInTransaction(async (conn) => {
      for (const journal of journals) {
        await writeDailyJournalTx(conn, accountScope, journal, nowIso);
      }
    });
  },

  async clearAllJournals(): Promise<void> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      await withWebAccountLock(accountScope, () =>
        journalStorage.clearAllJournals(accountScope)
      );
      return;
    }

    const pending = inFlightMigrations.get(accountScope);
    if (pending) {
      await pending.catch(() => {});
    }

    const db = await openAndInitDb();
    const nowIso = new Date().toISOString();

    await db.runInTransaction(async (conn) => {
      await conn.runAsync(
        `DELETE FROM journal_entries WHERE account_scope = ?`,
        accountScope
      );
      await conn.runAsync(
        `DELETE FROM journal_days WHERE account_scope = ?`,
        accountScope
      );
      await upsertMigrationRow(conn, {
        accountScope,
        status: "completed",
        sourceKey: accountScope,
        daysImported: 0,
        entriesImported: 0,
        startedAt: nowIso,
        completedAt: nowIso,
        lastError: null,
      });
    });

    await deleteStorageItem(accountScope).catch(() => {});
  },

  async deleteAccountDataForCurrentScope(targetEmail?: string): Promise<void> {
    const accountScope = targetEmail
      ? accountStorageKeyFor(targetEmail, JOURNALS_BASE_KEY)
      : currentAccountScope();
    if (!isNativeSupported()) {
      await withWebAccountLock(accountScope, () =>
        journalStorage.clearAllJournals(accountScope)
      );
      return;
    }

    const pending = inFlightMigrations.get(accountScope);
    if (pending) {
      await pending.catch(() => {});
    }

    const db = await openAndInitDb();
    await db.runInTransaction(async (conn) => {
      await conn.runAsync(
        `DELETE FROM journal_entries WHERE account_scope = ?`,
        accountScope
      );
      await conn.runAsync(
        `DELETE FROM journal_days WHERE account_scope = ?`,
        accountScope
      );
      await conn.runAsync(
        `DELETE FROM journal_migrations WHERE account_scope = ?`,
        accountScope
      );
    });

    await deleteStorageItem(accountScope).catch(() => {});
  },

  async getMigrationStatus(): Promise<JournalMigrationStatus> {
    const accountScope = currentAccountScope();
    if (!isNativeSupported()) {
      return {
        accountScope,
        status: "completed",
        daysImported: 0,
        entriesImported: 0,
        lastError: null,
      };
    }

    const db = await openAndInitDb();
    const row = await db.runSerialized((conn) =>
      conn.getFirstAsync<MigrationRow>(
        `SELECT account_scope, status, days_imported, entries_imported, last_error
         FROM journal_migrations
         WHERE account_scope = ?`,
        accountScope
      )
    );

    if (!row) {
      return {
        accountScope,
        status: "pending",
        daysImported: 0,
        entriesImported: 0,
        lastError: null,
      };
    }

    return {
      accountScope: row.account_scope,
      status: row.status,
      daysImported: Number(row.days_imported) || 0,
      entriesImported: Number(row.entries_imported) || 0,
      lastError: row.last_error ?? null,
    };
  },
};
