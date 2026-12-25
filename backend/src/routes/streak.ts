import { Router, Request, Response } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import {
  acknowledgeUserMilestone,
  getStreakMonthCalendar,
  reconcileUserStreak,
  resolveValidatedTodayDate,
  sanitizeTimezone,
} from "../services/streakService.js";

export const streakRouter = Router();

streakRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

streakRouter.use(authMiddleware);

function isValidMonthKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    return false;
  }
  return true;
}

// 1. GET /api/streak?today=YYYY-MM-DD&tz=Asia/Jakarta
streakRouter.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const todayCheck = resolveValidatedTodayDate(req.query.today);
    if (!todayCheck.ok) {
      return res.status(400).json({
        error: "Validation Error",
        message: todayCheck.message,
      });
    }
    const userId = req.user!.userId;
    const timezone = sanitizeTimezone(req.query.tz);
    const summary = await reconcileUserStreak(userId, todayCheck.today, timezone);
    return res.json(summary);
  })
);

// 2. GET /api/streak/calendar?month=YYYY-MM&today=YYYY-MM-DD&tz=Asia/Jakarta
streakRouter.get(
  "/calendar",
  asyncHandler(async (req: Request, res: Response) => {
    const todayCheck = resolveValidatedTodayDate(req.query.today);
    if (!todayCheck.ok) {
      return res.status(400).json({
        error: "Validation Error",
        message: todayCheck.message,
      });
    }
    const rawMonth = req.query.month;
    const month = rawMonth !== undefined ? rawMonth : todayCheck.today.slice(0, 7);
    if (!isValidMonthKey(month)) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Invalid month parameter (expected YYYY-MM).",
      });
    }
    const userId = req.user!.userId;
    const timezone = sanitizeTimezone(req.query.tz);
    const result = await getStreakMonthCalendar(userId, month, todayCheck.today, timezone);
    return res.json(result);
  })
);

// 3. POST /api/streak/milestones/:days/ack
streakRouter.post(
  "/milestones/:days/ack",
  asyncHandler(async (req: Request, res: Response) => {
    const rawDays = Number(req.params.days);
    if (!Number.isInteger(rawDays) || rawDays <= 0) {
      return res.status(400).json({
        error: "Validation Error",
        message: "Invalid milestone day value.",
      });
    }
    const userId = req.user!.userId;
    const result = await acknowledgeUserMilestone(userId, rawDays);
    if (!result.ok) {
      return res.status(404).json({
        error: "Not Found",
        message: "Unlocked milestone not found for this account.",
      });
    }
    return res.json(result);
  })
);
