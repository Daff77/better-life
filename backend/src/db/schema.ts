import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  doublePrecision,
  primaryKey,
} from "drizzle-orm/pg-core";

// 1. Users table
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  hasPassword: boolean("has_password").default(true).notNull(),
  photoUrl: text("photo_url"),
  googleSubject: text("google_subject").unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const emailVerifications = pgTable("email_verifications", {
  email: text("email").primaryKey(),
  codeDigest: text("code_digest").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  resendAfter: timestamp("resend_after").notNull(),
});

export const authSessions = pgTable("auth_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
});

// 2. Profiles & Personalization table
export const profiles = pgTable("profiles", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  goal: text("goal").notNull(), // "Eat balanced" | "Lose weight" | "Gain muscle"
  weight: doublePrecision("weight").notNull(),
  targetWeight: doublePrecision("target_weight"),
  height: doublePrecision("height").notNull(),
  gender: text("gender").notNull(), // "Female" | "Male"
  birthDate: jsonb("birth_date").notNull(), // { day, month, year }
  cookingSkill: text("cooking_skill").notNull(), // "Low" | "Middle" | "High"
  dietType: text("diet_type").notNull(),
  allergies: jsonb("allergies").notNull(), // string[]
  targetCalories: integer("target_calories").notNull(),
  onboardingCompleted: boolean("onboarding_completed").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 3. Foods & Recipes table
export const recipes = pgTable("recipes", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull(), // "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Drink"
  calories: integer("calories").notNull(),
  prepTimeMinutes: integer("prep_time_minutes").notNull(),
  difficulty: text("difficulty").notNull(), // "Easy" | "Medium" | "Hard"
  description: text("description").notNull(),
  svgIcon: text("svg_icon").notNull(),
  imageUrl: text("image_url"),
  estimatedCostIdr: integer("estimated_cost_idr"),
  isPremium: boolean("is_premium").default(false).notNull(),
  nutrition: jsonb("nutrition").notNull(), // { proteinGrams, carbsGrams, fatGrams, fiberGrams }
  ingredients: jsonb("ingredients").notNull(), // [{ name, amount }]
  instructions: jsonb("instructions").notNull(), // [{ step, text, timerMinutes? }]
  dietaryTags: jsonb("dietary_tags"), // string[]
  allergens: jsonb("allergens"), // string[]
  verified: boolean("verified").notNull().default(false),
  verifiedBy: text("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 4. Logged Meals table
export const loggedMeals = pgTable("logged_meals", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Drink"
  name: text("name").notNull(),
  calories: integer("calories").notNull(),
  proteinGrams: doublePrecision("protein_grams").default(0).notNull(),
  carbsGrams: doublePrecision("carbs_grams").default(0).notNull(),
  fatGrams: doublePrecision("fat_grams").default(0).notNull(),
  fiberGrams: doublePrecision("fiber_grams").default(0).notNull(),
  estimatedCostIdr: integer("estimated_cost_idr").default(0),
  quantity: doublePrecision("quantity").default(1).notNull(),
  dateKey: text("date_key"), // "YYYY-MM-DD"
  time: text("time").notNull(),
  loggedAt: timestamp("logged_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 5. Activity & Daily Stats table
export const activityStats = pgTable("activity_stats", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  date: text("date").notNull(), // "YYYY-MM-DD"
  steps: integer("steps").default(0).notNull(),
  sensorSteps: integer("sensor_steps").default(0).notNull(),
  manualSteps: integer("manual_steps").default(0).notNull(),
  stepGoal: integer("step_goal").default(6000).notNull(),
  waterGlasses: integer("water_glasses").default(0).notNull(),
  waterGoal: integer("water_goal").default(8).notNull(),
  exerciseCalories: integer("exercise_calories").default(0).notNull(),
  exerciseDurationMinutes: integer("exercise_duration_minutes").default(0).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 6. Subscriptions table
export const subscriptions = pgTable("subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "restrict" }),
  tier: text("tier").notNull().default("free"),
  status: text("status").notNull().default("free"),
  planId: text("plan_id"),
  billingProvider: text("billing_provider").notNull().default("mock_sandbox"),
  externalSubscriptionId: text("external_subscription_id"),
  externalCustomerId: text("external_customer_id"),
  currentPeriodStart: timestamp("current_period_start"),
  currentPeriodEnd: timestamp("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false).notNull(),
  canceledAt: timestamp("canceled_at"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 7. Payment Events & Audit Log table (strictly idempotent)
export const paymentEvents = pgTable("payment_events", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull().unique(),
  provider: text("provider").notNull(),
  eventType: text("event_type").notNull(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  subscriptionId: text("subscription_id"),
  payload: jsonb("payload").notNull(),
  processedAt: timestamp("processed_at").defaultNow().notNull(),
});

// 8. Personalized Meal Plans table
export const mealPlans = pgTable("meal_plans", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  status: text("status").notNull().default("active"),
  preferences: jsonb("preferences").notNull(),
  days: jsonb("days").notNull(),
  summary: jsonb("summary").notNull(),
  shoppingList: jsonb("shopping_list").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 9. Per-account Reminder Settings table
export const reminderSettings = pgTable("reminder_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  settings: jsonb("settings").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 10. Per-account Favorite Foods table
export const userFavorites = pgTable("user_favorites", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  calories: integer("calories").notNull(),
  proteinGrams: doublePrecision("protein_grams").default(0).notNull(),
  carbsGrams: doublePrecision("carbs_grams").default(0).notNull(),
  fatGrams: doublePrecision("fat_grams").default(0).notNull(),
  fiberGrams: doublePrecision("fiber_grams").default(0).notNull(),
  estimatedCostIdr: integer("estimated_cost_idr").default(0),
  imageUrl: text("image_url"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const assistantChats = pgTable("assistant_chats", {
 id: text("id").primaryKey(),
 userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
 threadId: text("thread_id").notNull(),
 data: jsonb("data").notNull(),
 updatedAt: text("updated_at").notNull(),
 deleted: boolean("deleted").notNull().default(false),
});

export const foodPosts = pgTable("food_posts", {
  id: text("id").primaryKey(),
  authorId: text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  hidden: boolean("hidden").notNull().default(false),
  reviewVersion: integer("review_version").notNull().default(0),
  content: jsonb("content").$type<import("@better-life/shared").FoodPostContent>().notNull(),
  photo: text("photo").notNull(),
  chefTemplate: boolean("chef_template").notNull().default(false),
  verified: boolean("verified").notNull().default(false),
  verifiedBy: text("verified_by").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const postReports = pgTable("food_post_reports", {
  id: text("id").primaryKey(),
  postId: text("post_id").notNull().references(() => foodPosts.id, { onDelete: "cascade" }),
  reporterId: text("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  decision: text("decision"),
  reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  restoredBy: text("restored_by").references(() => users.id, { onDelete: "set null" }),
  restoredAt: timestamp("restored_at", { withTimezone: true }),
});

export const postComments = pgTable("food_post_comments", {
  id: text("id").primaryKey(),
  postId: text("post_id").notNull().references(() => foodPosts.id, { onDelete: "cascade" }),
  authorId: text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const postRatings = pgTable("food_post_ratings", {
  postId: text("post_id").notNull().references(() => foodPosts.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.postId, table.userId] }),
}));

export const recipeComments = pgTable("recipe_comments", {
  id: text("id").primaryKey(),
  recipeId: text("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  authorId: text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const recipeRatings = pgTable("recipe_ratings", {
  recipeId: text("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.recipeId, table.userId] }),
}));

// 11. Better Life Streak System
export const streakStates = pgTable("streak_states", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  currentStreak: integer("current_streak").default(0).notNull(),
  longestStreak: integer("longest_streak").default(0).notNull(),
  totalActiveDays: integer("total_active_days").default(0).notNull(),
  freezesAvailable: integer("freezes_available").default(0).notNull(),
  freezeProgressDays: integer("freeze_progress_days").default(0).notNull(),
  todayDate: text("today_date").notNull(),
  todayStatus: text("today_status").default("pending").notNull(),
  lastActiveDate: text("last_active_date"),
  timezone: text("timezone"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const streakDayLogs = pgTable("streak_day_logs", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  dateKey: text("date_key").notNull(),
  status: text("status").notNull(),
  foodLogged: boolean("food_logged").default(false).notNull(),
  waterMet: boolean("water_met").default(false).notNull(),
  stepsMet: boolean("steps_met").default(false).notNull(),
  mealCount: integer("meal_count").default(0).notNull(),
  waterGlasses: integer("water_glasses").default(0).notNull(),
  waterGoal: integer("water_goal").default(8).notNull(),
  steps: integer("steps").default(0).notNull(),
  stepGoal: integer("step_goal").default(6000).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.dateKey] }),
}));

export const streakMilestones = pgTable("streak_milestones", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  milestoneDays: integer("milestone_days").notNull(),
  milestoneKey: text("milestone_key").notNull(),
  unlockedAt: timestamp("unlocked_at", { withTimezone: true }).defaultNow().notNull(),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.milestoneDays] }),
}));
