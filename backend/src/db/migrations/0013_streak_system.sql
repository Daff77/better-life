-- Migration 0013: Better Life Streak System (states, daily logs, milestones)
-- Strictly additive and non-destructive.

CREATE TABLE IF NOT EXISTS "streak_states" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "current_streak" integer NOT NULL DEFAULT 0,
  "longest_streak" integer NOT NULL DEFAULT 0,
  "total_active_days" integer NOT NULL DEFAULT 0,
  "freezes_available" integer NOT NULL DEFAULT 0 CHECK ("freezes_available" BETWEEN 0 AND 2),
  "freeze_progress_days" integer NOT NULL DEFAULT 0 CHECK ("freeze_progress_days" BETWEEN 0 AND 6),
  "today_date" text NOT NULL,
  "today_status" text NOT NULL DEFAULT 'pending' CHECK ("today_status" IN ('active', 'pending')),
  "last_active_date" text,
  "timezone" text,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "streak_day_logs" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "date_key" text NOT NULL,
  "status" text NOT NULL CHECK ("status" IN ('active', 'frozen', 'missed', 'pending')),
  "food_logged" boolean NOT NULL DEFAULT false,
  "water_met" boolean NOT NULL DEFAULT false,
  "steps_met" boolean NOT NULL DEFAULT false,
  "meal_count" integer NOT NULL DEFAULT 0,
  "water_glasses" integer NOT NULL DEFAULT 0,
  "water_goal" integer NOT NULL DEFAULT 8,
  "steps" integer NOT NULL DEFAULT 0,
  "step_goal" integer NOT NULL DEFAULT 6000,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "date_key")
);

CREATE INDEX IF NOT EXISTS "idx_streak_day_logs_user_status"
  ON "streak_day_logs" ("user_id", "status", "date_key" DESC);

CREATE TABLE IF NOT EXISTS "streak_milestones" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "milestone_days" integer NOT NULL CHECK ("milestone_days" > 0),
  "milestone_key" text NOT NULL,
  "unlocked_at" timestamptz NOT NULL DEFAULT now(),
  "acknowledged_at" timestamptz,
  PRIMARY KEY ("user_id", "milestone_days")
);
