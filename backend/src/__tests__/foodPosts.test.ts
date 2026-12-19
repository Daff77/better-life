import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import request from "supertest";
import type { FoodPostPage } from "@better-life/shared";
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
      .send({ ...meal, photo, caption: "Makan siang" }).expect(201);
    const { posts } = await page(chef, { q: "GOReng" });
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0], {
      ...meal, id, caption: "Makan siang", ingredients: "", steps: "", author: "Padma",
      createdAt: posts[0].createdAt, chefTemplate: false, mine: false,
    });
    assert.equal((await page(member, { view: "mine", q: "goreng" })).posts[0].mine, true);
    assert.deepEqual((await page(chef, { view: "mine", q: "goreng" })).posts, []);
    assert.deepEqual((await page(chef, { view: "recipes", q: "goreng" })).posts, []);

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
});
