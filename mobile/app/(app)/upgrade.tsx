import React, { useState, useEffect } from "react";
import {
  View,
  ScrollView,
  Platform,
  Linking,
  RefreshControl,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  FadeInView,
  Header,
  ModalSheet,
  PressableScale,
  Surface,
  CardHead,
  StatusPill,
  ColorBlock,
  ListRow,
  RowIcon,
  PillButton,
  RingButton,
  LineIcon,
} from "@/components/ui";
import { useTheme } from "@/components/ThemeProvider";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { Mascot } from "@/components/ui/Mascot";
import {
  PlanId,
  SubscriptionStatus,
} from "@/lib/subscriptionDomain";
import { useTranslation } from "@/lib/i18n";
import { showAlert } from "@/lib/confirm";

export default function UpgradeScreen() {
  const router = useRouter();
  const { t, localeTag } = useTranslation();
  const { colors, isDark } = useTheme();
  const { checkout, session_id } = useLocalSearchParams<{ checkout?: string; session_id?: string }>();

  const {
    status,
    isPremium,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    paymentReadiness,
    pendingSessionId,
    checkoutUrl,
    planId,
    isLoading,
    isUpgrading,
    fetchStatus,
    upgradePlan,
    verifyCheckoutSession,
    cancelSubscription,
    restorePurchases,
  } = useSubscriptionStore();

  const [selectedPlan, setSelectedPlan] = useState<PlanId>("annual");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await fetchStatus();
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const returnedSessionId = checkout === "success" && typeof session_id === "string" &&
    /^cs_live_[A-Za-z0-9_]{1,235}$/.test(session_id) ? session_id : null;
  const sessionToVerify = returnedSessionId ?? (checkout === "cancelled" ? null : pendingSessionId);
  const statusInfo = (() => {
    switch (status as SubscriptionStatus) {
      case "premium_active":
        return cancelAtPeriodEnd
          ? { label: t("upgrade.status.activeCancelLabel"), badgeVariant: "warning" as const, description: t("upgrade.status.activeCancelDesc") }
          : { label: t("upgrade.status.activeLabel"), badgeVariant: "success" as const, description: t("upgrade.status.activeDesc") };
      case "canceled":
        return { label: t("upgrade.status.canceledLabel"), badgeVariant: "warning" as const, description: t("upgrade.status.canceledDesc") };
      case "pending_verification":
        return { label: t("upgrade.status.pendingLabel"), badgeVariant: "warning" as const, description: t("upgrade.status.pendingDesc") };
      case "payment_failed":
        return { label: t("upgrade.status.failedLabel"), badgeVariant: "error" as const, description: t("upgrade.status.failedDesc") };
      case "expired":
        return { label: t("upgrade.status.expiredLabel"), badgeVariant: "neutral" as const, description: t("upgrade.status.expiredDesc") };
      case "revoked":
        return { label: t("upgrade.status.revokedLabel"), badgeVariant: "error" as const, description: t("upgrade.status.revokedDesc") };
      case "free":
      default:
        return { label: t("upgrade.status.freeLabel"), badgeVariant: "neutral" as const, description: t("upgrade.status.freeDesc") };
    }
  })();
  const selectedPlanName =
    selectedPlan === "monthly"
      ? t("upgrade.planMonthlyName")
      : selectedPlan === "annual"
      ? t("upgrade.planAnnualName")
      : t("upgrade.planLifetimeName");
  const canChoosePlan = !isPremium && paymentReadiness.liveCheckoutAvailable;

  const openCheckout = async (url: string) => {
    setErrorMessage(null);
    try {
      await Linking.openURL(url);
      setSuccessMessage(t("upgrade.openStripeToast"));
    } catch {
      setSuccessMessage(null);
      setErrorMessage(t("upgrade.openStripeErr"));
    }
  };

  const handleUpgrade = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!canChoosePlan) return;
    const result = await upgradePlan(selectedPlan, "stripe");
    if (!result.success) {
      setErrorMessage(result.error || t("upgrade.errStartCheckout"));
      return;
    }

    if (result.checkoutUrl) {
      await openCheckout(result.checkoutUrl);
      return;
    }

    setSuccessMessage(result.message || t("upgrade.pendingVerifyToast"));
  };

  const handleVerifyPending = async () => {
    if (!sessionToVerify) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    const res = await verifyCheckoutSession(sessionToVerify, planId ?? selectedPlan);
    if (res.success) {
      setSuccessMessage(res.message || t("upgrade.verifySuccess"));
    } else {
      setErrorMessage(res.error || t("upgrade.verifyErr"));
    }
  };

  const handleCancelAutoRenew = async () => {
    setCancelModalVisible(false);
    setErrorMessage(null);
    const result = await cancelSubscription("User requested cancellation via settings");
    if (result.success) {
      setSuccessMessage(t("upgrade.cancelSuccess"));
    } else {
      setErrorMessage(result.error || t("upgrade.cancelErr"));
    }
  };

  const handleRestore = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    const result = await restorePurchases();
    if (result.restored) {
      setSuccessMessage(result.message);
    } else {
      if (Platform.OS === "web") {
        setErrorMessage(result.message);
      } else {
        showAlert(t("upgrade.restoreAlertTitle"), result.message, {
          tone: "info",
          icon: "info",
        });
      }
    }
  };

  const COMPARISON_ROWS = [
    {
      feature: t("upgrade.compEat"),
      free: t("upgrade.valIncluded"),
      premium: t("upgrade.valIncluded"),
    },
    {
      feature: t("upgrade.compMacros"),
      free: t("upgrade.valBasic"),
      premium: t("upgrade.valFullFiber"),
    },
    {
      feature: t("upgrade.compRecipes"),
      free: t("upgrade.valStandard"),
      premium: t("upgrade.valFullCatalog"),
    },
    {
      feature: t("upgrade.compAnalytics"),
      free: false,
      premium: true,
    },
    {
      feature: t("upgrade.compPlanner"),
      free: false,
      premium: true,
    },
    {
      feature: t("upgrade.compBudget"),
      free: false,
      premium: true,
    },
    {
      feature: t("upgrade.compExport"),
      free: false,
      premium: true,
    },
  ];

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-canvas">
      <Header
        onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)/profile")}
        title={t("upgrade.title")}
        rightComponent={
          <PillButton
            label={t("upgrade.restoreBtn")}
            size="sm"
            variant="ghost"
            onPress={handleRestore}
            disabled={isLoading || isUpgrading}
            accessibilityLabel={t("upgrade.restoreA11y")}
          />
        }
      />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 64 : 112 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View className="max-w-3xl mx-auto w-full gap-4">
          {/* Current Membership Status Card */}
          <FadeInView index={0}>
            <Surface>
              <View className="flex-row items-center justify-between flex-wrap gap-3">
                <View className="flex-row items-center gap-3 flex-1 min-w-[200px]">
                  <RowIcon tone={isPremium ? "amber" : "green"}>
                    <LineIcon
                      name="crown"
                      size={18}
                      color={isPremium ? colors.warn : colors.primary}
                    />
                  </RowIcon>
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-2 flex-wrap">
                      <AppText weight="semibold" className="text-[15px] text-ink">
                        {t("upgrade.membershipStatusTitle")}
                      </AppText>
                      <StatusPill
                        tone={
                          statusInfo.badgeVariant === "success"
                            ? "ok"
                            : statusInfo.badgeVariant === "warning"
                            ? "warn"
                            : "neutral"
                        }
                        label={statusInfo.label}
                      />
                    </View>
                    <AppText weight="regular" className="text-xs text-muted mt-0.5">
                      {statusInfo.description}
                    </AppText>
                  </View>
                </View>

                {!isPremium && !currentPeriodEnd && (
                  <Mascot
                    pose="heart"
                    size={64}
                    motion="welcome"
                    bubbleText={
                      sessionToVerify
                        ? t("tunas.bubble.upgradePending")
                        : t("tunas.bubble.upgradeFree")
                    }
                    bubbleAlign="right"
                    touchFeedback
                  />
                )}

                {currentPeriodEnd && (
                  <View className="items-end">
                    <AppText weight="medium" className="text-[11px] text-muted">
                      {cancelAtPeriodEnd ? t("upgrade.accessEnds") : t("upgrade.nextRenewal")}
                    </AppText>
                    <AppText
                      weight="semibold"
                      className="text-xs text-ink mt-0.5"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {new Date(currentPeriodEnd).toLocaleDateString(localeTag, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </AppText>
                  </View>
                )}
              </View>

              {isPremium && planId !== "lifetime" && !cancelAtPeriodEnd && (
                <View className="mt-3.5 pt-3.5 border-t border-line flex-row items-center justify-between flex-wrap gap-2">
                  <AppText weight="regular" className="text-xs text-muted flex-1">
                    {t("upgrade.autoRenewNote")}
                  </AppText>
                  <PillButton
                    label={t("upgrade.manageSubBtn")}
                    size="sm"
                    variant="soft"
                    onPress={() => setCancelModalVisible(true)}
                    accessibilityLabel={t("upgrade.cancelAutoRenewA11y")}
                  />
                </View>
              )}
            </Surface>
          </FadeInView>

          {!isPremium && !isLoading && !canChoosePlan && !sessionToVerify && (
            <FadeInView duration={220} translateY={4}>
              <Surface className="py-3 px-4 bg-card-2 border-line">
                <AppText weight="medium" className="text-xs text-muted">
                  {t("upgrade.onlineUnavailable")}
                </AppText>
              </Surface>
            </FadeInView>
          )}

          {/* Feedback Banners */}
          {successMessage && (
            <FadeInView duration={220} translateY={4}>
              <Surface className="py-3.5 px-4 bg-good-soft border-selected-line">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1">
                    <LineIcon name="check" size={16} color={colors.good} />
                    <AppText weight="semibold" className="text-xs text-good flex-1">
                      {successMessage}
                    </AppText>
                  </View>
                  <RingButton onPress={() => setSuccessMessage(null)} accessibilityLabel={t("upgrade.closeMsgA11y")}>
                    <LineIcon name="close" size={14} color={colors.good} />
                  </RingButton>
                </View>
              </Surface>
            </FadeInView>
          )}

          {errorMessage && (
            <FadeInView duration={220} translateY={4}>
              <Surface className="py-3.5 px-4 bg-bad-soft border-bad/30">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1">
                    <LineIcon name="alert" size={16} color={colors.bad} />
                    <AppText weight="semibold" className="text-xs text-bad flex-1">
                      {errorMessage}
                    </AppText>
                  </View>
                  <RingButton onPress={() => setErrorMessage(null)} accessibilityLabel={t("upgrade.closeMsgA11y")}>
                    <LineIcon name="close" size={14} color={colors.bad} />
                  </RingButton>
                </View>
              </Surface>
            </FadeInView>
          )}

          {/* Pending Stripe Verification Card */}
          {sessionToVerify && !isPremium && (
            <Surface className="py-3.5 px-4">
              <View className="flex-row items-center justify-between flex-wrap gap-3">
                <View className="flex-1 min-w-[200px]">
                  <AppText weight="semibold" className="text-[13.5px] text-ink">
                    {t("upgrade.pendingStripeTitle")}
                  </AppText>
                  <AppText weight="regular" className="text-xs text-muted mt-0.5">
                    {t("upgrade.pendingStripeDesc")}
                  </AppText>
                </View>
                {checkoutUrl && sessionToVerify === pendingSessionId && (
                  <PillButton
                    label={t("upgrade.reopenBtn")}
                    variant="soft"
                    size="sm"
                    onPress={() => void openCheckout(checkoutUrl)}
                    disabled={isUpgrading}
                  />
                )}
                <PillButton
                  label={isUpgrading ? t("upgrade.verifyingBtn") : t("upgrade.verifyPaymentBtn")}
                  variant="primary"
                  size="sm"
                  onPress={handleVerifyPending}
                  disabled={isUpgrading}
                />
              </View>
            </Surface>
          )}

          {canChoosePlan && (
          <>
          <FadeInView index={1}>
            <View className="flex-col sm:flex-row gap-3.5">
              {/* Annual Plan */}
              <View className="flex-1">
                <ColorBlock
                  tone={selectedPlan === "annual" ? "green" : "mist"}
                  onPress={() => setSelectedPlan("annual")}
                  accessibilityLabel={t("upgrade.selectAnnualA11y")}
                >
                  <View className="flex-row items-center justify-between mb-2">
                    <AppText
                      weight="semibold"
                      className="text-xs uppercase tracking-wider"
                      style={{
                        color: selectedPlan === "annual" ? colors.blockGreenSub : colors.blockMistSub,
                      }}
                    >
                      {t("upgrade.annualBadge")}
                    </AppText>
                    <View
                      className="w-5 h-5 rounded-full items-center justify-center"
                      style={
                        selectedPlan === "annual"
                          ? { backgroundColor: colors.onPrimary }
                          : { borderWidth: 1, borderColor: colors.blockMistSub }
                      }
                    >
                      {selectedPlan === "annual" && (
                        <LineIcon name="check" size={12} color={colors.primary} />
                      )}
                    </View>
                  </View>

                  <AppText
                    weight="semibold"
                    className="text-3xl"
                    style={{
                      color: selectedPlan === "annual" ? colors.blockGreenFg : colors.blockMistFg,
                      fontVariant: ["tabular-nums"],
                      letterSpacing: -0.9,
                    }}
                  >
                    Rp 399.000
                    <AppText
                      weight="regular"
                      className="text-xs"
                      style={{
                        color: selectedPlan === "annual" ? colors.blockGreenSub : colors.blockMistSub,
                      }}
                    >
                      {" "}{t("upgrade.perYear")}
                    </AppText>
                  </AppText>

                  <AppText
                    weight="regular"
                    className="text-xs mt-1"
                    style={{
                      color: selectedPlan === "annual" ? colors.blockGreenSub : colors.blockMistSub,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {t("upgrade.annualDesc")}
                  </AppText>

                  <View
                    className="mt-4 pt-3 border-t gap-1.5"
                    style={{
                      borderTopColor:
                        selectedPlan === "annual"
                          ? isDark
                            ? "rgba(11, 25, 20, 0.18)"
                            : "rgba(255, 255, 255, 0.22)"
                          : colors.line,
                    }}
                  >
                    <AppText
                      weight="medium"
                      className="text-xs"
                      style={{
                        color: selectedPlan === "annual" ? colors.blockGreenFg : colors.blockMistFg,
                      }}
                    >
                      {t("upgrade.annualBullet1")}
                    </AppText>
                    <AppText
                      weight="medium"
                      className="text-xs"
                      style={{
                        color: selectedPlan === "annual" ? colors.blockGreenFg : colors.blockMistFg,
                      }}
                    >
                      {t("upgrade.annualBullet2")}
                    </AppText>
                  </View>
                </ColorBlock>
              </View>

              {/* Monthly Plan */}
              <View className="flex-1">
                <ColorBlock
                  tone={selectedPlan === "monthly" ? "green" : "mist"}
                  onPress={() => setSelectedPlan("monthly")}
                  accessibilityLabel={t("upgrade.selectMonthlyA11y")}
                >
                  <View className="flex-row items-center justify-between mb-2">
                    <AppText
                      weight="semibold"
                      className="text-xs uppercase tracking-wider"
                      style={{
                        color: selectedPlan === "monthly" ? colors.blockGreenSub : colors.blockMistSub,
                      }}
                    >
                      {t("upgrade.monthlyBadge")}
                    </AppText>
                    <View
                      className="w-5 h-5 rounded-full items-center justify-center"
                      style={
                        selectedPlan === "monthly"
                          ? { backgroundColor: colors.onPrimary }
                          : { borderWidth: 1, borderColor: colors.blockMistSub }
                      }
                    >
                      {selectedPlan === "monthly" && (
                        <LineIcon name="check" size={12} color={colors.primary} />
                      )}
                    </View>
                  </View>

                  <AppText
                    weight="semibold"
                    className="text-3xl"
                    style={{
                      color: selectedPlan === "monthly" ? colors.blockGreenFg : colors.blockMistFg,
                      fontVariant: ["tabular-nums"],
                      letterSpacing: -0.9,
                    }}
                  >
                    Rp 49.000
                    <AppText
                      weight="regular"
                      className="text-xs"
                      style={{
                        color: selectedPlan === "monthly" ? colors.blockGreenSub : colors.blockMistSub,
                      }}
                    >
                      {" "}{t("upgrade.perMonth")}
                    </AppText>
                  </AppText>

                  <AppText
                    weight="regular"
                    className="text-xs mt-1"
                    style={{
                      color: selectedPlan === "monthly" ? colors.blockGreenSub : colors.blockMistSub,
                    }}
                  >
                    {t("upgrade.monthlyDesc")}
                  </AppText>

                  <View
                    className="mt-4 pt-3 border-t gap-1.5"
                    style={{
                      borderTopColor:
                        selectedPlan === "monthly"
                          ? isDark
                            ? "rgba(11, 25, 20, 0.18)"
                            : "rgba(255, 255, 255, 0.22)"
                          : colors.line,
                    }}
                  >
                    <AppText
                      weight="medium"
                      className="text-xs"
                      style={{
                        color: selectedPlan === "monthly" ? colors.blockGreenFg : colors.blockMistFg,
                      }}
                    >
                      {t("upgrade.monthlyBullet1")}
                    </AppText>
                    <AppText
                      weight="medium"
                      className="text-xs"
                      style={{
                        color: selectedPlan === "monthly" ? colors.blockGreenFg : colors.blockMistFg,
                      }}
                    >
                      {t("upgrade.monthlyBullet2")}
                    </AppText>
                  </View>
                </ColorBlock>
              </View>
            </View>
          </FadeInView>

          {/* Primary Action Button */}
          <FadeInView index={2}>
            <Surface className="py-4 px-5 flex-col sm:flex-row sm:items-center justify-between gap-3">
              <View className="flex-1">
                <AppText weight="semibold" className="text-sm text-ink">
                  {selectedPlanName}
                </AppText>
                <AppText weight="regular" className="text-xs text-muted mt-0.5">
                  {t("upgrade.stripeProcessedNote")}
                </AppText>
              </View>
              <PillButton
                label={isUpgrading ? t("upgrade.processingBtn") : t("upgrade.continuePaymentBtn")}
                variant="primary"
                onPress={handleUpgrade}
                disabled={isUpgrading || isLoading}
                accessibilityLabel={t("upgrade.checkoutA11y", { plan: selectedPlanName })}
              />
            </Surface>
          </FadeInView>

          </>
          )}

          {/* Feature Comparison Matrix */}
          <FadeInView index={3}>
            <Surface>
              <CardHead
                title={t("upgrade.comparisonTitle")}
                subtitle={t("upgrade.comparisonSubtitle")}
                right={
                  <View className="flex-row items-center gap-1.5 sm:gap-5">
                    <AppText weight="semibold" className="text-[11px] sm:text-xs text-muted w-12 sm:w-16 text-center">
                      {t("upgrade.freeCol")}
                    </AppText>
                    <AppText weight="bold" className="text-[11px] sm:text-xs text-primary w-16 sm:w-20 text-center">
                      {t("upgrade.premiumCol")}
                    </AppText>
                  </View>
                }
              />

              {COMPARISON_ROWS.map((row, index) => (
                <ListRow
                  key={index}
                  first={index === 0}
                  last={index === COMPARISON_ROWS.length - 1}
                  title={row.feature}
                  right={
                    <View className="flex-row items-center gap-1.5 sm:gap-5 flex-shrink-0">
                      <View className="w-12 sm:w-16 items-center justify-center">
                        {typeof row.free === "string" ? (
                          <AppText weight="regular" className="text-[11px] sm:text-xs text-muted text-center">
                            {row.free}
                          </AppText>
                        ) : row.free ? (
                          <LineIcon name="check" size={15} color={colors.primary} />
                        ) : (
                          <LineIcon name="close" size={14} color={colors.iconMuted} />
                        )}
                      </View>

                      <View className="w-16 sm:w-20 items-center justify-center">
                        {typeof row.premium === "string" ? (
                          <AppText weight="semibold" className="text-[11px] sm:text-xs text-primary text-center">
                            {row.premium}
                          </AppText>
                        ) : row.premium ? (
                          <LineIcon name="check" size={16} color={colors.primary} />
                        ) : (
                          <LineIcon name="close" size={14} color={colors.iconMuted} />
                        )}
                      </View>
                    </View>
                  }
                />
              ))}
            </Surface>
          </FadeInView>

          {/* Transparent Subscription Policy */}
          <FadeInView index={4}>
            <Surface className="bg-card-2">
              <AppText weight="medium" className="text-[12px] text-muted leading-relaxed">
                {t("upgrade.policyFooter")}
              </AppText>
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>

      {/* Cancellation Confirmation Dialog */}
      <ModalSheet
        visible={cancelModalVisible}
        onClose={() => setCancelModalVisible(false)}
        variant="dialog"
        showHandle={false}
        accessibilityLabel={t("upgrade.cancelAutoRenewA11y")}
        contentClassName="w-full max-w-[380px] bg-card rounded-[24px] border border-line p-5"
        contentStyle={{ boxShadow: colors.surfaceShadow } as any}
      >
        <AppText weight="semibold" className="text-lg text-ink mb-1.5">
          {t("upgrade.cancelModalTitle")}
        </AppText>
        <AppText weight="regular" className="text-xs text-muted leading-relaxed mb-5">
          {t("upgrade.cancelModalBody")}
        </AppText>

        <View className="flex-row justify-end gap-2.5">
          <PillButton
            label={t("upgrade.keepBtn")}
            variant="soft"
            onPress={() => setCancelModalVisible(false)}
          />
          <PressableScale
            onPress={handleCancelAutoRenew}
            className="px-4 min-h-[44px] rounded-full bg-bad-solid items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={t("upgrade.confirmCancelA11y")}
          >
            <AppText weight="semibold" className="text-xs text-on-bad-solid">
              {t("upgrade.confirmCancelBtn")}
            </AppText>
          </PressableScale>
        </View>
      </ModalSheet>
    </ScreenWrapper>
  );
}
