export type MembershipTier = "free" | "premium";

export type SubscriptionStatus =
  | "free"
  | "pending_verification"
  | "premium_active"
  | "canceled"
  | "expired"
  | "payment_failed"
  | "revoked";

export type BillingProvider =
  | "stripe"
  | "apple_app_store"
  | "google_play"
  | "mock_sandbox"
  | "manual";

export type PlanId = "monthly" | "annual" | "lifetime";

export const Entitlement = {
  // Free tier entitlements (available to all users)
  FOOD_LOGGING: "FOOD_LOGGING",
  BASIC_NUTRITION: "BASIC_NUTRITION",
  STANDARD_RECIPES: "STANDARD_RECIPES",
  BASIC_DASHBOARD: "BASIC_DASHBOARD",
  BASIC_HISTORY: "BASIC_HISTORY",

  // Premium tier entitlements
  ADVANCED_ANALYTICS: "ADVANCED_ANALYTICS",
  NUTRITION_REPORTS: "NUTRITION_REPORTS",
  EXPORT_REPORTS: "EXPORT_REPORTS",
  PERSONALIZED_MEAL_PLAN: "PERSONALIZED_MEAL_PLAN",
  BUDGET_RECOMMENDATIONS: "BUDGET_RECOMMENDATIONS",
  PREMIUM_RECIPES: "PREMIUM_RECIPES",
  ADVANCED_TRENDS: "ADVANCED_TRENDS",
  AI_FOOD_PHOTO: "AI_FOOD_PHOTO",
} as const;

export type Entitlement = (typeof Entitlement)[keyof typeof Entitlement];

export const FREE_ENTITLEMENTS: readonly Entitlement[] = [
  Entitlement.FOOD_LOGGING,
  Entitlement.BASIC_NUTRITION,
  Entitlement.STANDARD_RECIPES,
  Entitlement.BASIC_DASHBOARD,
  Entitlement.BASIC_HISTORY,
] as const;

export const PREMIUM_ENTITLEMENTS: readonly Entitlement[] = [
  ...FREE_ENTITLEMENTS,
  Entitlement.ADVANCED_ANALYTICS,
  Entitlement.NUTRITION_REPORTS,
  Entitlement.EXPORT_REPORTS,
  Entitlement.PERSONALIZED_MEAL_PLAN,
  Entitlement.BUDGET_RECOMMENDATIONS,
  Entitlement.PREMIUM_RECIPES,
  Entitlement.ADVANCED_TRENDS,
  Entitlement.AI_FOOD_PHOTO,
] as const;

export const TIER_ENTITLEMENTS: Record<MembershipTier, readonly Entitlement[]> = {
  free: FREE_ENTITLEMENTS,
  premium: PREMIUM_ENTITLEMENTS,
};

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  badge?: string;
  interval: "month" | "year" | "lifetime";
  currency: string;
  priceAmount: number;
  formattedPrice: string;
  savingsPercentage?: number;
  description: string;
  features: string[];
}

export const SUBSCRIPTION_PLANS: Record<PlanId, SubscriptionPlan> = {
  monthly: {
    id: "monthly",
    name: "Paket bulanan",
    interval: "month",
    currency: "IDR",
    priceAmount: 49000,
    formattedPrice: "Rp 49.000 / month",
    description: "Flexible month-to-month access to all premium nutrition tools.",
    features: [
      "Advanced macronutrient and micronutrient analytics",
      "Weekly and monthly nutrition reports",
      "Personalized daily meal schedule generator",
      "Budget-aware meal recommendations",
      "Exclusive chef-curated premium recipe catalog",
      "Exportable nutrition report data",
    ],
  },
  annual: {
    id: "annual",
    name: "Paket tahunan",
    badge: "Save 32%",
    interval: "year",
    currency: "IDR",
    priceAmount: 399000,
    formattedPrice: "Rp 399.000 / year",
    savingsPercentage: 32,
    description: "Best value. Equivalent to Rp 33.250 / month, billed annually.",
    features: [
      "Everything in Monthly",
      "Save 32% compared to monthly billing",
      "Priority feature access and updates",
      "Long-term trend history and data exports",
    ],
  },
  lifetime: {
    id: "lifetime",
    name: "Paket seumur hidup",
    badge: "One-time",
    interval: "lifetime",
    currency: "IDR",
    priceAmount: 999000,
    formattedPrice: "Rp 999.000 one-time",
    description: "Pay once, keep full premium nutrition features permanently.",
    features: [
      "Unlimited lifetime access to all current and future premium features",
      "Zero recurring subscription fees",
      "VIP customer support",
    ],
  },
};

export interface SubscriptionStatusResponse {
  tier: MembershipTier;
  status: SubscriptionStatus;
  isPremium: boolean;
  planId?: PlanId | null;
  billingProvider?: BillingProvider | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd: boolean;
  entitlements: readonly Entitlement[];
  gracePeriodEndsAt?: string | null;
}

export function isEntitled(
  tier: MembershipTier,
  status: SubscriptionStatus,
  currentPeriodEndStr?: string | null,
  requiredEntitlement?: Entitlement
): boolean {
  if (!requiredEntitlement) return true;

  // Free entitlements are granted to everyone
  if (FREE_ENTITLEMENTS.includes(requiredEntitlement)) {
    return true;
  }

  // Premium entitlements require active status or canceled with period still in future
  const now = new Date();
  const periodEnd = currentPeriodEndStr ? new Date(currentPeriodEndStr) : null;
  const isWithinPeriod = periodEnd ? periodEnd.getTime() > now.getTime() : true;

  if (tier === "premium") {
    if (status === "premium_active") {
      return isWithinPeriod;
    }
    if (status === "canceled") {
      // Canceled auto-renew retains access until period ends
      return isWithinPeriod;
    }
  }

  return false;
}

export function getStatusDisplayLabel(
  status: SubscriptionStatus,
  cancelAtPeriodEnd?: boolean,
  lang: "id" | "en" = "id"
): {
  label: string;
  badgeVariant: "success" | "neutral" | "warning" | "error";
  description: string;
} {
  const isEn = lang === "en";
  switch (status) {
    case "premium_active":
      if (cancelAtPeriodEnd) {
        return {
          label: isEn ? "Ending at period end" : "Berakhir di akhir periode",
          badgeVariant: "warning",
          description: isEn
            ? "Your Premium access remains active until the end of the billing period."
            : "Akses Premium Anda berlaku hingga akhir periode tagihan.",
        };
      }
      return {
        label: isEn ? "Premium active" : "Premium aktif",
        badgeVariant: "success",
        description: isEn
          ? "All Premium features are active for your account."
          : "Semua fitur Premium tersedia untuk akun Anda.",
      };
    case "canceled":
      return {
        label: isEn ? "Auto-renew canceled" : "Perpanjangan dibatalkan",
        badgeVariant: "warning",
        description: isEn
          ? "Premium access remains available until the end of the current period."
          : "Akses Premium tetap tersedia hingga akhir periode ini.",
      };
    case "pending_verification":
      return {
        label: isEn ? "Pending verification" : "Menunggu verifikasi",
        badgeVariant: "warning",
        description: isEn
          ? "The payment provider is verifying your transaction."
          : "Penyedia pembayaran sedang memeriksa transaksi Anda.",
      };
    case "payment_failed":
      return {
        label: isEn ? "Payment failed" : "Pembayaran gagal",
        badgeVariant: "error",
        description: isEn
          ? "Check your payment method to renew your subscription."
          : "Periksa metode pembayaran untuk memperpanjang langganan.",
      };
    case "expired":
      return {
        label: isEn ? "Expired" : "Berakhir",
        badgeVariant: "neutral",
        description: isEn
          ? "Your Premium subscription period has ended."
          : "Masa langganan Premium Anda sudah berakhir.",
      };
    case "revoked":
      return {
        label: isEn ? "Access ended" : "Akses berakhir",
        badgeVariant: "error",
        description: isEn
          ? "Premium access was revoked or refunded."
          : "Akses Premium dicabut atau pembayaran telah dikembalikan.",
      };
    case "free":
    default:
      return {
        label: isEn ? "Free" : "Gratis",
        badgeVariant: "neutral",
        description: isEn
          ? "Log meals and monitor your daily calories anytime."
          : "Anda bisa mencatat makanan dan memantau kalori harian.",
      };
  }
}
