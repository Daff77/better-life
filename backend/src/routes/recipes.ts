import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { Router, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import {
  isSafeImageUrl,
  type RecipeComment,
  type RecipeCommentPage,
  type RecipeRatingSummary,
  type RecipeSortOption,
  type RecipeVerificationResult,
} from "@better-life/shared";
import { ensureDbReady } from "../db/index.js";
import {
  foodPosts,
  postComments,
  postRatings,
  recipeComments,
  recipeRatings,
  recipes,
  users,
} from "../db/schema.js";
import { chefIds, isModerator } from "../config/moderation.js";
import { authMiddleware, resolveAuthenticatedUser } from "../middleware/auth.js";
import { requireEntitlement } from "../middleware/entitlement.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { Entitlement } from "../types/subscription.js";
import { subscriptionService } from "../services/subscriptionService.js";
import type { FoodItemData } from "../data/seedData.js";

export const recipesRouter = Router();

const COMMUNITY_PREFIX = "post-";
const cursorSchema = z.string().regex(/^\d{13}:[0-9a-f-]{36}$/);
const sortSchema = z.enum(["newest", "highest_rated", "popular"]).default("newest");
const ratingBodySchema = z.object({
  rating: z.number().int().min(1).max(5),
}).strict();
const commentBodySchema = z.object({
  body: z.string().trim().min(1).max(500),
  rating: z.number().int().min(1).max(5).optional(),
}).strict();
const commentQuerySchema = z.object({
  cursor: cursorSchema.optional(),
});
const verifyBodySchema = z.object({
  verified: z.boolean(),
}).strict();

export function isCommunityRecipeId(id: string): boolean {
  return id.startsWith(COMMUNITY_PREFIX) && id.length > COMMUNITY_PREFIX.length;
}

export function extractCommunityPostId(id: string): string {
  return id.slice(COMMUNITY_PREFIX.length);
}

function sanitizeAuthorPhoto(photoUrl: string | null | undefined): string | null {
  if (!photoUrl) return null;
  return isSafeImageUrl(photoUrl, { allowDataImage: true, allowHttpLocalhost: true, maxLength: 960_000 })
    ? photoUrl
    : null;
}

function parseLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isChefVerified(verified: boolean, verifiedBy: string | null, chefs: string[]): boolean {
  return Boolean(verified && verifiedBy && chefs.includes(verifiedBy));
}

export interface RecipeListItem extends FoodItemData {
  isLocked: boolean;
  source: "catalog" | "community";
  communityPostId?: string;
  authorName?: string | null;
  authorPhotoUrl?: string | null;
  verified: boolean;
  verifiedAt?: string | null;
  ratingAverage: number | null;
  ratingCount: number;
  myRating: number | null;
  commentCount: number;
  createdAt: string;
}

export function sortRecipes<
  T extends {
    id: string;
    ratingAverage: number | null;
    ratingCount: number;
    commentCount: number;
    createdAt: string;
  }
>(items: T[], sort: RecipeSortOption): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    const aTime = Date.parse(a.createdAt) || 0;
    const bTime = Date.parse(b.createdAt) || 0;
    if (sort === "highest_rated") {
      const aRated = a.ratingAverage !== null && a.ratingCount > 0;
      const bRated = b.ratingAverage !== null && b.ratingCount > 0;
      if (aRated !== bRated) return aRated ? -1 : 1;
      if (aRated && bRated) {
        if ((b.ratingAverage ?? 0) !== (a.ratingAverage ?? 0)) {
          return (b.ratingAverage ?? 0) - (a.ratingAverage ?? 0);
        }
        if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
      }
      if (b.commentCount !== a.commentCount) return b.commentCount - a.commentCount;
      if (bTime !== aTime) return bTime - aTime;
      return a.id.localeCompare(b.id);
    }
    if (sort === "popular") {
      if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
      if (b.commentCount !== a.commentCount) return b.commentCount - a.commentCount;
      const aAvg = a.ratingAverage ?? -1;
      const bAvg = b.ratingAverage ?? -1;
      if (bAvg !== aAvg) return bAvg - aAvg;
      if (bTime !== aTime) return bTime - aTime;
      return a.id.localeCompare(b.id);
    }
    if (bTime !== aTime) return bTime - aTime;
    return a.id.localeCompare(b.id);
  });
  return copy;
}

function mapCatalogRowToItem(
  row: typeof recipes.$inferSelect,
  options: {
    chefs: string[];
    isPremiumUser: boolean;
    rating?: { average: number | null; count: number; myRating: number | null };
    commentCount: number;
  }
): RecipeListItem {
  const verified = isChefVerified(row.verified, row.verifiedBy, options.chefs);
  const locked = Boolean(row.isPremium && !options.isPremiumUser);
  const createdAt = row.createdAt instanceof Date ? row.createdAt.toISOString() : new Date(row.createdAt).toISOString();
  const baseInstructions = row.instructions as FoodItemData["instructions"];
  return {
    id: row.id,
    title: row.title,
    category: row.category as FoodItemData["category"],
    calories: row.calories,
    prepTimeMinutes: row.prepTimeMinutes,
    difficulty: row.difficulty as FoodItemData["difficulty"],
    description: row.description,
    svgIcon: row.svgIcon as FoodItemData["svgIcon"],
    imageUrl: row.imageUrl ?? undefined,
    estimatedCostIdr: row.estimatedCostIdr ?? undefined,
    isPremium: row.isPremium,
    nutrition: row.nutrition as FoodItemData["nutrition"],
    ingredients: row.ingredients as FoodItemData["ingredients"],
    instructions: locked
      ? [{ step: 1, text: "Unlock full chef recipe & timer with Premium membership." }]
      : baseInstructions,
    dietaryTags: (row.dietaryTags as string[] | null) ?? undefined,
    allergens: (row.allergens as string[] | null) ?? undefined,
    isLocked: locked,
    source: "catalog",
    verified,
    verifiedAt: verified && row.verifiedAt ? row.verifiedAt.toISOString() : null,
    ratingAverage: options.rating?.count ? options.rating.average : null,
    ratingCount: options.rating?.count ?? 0,
    myRating: options.rating?.myRating ?? null,
    commentCount: options.commentCount,
    createdAt,
  };
}

function mapCommunityPostToItem(
  row: {
    id: string;
    authorName: string;
    authorPhotoUrl: string | null;
    content: import("@better-life/shared").FoodPostContent;
    verified: boolean;
    verifiedBy: string | null;
    verifiedAt: Date | null;
    createdAt: Date;
  },
  options: {
    chefs: string[];
    rating?: { average: number | null; count: number; myRating: number | null };
    commentCount: number;
  }
): RecipeListItem {
  const verified = isChefVerified(row.verified, row.verifiedBy, options.chefs);
  const ingredients = parseLines(row.content.ingredients || "").map((name) => ({ name, amount: "" }));
  const instructions = parseLines(row.content.steps || "").map((text, idx) => ({ step: idx + 1, text }));
  return {
    id: `${COMMUNITY_PREFIX}${row.id}`,
    communityPostId: row.id,
    source: "community",
    authorName: row.authorName,
    authorPhotoUrl: sanitizeAuthorPhoto(row.authorPhotoUrl),
    title: row.content.title,
    category: "Lunch",
    calories: row.content.calories,
    prepTimeMinutes: 0,
    difficulty: "Easy",
    description: row.content.caption || row.content.serving,
    svgIcon: "Lunch",
    imageUrl: undefined,
    estimatedCostIdr: undefined,
    isPremium: false,
    isLocked: false,
    nutrition: row.content.nutrition,
    ingredients,
    instructions,
    dietaryTags: undefined,
    allergens: undefined,
    verified,
    verifiedAt: verified && row.verifiedAt ? row.verifiedAt.toISOString() : null,
    ratingAverage: options.rating?.count ? options.rating.average : null,
    ratingCount: options.rating?.count ?? 0,
    myRating: options.rating?.myRating ?? null,
    commentCount: options.commentCount,
    createdAt: row.createdAt.toISOString(),
  };
}

async function readCatalogRatingSummary(
  dbOrTx: Pick<Awaited<ReturnType<typeof ensureDbReady>>, "select">,
  recipeId: string,
  userId: string
): Promise<RecipeRatingSummary> {
  const [[ratingRow], [commentRow]] = await Promise.all([
    dbOrTx.select({
      count: sql<number>`count(*)::int`,
      average: sql<number | null>`case when count(*) > 0 then round(avg(${recipeRatings.rating})::numeric, 1)::float8 else null end`,
      myRating: sql<number | null>`max(case when ${recipeRatings.userId} = ${userId} then ${recipeRatings.rating} else null end)::int`,
    }).from(recipeRatings).where(eq(recipeRatings.recipeId, recipeId)),
    dbOrTx.select({
      count: sql<number>`count(*)::int`,
    }).from(recipeComments).where(eq(recipeComments.recipeId, recipeId)),
  ]);
  return {
    recipeId,
    ratingAverage: ratingRow?.count ? (ratingRow.average ?? null) : null,
    ratingCount: ratingRow?.count ?? 0,
    myRating: ratingRow?.myRating ?? null,
    commentCount: commentRow?.count ?? 0,
  };
}

async function readCommunityRatingSummary(
  dbOrTx: Pick<Awaited<ReturnType<typeof ensureDbReady>>, "select">,
  postId: string,
  userId: string
): Promise<RecipeRatingSummary> {
  const [[ratingRow], [commentRow]] = await Promise.all([
    dbOrTx.select({
      count: sql<number>`count(*)::int`,
      average: sql<number | null>`case when count(*) > 0 then round(avg(${postRatings.rating})::numeric, 1)::float8 else null end`,
      myRating: sql<number | null>`max(case when ${postRatings.userId} = ${userId} then ${postRatings.rating} else null end)::int`,
    }).from(postRatings).where(eq(postRatings.postId, postId)),
    dbOrTx.select({
      count: sql<number>`count(*)::int`,
    }).from(postComments).where(eq(postComments.postId, postId)),
  ]);
  return {
    recipeId: `${COMMUNITY_PREFIX}${postId}`,
    ratingAverage: ratingRow?.count ? (ratingRow.average ?? null) : null,
    ratingCount: ratingRow?.count ?? 0,
    myRating: ratingRow?.myRating ?? null,
    commentCount: commentRow?.count ?? 0,
  };
}

const rateLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 60,
  keyGenerator: (req) => req.user!.userId,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
});

const commentLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 40,
  keyGenerator: (req) => req.user!.userId,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
});

// 1. GET /api/recipes/premium-collections — Exclusive chef-curated collections (Premium only)
recipesRouter.get(
  "/premium-collections",
  authMiddleware,
  requireEntitlement(Entitlement.PREMIUM_RECIPES),
  asyncHandler(async (req: Request, res: Response) => {
    const db = await ensureDbReady();
    const chefs = chefIds();
    const userId = req.user!.userId;
    const rows = await db.select().from(recipes).where(eq(recipes.isPremium, true));
    const ids = rows.map((r) => r.id);
    const [ratingRows, commentRows] = ids.length
      ? await Promise.all([
          db.select({
            recipeId: recipeRatings.recipeId,
            count: sql<number>`count(*)::int`,
            average: sql<number | null>`case when count(*) > 0 then round(avg(${recipeRatings.rating})::numeric, 1)::float8 else null end`,
            myRating: sql<number | null>`max(case when ${recipeRatings.userId} = ${userId} then ${recipeRatings.rating} else null end)::int`,
          }).from(recipeRatings).where(inArray(recipeRatings.recipeId, ids)).groupBy(recipeRatings.recipeId),
          db.select({
            recipeId: recipeComments.recipeId,
            count: sql<number>`count(*)::int`,
          }).from(recipeComments).where(inArray(recipeComments.recipeId, ids)).groupBy(recipeComments.recipeId),
        ])
      : [[], []];
    const ratingMap = new Map(ratingRows.map((item) => [item.recipeId, item]));
    const commentMap = new Map(commentRows.map((item) => [item.recipeId, item.count]));
    const mapped = rows.map((row) =>
      mapCatalogRowToItem(row, {
        chefs,
        isPremiumUser: true,
        rating: ratingMap.get(row.id),
        commentCount: commentMap.get(row.id) ?? 0,
      })
    );

    return res.json({
      collection: "Chef's Artisanal & Macro-Dense Kitchen",
      count: mapped.length,
      recipes: mapped,
    });
  })
);

// 2. GET /api/recipes — List catalog + authenticated community recipes with ratings, counts & sorting
recipesRouter.get(
  "/",
  asyncHandler(async (req: Request, res: Response) => {
    const sortParsed = sortSchema.safeParse(req.query.sort ?? "newest");
    if (!sortParsed.success) {
      return res.status(400).json({ error: "Invalid sort option" });
    }
    const sort = sortParsed.data;
    const userId = (await resolveAuthenticatedUser(req))?.userId ?? null;
    const isPremiumUser = userId
      ? await subscriptionService.isUserEntitled(userId, Entitlement.PREMIUM_RECIPES)
      : false;

    const db = await ensureDbReady();
    const chefs = chefIds();

    const catalogRows = await db.select().from(recipes);
    const catalogIds = catalogRows.map((r) => r.id);

    const [catalogRatingRows, catalogCommentRows, communityRows] = await Promise.all([
      catalogIds.length
        ? db.select({
            recipeId: recipeRatings.recipeId,
            count: sql<number>`count(*)::int`,
            average: sql<number | null>`case when count(*) > 0 then round(avg(${recipeRatings.rating})::numeric, 1)::float8 else null end`,
            myRating: userId
              ? sql<number | null>`max(case when ${recipeRatings.userId} = ${userId} then ${recipeRatings.rating} else null end)::int`
              : sql<number | null>`null::int`,
          }).from(recipeRatings).where(inArray(recipeRatings.recipeId, catalogIds)).groupBy(recipeRatings.recipeId)
        : Promise.resolve([]),
      catalogIds.length
        ? db.select({
            recipeId: recipeComments.recipeId,
            count: sql<number>`count(*)::int`,
          }).from(recipeComments).where(inArray(recipeComments.recipeId, catalogIds)).groupBy(recipeComments.recipeId)
        : Promise.resolve([]),
      userId
        ? db.select({
            id: foodPosts.id,
            authorName: users.name,
            authorPhotoUrl: users.photoUrl,
            content: foodPosts.content,
            verified: foodPosts.verified,
            verifiedBy: foodPosts.verifiedBy,
            verifiedAt: foodPosts.verifiedAt,
            createdAt: foodPosts.createdAt,
          })
            .from(foodPosts)
            .innerJoin(users, eq(users.id, foodPosts.authorId))
            .where(and(eq(foodPosts.hidden, false), sql`${foodPosts.content}->>'kind' = 'recipe'`))
            .orderBy(desc(foodPosts.createdAt), desc(foodPosts.id))
            .limit(100)
        : Promise.resolve([]),
    ]);

    const communityIds = communityRows.map((row) => row.id);
    const [communityRatingRows, communityCommentRows] = communityIds.length && userId
      ? await Promise.all([
          db.select({
            postId: postRatings.postId,
            count: sql<number>`count(*)::int`,
            average: sql<number | null>`case when count(*) > 0 then round(avg(${postRatings.rating})::numeric, 1)::float8 else null end`,
            myRating: sql<number | null>`max(case when ${postRatings.userId} = ${userId} then ${postRatings.rating} else null end)::int`,
          }).from(postRatings).where(inArray(postRatings.postId, communityIds)).groupBy(postRatings.postId),
          db.select({
            postId: postComments.postId,
            count: sql<number>`count(*)::int`,
          }).from(postComments).where(inArray(postComments.postId, communityIds)).groupBy(postComments.postId),
        ])
      : [[], []];

    const catalogRatingMap = new Map(catalogRatingRows.map((r) => [r.recipeId, r]));
    const catalogCommentMap = new Map(catalogCommentRows.map((r) => [r.recipeId, r.count]));
    const communityRatingMap = new Map(communityRatingRows.map((r) => [r.postId, r]));
    const communityCommentMap = new Map(communityCommentRows.map((r) => [r.postId, r.count]));

    const items: RecipeListItem[] = [
      ...catalogRows.map((row) =>
        mapCatalogRowToItem(row, {
          chefs,
          isPremiumUser,
          rating: catalogRatingMap.get(row.id),
          commentCount: catalogCommentMap.get(row.id) ?? 0,
        })
      ),
      ...communityRows.map((row) =>
        mapCommunityPostToItem(row, {
          chefs,
          rating: communityRatingMap.get(row.id),
          commentCount: communityCommentMap.get(row.id) ?? 0,
        })
      ),
    ];

    return res.json(sortRecipes(items, sort));
  })
);

// 3. GET /api/recipes/:id — Single recipe detail (catalog or community post-<uuid>)
recipesRouter.get(
  "/:id",
  asyncHandler(async (req: Request, res: Response) => {
    const recipeId = req.params.id;
    const userId = (await resolveAuthenticatedUser(req))?.userId ?? null;
    const db = await ensureDbReady();
    const chefs = chefIds();

    if (isCommunityRecipeId(recipeId)) {
      if (!userId) return res.sendStatus(401);
      const postId = extractCommunityPostId(recipeId);
      const [row] = await db.select({
        id: foodPosts.id,
        authorName: users.name,
        authorPhotoUrl: users.photoUrl,
        content: foodPosts.content,
        verified: foodPosts.verified,
        verifiedBy: foodPosts.verifiedBy,
        verifiedAt: foodPosts.verifiedAt,
        createdAt: foodPosts.createdAt,
      })
        .from(foodPosts)
        .innerJoin(users, eq(users.id, foodPosts.authorId))
        .where(
          and(
            eq(foodPosts.id, postId),
            eq(foodPosts.hidden, false),
            sql`${foodPosts.content}->>'kind' = 'recipe'`
          )
        )
        .limit(1);
      if (!row) return res.status(404).json({ error: "Recipe not found" });
      const summary = await readCommunityRatingSummary(db, postId, userId);
      return res.json(
        mapCommunityPostToItem(row, {
          chefs,
          rating: { average: summary.ratingAverage, count: summary.ratingCount, myRating: summary.myRating },
          commentCount: summary.commentCount,
        })
      );
    }

    const [row] = await db.select().from(recipes).where(eq(recipes.id, recipeId)).limit(1);
    if (!row) {
      return res.status(404).json({ error: "Recipe not found" });
    }

    const isPremiumUser = userId
      ? await subscriptionService.isUserEntitled(userId, Entitlement.PREMIUM_RECIPES)
      : false;
    const summary = await readCatalogRatingSummary(db, recipeId, userId ?? "");
    const item = mapCatalogRowToItem(row, {
      chefs,
      isPremiumUser,
      rating: { average: summary.ratingAverage, count: summary.ratingCount, myRating: userId ? summary.myRating : null },
      commentCount: summary.commentCount,
    });

    if (item.isLocked) {
      return res.status(200).json({
        ...item,
        instructions: [
          {
            step: 1,
            text: "Unlock full step-by-step instructions, precision timers, and culinary notes with Premium membership.",
          },
        ],
        unlockPrompt: {
          code: "MEMBERSHIP_REQUIRED",
          message: "This exclusive chef-crafted recipe is reserved for Premium members.",
        },
      });
    }

    return res.json(item);
  })
);

// 4. PUT /api/recipes/:id/rating — Upsert authenticated user's 1-5 rating
recipesRouter.put(
  "/:id/rating",
  authMiddleware,
  rateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = ratingBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Rating must be an integer between 1 and 5." });
    }
    const { rating } = parsed.data;
    const userId = req.user!.userId;
    const recipeId = req.params.id;
    const db = await ensureDbReady();

    if (isCommunityRecipeId(recipeId)) {
      const postId = extractCommunityPostId(recipeId);
      const summary = await db.transaction(async (tx) => {
        const [post] = await tx
          .select({ id: foodPosts.id })
          .from(foodPosts)
          .where(
            and(
              eq(foodPosts.id, postId),
              eq(foodPosts.hidden, false),
              sql`${foodPosts.content}->>'kind' = 'recipe'`
            )
          )
          .for("update");
        if (!post) return null;
        const now = new Date();
        await tx
          .insert(postRatings)
          .values({ postId, userId, rating, createdAt: now, updatedAt: now })
          .onConflictDoUpdate({
            target: [postRatings.postId, postRatings.userId],
            set: { rating, updatedAt: now },
          });
        return readCommunityRatingSummary(tx, postId, userId);
      });
      if (!summary) return res.sendStatus(404);
      return res.json(summary);
    }

    const summary = await db.transaction(async (tx) => {
      const [recipeRow] = await tx
        .select({ id: recipes.id })
        .from(recipes)
        .where(eq(recipes.id, recipeId))
        .for("update");
      if (!recipeRow) return null;
      const now = new Date();
      await tx
        .insert(recipeRatings)
        .values({ recipeId, userId, rating, createdAt: now, updatedAt: now })
        .onConflictDoUpdate({
          target: [recipeRatings.recipeId, recipeRatings.userId],
          set: { rating, updatedAt: now },
        });
      return readCatalogRatingSummary(tx, recipeId, userId);
    });
    if (!summary) return res.sendStatus(404);
    return res.json(summary);
  })
);

// 5. DELETE /api/recipes/:id/rating — Remove authenticated user's rating
recipesRouter.delete(
  "/:id/rating",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const recipeId = req.params.id;
    const db = await ensureDbReady();

    if (isCommunityRecipeId(recipeId)) {
      const postId = extractCommunityPostId(recipeId);
      const summary = await db.transaction(async (tx) => {
        const [post] = await tx
          .select({ id: foodPosts.id })
          .from(foodPosts)
          .where(
            and(
              eq(foodPosts.id, postId),
              eq(foodPosts.hidden, false),
              sql`${foodPosts.content}->>'kind' = 'recipe'`
            )
          )
          .for("update");
        if (!post) return null;
        await tx
          .delete(postRatings)
          .where(and(eq(postRatings.postId, postId), eq(postRatings.userId, userId)));
        return readCommunityRatingSummary(tx, postId, userId);
      });
      if (!summary) return res.sendStatus(404);
      return res.json(summary);
    }

    const summary = await db.transaction(async (tx) => {
      const [recipeRow] = await tx
        .select({ id: recipes.id })
        .from(recipes)
        .where(eq(recipes.id, recipeId))
        .for("update");
      if (!recipeRow) return null;
      await tx
        .delete(recipeRatings)
        .where(and(eq(recipeRatings.recipeId, recipeId), eq(recipeRatings.userId, userId)));
      return readCatalogRatingSummary(tx, recipeId, userId);
    });
    if (!summary) return res.sendStatus(404);
    return res.json(summary);
  })
);

// 6. GET /api/recipes/:id/comments — List comments/reviews with author photo & optional user rating
recipesRouter.get(
  "/:id/comments",
  asyncHandler(async (req: Request, res: Response) => {
    const parsedQuery = commentQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      return res.status(400).json({ error: "Invalid cursor" });
    }
    const { cursor } = parsedQuery.data;
    const recipeId = req.params.id;
    const userId = (await resolveAuthenticatedUser(req))?.userId ?? null;
    const canModerate = userId ? isModerator(userId) : false;
    const db = await ensureDbReady();
    const pageSize = 20;
    const before = cursor ? new Date(Number(cursor.slice(0, 13))) : null;

    if (isCommunityRecipeId(recipeId)) {
      if (!userId) return res.sendStatus(401);
      const postId = extractCommunityPostId(recipeId);
      const [post] = await db
        .select({ authorId: foodPosts.authorId, hidden: foodPosts.hidden })
        .from(foodPosts)
        .where(and(eq(foodPosts.id, postId), sql`${foodPosts.content}->>'kind' = 'recipe'`));
      if (!post || (post.hidden && !canModerate && post.authorId !== userId)) {
        return res.sendStatus(404);
      }
      const rows = await db
        .select({
          id: postComments.id,
          authorId: postComments.authorId,
          author: users.name,
          authorPhotoUrl: users.photoUrl,
          rating: postRatings.rating,
          body: postComments.body,
          createdAt: postComments.createdAt,
        })
        .from(postComments)
        .innerJoin(users, eq(users.id, postComments.authorId))
        .leftJoin(
          postRatings,
          and(eq(postRatings.postId, postComments.postId), eq(postRatings.userId, postComments.authorId))
        )
        .where(
          and(
            eq(postComments.postId, postId),
            before && cursor
              ? or(
                  lt(postComments.createdAt, before),
                  and(eq(postComments.createdAt, before), lt(postComments.id, cursor.slice(14)))
                )
              : undefined
          )
        )
        .orderBy(desc(postComments.createdAt), desc(postComments.id))
        .limit(pageSize + 1);
      const last = rows[pageSize - 1];
      const result: RecipeCommentPage = {
        next: rows.length > pageSize ? `${last.createdAt.getTime()}:${last.id}` : null,
        comments: rows.slice(0, pageSize).map((row) => ({
          id: row.id,
          recipeId,
          author: row.author,
          authorPhotoUrl: sanitizeAuthorPhoto(row.authorPhotoUrl),
          rating: row.rating ?? null,
          body: row.body,
          mine: row.authorId === userId,
          canDelete: row.authorId === userId || canModerate,
          createdAt: row.createdAt.toISOString(),
        })),
      };
      return res.json(result);
    }

    const [recipeRow] = await db.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, recipeId)).limit(1);
    if (!recipeRow) return res.sendStatus(404);

    const rows = await db
      .select({
        id: recipeComments.id,
        authorId: recipeComments.authorId,
        author: users.name,
        authorPhotoUrl: users.photoUrl,
        rating: recipeRatings.rating,
        body: recipeComments.body,
        createdAt: recipeComments.createdAt,
      })
      .from(recipeComments)
      .innerJoin(users, eq(users.id, recipeComments.authorId))
      .leftJoin(
        recipeRatings,
        and(eq(recipeRatings.recipeId, recipeComments.recipeId), eq(recipeRatings.userId, recipeComments.authorId))
      )
      .where(
        and(
          eq(recipeComments.recipeId, recipeId),
          before && cursor
            ? or(
                lt(recipeComments.createdAt, before),
                and(eq(recipeComments.createdAt, before), lt(recipeComments.id, cursor.slice(14)))
              )
            : undefined
        )
      )
      .orderBy(desc(recipeComments.createdAt), desc(recipeComments.id))
      .limit(pageSize + 1);

    const last = rows[pageSize - 1];
    const result: RecipeCommentPage = {
      next: rows.length > pageSize ? `${last.createdAt.getTime()}:${last.id}` : null,
      comments: rows.slice(0, pageSize).map((row) => ({
        id: row.id,
        recipeId,
        author: row.author,
        authorPhotoUrl: sanitizeAuthorPhoto(row.authorPhotoUrl),
        rating: row.rating ?? null,
        body: row.body,
        mine: userId !== null && row.authorId === userId,
        canDelete: userId !== null && (row.authorId === userId || canModerate),
        createdAt: row.createdAt.toISOString(),
      })),
    };
    return res.json(result);
  })
);

// 7. POST /api/recipes/:id/comments — Create a comment/review (optional rating upsert in same tx)
recipesRouter.post(
  "/:id/comments",
  authMiddleware,
  commentLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const parsed = commentBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid comment payload." });
    }
    const { body, rating } = parsed.data;
    const userId = req.user!.userId;
    const recipeId = req.params.id;
    const db = await ensureDbReady();

    const [author] = await db
      .select({ name: users.name, photoUrl: users.photoUrl })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!author) return res.sendStatus(401);

    const commentId = randomUUID();
    const now = new Date();

    if (isCommunityRecipeId(recipeId)) {
      const postId = extractCommunityPostId(recipeId);
      const outcome = await db.transaction(async (tx) => {
        const [post] = await tx
          .select({ id: foodPosts.id })
          .from(foodPosts)
          .where(
            and(
              eq(foodPosts.id, postId),
              eq(foodPosts.hidden, false),
              sql`${foodPosts.content}->>'kind' = 'recipe'`
            )
          )
          .for("update");
        if (!post) return null;
        if (rating !== undefined) {
          await tx
            .insert(postRatings)
            .values({ postId, userId, rating, createdAt: now, updatedAt: now })
            .onConflictDoUpdate({
              target: [postRatings.postId, postRatings.userId],
              set: { rating, updatedAt: now },
            });
        }
        await tx.insert(postComments).values({
          id: commentId,
          postId,
          authorId: userId,
          body,
          createdAt: now,
        });
        const [existingRating] = await tx
          .select({ rating: postRatings.rating })
          .from(postRatings)
          .where(and(eq(postRatings.postId, postId), eq(postRatings.userId, userId)))
          .limit(1);
        return { rating: existingRating?.rating ?? null };
      });
      if (!outcome) return res.sendStatus(404);
      const created: RecipeComment = {
        id: commentId,
        recipeId,
        author: author.name,
        authorPhotoUrl: sanitizeAuthorPhoto(author.photoUrl),
        rating: outcome.rating,
        body,
        mine: true,
        canDelete: true,
        createdAt: now.toISOString(),
      };
      return res.status(201).json(created);
    }

    const outcome = await db.transaction(async (tx) => {
      const [recipeRow] = await tx
        .select({ id: recipes.id })
        .from(recipes)
        .where(eq(recipes.id, recipeId))
        .for("update");
      if (!recipeRow) return null;
      if (rating !== undefined) {
        await tx
          .insert(recipeRatings)
          .values({ recipeId, userId, rating, createdAt: now, updatedAt: now })
          .onConflictDoUpdate({
            target: [recipeRatings.recipeId, recipeRatings.userId],
            set: { rating, updatedAt: now },
          });
      }
      await tx.insert(recipeComments).values({
        id: commentId,
        recipeId,
        authorId: userId,
        body,
        createdAt: now,
      });
      const [existingRating] = await tx
        .select({ rating: recipeRatings.rating })
        .from(recipeRatings)
        .where(and(eq(recipeRatings.recipeId, recipeId), eq(recipeRatings.userId, userId)))
        .limit(1);
      return { rating: existingRating?.rating ?? null };
    });
    if (!outcome) return res.sendStatus(404);

    const created: RecipeComment = {
      id: commentId,
      recipeId,
      author: author.name,
      authorPhotoUrl: sanitizeAuthorPhoto(author.photoUrl),
      rating: outcome.rating,
      body,
      mine: true,
      canDelete: true,
      createdAt: now.toISOString(),
    };
    return res.status(201).json(created);
  })
);

// 8. DELETE /api/recipes/:id/comments/:commentId — Owner or moderator deletion
recipesRouter.delete(
  "/:id/comments/:commentId",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const canModerate = isModerator(userId);
    const { id: recipeId, commentId } = req.params;
    const db = await ensureDbReady();

    if (isCommunityRecipeId(recipeId)) {
      const postId = extractCommunityPostId(recipeId);
      const [comment] = await db
        .select({
          id: postComments.id,
          authorId: postComments.authorId,
          postHidden: foodPosts.hidden,
          postAuthorId: foodPosts.authorId,
        })
        .from(postComments)
        .innerJoin(foodPosts, eq(foodPosts.id, postComments.postId))
        .where(and(eq(postComments.id, commentId), eq(postComments.postId, postId)));
      if (!comment) return res.sendStatus(404);
      if (comment.postHidden && !canModerate && comment.authorId !== userId && comment.postAuthorId !== userId) {
        return res.sendStatus(404);
      }
      if (comment.authorId !== userId && !canModerate) {
        return res.status(403).json({ message: "Hanya pemilik komentar atau moderator yang dapat menghapus komentar ini." });
      }
      const deleted = await db
        .delete(postComments)
        .where(and(eq(postComments.id, commentId), eq(postComments.postId, postId)))
        .returning();
      return res.sendStatus(deleted.length ? 204 : 404);
    }

    const [comment] = await db
      .select({ id: recipeComments.id, authorId: recipeComments.authorId })
      .from(recipeComments)
      .where(and(eq(recipeComments.id, commentId), eq(recipeComments.recipeId, recipeId)));
    if (!comment) return res.sendStatus(404);
    if (comment.authorId !== userId && !canModerate) {
      return res.status(403).json({ message: "Hanya pemilik komentar atau moderator yang dapat menghapus komentar ini." });
    }
    const deleted = await db
      .delete(recipeComments)
      .where(and(eq(recipeComments.id, commentId), eq(recipeComments.recipeId, recipeId)))
      .returning();
    return res.sendStatus(deleted.length ? 204 : 404);
  })
);

// 9. POST /api/recipes/:id/verify — Chef-only real verification toggle
recipesRouter.post(
  "/:id/verify",
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    if (!chefIds().includes(userId)) {
      return res.status(403).json({ message: "Hanya chef berwenang yang dapat memverifikasi resep." });
    }
    const parsed = verifyBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid verification payload." });
    }
    const { verified } = parsed.data;
    const recipeId = req.params.id;
    const db = await ensureDbReady();

    if (isCommunityRecipeId(recipeId)) {
      const postId = extractCommunityPostId(recipeId);
      const outcome = await db.transaction(async (tx) => {
        const [post] = await tx
          .select({ id: foodPosts.id, hidden: foodPosts.hidden })
          .from(foodPosts)
          .where(and(eq(foodPosts.id, postId), sql`${foodPosts.content}->>'kind' = 'recipe'`))
          .for("update");
        if (!post) return { status: 404 as const };
        if (verified && post.hidden) {
          return { status: 409 as const, message: "Resep yang disembunyikan tidak dapat diverifikasi." };
        }
        const verifiedAt = verified ? new Date() : null;
        await tx
          .update(foodPosts)
          .set({ verified, verifiedBy: verified ? userId : null, verifiedAt })
          .where(eq(foodPosts.id, postId));
        const body: RecipeVerificationResult = {
          verified,
          verifiedAt: verifiedAt ? verifiedAt.toISOString() : null,
        };
        return { status: 200 as const, body };
      });
      if (outcome.status === 404) return res.sendStatus(404);
      if (outcome.status === 409) return res.status(409).json({ message: outcome.message });
      return res.json(outcome.body);
    }

    const verifiedAt = verified ? new Date() : null;
    const updated = await db
      .update(recipes)
      .set({ verified, verifiedBy: verified ? userId : null, verifiedAt })
      .where(eq(recipes.id, recipeId))
      .returning();
    if (!updated.length) return res.sendStatus(404);
    const body: RecipeVerificationResult = {
      verified,
      verifiedAt: verifiedAt ? verifiedAt.toISOString() : null,
    };
    return res.json(body);
  })
);
