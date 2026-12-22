import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("Food posts UI verification & interactions", () => {
  it("removes all Chef Better Life labels across mobile/app and mobile/components", () => {
    const files = [
      ...collectFiles(path.join(MOBILE_ROOT, "app")),
      ...collectFiles(path.join(MOBILE_ROOT, "components")),
    ];
    const hits: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (/chef\s+better\s+life/i.test(content)) {
        hits.push(path.relative(MOBILE_ROOT, file).replace(/\\/g, "/"));
      }
    }
    assert.deepEqual(hits, [], `Unexpected Chef Better Life label in: ${hits.join(", ")}`);
  });

  it("preserves view=chef route compatibility while displaying Terverifikasi", () => {
    const links = fs.readFileSync(path.join(MOBILE_ROOT, "components/FoodPostLinks.tsx"), "utf8");
    const route = fs.readFileSync(path.join(MOBILE_ROOT, "app/(app)/food-posts.tsx"), "utf8");
    const feed = fs.readFileSync(path.join(MOBILE_ROOT, "components/FoodPostFeed.tsx"), "utf8");
    const composer = fs.readFileSync(path.join(MOBILE_ROOT, "components/FoodPostComposer.tsx"), "utf8");
    const badge = fs.readFileSync(path.join(MOBILE_ROOT, "components/VerifiedBadge.tsx"), "utf8");

    const communitySlice = fs.readFileSync(path.join(MOBILE_ROOT, "lib/i18n/slices/community.ts"), "utf8");

    assert.match(links, /open\("chef"\)/);
    assert.ok(links.includes('t(recipes ? "community.links.recipes" : "community.links.posts")') || links.includes('t("community.verified")'));
    assert.match(communitySlice, /"community\.verified":\s*"Terverifikasi"/);
    assert.match(route, /view === "chef"/);
    assert.ok(feed.includes('id: "chef", label: t("community.filter.verified")'));
    assert.doesNotMatch(feed, /Tinjau laporan|switchView\("reports"\)/);
    assert.match(feed, /post\.verified && <VerifiedBadge/);
    assert.match(feed, /canVerify && !post\.review && !post\.hidden/);
    assert.ok(composer.includes('t("community.composer.markVerified")'));
    assert.match(communitySlice, /"community\.composer\.markVerified":\s*"Tandai terverifikasi"/);
    assert.ok(badge.includes('t("community.verified")'));
    assert.doesNotMatch(composer, /\bverified\s*:/);
  });

  it("gates comment deletion by server canDelete and uses 1-5 rating endpoints", () => {
    const sheet = fs.readFileSync(path.join(MOBILE_ROOT, "components/FoodPostCommentsSheet.tsx"), "utf8");
    const api = fs.readFileSync(path.join(MOBILE_ROOT, "lib/api/foodPostsApi.ts"), "utf8");

    assert.match(sheet, /comment\.canDelete/);
    assert.match(sheet, /\[1, 2, 3, 4, 5\]/);
    assert.match(api, /\/verify/);
    assert.match(api, /\/comments/);
    assert.match(api, /\/rating/);
  });
});
