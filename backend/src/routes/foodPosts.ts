import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { json, Router } from "express";
import rateLimit from "express-rate-limit";
import sharp from "sharp";
import { z } from "zod";
import type { FoodPostPage } from "@better-life/shared";
import { ensureDbReady } from "../db/index.js";
import { foodPosts, postReports, users } from "../db/schema.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { authMiddleware } from "../middleware/auth.js";

export const foodPostsRouter = Router();
foodPostsRouter.use(authMiddleware);

const grams = z.number().min(0).max(2000);
const publication = z.object({
  kind: z.enum(["meal", "recipe"]),
  title: z.string().trim().min(1).max(120),
  caption: z.string().trim().max(1200).default(""),
  serving: z.string().trim().min(1).max(80),
  calories: z.number().int().min(1).max(10000),
  nutrition: z.object({
    proteinGrams: grams, carbsGrams: grams, fatGrams: grams, fiberGrams: grams,
  }).strict(),
  ingredients: z.string().trim().max(3000).default(""),
  steps: z.string().trim().max(5000).default(""),
  photo: z.string().min(16).max(5500000),
  chefTemplate: z.boolean().default(false),
}).strict().refine(v => v.kind === "recipe"
  ? Boolean(v.ingredients && v.steps)
  : !v.chefTemplate && !v.ingredients && !v.steps);

const chefIds = () => (process.env.BETTER_LIFE_CHEF_IDS ?? "")
  .split(",").map(id => id.trim()).filter(Boolean);

async function preparePhoto(data: string) {
  const parts = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!parts) return null;
  try {
    const bytes = Buffer.from(parts[2], "base64");
    // Only decode raster photos. Re-encoding removes location and device metadata.
    if (!(bytes[0] === 0xff && bytes[1] === 0xd8) &&
        !(bytes[0] === 0x89 && bytes.toString("ascii", 1, 4) === "PNG") &&
        !(bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP")) return null;
    const image = sharp(bytes, { limitInputPixels: 50000000, failOn: "warning" });
    const metadata = await image.metadata();
    if (metadata.format !== parts[1] || (metadata.pages ?? 1) > 1) return null;
    const photo = await image.rotate().resize(960, 960, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 }).toBuffer();
    return "data:image/jpeg;base64," + photo.toString("base64");
  } catch {
    return null;
  }
}

foodPostsRouter.post("/", rateLimit({
  windowMs: 15 * 60_000, limit: 20, keyGenerator: req => req.user!.userId,
  standardHeaders: true, legacyHeaders: false,
}), json({ limit: "6mb" }), asyncHandler(async (req, res) => {
  const parsed = publication.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Periksa foto, porsi, nilai gizi, dan isi postingan." });
  const { photo, chefTemplate, ...content } = parsed.data;
  const authorId = req.user!.userId;
  if (chefTemplate && !chefIds().includes(authorId)) {
    return res.status(403).json({ message: "Hanya chef Better Life yang dapat membuat template." });
  }
  const processed = await preparePhoto(photo);
  if (!processed) return res.status(400).json({ message: "Gunakan foto JPG, PNG, atau WebP yang valid." });
  const db = await ensureDbReady();
  const id = randomUUID();
  await db.insert(foodPosts).values({ id, authorId, chefTemplate, content, photo: processed, createdAt: new Date() });
  return res.status(201).json({ id });
}));

const isModerator = (id: string) => (process.env.BETTER_LIFE_MODERATOR_IDS ?? "")
  .split(",").some(value => value.trim() === id);

const filters = z.object({
  view: z.enum(["all", "recipes", "chef", "mine", "reports", "hidden"]).default("all"),
  q: z.string().trim().max(100).default(""),
  cursor: z.string().regex(/^\d{13}:[0-9a-f-]{36}$/).optional(),
});

foodPostsRouter.get("/", asyncHandler(async (req, res) => {
  const { view, q, cursor } = filters.parse(req.query);
  const userId = req.user!.userId;
  const canModerate = isModerator(userId);
  const reviewing = view === "reports" || view === "hidden";
  if (reviewing && !canModerate) return res.sendStatus(403);
  const chefs = chefIds();
  const db = await ensureDbReady();
  const pageSize = 12;
  const before = cursor ? new Date(Number(cursor.slice(0, 13))) : null;
  const rows = await db.select({
    hidden: foodPosts.hidden, version: foodPosts.reviewVersion,
    reported: sql<boolean>`exists (select 1 from food_post_reports r
      where r.post_id = ${foodPosts.id} and r.reporter_id = ${userId})`,
    id: foodPosts.id, authorId: foodPosts.authorId, author: users.name,
    content: foodPosts.content, createdAt: foodPosts.createdAt, chefTemplate: foodPosts.chefTemplate,
  }).from(foodPosts).innerJoin(users, eq(users.id, foodPosts.authorId)).where(and(
    view === "mine" ? eq(foodPosts.authorId, userId) : eq(foodPosts.hidden, view === "hidden"),
    reviewing ? ne(foodPosts.authorId, userId) : undefined,
    view === "reports" ? sql`exists (select 1 from food_post_reports r
      where r.post_id = ${foodPosts.id} and r.decision is null)` : undefined,
    view === "recipes" ? sql`${foodPosts.content}->>'kind' = 'recipe'` : undefined,
    view === "chef" ? and(eq(foodPosts.chefTemplate, true), inArray(foodPosts.authorId, chefs)) : undefined,
    q ? sql`strpos(lower(concat_ws(' ', ${foodPosts.content}->>'title', ${foodPosts.content}->>'ingredients', ${users.name})), lower(${q}::text)) > 0` : undefined,
    before && cursor ? or(lt(foodPosts.createdAt, before),
      and(eq(foodPosts.createdAt, before), lt(foodPosts.id, cursor.slice(14)))) : undefined,
  )).orderBy(desc(foodPosts.createdAt), desc(foodPosts.id)).limit(pageSize + 1);
  const last = rows[pageSize - 1];
  const summaries = reviewing && rows.length ? await db.select({
    postId: postReports.postId, reason: postReports.reason, count: sql<number>`count(*)::int`,
  }).from(postReports).where(and(
    inArray(postReports.postId, rows.map(row => row.id)),
    view === "reports" ? isNull(postReports.decision) :
      and(eq(postReports.decision, "hide"), isNull(postReports.restoredAt)),
  )).groupBy(postReports.postId, postReports.reason) : [];
  const result: FoodPostPage = {
    canModerate,
    canPublishTemplate: chefs.includes(userId),
    next: rows.length > pageSize ? last.createdAt.getTime() + ":" + last.id : null,
    posts: rows.slice(0, pageSize).map(row => ({
      ...(row.hidden && { hidden: true }),
      ...(row.reported && { reported: true }),
      ...(reviewing && { review: {
        version: row.version,
        reasons: summaries.filter(item => item.postId === row.id).map(({ reason, count }) => ({ reason, count })),
      } }),
      ...row.content, id: row.id, author: row.author, mine: row.authorId === userId,
      chefTemplate: row.chefTemplate && chefs.includes(row.authorId),
      createdAt: row.createdAt.toISOString(),
    })),
  };
  return res.json(result);
}));

foodPostsRouter.get("/:id/photo", asyncHandler(async (req, res) => {
  const db = await ensureDbReady();
  const [row] = await db.select({ photo: foodPosts.photo }).from(foodPosts).where(and(
    eq(foodPosts.id, req.params.id),
    isModerator(req.user!.userId) ? undefined :
      or(eq(foodPosts.hidden, false), eq(foodPosts.authorId, req.user!.userId)),
  ));
  if (!row) return res.sendStatus(404);
  return res.json(row);
}));

foodPostsRouter.delete("/:id", asyncHandler(async (req, res) => {
  const db = await ensureDbReady();
  const deleted = await db.delete(foodPosts).where(and(
    eq(foodPosts.id, req.params.id), eq(foodPosts.authorId, req.user!.userId)
  )).returning();
  return res.sendStatus(deleted.length ? 204 : 404);
}));

const reportBody = z.object({
  reason: z.enum(["spam", "nutrition", "unsafe", "abuse", "copyright", "other"]),
}).strict();
const reviewBody = z.object({
  decision: z.enum(["hide", "dismiss", "restore"]),
  version: z.number().int().nonnegative(),
}).strict();

foodPostsRouter.post("/:id/reports", rateLimit({
  windowMs: 15 * 60_000, limit: 30, keyGenerator: req => req.user!.userId,
}), json({ limit: "2kb" }), asyncHandler(async (req, res) => {
  const { reason } = reportBody.parse(req.body);
  const reporterId = req.user!.userId;
  const postId = req.params.id;
  const db = await ensureDbReady();
  const status = await db.transaction(async tx => {
    const [post] = await tx.select({ author: foodPosts.authorId }).from(foodPosts)
      .where(and(eq(foodPosts.id, postId), eq(foodPosts.hidden, false))).for("update");
    if (!post) return 404;
    if (post.author === reporterId) return 403;
    const rows = await tx.insert(postReports).values({ id: randomUUID(), postId, reporterId, reason })
      .onConflictDoNothing().returning();
    if (rows.length) await tx.update(foodPosts).set({
      reviewVersion: sql`${foodPosts.reviewVersion} + 1`,
    }).where(eq(foodPosts.id, postId));
    return 204;
  });
  return res.sendStatus(status);
}));

foodPostsRouter.post("/:id/review", json({ limit: "2kb" }), asyncHandler(async (req, res) => {
  const moderator = req.user!.userId;
  if (!isModerator(moderator)) return res.sendStatus(403);
  const { decision, version } = reviewBody.parse(req.body);
  const postId = req.params.id;
  const db = await ensureDbReady();
  const status = await db.transaction(async tx => {
    const [post] = await tx.select({
      author: foodPosts.authorId, hidden: foodPosts.hidden, version: foodPosts.reviewVersion,
    }).from(foodPosts).where(eq(foodPosts.id, postId)).for("update");
    if (!post) return 404;
    if (post.author === moderator) return 403;
    // A new report or another moderator's decision requires a fresh review.
    if (post.version !== version || post.hidden !== (decision === "restore")) return 409;
    if (decision === "restore") {
      await tx.update(postReports).set({ restoredAt: new Date(), restoredBy: moderator }).where(and(
        eq(postReports.postId, postId), eq(postReports.decision, "hide"), isNull(postReports.restoredAt)
      ));
    } else {
      const updated = await tx.update(postReports).set({
        decision, reviewedBy: moderator, reviewedAt: new Date(),
      }).where(and(eq(postReports.postId, postId), isNull(postReports.decision))).returning();
      if (!updated.length) return 409;
    }
    await tx.update(foodPosts).set({ hidden: decision === "hide", reviewVersion: version + 1 })
      .where(eq(foodPosts.id, postId));
    return 204;
  });
  return res.sendStatus(status);
}));
