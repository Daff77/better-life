import { accountRevision } from "./accountScope";

export interface ClearJournalDeps {
  resetServerMeals: () => Promise<void>;
  clearLocalSyncQueue: () => Promise<void>;
  clearLocalJournals: () => Promise<void>;
  resetStoreState: () => void;
}

/**
 * Clears all journal entries on the server first (exactly one request) and only
 * wipes local journal storage/state after the server confirms deletion.
 */
export async function executeClearAllJournals(deps: ClearJournalDeps): Promise<void> {
  const revision = accountRevision();
  const requireSameAccount = () => {
    if (revision !== accountRevision()) throw new Error("Akun aktif berubah. Proses dihentikan.");
  };
  await deps.resetServerMeals();
  requireSameAccount();
  await deps.clearLocalSyncQueue();
  requireSameAccount();
  await deps.clearLocalJournals();
  requireSameAccount();
  deps.resetStoreState();
}
