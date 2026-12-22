import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import request from "supertest";
import type { FoodPostCommentPage, FoodPostPage } from "@better-life/shared";
import { app } from "../index.js";

const url = "/api/food-posts";
const meal = {
  kind: "meal", title: "Nasi goreng", serving: "1 piring", calories: 430,
  nutrition: { proteinGrams: 12, carbsGrams: 63.5, fatGrams: 14, fiberGrams: 3 },
};
const recipe = {
  ...meal, kind: "recipe", title: "Nasi rempah",
  ingredients: "Nasi, kunyit, daun salam", steps: "Masak nasi bersama bumbu.",
};

async function register(name: string) {
  const { body } = await request(app).post("/api/auth/register").send({
    name, email: name.toLowerCase() + "@betterlife.test",
    phone: "08123456789", password: "TestPosting!2026",
  }).expect(201);
  return { id: body.user.id as string, auth: { Authorization: "Bearer " + body.token } };
}

type Member = Awaited<ReturnType<typeof register>>;

async function page(member: Member, filters: Record<string, string> = {}): Promise<FoodPostPage> {
  const res = await request(app).get(url).set(member.auth).query(filters).expect(200);
  return res.body;
}

describe("Shared food posts", () => {
  const priorChefs = process.env.BETTER_LIFE_CHEF_IDS;
  let member: Member;
  let chef: Member;
  let photo: string;

  before(async () => {
    member = await register("Padma");
    chef = await register("Gilang");
    process.env.BETTER_LIFE_CHEF_IDS = chef.id;
    const bytes = await sharp({
      create: { width: 1200, height: 600, channels: 3, background: "#e9bd72" },
    }).withExif({ IFD0: { Artist: "Private metadata" } }).png().toBuffer();
    assert.ok((await sharp(bytes).metadata()).exif);
    photo = "data:image/png;base64," + bytes.toString("base64");
  });

  after(() => {
    if (priorChefs === undefined) delete process.env.BETTER_LIFE_CHEF_IDS;
    else process.env.BETTER_LIFE_CHEF_IDS = priorChefs;
  });

  it("requires a session for reading, publishing, loading photos and deleting", async () => {
    await request(app).get(url).expect(401);
    await request(app).post(url).send({ ...meal, photo }).expect(401);
    await request(app).get(url + "/unknown/photo").expect(401);
    await request(app).delete(url + "/unknown").expect(401);
  });

  it("rejects invalid nutrition, incomplete recipes and fake or mislabeled uploads", async () => {
    for (const changes of [
      { calories: 0 }, { serving: "  " }, { nutrition: { ...meal.nutrition, fatGrams: -1 } },
      { ...recipe, steps: "  " }, { ...recipe, ingredients: "" }, { steps: "wrong kind" },
      { photo: "https://example.invalid/not-an-upload.png" },
      { photo: "data:image/png;base64,iVBORw0KGgo=" },
      { photo: photo.replace("image/png", "image/jpeg") },
    ]) {
      await request(app).post(url).set(member.auth).send({ ...meal, photo, ...changes }).expect(400);
    }
  });

  it("shares only the public fields and a resized photo without EXIF; deletion is owner-only", async () => {
    const { body: { id } } = await request(app).post(url).set(member.auth)
      .send({ ...meal, photo, caption: "Makan siang dengan sambal matah" }).expect(201);
    const { posts } = await page(chef, { q: "GOReng" });
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0], {
      ...meal, id, caption: "Makan siang dengan sambal matah", ingredients: "", steps: "", author: "Padma",
      createdAt: posts[0].createdAt, chefTemplate: false, verified: false,
      ratingAverage: null, ratingCount: 0, myRating: null, commentCount: 0, mine: false,
    });
    const captionMatch = await page(chef, { q: "matah" });
    assert.deepEqual(captionMatch.posts.map(p => p.id), [id]);
    assert.equal((await page(member, { view: "mine", q: "goreng" })).posts[0].mine, true);
    assert.deepEqual((await page(chef, { view: "mine", q: "goreng" })).posts, []);
    assert.deepEqual((await page(chef, { view: "recipes", q: "goreng" })).posts, []);
    assert.deepEqual((await page(chef, { view: "meals", q: "goreng" })).posts.map(p => p.id), [id]);

    const path = url + "/" + id;
    await request(app).delete(path).set(chef.auth).expect(404);
    const { body } = await request(app).get(path + "/photo").set(chef.auth).expect(200);
    assert.deepEqual(Object.keys(body), ["photo"]);
    assert.match(body.photo, /^data:image\/jpeg;base64,/);
    const info = await sharp(Buffer.from(body.photo.split(",")[1], "base64")).metadata();
    assert.deepEqual([info.format, info.width, info.height, info.exif], ["jpeg", 960, 480, undefined]);
    await request(app).delete(path).set(member.auth).expect(204);
    await request(app).get(path + "/photo").set(member.auth).expect(404);
    assert.deepEqual((await page(chef, { q: "goreng" })).posts, []);
  });

  it("reserves official templates for active chefs and keeps ordinary recipes separate", async () => {
    const template = { ...recipe, photo, chefTemplate: true };
    await request(app).post(url).set(member.auth).send(template).expect(403);
    await request(app).post(url).set(member.auth).send({ ...template, authorId: chef.id }).expect(400);
    await request(app).post(url).set(chef.auth).send({ ...meal, photo, chefTemplate: true }).expect(400);
    await request(app).post(url).set(member.auth).send({ ...recipe, photo }).expect(201);
    const { body } = await request(app).post(url).set(chef.auth).send(template).expect(201);
    assert.equal((await page(chef)).canPublishTemplate, true);
    const result = await page(member, { view: "chef", q: "gilang" });
    assert.equal(result.canPublishTemplate, false);
    assert.deepEqual(result.posts.map(p => [p.id, p.chefTemplate]), [[body.id, true]]);
    assert.equal((await page(member, { view: "recipes", q: "kunyit" })).posts.length, 2);
    assert.equal((await page(member, { view: "all", q: "kunyit" })).posts.length, 2);
    assert.deepEqual((await page(member, { view: "meals", q: "kunyit" })).posts, []);
    try {
      delete process.env.BETTER_LIFE_CHEF_IDS;
      assert.deepEqual((await page(member, { view: "chef" })).posts, []);
      assert.equal((await page(chef, { q: "kunyit" })).posts.some(p => p.chefTemplate), false);
    } finally {
      process.env.BETTER_LIFE_CHEF_IDS = chef.id;
    }
  });

  it("paginates search results without gaps or duplicates when a newer meal arrives", async () => {
    const publish = async (i: number) => {
      const { body } = await request(app).post(url).set(chef.auth)
        .send({ ...meal, photo, title: "Soto " + i }).expect(201);
      return body.id as string;
    };
    const ids: string[] = [];
    for (let i = 0; i < 13; i++) ids.push(await publish(i));
    const first = await page(member, { q: "Soto" });
    assert.equal(first.posts.length, 12);
    assert.ok(first.next);
    await publish(14);
    const last = await page(member, { q: "Soto", cursor: first.next });
    assert.equal(last.next, null);
    assert.deepEqual([...first.posts, ...last.posts].map(p => p.id).sort(), ids.sort());
    await request(app).get(url).set(member.auth).query({ cursor: "invalid" }).expect(400);
  });

  it("keeps reports private, rejects duplicate votes and protects moderator decisions", async () => {
    const mod = await register("Ratih");
    const other = await register("Ardi");
    const previous = process.env.BETTER_LIFE_MODERATOR_IDS;
    process.env.BETTER_LIFE_MODERATOR_IDS = mod.id + "," + chef.id;
    try {
      const { body: { id } } = await request(app).post(url).set(chef.auth)
        .send({ ...recipe, title: "Nasi jeruk", photo, chefTemplate: true }).expect(201);
      const modMe = await request(app).get("/api/auth/me").set(mod.auth).expect(200);
      assert.equal(modMe.body.user.isModerator, true);
      const regularMe = await request(app).get("/api/auth/me").set(member.auth).expect(200);
      assert.equal(regularMe.body.user.isModerator, false);
      const path = url + "/" + id;
      const report = (account: Member, reason: string) =>
        request(app).post(path + "/reports").set(account.auth).send({ reason });
      const decide = (account: Member, decision: string, version: number) =>
        request(app).post(path + "/review").set(account.auth).send({ decision, version });
      const queue = async () => (await page(mod, { view: "reports" })).posts;
      await request(app).post(path + "/reports").send({ reason: "spam" }).expect(401);
      await report(chef, "spam").expect(403);
      await report(member, "invalid").expect(400);
      await report(member, "nutrition").expect(204);
      await report(member, "spam").expect(204);
      assert.equal((await page(member, { q: "jeruk" })).posts[0].reported, true);
      const visible = (await page(other, { q: "jeruk" })).posts[0];
      assert.ok(!visible.reported && !visible.review);
      for (const view of ["reports", "hidden"]) {
        await request(app).get(url).set(member.auth).query({ view }).expect(403);
      }
      assert.deepEqual((await queue())[0].review, { version: 1, reasons: [{ reason: "nutrition", count: 1 }] });
      assert.equal((await page(chef, { view: "reports" })).posts.length, 0);
      await decide(member, "hide", 1).expect(403);
      await decide(chef, "hide", 1).expect(403);
      await report(other, "unsafe").expect(204);
      await decide(mod, "hide", 1).expect(409);
      await decide(mod, "hide", 2).expect(204);
      assert.deepEqual(await queue(), []);
      for (const view of ["all", "chef", "recipes"]) {
        assert.deepEqual((await page(member, { q: "jeruk", view })).posts, []);
      }
      assert.equal((await page(chef, { view: "mine", q: "jeruk" })).posts[0].hidden, true);
      const hidden = (await page(mod, { view: "hidden" })).posts[0];
      assert.equal(hidden.review?.reasons.length, 2);
      await request(app).get(path + "/photo").set(member.auth).expect(404);
      await request(app).get(path + "/photo").set(mod.auth).expect(200);
      await decide(mod, "restore", 3).expect(204);
      await request(app).get(path + "/photo").set(member.auth).expect(200);
      await decide(mod, "hide", 4).expect(409);
      const second = await request(app).post(url).set(member.auth).send({ ...meal, photo }).expect(201);
      const secondPath = url + "/" + second.body.id;
      await request(app).post(secondPath + "/reports").set(other.auth).send({ reason: "spam" }).expect(204);
      await request(app).post(secondPath + "/review").set(mod.auth).send({ decision: "dismiss", version: 1 }).expect(204);
      assert.deepEqual(await queue(), []);
      await request(app).get(secondPath + "/photo").set(other.auth).expect(200);
    } finally {
      if (previous === undefined) delete process.env.BETTER_LIFE_MODERATOR_IDS;
      else process.env.BETTER_LIFE_MODERATOR_IDS = previous;
    }
  });

  it("supports comments with owner/moderator deletion and cursor pagination", async () => {
    const mod = await register("Sinta");
    const other = await register("Bima");
    const previousMods = process.env.BETTER_LIFE_MODERATOR_IDS;
    process.env.BETTER_LIFE_MODERATOR_IDS = mod.id;
    try {
      const { body: { id } } = await request(app).post(url).set(member.auth)
        .send({ ...recipe, title: "Sup jagung komentar", photo }).expect(201);
      const commentsUrl = `${url}/${id}/comments`;

      // Auth & validation checks
      await request(app).get(commentsUrl).expect(401);
      await request(app).post(commentsUrl).send({ body: "Halo" }).expect(401);
      await request(app).delete(`${commentsUrl}/unknown`).expect(401);
      await request(app).post(commentsUrl).set(other.auth).send({ body: "   " }).expect(400);
      await request(app).post(commentsUrl).set(other.auth).send({ body: "a".repeat(501) }).expect(400);
      await request(app).post(commentsUrl).set(other.auth).send({ body: "Halo", authorId: chef.id }).expect(400);
      await request(app).get(`${url}/missing-post/comments`).set(other.auth).expect(404);
      await request(app).post(`${url}/missing-post/comments`).set(other.auth).send({ body: "Halo" }).expect(404);

      // Create comments & verify count
      const { body: c1 } = await request(app).post(commentsUrl).set(other.auth)
        .send({ body: "Enak sekali resepnya!" }).expect(201);
      assert.equal(c1.author, "Bima");
      assert.equal(c1.body, "Enak sekali resepnya!");
      assert.equal(c1.mine, true);
      assert.equal(c1.canDelete, true);
      assert.equal("authorId" in c1, false);

      const { body: c2 } = await request(app).post(commentsUrl).set(member.auth)
        .send({ body: "Terima kasih!" }).expect(201);

      // Regular non-owner cannot delete another's comment
      await request(app).delete(`${commentsUrl}/${c1.id}`).set(member.auth).expect(403);
      assert.equal((await page(other, { q: "Sup jagung komentar" })).posts[0].commentCount, 2);

      // Check flags per viewer
      const seenByOther = (await request(app).get(commentsUrl).set(other.auth).expect(200)).body as FoodPostCommentPage;
      const seenC1ByOther = seenByOther.comments.find(c => c.id === c1.id)!;
      const seenC2ByOther = seenByOther.comments.find(c => c.id === c2.id)!;
      assert.equal(seenC1ByOther.mine, true);
      assert.equal(seenC1ByOther.canDelete, true);
      assert.equal(seenC2ByOther.mine, false);
      assert.equal(seenC2ByOther.canDelete, false);

      const seenByMod = (await request(app).get(commentsUrl).set(mod.auth).expect(200)).body as FoodPostCommentPage;
      assert.ok(seenByMod.comments.every(c => c.canDelete));

      // Owner deletes own comment
      await request(app).delete(`${commentsUrl}/${c2.id}`).set(member.auth).expect(204);
      assert.equal((await page(other, { q: "Sup jagung komentar" })).posts[0].commentCount, 1);

      // Moderator deletes another user's comment
      await request(app).delete(`${commentsUrl}/${c1.id}`).set(mod.auth).expect(204);
      assert.equal((await page(other, { q: "Sup jagung komentar" })).posts[0].commentCount, 0);

      // Pagination across > 20 comments
      const createdIds: string[] = [];
      for (let i = 0; i < 22; i++) {
        const res = await request(app).post(commentsUrl).set(other.auth)
          .send({ body: `Komentar ${i}` }).expect(201);
        createdIds.push(res.body.id);
      }
      const firstPage = (await request(app).get(commentsUrl).set(member.auth).expect(200)).body as FoodPostCommentPage;
      assert.equal(firstPage.comments.length, 20);
      assert.ok(firstPage.next);
      const secondPage = (await request(app).get(commentsUrl).set(member.auth).query({ cursor: firstPage.next }).expect(200)).body as FoodPostCommentPage;
      assert.equal(secondPage.comments.length, 2);
      assert.equal(secondPage.next, null);
      assert.deepEqual(
        [...firstPage.comments, ...secondPage.comments].map(c => c.id).sort(),
        createdIds.sort()
      );
      await request(app).get(commentsUrl).set(member.auth).query({ cursor: "bad-cursor" }).expect(400);

      // Hidden post blocks new comments and hides comment list from non-mod/non-author
      await request(app).post(`${url}/${id}/reports`).set(other.auth).send({ reason: "spam" }).expect(204);
      await request(app).post(`${url}/${id}/review`).set(mod.auth).send({ decision: "hide", version: 1 }).expect(204);
      await request(app).post(commentsUrl).set(other.auth).send({ body: "Tidak boleh" }).expect(404);
      await request(app).get(commentsUrl).set(other.auth).expect(404);
      await request(app).get(commentsUrl).set(mod.auth).expect(200);
      await request(app).get(commentsUrl).set(member.auth).expect(200);
    } finally {
      if (previousMods === undefined) delete process.env.BETTER_LIFE_MODERATOR_IDS;
      else process.env.BETTER_LIFE_MODERATOR_IDS = previousMods;
    }
  });

  it("supports one replaceable 1-5 rating per account and updates averages accurately", async () => {
    const raterA = await register("Dina");
    const raterB = await register("Eko");
    const { body: { id } } = await request(app).post(url).set(member.auth)
      .send({ ...meal, title: "Bubur ayam rating", photo }).expect(201);
    const ratingUrl = `${url}/${id}/rating`;

    await request(app).put(ratingUrl).send({ rating: 4 }).expect(401);
    await request(app).delete(ratingUrl).expect(401);
    for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 3.5 }, { rating: "5" }, { rating: 4, userId: chef.id }]) {
      await request(app).put(ratingUrl).set(raterA.auth).send(bad).expect(400);
    }
    await request(app).put(`${url}/missing/rating`).set(raterA.auth).send({ rating: 5 }).expect(404);

    // First rating
    const r1 = (await request(app).put(ratingUrl).set(raterA.auth).send({ rating: 2 }).expect(200)).body;
    assert.deepEqual(r1, { ratingAverage: 2, ratingCount: 1, myRating: 2 });

    // Second user rates 5 -> avg 3.5, count 2
    const r2 = (await request(app).put(ratingUrl).set(raterB.auth).send({ rating: 5 }).expect(200)).body;
    assert.deepEqual(r2, { ratingAverage: 3.5, ratingCount: 2, myRating: 5 });

    // First user replaces 2 -> 4 -> count stays 2, avg becomes 4.5
    const r3 = (await request(app).put(ratingUrl).set(raterA.auth).send({ rating: 4 }).expect(200)).body;
    assert.deepEqual(r3, { ratingAverage: 4.5, ratingCount: 2, myRating: 4 });

    const seenByA = (await page(raterA, { q: "Bubur ayam rating" })).posts[0];
    assert.equal(seenByA.ratingAverage, 4.5);
    assert.equal(seenByA.ratingCount, 2);
    assert.equal(seenByA.myRating, 4);

    const seenByChef = (await page(chef, { q: "Bubur ayam rating" })).posts[0];
    assert.equal(seenByChef.ratingAverage, 4.5);
    assert.equal(seenByChef.ratingCount, 2);
    assert.equal(seenByChef.myRating, null);

    // Remove rating A -> avg 5, count 1, myRating null
    const deleted = (await request(app).delete(ratingUrl).set(raterA.auth).expect(200)).body;
    assert.deepEqual(deleted, { ratingAverage: 5, ratingCount: 1, myRating: null });

    // Hidden post blocks rating deletion with 404
    const mod = await register("Tania");
    const previousMods = process.env.BETTER_LIFE_MODERATOR_IDS;
    process.env.BETTER_LIFE_MODERATOR_IDS = mod.id;
    try {
      await request(app).post(`${url}/${id}/reports`).set(raterB.auth).send({ reason: "spam" }).expect(204);
      await request(app).post(`${url}/${id}/review`).set(mod.auth).send({ decision: "hide", version: 1 }).expect(204);
      await request(app).delete(ratingUrl).set(raterB.auth).expect(404);
    } finally {
      if (previousMods === undefined) delete process.env.BETTER_LIFE_MODERATOR_IDS;
      else process.env.BETTER_LIFE_MODERATOR_IDS = previousMods;
    }
  });

  it("enforces server-only chef verification including revoke and blocks user spoofing", async () => {
    const author = await register("Wulan");
    const verifyChef = await register("Nadia");
    const modOnly = await register("Hendra");
    const previousMods = process.env.BETTER_LIFE_MODERATOR_IDS;
    const previousChefs = process.env.BETTER_LIFE_CHEF_IDS;
    process.env.BETTER_LIFE_MODERATOR_IDS = modOnly.id;
    process.env.BETTER_LIFE_CHEF_IDS = `${chef.id},${verifyChef.id}`;
    try {
      // Regular users cannot spoof verified fields when creating a post
      for (const spoof of [
        { verified: true },
        { isVerified: true },
        { verifiedBy: verifyChef.id },
        { verifiedAt: new Date().toISOString() },
      ]) {
        await request(app).post(url).set(author.auth).send({ ...meal, photo, ...spoof }).expect(400);
      }

      // Create ordinary post and chef template post
      const { body: { id: userPostId } } = await request(app).post(url).set(author.auth)
        .send({ ...recipe, title: "Pepes tahu verif", photo }).expect(201);
      const { body: { id: chefPostId } } = await request(app).post(url).set(verifyChef.auth)
        .send({ ...recipe, title: "Rawon verif chef", photo, chefTemplate: true }).expect(201);

      // Non-chef and moderator-only cannot verify or revoke
      await request(app).post(`${url}/${userPostId}/verify`).send({ verified: true }).expect(401);
      await request(app).post(`${url}/${userPostId}/verify`).set(author.auth).send({ verified: true }).expect(403);
      await request(app).post(`${url}/${userPostId}/verify`).set(modOnly.auth).send({ verified: true }).expect(403);
      await request(app).post(`${url}/${chefPostId}/verify`).set(author.auth).send({ verified: false }).expect(403);
      await request(app).post(`${url}/${userPostId}/verify`).set(verifyChef.auth).send({ verified: "yes" }).expect(400);
      await request(app).post(`${url}/${userPostId}/verify`).set(verifyChef.auth).send({ verified: true, verifiedBy: author.id }).expect(400);

      assert.equal((await page(author)).canVerify, false);
      assert.equal((await page(verifyChef)).canVerify, true);
      assert.equal((await page(author, { q: "Pepes tahu verif" })).posts[0].verified, false);
      assert.equal((await page(author, { q: "Rawon verif chef" })).posts[0].verified, true);

      // Chef verifies ordinary member's post -> shows in both view=chef and view=verified
      const verifiedRes = (await request(app).post(`${url}/${userPostId}/verify`).set(verifyChef.auth)
        .send({ verified: true }).expect(200)).body;
      assert.equal(verifiedRes.verified, true);
      assert.ok(verifiedRes.verifiedAt);
      assert.equal((await page(author, { view: "chef", q: "Pepes tahu verif" })).posts[0].verified, true);
      assert.equal((await page(author, { view: "verified", q: "Pepes tahu verif" })).posts[0].verified, true);

      // Chef revokes verification on ordinary member's post
      const revokedRes = (await request(app).post(`${url}/${userPostId}/verify`).set(verifyChef.auth)
        .send({ verified: false }).expect(200)).body;
      assert.deepEqual(revokedRes, { verified: false, verifiedAt: null });
      assert.equal((await page(author, { q: "Pepes tahu verif" })).posts[0].verified, false);
      assert.deepEqual((await page(author, { view: "chef", q: "Pepes tahu verif" })).posts, []);
      assert.deepEqual((await page(author, { view: "verified", q: "Pepes tahu verif" })).posts, []);

      // Chef revokes verification on their own chefTemplate post -> disappears from verified filter
      await request(app).post(`${url}/${chefPostId}/verify`).set(verifyChef.auth).send({ verified: false }).expect(200);
      assert.equal((await page(author, { q: "Rawon verif chef" })).posts[0].verified, false);
      assert.deepEqual((await page(author, { view: "chef", q: "Rawon verif chef" })).posts, []);

      // Re-verify, hide by moderator, verify hidden rejected (409), revoke hidden allowed (200)
      await request(app).post(`${url}/${userPostId}/verify`).set(verifyChef.auth).send({ verified: true }).expect(200);
      await request(app).post(`${url}/${userPostId}/reports`).set(modOnly.auth).send({ reason: "nutrition" }).expect(204);
      await request(app).post(`${url}/${userPostId}/review`).set(modOnly.auth).send({ decision: "hide", version: 1 }).expect(204);
      await request(app).post(`${url}/${userPostId}/verify`).set(verifyChef.auth).send({ verified: true }).expect(409);
      await request(app).post(`${url}/${userPostId}/verify`).set(verifyChef.auth).send({ verified: false }).expect(200);
    } finally {
      if (previousMods === undefined) delete process.env.BETTER_LIFE_MODERATOR_IDS;
      else process.env.BETTER_LIFE_MODERATOR_IDS = previousMods;
      if (previousChefs === undefined) delete process.env.BETTER_LIFE_CHEF_IDS;
      else process.env.BETTER_LIFE_CHEF_IDS = previousChefs;
    }
  });

  it("backfills existing chef_template rows safely in migration 0010", async () => {
    const migDir = path.resolve(__dirname, "../db/migrations");
    const db = await PGlite.create();
    try {
      const files = fs.readdirSync(migDir).filter(f => f.endsWith(".sql")).sort();
      const pre = files.filter(f => f < "0010_");
      for (const f of pre) {
        await db.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
      }
      await db.query(
        "INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)",
        ["u-chef", "Chef Migration", "chef.mig@test.invalid", "hash"]
      );
      await db.query(
        "INSERT INTO food_posts (id, author_id, content, photo, chef_template, created_at) VALUES ($1, $2, $3::jsonb, $4, true, now()), ($5, $2, $3::jsonb, $4, false, now())",
        ["p-chef", "u-chef", JSON.stringify({ ...recipe, caption: "" }), "data:image/jpeg;base64,AA==", "p-regular"]
      );
      await db.exec(fs.readFileSync(path.join(migDir, "0010_post_interactions_and_verification.sql"), "utf8"));
      const { rows } = await db.query<{ id: string; verified: boolean; verified_by: string | null }>(
        "SELECT id, verified, verified_by FROM food_posts ORDER BY id"
      );
      assert.deepEqual(rows, [
        { id: "p-chef", verified: true, verified_by: "u-chef" },
        { id: "p-regular", verified: false, verified_by: null },
      ]);
      // Constraints enforce comment length and rating bounds
      await assert.rejects(() =>
        db.query("INSERT INTO food_post_ratings (post_id, user_id, rating) VALUES ('p-regular', 'u-chef', 6)")
      );
      await assert.rejects(() =>
        db.query("INSERT INTO food_post_comments (id, post_id, author_id, body) VALUES ('c1', 'p-regular', 'u-chef', '')")
      );
    } finally {
      await db.close();
    }
  });
});
