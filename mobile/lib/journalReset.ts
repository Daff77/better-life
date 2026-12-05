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
  await deps.resetServerMeals();
  await deps.clearLocalSyncQueue();
  await deps.clearLocalJournals();
  deps.resetStoreState();
}
