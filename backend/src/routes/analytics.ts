import { Router, Request, Response } from "express";
import { isSupportedAnalyticsWindow, isValidDateKey, MAX_ANALYTICS_DAYS } from "@better-life/shared";
import { authMiddleware } from "../middleware/auth.js";
import { requireEntitlement } from "../middleware/entitlement.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { Entitlement } from "../types/subscription.js";
import { mealRepository, profileRepository, activityRepository } from "../repositories/index.js";
import { AnalyticsEngine } from "../services/analyticsEngine.js";
import { AnalyticsQuerySchema } from "../schemas/validation.js";

export const analyticsRouter = Router();

analyticsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

analyticsRouter.use(authMiddleware);

function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return neutralized.replace(/"/g, '""');
}

function safeCsvNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function resolveReferenceDate(todayParam?: string): string {
  if (todayParam && isValidDateKey(todayParam)) {
    return todayParam;
  }
  return AnalyticsEngine.formatDateKey(new Date());
}

// 0. GET /api/analytics/weekly-summary — Core weekly digest from real logged entries (All authenticated users)
analyticsRouter.get(
  "/weekly-summary",
  asyncHandler(async (req: Request, res: Response) => {
    if (req.query.today !== undefined && !isValidDateKey(req.query.today)) {
      return res.status(400).json({
        error: "INVALID_QUERY_PARAMS",
        message: "today must be a valid calendar date (YYYY-MM-DD).",
      });
    }
    const userId = req.user!.userId;
    const todayParam = typeof req.query.today === "string" ? req.query.today : undefined;
    const refDate = resolveReferenceDate(todayParam);

    const dates = AnalyticsEngine.generateDateKeys("7d", undefined, undefined, refDate);
    const window = { start: dates[0], end: refDate };
    const [meals, profile, activities] = await Promise.all([
      mealRepository.listByUser(userId, window),
      profileRepository.findByUserId(userId),
      activityRepository.listByUser(userId, window),
    ]);

    const targetCalories = profile?.targetCalories || 2000;
    const weekly = AnalyticsEngine.computeAnalytics(
      userId,
      meals,
      targetCalories,
      "7d",
      undefined,
      undefined,
      refDate
    );

    const dateKeySet = new Set(weekly.dailyTrends.map((d) => d.date));
    const weekActivities = activities.filter((a) => dateKeySet.has(a.date));
    const totalSteps = weekActivities.reduce((sum, a) => sum + a.steps, 0);
    const totalWaterGlasses = weekActivities.reduce((sum, a) => sum + a.waterGlasses, 0);

    return res.json({
      startDate: weekly.startDate,
      endDate: weekly.endDate,
      loggedDaysCount: weekly.consistency.loggedDaysCount,
      totalMealsLogged: weekly.consistency.totalMealsLogged,
      averageDailyCalories: weekly.summary.averageDailyCalories,
      targetCalories,
      deltaKcal: weekly.summary.targetComparison.deltaKcal,
      averageProteinGrams: weekly.macroDistribution.grams.protein,
      averageCarbsGrams: weekly.macroDistribution.grams.carbs,
      averageFatGrams: weekly.macroDistribution.grams.fat,
      currentStreakDays: weekly.consistency.currentStreakDays,
      totalSteps,
      totalWaterGlasses,
      dailyTrends: weekly.dailyTrends,
    });
  })
);

// 1. GET /api/analytics/advanced — Advanced macro & micronutrient breakdown & trends
analyticsRouter.get(
  "/advanced",
  requireEntitlement(Entitlement.ADVANCED_ANALYTICS),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;

    const parseResult = AnalyticsQuerySchema.safeParse(req.query);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "INVALID_QUERY_PARAMS",
        details: parseResult.error.issues,
      });
    }

    const { range = "7d", startDate, endDate, today } = parseResult.data;
    if (range === "custom") {
      if (!startDate || !endDate || !isValidDateKey(startDate) || !isValidDateKey(endDate)) {
        return res.status(400).json({
          error: "INVALID_QUERY_PARAMS",
          message: "Valid startDate and endDate (YYYY-MM-DD) are required when range is custom.",
        });
      }
      if (!isSupportedAnalyticsWindow(startDate, endDate)) {
        return res.status(400).json({
          error: "INVALID_QUERY_PARAMS",
          message: `startDate must not be after endDate and the range cannot exceed ${MAX_ANALYTICS_DAYS} days.`,
        });
      }
    }

    const refDate = resolveReferenceDate(today);
    const dates = AnalyticsEngine.generateDateKeys(range, startDate, endDate, refDate);
    const [meals, profile] = await Promise.all([
      mealRepository.listByUser(userId, { start: dates[0], end: dates[dates.length - 1] }),
      profileRepository.findByUserId(userId),
    ]);
    const targetCalories = profile?.targetCalories || 2000;

    const analytics = AnalyticsEngine.computeAnalytics(
      userId,
      meals,
      targetCalories,
      range,
      startDate,
      endDate,
      refDate
    );

    return res.json({
      ...analytics,
      mealTimingDistribution: analytics.consistency.mealTimingDistribution,
    });
  })
);

// 2. GET /api/analytics/reports — Weekly and monthly comprehensive nutrition reports
analyticsRouter.get(
  "/reports",
  requireEntitlement(Entitlement.NUTRITION_REPORTS),
  asyncHandler(async (req: Request, res: Response) => {
    if (req.query.today !== undefined && !isValidDateKey(req.query.today)) {
      return res.status(400).json({
        error: "INVALID_QUERY_PARAMS",
        message: "today must be a valid calendar date (YYYY-MM-DD).",
      });
    }
    const userId = req.user!.userId;
    const todayParam = typeof req.query.today === "string" ? req.query.today : undefined;
    const refDate = resolveReferenceDate(todayParam);
    const dates = AnalyticsEngine.generateDateKeys("7d", undefined, undefined, refDate);
    const [meals, profile] = await Promise.all([
      mealRepository.listByUser(userId, { start: dates[0], end: refDate }),
      profileRepository.findByUserId(userId),
    ]);
    const targetCalories = profile?.targetCalories || 2000;

    const analytics = AnalyticsEngine.computeAnalytics(
      userId,
      meals,
      targetCalories,
      "7d",
      undefined,
      undefined,
      refDate
    );

    const dailyBreakdown = analytics.dailyTrends.map((point) => ({
      date: point.date,
      day: point.dayLabel,
      calories: point.calories,
      proteinGrams: point.proteinGrams,
      carbsGrams: point.carbsGrams,
      fatGrams: point.fatGrams,
      hasData: point.hasData,
      goalMet: point.adherenceStatus === "on_target",
    }));

    return res.json({
      period: "weekly",
      loggedEntriesCount: analytics.consistency.totalMealsLogged,
      loggedDaysCount: analytics.consistency.loggedDaysCount,
      averageDailyCalories: analytics.summary.averageDailyCalories,
      weeklyConsistencyScore: analytics.consistency.dataCoveragePercentage,
      currentStreakDays: analytics.consistency.currentStreakDays,
      dailyBreakdown,
      spending: analytics.spending,
      monthlyProjection: {
        targetConsistencyDays: Math.round((analytics.consistency.dataCoveragePercentage / 100) * 30),
      },
      narrative: analytics.narrative,
      insights: analytics.insights,
    });
  })
);

// 3. GET /api/analytics/export — Exportable nutrition reports
analyticsRouter.get(
  "/export",
  requireEntitlement(Entitlement.EXPORT_REPORTS),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const format = req.query.format === "csv" ? "csv" : "json";
    const meals = await mealRepository.listByUser(userId);

    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="better_life_nutrition_export.csv"'
      );
      let csv =
        "ID,Name,Type,Calories,Protein(g),Carbs(g),Fat(g),Fiber(g),Quantity,DateKey,Time,LoggedAt\n";
      meals.forEach((m) => {
        csv += `"${sanitizeCsvCell(m.id)}","${sanitizeCsvCell(m.name)}","${sanitizeCsvCell(m.type)}",${safeCsvNumber(m.calories)},${safeCsvNumber(m.proteinGrams)},${safeCsvNumber(m.carbsGrams)},${safeCsvNumber(m.fatGrams)},${safeCsvNumber(m.fiberGrams)},${safeCsvNumber(m.quantity, 1)},"${sanitizeCsvCell(m.dateKey)}","${sanitizeCsvCell(m.time)}","${new Date(m.loggedAt).toISOString()}"\n`;
      });
      return res.send(csv);
    }

    return res.json({
      exportedAt: new Date().toISOString(),
      userId,
      format: "json",
      totalEntries: meals.length,
      data: meals,
    });
  })
);
