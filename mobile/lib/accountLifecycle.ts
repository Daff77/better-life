import { setAccountScope, accountRevision } from "./accountScope";
import { abortActiveJournalSync } from "./journalSync";

export async function activateAccount(email?: string) {
  // Abort any in-flight sync request belonging to the previous account before switching scope
  abortActiveJournalSync();

  setAccountScope(email);
  const revision = accountRevision();

  const { queryClient } = require("./queryClient");
  void queryClient.cancelQueries();
  queryClient.clear();

  const { useJournalStore, getTodayDateKey } = require("../stores/useJournalStore");
  const { useOnboardingStore } = require("../stores/useOnboardingStore");
  const { useAnalyticsStore } = require("../stores/useAnalyticsStore");
  const { useMealPlannerStore } = require("../stores/useMealPlannerStore");
  const { useSubscriptionStore } = require("../stores/useSubscriptionStore");
  const { useCustomRecipesStore } = require("../stores/useCustomRecipesStore");
  const { useReminderStore } = require("../stores/useReminderStore");
  const { useFavoritesStore } = require("../stores/useFavoritesStore");
  const { useCookingTimerStore } = require("../stores/useCookingTimerStore");
  const { useStepTrackerStore } = require("../stores/useStepTrackerStore");

  // Synchronous store resets before any async boundary prevent stale-account flashes
  useJournalStore.setState(useJournalStore.getInitialState());
  useOnboardingStore.setState(useOnboardingStore.getInitialState());
  useCustomRecipesStore.setState(useCustomRecipesStore.getInitialState());
  useAnalyticsStore.setState(useAnalyticsStore.getInitialState());
  useMealPlannerStore.setState(useMealPlannerStore.getInitialState());
  useStepTrackerStore.setState(useStepTrackerStore.getInitialState());
  useSubscriptionStore.getState().resetState();
  useFavoritesStore.getState().resetForLogout();
  useCookingTimerStore.getState().resetForAccountChange();

  require("./api/subscriptionApi").resetSubscriptionCache();
  require("./api/mealPlannerApi").resetMealPlanCache();
  require("./tunasState").resetTunasSessionState();
  require("../hooks/useStreakQuery").resetStreakReminderCache();

  const hydrationTasks: Array<Promise<unknown>> = [
    useOnboardingStore.getState().initializePersonalization(),
    useJournalStore.getState().initialize(),
    useCustomRecipesStore.getState().hydrate(),
  ];

  if (email) {
    hydrationTasks.push(
      useReminderStore.getState().hydrateForAccount(),
      useFavoritesStore.getState().hydrateForAccount(),
      useCookingTimerStore.getState().hydrate(),
      require("./tunasState").hydrateTunasCelebrations()
    );
  } else {
    hydrationTasks.push(useReminderStore.getState().resetForLogout());
  }

  await Promise.all(hydrationTasks);
  if (revision !== accountRevision()) return;

  // Keep a newly created empty day's target aligned if journal hydrated before personalization
  const defaultTarget = useOnboardingStore.getInitialState().personalization.targetCalories;
  const profileTarget = useOnboardingStore.getState().personalization?.targetCalories;
  const todayKey = getTodayDateKey();
  const todayJournal = useJournalStore.getState().journals?.[todayKey];
  if (
    !useJournalStore.getState().storageError &&
    profileTarget &&
    profileTarget !== defaultTarget &&
    todayJournal &&
    todayJournal.entries.length === 0 &&
    todayJournal.targetCalories === defaultTarget
  ) {
    await useJournalStore.getState().syncTargetFromProfile(todayKey);
    if (revision !== accountRevision()) return;
  }

  if (email) {
    void useSubscriptionStore.getState().fetchStatus();
  }
}
