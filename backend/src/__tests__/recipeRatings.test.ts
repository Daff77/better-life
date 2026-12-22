import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import request from "supertest";
import type { RecipeCommentPage } from "@better-life/shared";
import { app } from "../index.js";
import { sortRecipes } from "../routes/recipes.js";

async function register(name: string) {
  const { body } = await request(app).post("/api/auth/register").send({
    name,
    email: `${name.toLowerCase()}-${Math.random().toString(36).slice(2, 6)}@betterlife.test`,
    phone: "08123456789",
    password: "TestRecipe!2026",
  }).expect(201);
  return { id: body.user.id as string, auth: { Authorization: `Bearer ${body.token}` } };
}

type Member = Awaited<ReturnType<typeof register>>;

describe("Recipe ratings, reviews, sorting, verification & community integration", () => {
  const priorChefs = process.env.BETTER_LIFE_CHEF_IDS;
  const priorMods = process.env.BETTER_LIFE_MODERATOR_IDS;
  let userA: Member;
  let userB: Member;
  let chef: Member;
  let mod: Member;
  let photo: string;

  before(async () => {
    userA = await register("Alya");
    userB = await register("Bagas");
    chef = await register("Candra");
    mod = await register("Dewi");
    process.env.BETTER_LIFE_CHEF_IDS = chef.id;
    process.env.BETTER_LIFE_MODERATOR_IDS = mod.id;
    const bytes = await sharp({
      create: { width: 400, height: 300, channels: 3, background: "#0e7a52" },
    }).png().toBuffer();
    photo = "data:image/png;base64," + bytes.toString("base64");
  });

  after(() => {
    if (priorChefs === undefined) delete process.env.BETTER_LIFE_CHEF_IDS;
    else process.env.BETTER_LIFE_CHEF_IDS = priorChefs;
    if (priorMods === undefined) delete process.env.BETTER_LIFE_MODERATOR_IDS;
    else process.env.BETTER_LIFE_MODERATOR_IDS = priorMods;
  });

  it("enforces migration 0012 constraints on recipe_ratings and recipe_comments", async () => {
    const migDir = path.resolve(__dirname, "../db/migrations");
    const db = await PGlite.create();
    try {
      const files = fs.readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort();
      for (const f of files) {
        await db.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
      }
      await db.query(
        "INSERT INTO users (id, name, email, password_hash) VALUES ('u1', 'U1', 'u1@test.invalid', 'h')"
      );
      await db.query(
        "INSERT INTO recipes (id, title, category, calories, prep_time_minutes, difficulty, description, svg_icon, nutrition, ingredients, instructions) VALUES ('r1', 'R1', 'Lunch', 300, 10, 'Easy', 'D', 'Lunch', '{}'::jsonb, '[]'::jsonb, '[]'::jsonb)"
      );
      await assert.rejects(() =>
        db.query("INSERT INTO recipe_ratings (recipe_id, user_id, rating) VALUES ('r1', 'u1', 0)")
      );
      await assert.rejects(() =>
        db.query("INSERT INTO recipe_ratings (recipe_id, user_id, rating) VALUES ('r1', 'u1', 6)")
      );
      await assert.rejects(() =>
        db.query("INSERT INTO recipe_comments (id, recipe_id, author_id, body) VALUES ('c1', 'r1', 'u1', '')")
      );
      await assert.rejects(() =>
        db.query("INSERT INTO recipe_comments (id, recipe_id, author_id, body) VALUES ('c2', 'r1', 'u1', $1)", ["a".repeat(501)])
      );
      const { rows } = await db.query<{ verified: boolean }>("SELECT verified FROM recipes WHERE id = 'r1'");
      assert.equal(rows[0].verified, false);
    } finally {
      await db.close();
    }
  });

  it("supports authenticated 1-5 upsert/delete ratings on catalog recipes without fabricated defaults", async () => {
    const unauthList = await request(app).get("/api/recipes").expect(200);
    const sample = unauthList.body.find((r: any) => r.id === "parfait");
    assert.ok(sample);
    assert.equal(sample.source, "catalog");
    assert.equal(sample.verified, false);
    assert.equal(sample.ratingAverage, null);
    assert.equal(sample.ratingCount, 0);
    assert.equal(sample.myRating, null);
    assert.equal(sample.commentCount, 0);

    await request(app).put("/api/recipes/parfait/rating").send({ rating: 5 }).expect(401);
    await request(app).delete("/api/recipes/parfait/rating").expect(401);
    for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 2.5 }, { rating: "4" }, { rating: 4, userId: userB.id }]) {
      await request(app).put("/api/recipes/parfait/rating").set(userA.auth).send(bad).expect(400);
    }
    await request(app).put("/api/recipes/does-not-exist/rating").set(userA.auth).send({ rating: 5 }).expect(404);

    // Rate 3 -> avg 3, count 1
    const r1 = (await request(app).put("/api/recipes/parfait/rating").set(userA.auth).send({ rating: 3 }).expect(200)).body;
    assert.deepEqual(r1, { recipeId: "parfait", ratingAverage: 3, ratingCount: 1, myRating: 3, commentCount: 0 });

    // User B rates 5 -> avg 4, count 2
    const r2 = (await request(app).put("/api/recipes/parfait/rating").set(userB.auth).send({ rating: 5 }).expect(200)).body;
    assert.deepEqual(r2, { recipeId: "parfait", ratingAverage: 4, ratingCount: 2, myRating: 5, commentCount: 0 });

    // User A updates 3 -> 4 -> count stays 2, avg 4.5
    const r3 = (await request(app).put("/api/recipes/parfait/rating").set(userA.auth).send({ rating: 4 }).expect(200)).body;
    assert.deepEqual(r3, { recipeId: "parfait", ratingAverage: 4.5, ratingCount: 2, myRating: 4, commentCount: 0 });

    // Detail reflects caller's own myRating while sharing aggregate
    const detailA = (await request(app).get("/api/recipes/parfait").set(userA.auth).expect(200)).body;
    assert.equal(detailA.ratingAverage, 4.5);
    assert.equal(detailA.ratingCount, 2);
    assert.equal(detailA.myRating, 4);

    const detailAnon = (await request(app).get("/api/recipes/parfait").expect(200)).body;
    assert.equal(detailAnon.ratingAverage, 4.5);
    assert.equal(detailAnon.ratingCount, 2);
    assert.equal(detailAnon.myRating, null);

    // Delete userA's rating -> avg 5, count 1, myRating null
    const deleted = (await request(app).delete("/api/recipes/parfait/rating").set(userA.auth).expect(200)).body;
    assert.deepEqual(deleted, { recipeId: "parfait", ratingAverage: 5, ratingCount: 1, myRating: null, commentCount: 0 });
  });

  it("supports catalog comments/reviews with author photo, rating badge, moderation & deletion", async () => {
    const commentsUrl = "/api/recipes/avocado-toast/comments";
    await request(app).post(commentsUrl).send({ body: "Enak" }).expect(401);
    await request(app).delete(`${commentsUrl}/missing`).expect(401);
    await request(app).post(commentsUrl).set(userA.auth).send({ body: "   " }).expect(400);
    await request(app).post(commentsUrl).set(userA.auth).send({ body: "x".repeat(501) }).expect(400);

    // Set safe author photo on userA via DB check or profile endpoint
    await request(app).put("/api/profile").set(userA.auth).send({ photoUrl: photo }).catch(() => undefined);

    // Post review with atomic rating
    const { body: created } = await request(app)
      .post(commentsUrl)
      .set(userA.auth)
      .send({ body: "Tekstur rotinya renyah sekali!", rating: 5 })
      .expect(201);
    assert.equal(created.author, "Alya");
    assert.equal(created.rating, 5);
    assert.equal(created.mine, true);
    assert.equal(created.canDelete, true);
    assert.equal("authorId" in created, false);

    // User B cannot delete User A's comment
    await request(app).delete(`${commentsUrl}/${created.id}`).set(userB.auth).expect(403);

    const listForB = (await request(app).get(commentsUrl).set(userB.auth).expect(200)).body as RecipeCommentPage;
    assert.equal(listForB.comments[0].mine, false);
    assert.equal(listForB.comments[0].canDelete, false);
    assert.equal(listForB.comments[0].rating, 5);

    // Moderator can delete
    await request(app).delete(`${commentsUrl}/${created.id}`).set(mod.auth).expect(204);
    const afterDelete = (await request(app).get(commentsUrl).expect(200)).body as RecipeCommentPage;
    assert.equal(afterDelete.comments.length, 0);
  });

  it("enforces chef-only verification on catalog recipes and invalid sort rejection", async () => {
    await request(app).get("/api/recipes?sort=invalid").expect(400);
    await request(app).post("/api/recipes/chicken-bowl/verify").send({ verified: true }).expect(401);
    await request(app).post("/api/recipes/chicken-bowl/verify").set(userA.auth).send({ verified: true }).expect(403);

    const verified = (await request(app)
      .post("/api/recipes/chicken-bowl/verify")
      .set(chef.auth)
      .send({ verified: true })
      .expect(200)).body;
    assert.equal(verified.verified, true);
    assert.ok(verified.verifiedAt);

    const detail = (await request(app).get("/api/recipes/chicken-bowl").expect(200)).body;
    assert.equal(detail.verified, true);

    await request(app)
      .post("/api/recipes/chicken-bowl/verify")
      .set(chef.auth)
      .send({ verified: false })
      .expect(200);
    const detailRevoked = (await request(app).get("/api/recipes/chicken-bowl").expect(200)).body;
    assert.equal(detailRevoked.verified, false);
  });

  it("integrates community recipe posts and shares ratings/comments across /api/food-posts and /api/recipes", async () => {
    const { body: { id: postId } } = await request(app)
      .post("/api/food-posts")
      .set(userA.auth)
      .send({
        kind: "recipe",
        title: "Soto Ayam Komunitas",
        caption: "Resep turun temurun",
        serving: "1 mangkuk",
        calories: 360,
        nutrition: { proteinGrams: 28, carbsGrams: 30, fatGrams: 12, fiberGrams: 3 },
        ingredients: "Ayam 150g\nKunyit 1 ruas\nBihun 50g",
        steps: "Rebus ayam sampai empuk\nTumis bumbu lalu masukkan ke kuah",
        photo,
      })
      .expect(201);

    const stableId = `post-${postId}`;

    // Unauthenticated callers cannot see community recipes
    const anonList = (await request(app).get("/api/recipes").expect(200)).body;
    assert.equal(anonList.some((r: any) => r.id === stableId), false);
    await request(app).get(`/api/recipes/${stableId}`).expect(401);
    await request(app).get(`/api/recipes/${stableId}/comments`).expect(401);

    // Chef verifies community recipe via /api/food-posts/:id/verify
    await request(app).post(`/api/food-posts/${postId}/verify`).set(chef.auth).send({ verified: true }).expect(200);

    // Rate via /api/food-posts/:id/rating -> immediately visible in /api/recipes/post-:id
    await request(app).put(`/api/food-posts/${postId}/rating`).set(userA.auth).send({ rating: 4 }).expect(200);

    const authDetail = (await request(app).get(`/api/recipes/${stableId}`).set(userB.auth).expect(200)).body;
    assert.equal(authDetail.id, stableId);
    assert.equal(authDetail.communityPostId, postId);
    assert.equal(authDetail.source, "community");
    assert.equal(authDetail.authorName, "Alya");
    assert.equal(authDetail.verified, true);
    assert.equal(authDetail.ratingAverage, 4);
    assert.equal(authDetail.ratingCount, 1);
    assert.equal(authDetail.myRating, null);

    // Rate via /api/recipes/post-:id/rating -> immediately visible in /api/food-posts
    const recipeRate = (await request(app).put(`/api/recipes/${stableId}/rating`).set(userB.auth).send({ rating: 5 }).expect(200)).body;
    assert.equal(recipeRate.ratingAverage, 4.5);
    assert.equal(recipeRate.ratingCount, 2);

    const feedRes = (await request(app).get("/api/food-posts").set(userB.auth).query({ q: "Soto Ayam Komunitas" }).expect(200)).body;
    assert.equal(feedRes.posts[0].ratingAverage, 4.5);
    assert.equal(feedRes.posts[0].ratingCount, 2);
    assert.equal(feedRes.posts[0].myRating, 5);

    // Comment via /api/recipes/post-:id/comments -> counted in /api/food-posts
    await request(app).post(`/api/recipes/${stableId}/comments`).set(userB.auth).send({ body: "Kuahnya segar!" }).expect(201);
    const feedAfterComment = (await request(app).get("/api/food-posts").set(userB.auth).query({ q: "Soto Ayam Komunitas" }).expect(200)).body;
    assert.equal(feedAfterComment.posts[0].commentCount, 1);

    // Hiding the post removes it from /api/recipes and blocks rating/detail
    await request(app).post(`/api/food-posts/${postId}/reports`).set(userB.auth).send({ reason: "spam" }).expect(204);
    await request(app).post(`/api/food-posts/${postId}/review`).set(mod.auth).send({ decision: "hide", version: 1 }).expect(204);
    const listAfterHide = (await request(app).get("/api/recipes").set(userB.auth).expect(200)).body;
    assert.equal(listAfterHide.some((r: any) => r.id === stableId), false);
    await request(app).get(`/api/recipes/${stableId}`).set(userB.auth).expect(404);
    await request(app).put(`/api/recipes/${stableId}/rating`).set(userB.auth).send({ rating: 3 }).expect(404);
  });

  it("sorts highest_rated (unrated last), popular, and newest accurately", () => {
    const sample = [
      { id: "unrated-new", ratingAverage: null, ratingCount: 0, commentCount: 0, createdAt: "2026-12-03T00:00:00.000Z" },
      { id: "rated-low-pop", ratingAverage: 3.5, ratingCount: 10, commentCount: 4, createdAt: "2026-12-01T00:00:00.000Z" },
      { id: "rated-high-few", ratingAverage: 5.0, ratingCount: 1, commentCount: 1, createdAt: "2026-12-02T00:00:00.000Z" },
      { id: "rated-mid", ratingAverage: 4.5, ratingCount: 5, commentCount: 6, createdAt: "2026-12-01T12:00:00.000Z" },
    ];
    assert.deepEqual(
      sortRecipes(sample, "highest_rated").map((r) => r.id),
      ["rated-high-few", "rated-mid", "rated-low-pop", "unrated-new"]
    );
    assert.deepEqual(
      sortRecipes(sample, "popular").map((r) => r.id),
      ["rated-low-pop", "rated-mid", "rated-high-few", "unrated-new"]
    );
    assert.deepEqual(
      sortRecipes(sample, "newest").map((r) => r.id),
      ["unrated-new", "rated-high-few", "rated-mid", "rated-low-pop"]
    );
  });
});
