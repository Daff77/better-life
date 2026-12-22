import type { RecipeSortOption } from "@better-life/shared";
import type { FoodItem } from "@/lib/schemas";

export function sortRecipes<T extends Pick<FoodItem, "id" | "ratingAverage" | "ratingCount" | "commentCount" | "createdAt">>(
  items: T[],
  sort: RecipeSortOption
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    const aTime = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
    const bTime = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
    const aCount = a.ratingCount ?? 0;
    const bCount = b.ratingCount ?? 0;
    const aAvg = a.ratingAverage ?? null;
    const bAvg = b.ratingAverage ?? null;
    const aComments = a.commentCount ?? 0;
    const bComments = b.commentCount ?? 0;

    if (sort === "highest_rated") {
      const aRated = aAvg !== null && aCount > 0;
      const bRated = bAvg !== null && bCount > 0;
      if (aRated !== bRated) return aRated ? -1 : 1;
      if (aRated && bRated) {
        if ((bAvg ?? 0) !== (aAvg ?? 0)) return (bAvg ?? 0) - (aAvg ?? 0);
        if (bCount !== aCount) return bCount - aCount;
      }
      if (bComments !== aComments) return bComments - aComments;
      if (bTime !== aTime) return bTime - aTime;
      return a.id.localeCompare(b.id);
    }

    if (sort === "popular") {
      if (bCount !== aCount) return bCount - aCount;
      if (bComments !== aComments) return bComments - aComments;
      const aScore = aAvg ?? -1;
      const bScore = bAvg ?? -1;
      if (bScore !== aScore) return bScore - aScore;
      if (bTime !== aTime) return bTime - aTime;
      return a.id.localeCompare(b.id);
    }

    if (bTime !== aTime) return bTime - aTime;
    return a.id.localeCompare(b.id);
  });
  return copy;
}

export function formatRatingAverage(avg: number, localeTag: string): string {
  return avg.toLocaleString(localeTag, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}
