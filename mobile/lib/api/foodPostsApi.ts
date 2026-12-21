import { t } from "@/lib/i18n";
import type {
  FoodPostComment,
  FoodPostCommentPage,
  FoodPostContent,
  FoodPostPage,
  FoodPostRatingSummary,
  FoodPostVerificationResult,
  PostDecision,
} from "@better-life/shared";
import { accountRevision } from "@/lib/accountScope";
import { sessionStorage } from "@/lib/sessionStorage";
import { API_BASE_URL } from "./config";
import { fetchApiWithTimeout } from "./transport";

export type PostView = "meals" | "recipes" | "chef" | "mine" | "reports" | "hidden";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const revision = accountRevision();
  const token = (await sessionStorage.getSession())?.token;
  if (!token || revision !== accountRevision()) throw new Error(t("community.err.relogin"));
  const response = await fetchApiWithTimeout(API_BASE_URL + "/food-posts" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + token,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  }, options.body ? 45000 : 15000).catch(() => {
    throw new Error(t("community.err.network"));
  });
  if (revision !== accountRevision()) throw new Error(t("community.err.accountChanged"));
  if (!response.ok) {
    if (response.status === 401) throw new Error(t("community.err.relogin"));
    if (response.status === 413) throw new Error(t("community.err.photoTooLarge"));
    if (response.status === 429) throw new Error(t("community.err.rateLimit"));
    if (response.status === 403 && path.startsWith("?")) throw new Error(t("community.err.forbidden"));
    if (response.status === 400 || response.status === 403 || response.status === 404 || response.status === 409) {
      const detail = await response.json().catch(() => null);
      if (detail?.message) throw new Error(detail.message);
    }
    if (response.status === 409) throw new Error(t("community.err.reviewConflict"));
    throw new Error(t("community.err.unavailable"));
  }
  return response.status === 204 ? undefined as T : response.json();
}

export const foodPostsApi = {
  async list(view: PostView, q: string, cursor: string | null = null, signal?: AbortSignal) {
    const params = new URLSearchParams({ view, q: q.trim().slice(0, 100) });
    if (cursor) params.set("cursor", cursor);
    const page = await request<FoodPostPage>("?" + params.toString(), { signal });
    return {
      ...page,
      posts: page.posts.map(post => ({
        ...post,
        verified: post.verified ?? false,
        ratingAverage: post.ratingAverage ?? null,
        ratingCount: post.ratingCount ?? 0,
        myRating: post.myRating ?? null,
        commentCount: post.commentCount ?? 0,
      })),
    };
  },
  publish(post: FoodPostContent & { photo: string; chefTemplate: boolean }) {
    return request<{ id: string }>("", { method: "POST", body: JSON.stringify(post) });
  },
  photo(id: string, signal: AbortSignal) {
    return request<{ photo: string }>("/" + encodeURIComponent(id) + "/photo", { signal });
  },
  report(id: string, reason: string) {
    return request<void>("/" + encodeURIComponent(id) + "/reports", {
      method: "POST", body: JSON.stringify({ reason }),
    });
  },
  review(id: string, decision: PostDecision, version: number) {
    return request<void>("/" + encodeURIComponent(id) + "/review", {
      method: "POST", body: JSON.stringify({ decision, version }),
    });
  },
  verify(id: string, verified: boolean) {
    return request<FoodPostVerificationResult>("/" + encodeURIComponent(id) + "/verify", {
      method: "POST", body: JSON.stringify({ verified }),
    });
  },
  comments(id: string, cursor: string | null = null, signal?: AbortSignal) {
    const query = cursor ? "?cursor=" + encodeURIComponent(cursor) : "";
    return request<FoodPostCommentPage>("/" + encodeURIComponent(id) + "/comments" + query, { signal });
  },
  addComment(id: string, body: string) {
    return request<FoodPostComment>("/" + encodeURIComponent(id) + "/comments", {
      method: "POST", body: JSON.stringify({ body }),
    });
  },
  deleteComment(postId: string, commentId: string) {
    return request<void>(
      "/" + encodeURIComponent(postId) + "/comments/" + encodeURIComponent(commentId),
      { method: "DELETE" }
    );
  },
  rate(id: string, rating: number) {
    return request<FoodPostRatingSummary>("/" + encodeURIComponent(id) + "/rating", {
      method: "PUT", body: JSON.stringify({ rating }),
    });
  },
  removeRating(id: string) {
    return request<FoodPostRatingSummary>("/" + encodeURIComponent(id) + "/rating", {
      method: "DELETE",
    });
  },
  remove(id: string) {
    return request<void>("/" + encodeURIComponent(id), { method: "DELETE" });
  },
};
