import {
  EncryptedDbError,
  type EncryptedJournalDbClient,
} from "./journalDbTypes";

export * from "./journalDbTypes";

let testOverrideClient: EncryptedJournalDbClient | null = null;

export function isNativeEncryptedJournalSupported(): boolean {
  return false;
}

export async function getOrOpenEncryptedJournalDb(): Promise<EncryptedJournalDbClient> {
  if (testOverrideClient !== null) {
    return testOverrideClient;
  }
  throw new EncryptedDbError(
    "PLATFORM_UNSUPPORTED",
    "Encrypted native SQLite storage is not supported on web.",
    { retryable: false }
  );
}

export async function closeEncryptedJournalDb(): Promise<void> {
  // No native SQLite connection exists on web.
}

export function setEncryptedJournalDbOverrideForTests(
  client: EncryptedJournalDbClient | null
): void {
  testOverrideClient = client;
}

export async function resetEncryptedJournalDbForTests(): Promise<void> {
  testOverrideClient = null;
}
