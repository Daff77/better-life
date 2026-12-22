import crypto from "node:crypto";
import { z } from "zod";
import { isAllowedCheckoutRedirectUrl } from "../config/env.js";
import { subscriptionRepository } from "../repositories/index.js";
import { ensureDbReady } from "../db/index.js";
import {
  MembershipTier,
  SubscriptionStatus,
  BillingProvider,
  PlanId,
  Entitlement,
  TIER_ENTITLEMENTS,
  SUBSCRIPTION_PLANS,
  SubscriptionRecord,
  SubscriptionStatusResponse,
} from "../types/subscription.js";

const stripePrice = z.object({
  price: z.object({ id: z.string() }),
  quantity: z.number().optional(),
  current_period_end: z.number().optional(),
});
const stripeSubscription = z.object({
  id: z.string(),
  customer: z.string(),
  status: z.string(),
  cancel_at_period_end: z.boolean().optional(),
  current_period_end: z.number().optional(),
  items: z.object({ data: z.array(stripePrice).max(100), has_more: z.boolean().optional() }),
});
const stripeCheckout = z.object({
  id: z.string(),
  client_reference_id: z.string().nullable(),
  customer: z.string().nullable(),
  metadata: z.object({ userId: z.string(), planId: z.enum(["monthly", "annual", "lifetime"]) }),
  status: z.string(),
  payment_status: z.string(),
  mode: z.string(),
  livemode: z.boolean(),
  line_items: z.object({ data: z.array(stripePrice).max(10), has_more: z.boolean() }),
  subscription: stripeSubscription.nullable(),
});

function checkoutReturnUrls() {
  const value = process.env.STRIPE_CHECKOUT_RETURN_URL?.trim();
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      !isAllowedCheckoutRedirectUrl(url.href)) return null;
  return {
    success: `${url.href}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel: `${url.href}?checkout=cancelled`,
  };
}

export interface PaymentReadinessReport {
  configuredProviders: BillingProvider[];
  liveCheckoutAvailable: boolean;
  stripeConfigured: boolean;
  sandboxEnabled: boolean;
  canCheckout: boolean;
  missingRequirements: string[];
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  webhookSecret: string,
  toleranceSeconds = 300
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(",").map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith("t="));
  const v1Parts = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));

  if (!timestampPart || v1Parts.length === 0) return false;
  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp)) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  return v1Parts.some((candidateHex) => {
    if (candidateHex.length !== expectedHex.length) return false;
    try {
      const candidateBuf = Buffer.from(candidateHex, "hex");
      return (
        candidateBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(candidateBuf, expectedBuf)
      );
    } catch {
      return false;
    }
  });
}

function isPremiumTestUser(userId: string): boolean {
  const trimmed = userId.trim();
  if (!trimmed) return false;
  return (process.env.BETTER_LIFE_PREMIUM_TEST_IDS ?? "")
    .split(",")
    .some((value) => value.trim() === trimmed);
}

export class SubscriptionService {
  private async getStripeCheckout(sessionId: string, userId: string) {
    const secret = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secret || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
      throw new Error("Invalid Stripe Checkout session.");
    }
    const params = new URLSearchParams();
    params.append("expand[]", "line_items");
    params.append("expand[]", "subscription");
    const response = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}?${params}`,
      { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10000) }
    );
    if (!response.ok) throw new Error("Could not verify Stripe Checkout session.");
    const session = stripeCheckout.parse(await response.json());
    if (process.env.NODE_ENV === "production" && !session.livemode) throw new Error("Stripe Checkout is not live.");
    if (session.id !== sessionId || session.client_reference_id !== userId || session.metadata?.userId !== userId) {
      throw new Error("Stripe Checkout session could not be matched to this account.");
    }
    if (session.status !== "complete" || session.payment_status !== "paid") {
      throw new Error("Payment has not been completed yet.");
    }
    const planId = session.metadata.planId;
    const priceId = process.env[`STRIPE_PRICE_${planId.toUpperCase()}`]?.trim();
    const lines = session.line_items?.data;
    const recurring = planId !== "lifetime";
    if (
      !priceId || session.mode !== (recurring ? "subscription" : "payment") ||
      session.line_items?.has_more !== false || !Array.isArray(lines) || lines.length !== 1 ||
      lines[0]?.price?.id !== priceId || lines[0]?.quantity !== 1
    ) {
      throw new Error("Stripe Checkout items do not match the configured plan.");
    }
    const subscription = session.subscription;
    const period = subscription?.items?.data?.[0]?.current_period_end ?? subscription?.current_period_end;
    if (recurring && (subscription?.status !== "active" || !subscription.id.startsWith("sub_") ||
      subscription.customer !== session.customer || subscription.items.data.length !== 1 ||
      subscription.items.has_more === true || subscription.items.data[0]?.price.id !== priceId ||
      typeof period !== "number" || !Number.isSafeInteger(period) || period * 1000 <= Date.now())) {
      throw new Error("Stripe subscription is not active.");
    }
    return {
      planId,
      subscriptionId: recurring ? subscription!.id : sessionId,
      customerId: session.customer,
      periodEnd: recurring ? new Date(period! * 1000) : null,
    };
  }

  public async fulfillStripeCheckout(userId: string, sessionId: string) {
    const existing = await subscriptionRepository.findPaymentEvent(sessionId);
    if (existing) {
      if (existing.provider !== "stripe" || existing.userId !== userId) {
        throw new Error("Transaction belongs to a different account.");
      }
      return { duplicate: true };
    }
    const checkout = await this.getStripeCheckout(sessionId, userId);
    const db = await ensureDbReady();
    return db.transaction(async (tx) => {
      const now = new Date();
      const { inserted, existing: event } = await subscriptionRepository.recordPaymentEventIdempotent({
        id: crypto.randomUUID(),
        eventId: sessionId,
        eventType: "subscription.created",
        provider: "stripe",
        userId,
        subscriptionId: checkout.subscriptionId,
        payload: { planId: checkout.planId },
        processedAt: now,
      }, tx);
      if (!inserted) {
        if (event.provider !== "stripe" || event.userId !== userId) throw new Error("Transaction belongs to a different account.");
        return { duplicate: true };
      }
      const current = await subscriptionRepository.findByUserId(userId, tx);
      await subscriptionRepository.upsert({
        id: current?.id || `sub-${userId}`,
        userId,
        tier: "premium",
        status: "premium_active",
        planId: checkout.planId,
        billingProvider: "stripe",
        externalSubscriptionId: checkout.subscriptionId,
        externalCustomerId: checkout.customerId,
        currentPeriodStart: now,
        currentPeriodEnd: checkout.periodEnd,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        metadata: { checkoutSessionId: sessionId },
        createdAt: current?.createdAt || now,
        updatedAt: now,
      }, tx);
      return { duplicate: false };
    });
  }

  public getPaymentReadiness(): PaymentReadinessReport {
    const isProd = process.env.NODE_ENV === "production";
    const sandboxEnabled = !isProd && process.env.ENABLE_PAYMENT_SANDBOX === "true";

    const hasStripeSecret = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
    const hasStripeWebhook = Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim());
    const hasStripePrices = Boolean(
      process.env.STRIPE_PRICE_MONTHLY?.trim() && process.env.STRIPE_PRICE_ANNUAL?.trim()
    );
    const stripeConfigured = hasStripeSecret && hasStripeWebhook && hasStripePrices;

    const configuredProviders: BillingProvider[] = [];
    const stripeCanCheckout = stripeConfigured && (!isProd || Boolean(checkoutReturnUrls()));
    if (stripeCanCheckout) configuredProviders.push("stripe");
    if (sandboxEnabled) configuredProviders.push("mock_sandbox");

    const missingRequirements: string[] = [];
    if (!stripeConfigured) {
      if (!hasStripeSecret || !hasStripeWebhook) {
        missingRequirements.push("stripe_not_configured");
      }
      if (!hasStripePrices) {
        missingRequirements.push("stripe_prices_not_configured");
      }
    }

    if (isProd && !checkoutReturnUrls()) missingRequirements.push("stripe_return_url_not_configured");
    return {
      configuredProviders,
      liveCheckoutAvailable: stripeCanCheckout && /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY?.trim() ?? ""),
      stripeConfigured,
      sandboxEnabled,
      canCheckout: configuredProviders.length > 0,
      missingRequirements,
    };
  }

  public async getSubscriptionByUserId(userId: string): Promise<{
    subscription: SubscriptionRecord;
    effectiveTier: MembershipTier;
    effectiveStatus: SubscriptionStatus;
    isPremium: boolean;
    entitlements: readonly Entitlement[];
  }> {
    if (isPremiumTestUser(userId)) {
      const now = new Date();
      return {
        subscription: {
          id: `sub-test-${userId}`,
          userId,
          tier: "premium",
          status: "premium_active",
          planId: "lifetime",
          billingProvider: "mock_sandbox",
          externalSubscriptionId: null,
          externalCustomerId: null,
          currentPeriodStart: now,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          canceledAt: null,
          metadata: { source: "staging_test_allowlist" },
          createdAt: now,
          updatedAt: now,
        },
        effectiveTier: "premium",
        effectiveStatus: "premium_active",
        isPremium: true,
        entitlements: TIER_ENTITLEMENTS.premium,
      };
    }

    let sub = await subscriptionRepository.findByUserId(userId);

    if (!sub) {
      const now = new Date();
      sub = await subscriptionRepository.upsert({
        id: `sub-${userId}`,
        userId,
        tier: "free",
        status: "free",
        planId: null,
        billingProvider: "mock_sandbox",
        externalSubscriptionId: null,
        externalCustomerId: null,
        currentPeriodStart: now,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        metadata: {},
        createdAt: now,
        updatedAt: now,
      });
    }

    const now = new Date();
    let effectiveStatus = sub.status;
    let effectiveTier: MembershipTier = "free";

    if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() <= now.getTime()) {
      if (sub.status === "premium_active" || sub.status === "canceled") {
        effectiveStatus = "expired";
        sub = await subscriptionRepository.upsert({
          ...sub,
          status: "expired",
          tier: "free",
          updatedAt: now,
        });
      }
    }

    if (effectiveStatus === "premium_active") {
      effectiveTier = "premium";
    } else if (
      effectiveStatus === "canceled" &&
      sub.currentPeriodEnd &&
      sub.currentPeriodEnd.getTime() > now.getTime()
    ) {
      effectiveTier = "premium";
    } else {
      effectiveTier = "free";
    }

    const isPremium = effectiveTier === "premium";
    const entitlements = TIER_ENTITLEMENTS[effectiveTier];

    return {
      subscription: sub,
      effectiveTier,
      effectiveStatus,
      isPremium,
      entitlements,
    };
  }

  public async isUserEntitled(userId: string, entitlement: Entitlement): Promise<boolean> {
    const { entitlements } = await this.getSubscriptionByUserId(userId);
    return entitlements.includes(entitlement);
  }

  public async getStatusResponse(
    userId: string
  ): Promise<SubscriptionStatusResponse & { paymentReadiness: PaymentReadinessReport }> {
    const { subscription, effectiveTier, effectiveStatus, isPremium, entitlements } =
      await this.getSubscriptionByUserId(userId);

    return {
      tier: effectiveTier,
      status: effectiveStatus,
      isPremium,
      planId: subscription.planId ?? null,
      billingProvider: subscription.billingProvider ?? null,
      currentPeriodEnd: subscription.currentPeriodEnd
        ? subscription.currentPeriodEnd.toISOString()
        : null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      entitlements,
      paymentReadiness: this.getPaymentReadiness(),
    };
  }

  public async checkout(
    userId: string,
    planId: PlanId,
    provider: BillingProvider = "stripe",
    urls?: { successUrl?: string; cancelUrl?: string }
  ): Promise<{
    subscription: SubscriptionRecord;
    effectiveStatus: SubscriptionStatus;
    isPremium: boolean;
    checkoutUrl?: string;
    sessionId?: string;
    sandboxMode?: boolean;
    message: string;
  }> {
    const plan = SUBSCRIPTION_PLANS[planId];
    if (!plan) {
      throw new Error(`Invalid plan identifier: ${planId}`);
    }

    const readiness = this.getPaymentReadiness();

    // Real Stripe Checkout Session creation (never activates Premium before payment verification!)
    if (provider === "stripe") {
      if (!readiness.stripeConfigured) {
        throw new Error(
          "Payment provider verification is not configured. Checkout is unavailable."
        );
      }

      const returnUrls = checkoutReturnUrls();
      if (process.env.NODE_ENV === "production" && !returnUrls) {
        throw new Error("Stripe Checkout return URL is not configured.");
      }
      const secretKey = process.env.STRIPE_SECRET_KEY!.trim();
      const priceId =
        planId === "monthly"
          ? process.env.STRIPE_PRICE_MONTHLY!.trim()
          : planId === "annual"
          ? process.env.STRIPE_PRICE_ANNUAL!.trim()
          : process.env.STRIPE_PRICE_LIFETIME?.trim();

      if (!priceId) {
        throw new Error(`Stripe price ID for plan '${planId}' is not configured.`);
      }

      if (urls?.successUrl && !isAllowedCheckoutRedirectUrl(urls.successUrl)) {
        throw new Error("Invalid checkout success redirect URL.");
      }
      if (urls?.cancelUrl && !isAllowedCheckoutRedirectUrl(urls.cancelUrl)) {
        throw new Error("Invalid checkout cancel redirect URL.");
      }

      const mode = plan.interval === "lifetime" ? "payment" : "subscription";
      const form = new URLSearchParams();
      form.set("mode", mode);
      form.set("client_reference_id", userId);
      form.set("line_items[0][price]", priceId);
      form.set("line_items[0][quantity]", "1");
      form.set("metadata[userId]", userId);
      form.set("metadata[planId]", planId);
      form.set(
        "success_url",
        returnUrls?.success || urls?.successUrl || "http://localhost:8081/upgrade?checkout=success&session_id={CHECKOUT_SESSION_ID}"
      );
      form.set("cancel_url", returnUrls?.cancel || urls?.cancelUrl || "http://localhost:8081/upgrade?checkout=cancelled");

      const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        signal: AbortSignal.timeout(10000),
      });

      if (!stripeRes.ok) {
        const errBody: any = await stripeRes.json().catch(() => ({}));
        throw new Error(
          errBody?.error?.message || "Failed to initialize Stripe Checkout session."
        );
      }

      const sessionData: any = await stripeRes.json();
      const current = await this.getSubscriptionByUserId(userId);
      const pendingSub = await subscriptionRepository.upsert({
        ...current.subscription,
        status: current.isPremium ? current.subscription.status : "pending_verification",
        planId: current.isPremium ? current.subscription.planId : planId,
        billingProvider: "stripe",
        metadata: {
          ...current.subscription.metadata,
          pendingCheckoutSessionId: sessionData.id,
          pendingPlanId: planId,
        },
        updatedAt: new Date(),
      });

      return {
        subscription: pendingSub,
        effectiveStatus: current.isPremium ? current.effectiveStatus : "pending_verification",
        isPremium: current.isPremium,
        checkoutUrl: sessionData.url,
        sessionId: sessionData.id,
        sandboxMode: false,
        message: "Checkout session created. Complete payment to activate Premium.",
      };
    }

    // Explicit non-production sandbox (only when ENABLE_PAYMENT_SANDBOX=true)
    if (provider === "mock_sandbox" && readiness.sandboxEnabled) {
      const now = new Date();
      let periodEnd: Date | null = null;
      if (plan.interval === "month") {
        periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      } else if (plan.interval === "year") {
        periodEnd = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
      }

      const updatedSub = await subscriptionRepository.upsert({
        id: `sub-${userId}`,
        userId,
        tier: "premium",
        status: "premium_active",
        planId,
        billingProvider: "mock_sandbox",
        externalSubscriptionId: `sandbox-${Date.now()}`,
        externalCustomerId: `sandbox-cust-${userId}`,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        metadata: { planName: plan.name, priceAmount: plan.priceAmount, sandbox: true },
        createdAt: now,
        updatedAt: now,
      });

      const eventId = `evt_sandbox_checkout_${Date.now()}_${userId}`;
      await subscriptionRepository.recordPaymentEventIdempotent({
        id: `pe-${Date.now()}`,
        eventId,
        provider: "mock_sandbox",
        eventType: "subscription.created",
        userId,
        subscriptionId: updatedSub.id,
        payload: { planId, priceAmount: plan.priceAmount, sandbox: true },
        processedAt: now,
      });

      return {
        subscription: updatedSub,
        effectiveStatus: "premium_active",
        isPremium: true,
        sandboxMode: true,
        message: `[Sandbox] Activated ${plan.name} for development testing.`,
      };
    }

    throw new Error(
      "Payment provider verification is not configured. Checkout is unavailable."
    );
  }

  public async verifyTransaction(
    userId: string,
    provider: BillingProvider,
    transactionId: string,
    planId: PlanId = "monthly",
    _receiptData?: string
  ): Promise<{
    success: boolean;
    subscription: SubscriptionRecord;
    effectiveStatus: SubscriptionStatus;
    message: string;
  }> {
    const readiness = this.getPaymentReadiness();

    if (provider === "stripe" && readiness.stripeConfigured) {
      const { duplicate } = await this.fulfillStripeCheckout(userId, transactionId);
      const current = await this.getSubscriptionByUserId(userId);
      return {
        success: true,
        subscription: current.subscription,
        effectiveStatus: current.effectiveStatus,
        message: duplicate ? "Stripe payment already verified." : "Stripe payment verified.",
      };
    }

    if (provider === "mock_sandbox" && readiness.sandboxEnabled) {
      const existingEvent = await subscriptionRepository.findPaymentEvent(transactionId);
      if (existingEvent) {
        if (existingEvent.userId && existingEvent.userId !== userId) {
          throw new Error("Transaction belongs to a different account.");
        }
        const current = await this.getSubscriptionByUserId(userId);
        return {
          success: true,
          subscription: current.subscription,
          effectiveStatus: current.effectiveStatus,
          message: "Transaction already processed and validated.",
        };
      }

      const plan = SUBSCRIPTION_PLANS[planId] || SUBSCRIPTION_PLANS.monthly;
      const now = new Date();
      let periodEnd: Date | null = null;
      if (plan.interval === "month") {
        periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      } else if (plan.interval === "year") {
        periodEnd = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
      }

      const updatedSub = await subscriptionRepository.upsert({
        id: `sub-${userId}`,
        userId,
        tier: "premium",
        status: "premium_active",
        planId,
        billingProvider: "mock_sandbox",
        externalSubscriptionId: transactionId,
        externalCustomerId: `cust-${userId}`,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        metadata: { transactionId, sandbox: true },
        createdAt: now,
        updatedAt: now,
      });

      await subscriptionRepository.recordPaymentEventIdempotent({
        id: `pe-${Date.now()}`,
        eventId: transactionId,
        provider: "mock_sandbox",
        eventType: "subscription.created",
        userId,
        subscriptionId: updatedSub.id,
        payload: { transactionId, planId, sandbox: true },
        processedAt: now,
      });

      return {
        success: true,
        subscription: updatedSub,
        effectiveStatus: "premium_active",
        message: "[Sandbox] Transaction verified. Premium membership active.",
      };
    }

    throw new Error("Receipt verification is not configured.");
  }

  public async cancelSubscription(
    userId: string,
    reason?: string
  ): Promise<{
    subscription: SubscriptionRecord;
    message: string;
  }> {
    const { subscription, isPremium } = await this.getSubscriptionByUserId(userId);

    if (!isPremium || subscription.status !== "premium_active") {
      throw new Error("You do not have an active paid subscription to cancel.");
    }

    if (subscription.billingProvider === "stripe") {
      const id = subscription.externalSubscriptionId;
      const secret = process.env.STRIPE_SECRET_KEY?.trim();
      if (!secret || !id || !/^sub_[A-Za-z0-9_]+$/.test(id)) {
        throw new Error("No recurring Stripe subscription could be verified.");
      }
      const response = await fetch(`https://api.stripe.com/v1/subscriptions/${id}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ cancel_at_period_end: "true" }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error("Stripe did not confirm cancellation.");
      const confirmed = stripeSubscription.parse(await response.json());
      if (confirmed.id !== id || !confirmed.cancel_at_period_end) {
        throw new Error("Stripe did not confirm cancellation.");
      }
      await subscriptionRepository.updateStripeStatus(userId, id, {
        tier: "premium", status: "canceled", cancelAtPeriodEnd: true,
        currentPeriodEnd: subscription.currentPeriodEnd,
      });
      return {
        subscription: (await this.getSubscriptionByUserId(userId)).subscription,
        message: "Stripe confirmed cancellation at the end of your current period.",
      };
    }

    const now = new Date();
    const updatedSub = await subscriptionRepository.upsert({
      ...subscription,
      status: "canceled",
      cancelAtPeriodEnd: true,
      canceledAt: now,
      metadata: {
        ...subscription.metadata,
        cancellationReason: reason || "User requested cancellation",
      },
      updatedAt: now,
    });

    return {
      subscription: updatedSub,
      message:
        "Your subscription has been canceled. You retain full access until your current period ends.",
    };
  }

  public async restoreSubscription(
    userId: string,
    _provider: BillingProvider = "stripe"
  ): Promise<{
    restored: boolean;
    statusResponse: SubscriptionStatusResponse;
    message: string;
  }> {
    const { isPremium } = await this.getSubscriptionByUserId(userId);
    const statusResponse = await this.getStatusResponse(userId);

    if (isPremium) {
      return {
        restored: true,
        statusResponse,
        message: "Your existing active Premium membership was verified and restored.",
      };
    }

    return {
      restored: false,
      statusResponse,
      message: "No active subscriptions found for this account to restore.",
    };
  }

  public async syncStripeSubscription(subscriptionId: string) {
    if (!/^sub_[A-Za-z0-9_]+$/.test(subscriptionId)) return;
    const existing = await subscriptionRepository.findByStripeSubscriptionId(subscriptionId);
    if (!existing?.planId || existing.planId === "lifetime") return;
    const secret = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secret) throw new Error("Stripe is not configured.");
    const response = await fetch(`https://api.stripe.com/v1/subscriptions/${subscriptionId}`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Could not synchronize Stripe subscription.");
    const subscription = stripeSubscription.parse(await response.json());
    const item = subscription.items?.data?.[0];
    const priceId = process.env[`STRIPE_PRICE_${existing.planId.toUpperCase()}`]?.trim();
    const periodEnd = item?.current_period_end ?? subscription.current_period_end;
    const verifiedActive = subscription.id === subscriptionId &&
      subscription.customer === existing.externalCustomerId &&
      subscription.status === "active" && Boolean(priceId) && item?.price?.id === priceId &&
      subscription.items.data.length === 1 && subscription.items.has_more !== true &&
      typeof periodEnd === "number" && Number.isSafeInteger(periodEnd) && periodEnd * 1000 > Date.now();

    await subscriptionRepository.updateStripeStatus(existing.userId, subscriptionId, {
      tier: verifiedActive ? "premium" : "free",
      status: verifiedActive ? (subscription.cancel_at_period_end ? "canceled" : "premium_active")
        : subscription.status === "canceled" ? "revoked" : "payment_failed",
      currentPeriodEnd: verifiedActive ? new Date(periodEnd! * 1000) : existing.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: verifiedActive && Boolean(subscription.cancel_at_period_end),
    });
  }
}

export const subscriptionService = new SubscriptionService();
