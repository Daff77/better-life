import express, { Express, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { existsSync } from "node:fs";
import path from "node:path";
import { env, isOriginAllowed } from "./config/env.js";
import { checkDatabaseReadiness, ensureDbReady, getDatabaseMetadata } from "./db/index.js";
import { authRouter } from "./routes/auth.js";
import { profileRouter } from "./routes/profile.js";
import { mealsRouter } from "./routes/meals.js";
import { foodPostsRouter } from "./routes/foodPosts.js";
import { recipesRouter } from "./routes/recipes.js";
import { activityRouter } from "./routes/activity.js";
import { streakRouter } from "./routes/streak.js";
import { subscriptionRouter } from "./routes/subscription.js";
import { analyticsRouter } from "./routes/analytics.js";
import { mealPlansRouter } from "./routes/mealPlans.js";
import { errorHandler } from "./middleware/errorHandler.js";

import { assistantRouter } from "./routes/assistant.js";
import { webAccountDeletionRouter } from "./routes/accountDeletionWeb.js";

export const app: Express = express();

// Hosted reverse proxies forward the original client IP for rate limiting.
const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS || "0", 10);
if (Number.isFinite(trustProxyHops) && trustProxyHops > 0) {
  app.set("trust proxy", trustProxyHops);
}

// 1. Security HTTP Headers
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    referrerPolicy: { policy: "no-referrer" },
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

// 2. Strict CORS Handling (rejects unlisted origins in production)
app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin, env)) {
        callback(null, true);
      } else {
        const corsErr = new Error("Origin not allowed by CORS policy") as Error & {
          status?: number;
        };
        corsErr.status = 403;
        callback(corsErr);
      }
    },
    credentials: true,
  })
);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
});
app.use("/api", apiLimiter);
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// Ensure Database Migrations & Connection Are Ready Before All API Routes (including /api/assistant)
app.use("/api", async (_req, _res, next) => {
  try {
    await ensureDbReady();
    next();
  } catch (err) {
    next(err);
  }
});

// Mount /api/assistant BEFORE global 1mb JSON parser so /photo's 6mb limit & error handler apply exclusively
app.use("/api/assistant", assistantRouter);
app.use("/api/food-posts", foodPostsRouter);

// 3. Body Parser with Raw Buffer Capture for Webhook Signature Verification
app.use(
  express.json({
    limit: "1mb",
    verify: (req: Request, _res, buf) => {
      if (req.originalUrl?.startsWith("/api/subscription/webhook")) {
        req.rawBody = buf.toString("utf8");
      }
    },
  })
);

// 5. Rate Limiting for API and Sensitive Auth Endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too Many Requests",
    message: "Too many authentication attempts. Please try again after 15 minutes.",
  },
  skip: (req) => env.NODE_ENV === "test" || (req.method === "GET" && req.path === "/me"),
});

// 6. Health Check Endpoint
app.get("/live", (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ status: "ok" });
});

app.get("/health", async (_req: Request, res: Response) => {
  const ready = await checkDatabaseReadiness();
  const dbMeta = getDatabaseMetadata();
  res.setHeader("Cache-Control", "no-store");
  res.status(ready ? 200 : 503).json({
    status: ready ? "ok" : "unavailable",
    service: "better-life-backend",
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
    database: dbMeta,
  });
});

// 7. Modular Route Registrations
app.use("/api/auth", authLimiter, authRouter);
app.use("/api/profile", profileRouter);
app.use("/api/meals", mealsRouter);
app.use("/api/recipes", recipesRouter);
app.use("/api/activity", activityRouter);
app.use("/api/streak", streakRouter);
app.use("/api/subscription", subscriptionRouter);
app.use("/api/analytics", analyticsRouter);
app.use("/api/meal-plans", mealPlansRouter);

export function createExpoWebRouter(webRoot: string): express.Router {
  const indexFile = path.join(webRoot, "index.html");
  if (!existsSync(indexFile)) {
    throw new Error("SERVE_EXPO_WEB requires an Expo web export in mobile/dist.");
  }

  const web = express.Router();
  // Preserve window.opener across cross-origin Google OAuth popup redirects back to /google-auth-callback
  web.use(helmet.crossOriginOpenerPolicy({ policy: "same-origin-allow-popups" }));
  web.use(helmet.contentSecurityPolicy({
    directives: {
      defaultSrc: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:", "blob:"],
    },
  }));
  web.use((_req, res, next) => {
    res.setHeader("X-Robots-Tag", "noindex");
    next();
  });
  web.use(express.static(webRoot, { redirect: false }));
  web.get("*", (req, res, next) => {
    if (path.extname(req.path) || !req.accepts("html")) return next();
    res.sendFile(indexFile);
  });
  return web;
}

app.use(webAccountDeletionRouter);

if (process.env.SERVE_EXPO_WEB === "true") {
  const webRoot = path.resolve(__dirname, "../../mobile/dist");
  const web = createExpoWebRouter(webRoot);

  app.use((req, res, next) => {
    if (/^\/(api|health|live)(\/|$)/i.test(req.path)) return next();
    web(req, res, next);
  });
}

// 8. Centralized Error Handler Middleware
app.use(errorHandler);

// 9. Server Startup
const PORT = parseInt(env.PORT, 10) || 4000;

const isRunningTest =
  env.NODE_ENV === "test" ||
  process.env.NODE_ENV === "test" ||
  process.argv.some((arg) => arg.includes("test")) ||
  Boolean(process.env.NODE_TEST_CONTEXT);

if (!isRunningTest) {
  ensureDbReady()
    .then(() => {
      const dbMeta = getDatabaseMetadata();
      app.listen(PORT, "0.0.0.0", () => {
        console.log(`Better Life Backend running on http://0.0.0.0:${PORT} (db=${dbMeta.kind})`);
        console.log(`Health check: http://localhost:${PORT}/health`);
      });
    })
    .catch((err) => {
      console.error("Failed to initialize database before server startup:", err);
      process.exit(1);
    });
}
