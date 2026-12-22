import React, { useEffect, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  CardHead,
  ColorBlock,
  FadeInView,
  Header,
  LineIcon,
  ListRow,
  ModalSheet,
  PillButton,
  PressableScale,
  RingButton,
  RowIcon,
  StatusPill,
  Surface,
} from "@/components/ui";
import { AccountBackupSheet } from "@/components/AccountBackupSheet";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { useJournalStore, getTodayDateKey } from "@/stores/useJournalStore";
import { executeClearAllJournals } from "@/lib/journalReset";
import { journalRepository } from "@/lib/journalRepository";
import { clearJournalSyncQueueForCurrentAccount } from "@/lib/journalSync";
import { mealsApi } from "@/lib/api/mealsApi";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import {
  AccountDeletionPolicyInfo,
  fetchAccountDeletionInfo,
  getAccountDeletionPolicyFallback,
} from "@/lib/accountDeletion";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

export default function AccountDataScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const user = useAuthStore((state) => state.user);
  const deleteAccount = useAuthStore((state) => state.deleteAccount);
  const personalization = useOnboardingStore((state) => state.personalization);

  const [backupModalVisible, setBackupModalVisible] = useState(false);
  const [isResettingJournal, setIsResettingJournal] = useState(false);
  const [journalResetNotice, setJournalResetNotice] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const [policy, setPolicy] = useState<AccountDeletionPolicyInfo>(() =>
    getAccountDeletionPolicyFallback(language)
  );
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [confirmEmailInput, setConfirmEmailInput] = useState("");
  const [ackChecked, setAckChecked] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const hasPassword = user?.hasPassword !== false;

  useEffect(() => {
    let active = true;
    setPolicy(getAccountDeletionPolicyFallback(language));
    void fetchAccountDeletionInfo(language).then((nextPolicy) => {
      if (active) {
        setPolicy(nextPolicy);
      }
    });
    return () => {
      active = false;
    };
  }, [language]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/settings" as any);
    }
  };

  const performClearJournal = async () => {
    if (isResettingJournal) return;
    setIsResettingJournal(true);
    setJournalResetNotice(null);
    try {
      await executeClearAllJournals({
        resetServerMeals: () => mealsApi.resetMeals(),
        clearLocalSyncQueue: clearJournalSyncQueueForCurrentAccount,
        clearLocalJournals: () => journalRepository.clearAllJournals(),
        resetStoreState: () => {
          const today = getTodayDateKey();
          useJournalStore.setState({
            journals: {
              [today]: {
                date: today,
                targetCalories: personalization.targetCalories || 1950,
                entries: [],
              },
            },
            activeDate: today,
            lastUndoAction: null,
            recentConsumedHistory: [],
            hasOlderHistory: false,
            storageError: null,
            loadedDates: { [today]: true },
          });
        },
      });
      setJournalResetNotice({
        tone: "ok",
        text: t("accountData.clearSuccess"),
      });
    } catch (err: any) {
      setJournalResetNotice({
        tone: "err",
        text: err?.message || t("accountData.clearError"),
      });
    } finally {
      setIsResettingJournal(false);
    }
  };

  const handleClearJournal = () => {
    confirmDestructive(
      t("accountData.clearConfirmTitle"),
      t("accountData.clearConfirmBody"),
      t("accountData.clearConfirmBtn"),
      () => {
        void performClearJournal();
      }
    );
  };

  const openDeleteModal = () => {
    setConfirmPhrase("");
    setPasswordInput("");
    setConfirmEmailInput("");
    setAckChecked(false);
    setDeleteError(null);
    setDeleteModalVisible(true);
  };

  const canSubmitDeletion =
    ackChecked &&
    confirmPhrase.trim().toUpperCase() === policy.confirmationPhrase &&
    (hasPassword
      ? passwordInput.trim().length > 0
      : confirmEmailInput.trim().toLowerCase() === (user?.email || "").trim().toLowerCase());

  const handleConfirmDeleteAccount = async () => {
    if (isDeletingAccount) return;
    setDeleteError(null);

    if (!ackChecked) {
      setDeleteError(t("accountData.errAck"));
      return;
    }
    if (confirmPhrase.trim().toUpperCase() !== policy.confirmationPhrase) {
      setDeleteError(t("accountData.errPhrase", { phrase: policy.confirmationPhrase }));
      return;
    }
    if (hasPassword && !passwordInput.trim()) {
      setDeleteError(t("accountData.errPassword"));
      return;
    }
    if (
      !hasPassword &&
      confirmEmailInput.trim().toLowerCase() !== (user?.email || "").trim().toLowerCase()
    ) {
      setDeleteError(t("accountData.errEmail"));
      return;
    }

    setIsDeletingAccount(true);
    const res = await deleteAccount({
      confirmation: confirmPhrase.trim(),
      ...(hasPassword
        ? { password: passwordInput }
        : { confirmEmail: confirmEmailInput.trim() }),
    });
    setIsDeletingAccount(false);

    if (!res.success) {
      setDeleteError(res.error || t("accountData.errDelete"));
      return;
    }

    setDeleteModalVisible(false);
    showAlert(
      t("accountData.deletedTitle"),
      res.message || t("accountData.deletedBody"),
      { tone: "success", icon: "checkCircle" }
    );
    router.replace("/(auth)/get-started");
  };

  const authLabel = user?.googleLinked
    ? hasPassword
      ? t("accountData.authEmailPassGoogle")
      : t("accountData.authGoogle")
    : t("accountData.authEmailPass");

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header onBack={handleBack} title={t("accountData.title")} />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="gap-4">
          {/* Privacy & Security Summary */}
          <FadeInView index={0}>
            <Surface>
              <View className="flex-row items-center justify-between gap-2 mb-3">
                <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                  <RowIcon icon="lock" tone="accent" />
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-[16px] text-ink">
                      {t("accountData.privacyTitle")}
                    </AppText>
                    <AppText weight="medium" className="text-xs text-muted mt-0.5" numberOfLines={1}>
                      {user?.email || t("accountData.activeAccount")}
                    </AppText>
                  </View>
                </View>
                <StatusPill label={t("accountData.activeSession")} tone="good" />
              </View>

              <View className="bg-card-2 border border-line rounded-2xl p-3.5 gap-2">
                <View className="flex-row items-center justify-between gap-2">
                  <AppText weight="medium" className="text-xs text-muted">
                    {t("accountData.authMethod")}
                  </AppText>
                  <AppText weight="bold" className="text-xs text-ink">
                    {authLabel}
                  </AppText>
                </View>
              </View>
            </Surface>
          </FadeInView>

          {journalResetNotice && (
            <View
              className={`p-3.5 rounded-[18px] border flex-row items-center justify-between gap-3 flex-wrap ${
                journalResetNotice.tone === "ok"
                  ? "bg-primary-light border-selected-line"
                  : "bg-bad-soft border-bad/30"
              }`}
            >
              <AppText
                weight="semibold"
                className={`text-xs flex-1 min-w-[160px] ${
                  journalResetNotice.tone === "ok" ? "text-primary-text" : "text-bad"
                }`}
              >
                {journalResetNotice.text}
              </AppText>
              {journalResetNotice.tone === "err" && (
                <PillButton
                  label={isResettingJournal ? t("accountData.retrying") : t("accountData.retry")}
                  variant="soft"
                  size="sm"
                  onPress={() => void performClearJournal()}
                  disabled={isResettingJournal}
                />
              )}
            </View>
          )}

          {/* Backup, Recalibrate, Clear Journal */}
          <FadeInView index={1}>
            <Surface dense>
              <ListRow
                first
                onPress={() => setBackupModalVisible(true)}
                accessibilityLabel={t("accountData.backupA11y")}
                leading={<RowIcon icon="download" tone="accent" />}
                title={t("accountData.backupTitle")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                onPress={() => router.push("/(onboarding)")}
                accessibilityLabel={t("accountData.recalibrate")}
                leading={<RowIcon icon="refresh" tone="plain" />}
                title={t("accountData.recalibrate")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                last
                onPress={handleClearJournal}
                accessibilityLabel={t("accountData.clearJournal")}
                leading={<RowIcon icon="trash" tone="plain" />}
                title={isResettingJournal ? t("accountData.clearingJournal") : t("accountData.clearJournal")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />
            </Surface>
          </FadeInView>

          {/* Separated Permanent Account Deletion */}
          <FadeInView index={2}>
            <Surface>
              <AppText weight="semibold" className="text-[15px] text-bad mb-1">
                {t("accountData.deleteSectionTitle")}
              </AppText>
              <AppText weight="medium" className="text-xs text-muted leading-relaxed mb-3">
                {t("accountData.deleteSectionBody")}
              </AppText>
              <PillButton
                label={t("accountData.deleteBtn")}
                variant="plain"
                onPress={openDeleteModal}
                accessibilityLabel={t("accountData.deleteBtnA11y")}
              />
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>

      <AccountBackupSheet
        visible={backupModalVisible}
        onClose={() => setBackupModalVisible(false)}
      />

      {/* Authenticated Account Deletion Modal */}
      <ModalSheet
        visible={deleteModalVisible}
        onClose={() => !isDeletingAccount && setDeleteModalVisible(false)}
        dismissible={!isDeletingAccount}
        variant="sheet"
        accessibilityLabel={t("accountData.deleteModalTitle")}
        contentClassName="w-full max-w-lg bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
          <View className="px-5 pt-2 flex-shrink-0">
            <CardHead
              title={t("accountData.deleteModalTitle")}
              caption={t("accountData.deleteModalCaption")}
              right={
                <RingButton
                  icon="close"
                  disabled={isDeletingAccount}
                  onPress={() => !isDeletingAccount && setDeleteModalVisible(false)}
                  accessibilityLabel={t("accountData.closeA11y")}
                />
              }
            />
          </View>

          <ScrollView
            style={{ flexShrink: 1, minHeight: 0 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View className="gap-3">
              {deleteError && (
                <View className="p-3 bg-bad-soft rounded-2xl border border-bad/30">
                  <AppText weight="semibold" className="text-xs text-bad">
                    {deleteError}
                  </AppText>
                </View>
              )}

              <View className="p-3.5 rounded-2xl bg-card-2 border border-line gap-1.5">
                <AppText weight="bold" className="text-xs text-ink">
                  {t("accountData.deletedDataHeading")}
                </AppText>
                {policy.deletedData.map((line) => (
                  <AppText key={line} weight="medium" className="text-[12px] text-muted leading-snug">
                    · {line}
                  </AppText>
                ))}
              </View>

              <View className="p-3.5 rounded-2xl bg-card-2 border border-line gap-1.5">
                <AppText weight="bold" className="text-xs text-ink">
                  {t("accountData.retainedDataHeading")}
                </AppText>
                {policy.retainedData.map((line) => (
                  <AppText key={line} weight="medium" className="text-[12px] text-muted leading-snug">
                    · {line}
                  </AppText>
                ))}
                <AppText weight="semibold" className="text-[12px] text-ink mt-1">
                  {t("accountData.timeframeLabel", { timeframe: policy.timeframe })}
                </AppText>
              </View>

              <ColorBlock tone="amber">
                <AppText weight="semibold" className="text-xs text-ink leading-snug">
                  {policy.subscriptionNotice}
                </AppText>
              </ColorBlock>

              {hasPassword ? (
                <View>
                  <AppText weight="semibold" className="text-xs text-muted mb-1.5">
                    {t("accountData.passwordLabel", { email: user?.email || "" })}
                  </AppText>
                  <TextInput
                    value={passwordInput}
                    onChangeText={setPasswordInput}
                    secureTextEntry
                    placeholder={t("accountData.passwordPlaceholder")}
                    placeholderTextColor={colors.placeholder}
                    keyboardAppearance={colors.keyboardAppearance}
                    editable={!isDeletingAccount}
                    className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-sm"
                    style={{ fontFamily: "Urbanist-SemiBold", includeFontPadding: false }}
                    accessibilityLabel={t("accountData.passwordA11y")}
                  />
                </View>
              ) : (
                <View>
                  <AppText weight="semibold" className="text-xs text-muted mb-1.5">
                    {t("accountData.emailLabel", { email: user?.email || "" })}
                  </AppText>
                  <TextInput
                    value={confirmEmailInput}
                    onChangeText={setConfirmEmailInput}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    placeholder={user?.email || t("auth.login.identifierPlaceholder")}
                    placeholderTextColor={colors.placeholder}
                    keyboardAppearance={colors.keyboardAppearance}
                    editable={!isDeletingAccount}
                    className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-sm"
                    style={{ fontFamily: "Urbanist-SemiBold", includeFontPadding: false }}
                    accessibilityLabel={t("accountData.emailA11y")}
                  />
                </View>
              )}

              <View>
                <AppText weight="semibold" className="text-xs text-muted mb-1.5">
                  {t("accountData.phraseLabel", { phrase: policy.confirmationPhrase })}
                </AppText>
                <TextInput
                  value={confirmPhrase}
                  onChangeText={setConfirmPhrase}
                  autoCapitalize="characters"
                  placeholder={policy.confirmationPhrase}
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  editable={!isDeletingAccount}
                  className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-sm"
                  style={{ fontFamily: "Urbanist-Bold", includeFontPadding: false }}
                  accessibilityLabel={t("accountData.phraseA11y", { phrase: policy.confirmationPhrase })}
                />
              </View>

              <PressableScale
                onPress={() => setAckChecked((prev) => !prev)}
                disabled={isDeletingAccount}
                className="min-h-[44px] flex-row items-center gap-3 p-3 rounded-2xl border border-line bg-card-2"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ackChecked }}
                accessibilityLabel={t("accountData.ackA11y")}
              >
                <View
                  className={`w-5 h-5 rounded-md border items-center justify-center ${
                    ackChecked ? "bg-bad-solid border-bad-solid" : "bg-card border-line-2"
                  }`}
                >
                  {ackChecked && <LineIcon name="check" size={14} color={colors.onBadSolid} strokeWidth={2.5} />}
                </View>
                <AppText weight="medium" className="text-xs text-ink flex-1 leading-snug">
                  {t("accountData.ackText")}
                </AppText>
              </PressableScale>

              <View className="flex-row gap-2.5 pt-1">
                <PillButton
                  label={t("accountData.cancel")}
                  onPress={() => setDeleteModalVisible(false)}
                  disabled={isDeletingAccount}
                  className="flex-1"
                />
                <PillButton
                  label={isDeletingAccount ? t("accountData.deleting") : t("accountData.deletePermanent")}
                  variant="danger"
                  onPress={() => void handleConfirmDeleteAccount()}
                  disabled={isDeletingAccount || !canSubmitDeletion}
                  className="flex-1"
                  accessibilityLabel={t("accountData.deleteConfirmA11y")}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </ModalSheet>
    </ScreenWrapper>
  );
}
