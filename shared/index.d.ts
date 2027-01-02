export interface RecipeIngredientLike {
  name: string;
  amount?: string;
}

export interface RecipeNutritionLike {
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
}

export interface RecipeLike {
  id: string;
  title: string;
  category: string;
  calories: number;
  estimatedCostIdr?: number;
  nutrition?: RecipeNutritionLike;
  ingredients: RecipeIngredientLike[];
  dietaryTags?: string[];
  allergens?: string[];
}

export interface DietaryPreferencesLike {
  allergies?: string[];
  dietaryRestrictions?: string[];
}

export interface IngredientVerificationNote {
  ingredient: string;
  amount: string;
  note: string;
}

export interface RecipeSelectionContext {
  slotCalorieTarget?: number;
  dailyBudgetIdr?: number;
  allergies?: string[];
  dietaryRestrictions?: string[];
}

export const ALLERGEN_KEYWORD_MAP: Record<string, string[]>;

export function formatLocalDateKey(date?: Date | string | number): string;
export function isValidDateKey(value: unknown): value is string;
export function shiftCalendarDateKey(dateKey: string, deltaDays: number): string;
export function buildLocalDateWindow(
  range: "7d" | "30d" | "custom",
  customStart?: string,
  customEnd?: string,
  referenceDate?: Date | string,
  lang?: "id" | "en"
): string[];

export function checkRecipeAllergies(
  recipe: RecipeLike,
  allergies?: string[]
): { safe: boolean; violatedAllergen?: string };

export function checkRecipeDietaryRestrictions(
  recipe: RecipeLike,
  restrictions?: string[]
): { compliant: boolean; violatedRestriction?: string };

export function isRecipeEligible(
  recipe: RecipeLike,
  preferences?: DietaryPreferencesLike
): boolean;

export function filterEligibleRecipes<T extends RecipeLike>(
  recipes: T[],
  preferences?: DietaryPreferencesLike
): T[];

export function inspectIngredientsToVerify(
  recipe: RecipeLike,
  userAllergies?: string[],
  lang?: "id" | "en"
): IngredientVerificationNote[];

export interface SafeImageUrlOptions {
  allowDataImage?: boolean;
  allowHttpLocalhost?: boolean;
  maxLength?: number;
}

export function isLocalUploadedUri(value: unknown): value is string;
export function isSafeImageUrl(
  value: unknown,
  options?: SafeImageUrlOptions
): value is string;

export function explainRecipeSelection(
  recipe: RecipeLike,
  context?: RecipeSelectionContext,
  lang?: "id" | "en"
): string[];

export const MAX_ANALYTICS_DAYS: number;
export function isSupportedAnalyticsWindow(start: unknown, end: unknown): boolean;
export function birthDateKey(birthDate?: { day: number; month: string | number; year: number } | null): string | null;
export function ageOn(birthDate?: { day: number; month: string | number; year: number } | null, date?: Date): number | null;

export type FoodPostContent = {
  kind: "meal" | "recipe";
  title: string;
  caption: string;
  serving: string;
  calories: number;
  nutrition: { proteinGrams: number; carbsGrams: number; fatGrams: number; fiberGrams: number };
  ingredients: string;
  steps: string;
};

export type PostDecision = "dismiss" | "hide" | "restore";
export type FoodPost = FoodPostContent & {
  reported?: boolean;
  hidden?: boolean;
  review?: { version: number; reasons: { reason: string; count: number }[] };
  id: string;
  author: string;
  mine: boolean;
  chefTemplate: boolean;
  verified: boolean;
  verifiedAt?: string;
  ratingAverage: number | null;
  ratingCount: number;
  myRating: number | null;
  commentCount: number;
  createdAt: string;
};
export type FoodPostPage = {
  posts: FoodPost[];
  next: string | null;
  canModerate: boolean;
  canPublishTemplate: boolean;
  canVerify: boolean;
};
export type FoodPostComment = {
  id: string;
  postId: string;
  author: string;
  body: string;
  mine: boolean;
  canDelete: boolean;
  createdAt: string;
};
export type FoodPostCommentPage = {
  comments: FoodPostComment[];
  next: string | null;
};
export type FoodPostRatingSummary = {
  ratingAverage: number | null;
  ratingCount: number;
  myRating: number | null;
};
export type FoodPostVerificationResult = {
  verified: boolean;
  verifiedAt: string | null;
};

export type RecipeSortOption = "newest" | "highest_rated" | "popular";

export type RecipeRatingSummary = {
  recipeId: string;
  ratingAverage: number | null;
  ratingCount: number;
  myRating: number | null;
  commentCount: number;
};

export type RecipeComment = {
  id: string;
  recipeId: string;
  author: string;
  authorPhotoUrl: string | null;
  rating: number | null;
  body: string;
  mine: boolean;
  canDelete: boolean;
  createdAt: string;
};

export type RecipeCommentPage = {
  comments: RecipeComment[];
  next: string | null;
};

export type RecipeVerificationResult = {
  verified: boolean;
  verifiedAt: string | null;
};

export type StreakDayStatus = "active" | "frozen" | "missed" | "pending";

export type StreakMilestonePose =
  | "wave"
  | "reach"
  | "waterSprout"
  | "celebrate"
  | "runner"
  | "heart";

export interface StreakMilestoneDefinition {
  days: number;
  key: string;
  pose: StreakMilestonePose;
  titleId: string;
  titleEn: string;
}

export interface StreakDayInput {
  date: string;
  mealCount?: number;
  waterGlasses?: number;
  waterGoal?: number;
  steps?: number;
  stepGoal?: number;
}

export interface StreakDayRecord {
  date: string;
  status: StreakDayStatus;
  foodLogged: boolean;
  waterMet: boolean;
  stepsMet: boolean;
  mealCount: number;
  waterGlasses: number;
  waterGoal: number;
  steps: number;
  stepGoal: number;
}

export interface PersistedStreakMilestone {
  milestoneDays: number;
  unlockedAt: string | null;
  acknowledgedAt: string | null;
}

export interface StreakMilestoneState {
  days: number;
  key: string;
  pose: StreakMilestonePose;
  titleId: string;
  titleEn: string;
  unlocked: boolean;
  unlockedAt: string | null;
  acknowledgedAt: string | null;
}

export interface StreakSummary {
  today: string;
  todayStatus: "active" | "pending";
  currentStreak: number;
  longestStreak: number;
  totalActiveDays: number;
  freezesAvailable: number;
  freezeCap: number;
  freezeEarnInterval: number;
  freezeProgressDays: number;
  lastActiveDate: string | null;
  earliestActiveDate: string | null;
  activeDates: string[];
  frozenDates: string[];
  dayStatuses: Record<string, StreakDayStatus>;
  days: StreakDayRecord[];
  todayDetail: StreakDayRecord;
  milestones: StreakMilestoneState[];
  pendingCelebrations: StreakMilestoneState[];
}

export interface ComputeStreakSummaryInput {
  today?: string;
  days: StreakDayInput[];
  persistedMilestones?: PersistedStreakMilestone[];
}

export const STREAK_FREEZE_EARN_INTERVAL: number;
export const STREAK_FREEZE_CAP: number;
export const STREAK_MILESTONES: ReadonlyArray<StreakMilestoneDefinition>;

export function isStreakDayActive(input: StreakDayInput | null | undefined): boolean;
export function mergeStreakDayInputs(days: StreakDayInput[]): StreakDayRecord[];
export function computeStreakSummary(input: ComputeStreakSummaryInput): StreakSummary;
