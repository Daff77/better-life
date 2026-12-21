import { create } from "zustand";
import {
  MembershipTier,
  SubscriptionStatus,
  PlanId,
  Entitlement,
  FREE_ENTITLEMENTS,
  PREMIUM_ENTITLEMENTS,
  isEntitled as checkIsEntitled,
  BillingProvider,
} from "../lib/subscriptionDomain";
import {
  subscriptionApi,
  PaymentReadiness,
  DEFAULT_PAYMENT_READINESS,
} from "../lib/api/subscriptionApi";
import { sessionStorage } from "../lib/sessionStorage";
import { accountRevision } from "../lib/accountScope";

import { getCurrentLanguage } from "@/lib/i18n";

const msg = (id: string, en: string) => (getCurrentLanguage() === "en" ? en : id);
const getChangedAccount = () => ({
  success: false,
  error: msg("Akun aktif berubah. Silakan ulangi.", "Active account changed. Please try again."),
});

interface SubscriptionState {
  tier: MembershipTier;
  status: SubscriptionStatus;
  isPremium: boolean;
  planId: PlanId | null;
  billingProvider: BillingProvider | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  entitlements: readonly Entitlement[];
  paymentReadiness: PaymentReadiness;
  pendingSessionId: string | null;
  checkoutUrl: string | null;
  isLoading: boolean;
  isUpgrading: boolean;
  error: string | null;

  fetchStatus: () => Promise<void>;
  upgradePlan: (
    planId: PlanId,
    provider?: BillingProvider
  ) => Promise<{
    success: boolean;
    error?: string;
    checkoutUrl?: string;
    sessionId?: string;
    message?: string;
  }>;
  verifyCheckoutSession: (
    sessionId: string,
    planId: PlanId
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  cancelSubscription: (reason?: string) => Promise<{ success: boolean; error?: string }>;
  restorePurchases: () => Promise<{ restored: boolean; message: string }>;
  hasEntitlement: (entitlement: Entitlement) => boolean;
  resetState: () => void;
}

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  tier: "free",
  status: "free",
  isPremium: false,
  planId: null,
  billingProvider: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  entitlements: FREE_ENTITLEMENTS,
  paymentReadiness: DEFAULT_PAYMENT_READINESS,
  pendingSessionId: null,
  checkoutUrl: null,
  isLoading: false,
  isUpgrading: false,
  error: null,

  fetchStatus: async () => {
    const revision = accountRevision();
    set({ isLoading: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      if (revision !== accountRevision()) return;
      const token = session?.token || null;
      const [data, catalog] = await Promise.all([
        subscriptionApi.getStatus(token),
        subscriptionApi.getCatalogAndReadiness(),
      ]);
      if (revision !== accountRevision()) return;

      set({
        tier: data.tier,
        status: data.status,
        isPremium: data.isPremium,
        planId: data.planId ?? null,
        billingProvider: data.billingProvider ?? null,
        currentPeriodEnd: data.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
        entitlements: data.entitlements || (data.isPremium ? PREMIUM_ENTITLEMENTS : FREE_ENTITLEMENTS),
        paymentReadiness: catalog.paymentReadiness,
        isLoading: false,
      });
    } catch (err: any) {
      if (revision !== accountRevision()) return;
      set({
        isLoading: false,
        error: err.message || msg("Gagal memuat status langganan.", "Failed to load subscription status."),
      });
    }
  },

  upgradePlan: async (planId: PlanId, explicitProvider?: BillingProvider) => {
    const revision = accountRevision();
    set({ isUpgrading: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      if (revision !== accountRevision()) return getChangedAccount();
      const token = session?.token || null;
      const readiness = get().paymentReadiness;
      if (!readiness.liveCheckoutAvailable ||
          (explicitProvider && explicitProvider !== "stripe")) {
        throw new Error(msg("Pembayaran online belum tersedia saat ini.", "Online payments are currently unavailable."));
      }
      const res = await subscriptionApi.checkout(planId, "stripe", token);
      if (revision !== accountRevision()) return getChangedAccount();
      if (res.sandboxMode || res.sessionId?.startsWith("cs_test_")) {
        throw new Error(msg("Pembayaran online belum tersedia saat ini.", "Online payments are currently unavailable."));
      }

      set({
        tier: res.subscription.tier,
        status: res.subscription.status,
        isPremium: res.subscription.isPremium,
        planId: res.subscription.planId ?? planId,
        billingProvider: res.subscription.billingProvider ?? "stripe",
        currentPeriodEnd: res.subscription.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: Boolean(res.subscription.cancelAtPeriodEnd),
        entitlements: res.subscription.entitlements,
        pendingSessionId: res.sessionId ?? null,
        checkoutUrl: res.checkoutUrl ?? null,
        isUpgrading: false,
        error: null,
      });

      return {
        success: true,
        checkoutUrl: res.checkoutUrl,
        sessionId: res.sessionId,
        message: res.message,
      };
    } catch (err: any) {
      if (revision !== accountRevision()) return getChangedAccount();
      const errorMsg = err.message || msg("Gagal memulai proses pembayaran.", "Could not start payment checkout.");
      set({ isUpgrading: false, error: errorMsg });
      return { success: false, error: errorMsg };
    }
  },

  verifyCheckoutSession: async (sessionId: string, planId: PlanId) => {
    const revision = accountRevision();
    set({ isUpgrading: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      if (revision !== accountRevision()) return getChangedAccount();
      const token = session?.token || null;
      const res = await subscriptionApi.verify(sessionId, "stripe", planId, token);
      if (revision !== accountRevision()) return getChangedAccount();

      set({
        tier: res.subscription.tier,
        status: res.subscription.status,
        isPremium: res.subscription.isPremium,
        planId: res.subscription.planId ?? planId,
        billingProvider: res.subscription.billingProvider ?? "stripe",
        currentPeriodEnd: res.subscription.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: Boolean(res.subscription.cancelAtPeriodEnd),
        entitlements: res.subscription.entitlements,
        pendingSessionId: res.subscription.isPremium ? null : sessionId,
        isUpgrading: false,
        error: null,
      });

      return { success: true, message: res.message };
    } catch (err: any) {
      if (revision !== accountRevision()) return getChangedAccount();
      const errorMsg = err.message || msg("Pembayaran belum terverifikasi.", "Payment is not verified yet.");
      set({ isUpgrading: false, error: errorMsg });
      return { success: false, error: errorMsg };
    }
  },

  cancelSubscription: async (reason?: string) => {
    const revision = accountRevision();
    set({ isLoading: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      if (revision !== accountRevision()) return getChangedAccount();
      const token = session?.token || null;
      const res = await subscriptionApi.cancel(reason, token);
      if (revision !== accountRevision()) return getChangedAccount();

      set({
        tier: res.subscription.tier,
        status: res.subscription.status,
        isPremium: res.subscription.isPremium,
        cancelAtPeriodEnd: true,
        isLoading: false,
      });

      return { success: true };
    } catch (err: any) {
      if (revision !== accountRevision()) return getChangedAccount();
      const errorMsg = err.message || msg("Gagal membatalkan perpanjangan otomatis.", "Could not cancel auto-renewal.");
      set({ isLoading: false, error: errorMsg });
      return { success: false, error: errorMsg };
    }
  },

  restorePurchases: async () => {
    const revision = accountRevision();
    const switched = { restored: false, message: getChangedAccount().error };
    set({ isLoading: true, error: null });
    try {
      const session = await sessionStorage.getSession();
      if (revision !== accountRevision()) return switched;
      const token = session?.token || null;
      const provider = get().billingProvider || "stripe";
      const res = await subscriptionApi.restore(provider, token);
      if (revision !== accountRevision()) return switched;

      if (res.restored) {
        set({
          tier: res.statusResponse.tier,
          status: res.statusResponse.status,
          isPremium: res.statusResponse.isPremium,
          planId: res.statusResponse.planId ?? null,
          billingProvider: res.statusResponse.billingProvider ?? null,
          currentPeriodEnd: res.statusResponse.currentPeriodEnd ?? null,
          cancelAtPeriodEnd: res.statusResponse.cancelAtPeriodEnd,
          entitlements: res.statusResponse.entitlements,
        });
      }

      set({ isLoading: false });
      return { restored: res.restored, message: res.message };
    } catch (err: any) {
      if (revision !== accountRevision()) return switched;
      set({ isLoading: false, error: err.message });
      return { restored: false, message: err.message || msg("Tidak dapat terhubung ke server langganan.", "Cannot reach the subscription server.") };
    }
  },

  hasEntitlement: (entitlement: Entitlement) => {
    const { tier, status, currentPeriodEnd } = get();
    return checkIsEntitled(tier, status, currentPeriodEnd, entitlement);
  },

  resetState: () => {
    set({
      tier: "free",
      status: "free",
      isPremium: false,
      planId: null,
      billingProvider: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      entitlements: FREE_ENTITLEMENTS,
      paymentReadiness: DEFAULT_PAYMENT_READINESS,
      pendingSessionId: null,
      checkoutUrl: null,
      isLoading: false,
      isUpgrading: false,
      error: null,
    });
  },
}));
