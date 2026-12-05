import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import {
  subscriptionService,
  verifyStripeWebhookSignature,
} from "../services/subscriptionService.js";
import { SUBSCRIPTION_PLANS } from "../types/subscription.js";
import {
  CheckoutInputSchema,
  VerifyTransactionInputSchema,
  CancelSubscriptionInputSchema,
  RestoreSubscriptionInputSchema,
} from "../schemas/validation.js";

export const subscriptionRouter = Router();

subscriptionRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// 1. GET /api/subscription/plans — Public plan catalog & payment provider readiness
subscriptionRouter.get("/plans", (_req: Request, res: Response) => {
  return res.json({
    plans: Object.values(SUBSCRIPTION_PLANS),
    paymentReadiness: subscriptionService.getPaymentReadiness(),
  });
});

// 2. GET /api/subscription/status — Authenticated current status and verified entitlements
subscriptionRouter.get(
  "/status",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const statusResponse = await subscriptionService.getStatusResponse(userId);
    return res.json(statusResponse);
  })
);

// 3. POST /api/subscription/checkout — Initiate subscription upgrade
subscriptionRouter.post(
  "/checkout",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = CheckoutInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const { planId, provider, successUrl, cancelUrl } = parseResult.data;

    try {
      const result = await subscriptionService.checkout(userId, planId, provider, {
        successUrl,
        cancelUrl,
      });
      return res.json({
        success: true,
        subscription: await subscriptionService.getStatusResponse(userId),
        checkoutUrl: result.checkoutUrl,
        sessionId: result.sessionId,
        sandboxMode: result.sandboxMode ?? false,
        message: result.message,
      });
    } catch (err: any) {
      return res.status(400).json({
        error: "Checkout Failed",
        message: err.message || "Failed to process subscription checkout.",
      });
    }
  })
);

// 4. POST /api/subscription/verify — In-App Purchase / Checkout session verification
subscriptionRouter.post(
  "/verify",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = VerifyTransactionInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const { provider, transactionId, receiptData, planId } = parseResult.data;

    try {
      const result = await subscriptionService.verifyTransaction(
        userId,
        provider,
        transactionId,
        planId,
        receiptData
      );

      return res.json({
        success: true,
        subscription: await subscriptionService.getStatusResponse(userId),
        message: result.message,
      });
    } catch (err: any) {
      return res.status(400).json({
        error: "Verification Failed",
        message: err.message || "Could not verify purchase transaction.",
      });
    }
  })
);

// 5. POST /api/subscription/cancel — Cancel auto-renew (entitled until period end)
subscriptionRouter.post(
  "/cancel",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = CancelSubscriptionInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const { reason } = parseResult.data;

    try {
      const result = await subscriptionService.cancelSubscription(userId, reason);
      return res.json({
        success: true,
        subscription: await subscriptionService.getStatusResponse(userId),
        message: result.message,
      });
    } catch (err: any) {
      return res.status(400).json({
        error: "Cancellation Failed",
        message: err.message || "Unable to cancel subscription.",
      });
    }
  })
);

// 6. POST /api/subscription/restore — Restore previous purchases
subscriptionRouter.post(
  "/restore",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = RestoreSubscriptionInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const { provider } = parseResult.data;

    const result = await subscriptionService.restoreSubscription(userId, provider);
    return res.json(result);
  })
);

// 7. POST /api/subscription/webhook — Cryptographically verified & idempotent webhook handler
subscriptionRouter.post(
  "/webhook",
  asyncHandler(async (req: Request, res: Response) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      return res
        .status(503)
        .json({ error: "Verified provider webhook integration is not configured." });
    }

    const signature = req.header("stripe-signature");
    const rawBody = req.rawBody;

    if (!rawBody || !verifyStripeWebhookSignature(rawBody, signature, webhookSecret)) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Invalid or missing webhook cryptographic signature.",
      });
    }

    const event = req.body;
    const object = event?.data?.object;
    if (typeof event?.id !== "string" || typeof event.type !== "string" || !object ||
        (process.env.NODE_ENV === "production" && event.livemode !== true)) {
      return res.status(400).json({ error: "Invalid Stripe event." });
    }

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      if (object.payment_status !== "paid" || typeof object.id !== "string" ||
          typeof object.client_reference_id !== "string") {
        return res.json({ received: true, ignored: true });
      }
      const result = await subscriptionService.fulfillStripeCheckout(object.client_reference_id, object.id);
      return res.json({ received: true, ...result });
    }

    if (["invoice.paid", "invoice.payment_failed", "customer.subscription.updated", "customer.subscription.deleted"].includes(event.type)) {
      const subscriptionId = event.type.startsWith("invoice.")
        ? object.parent?.subscription_details?.subscription ?? object.subscription
        : object.id;
      if (typeof subscriptionId === "string") await subscriptionService.syncStripeSubscription(subscriptionId);
      return res.json({ received: true });
    }
    return res.json({ received: true, ignored: true });
  })
);
