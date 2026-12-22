import { Router, Request, Response } from "express";
import { formatLocalDateKey, isValidDateKey } from "@better-life/shared";
import {
  AddStepsInputSchema,
  AddWaterInputSchema,
  SyncActivityInputSchema,
} from "../schemas/validation.js";
import { activityRepository } from "../repositories/index.js";
import { authMiddleware } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";

export const activityRouter = Router();

activityRouter.use(authMiddleware);

function resolveLocalDateKey(explicit?: unknown): string {
  if (isValidDateKey(explicit)) {
    return explicit;
  }
  return formatLocalDateKey(new Date());
}

// 1. GET /api/activity/stats (or GET /api/activity)
const getActivityHandler = asyncHandler(async (req: Request, res: Response) => {
  if (req.query.date !== undefined && !isValidDateKey(req.query.date)) {
    return res.status(400).json({ error: "Validation Error", message: "Invalid date parameter." });
  }
  const userId = req.user!.userId;
  const dateKey = resolveLocalDateKey(req.query.date);
  const stats = await activityRepository.getByUserAndDate(userId, dateKey);
  return res.json(stats);
});

activityRouter.get("/", getActivityHandler);
activityRouter.get("/stats", getActivityHandler);

// 2. POST /api/activity/steps — Increment steps for authenticated user
activityRouter.post(
  "/steps",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = AddStepsInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const dateKey = resolveLocalDateKey(parseResult.data.date);
    const increment = Math.round(parseResult.data.steps);
    const updated = await activityRepository.upsert(userId, dateKey, (current) => {
      const steps = Math.min(200000, current.steps + increment);
      return { steps, manualSteps: steps };
    });

    return res.json(updated);
  })
);

// 3. POST /api/activity/water — Increment or adjust water intake glasses
activityRouter.post(
  "/water",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = AddWaterInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const dateKey = resolveLocalDateKey(parseResult.data.date);
    const updated = await activityRepository.upsert(userId, dateKey, (current) => ({
      waterGlasses: current.waterGlasses + parseResult.data.glasses,
    }));

    return res.json(updated);
  })
);

// 4. PUT /api/activity — Synchronize full daily activity snapshot (sensor + manual + water)
activityRouter.put(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const parseResult = SyncActivityInputSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation Error",
        details: parseResult.error.flatten(),
      });
    }

    const userId = req.user!.userId;
    const dateKey = resolveLocalDateKey(parseResult.data.date);
    const data = parseResult.data;
    const updated = await activityRepository.upsert(userId, dateKey, (current) => {
      // A delayed sensor snapshot must not undo a newer reading from this day.
      const sensorSteps = Math.max(current.sensorSteps, data.sensorSteps ?? 0);
      const legacyTotal = data.sensorSteps === undefined ? data.steps : undefined;
      const manualSteps = data.manualSteps ?? legacyTotal ?? current.manualSteps;
      return {
        ...data,
        sensorSteps,
        manualSteps,
        steps: data.steps === undefined && data.sensorSteps === undefined && data.manualSteps === undefined
          ? current.steps
          : Math.max(sensorSteps, manualSteps),
      };
    });
    return res.json(updated);
  })
);
