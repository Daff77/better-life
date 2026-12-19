import type { FoodPostContent, FoodPostPage } from "@better-life/shared";
import { accountRevision } from "@/lib/accountScope";
import { sessionStorage } from "@/lib/sessionStorage";
import { API_BASE_URL } from "./config";
import { fetchApiWithTimeout } from "./transport";

export type PostView = "all" | "recipes" | "chef" | "mine";

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const revision = accountRevision();
  const token = (await sessionStorage.getSession())?.token;
  if (!token || revision !== accountRevision()) throw new Error("Silakan masuk kembali.");
  const response = await fetchApiWithTimeout(API_BASE_URL + "/food-posts" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + token,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  }, options.body ? 45000 : 15000).catch(() => {
    throw new Error("Koneksi terputus. Periksa jaringan dan coba lagi.");
  });
  if (revision !== accountRevision()) throw new Error("Akun sudah berganti.");
  if (!response.ok) {
    if (response.status === 401) throw new Error("Silakan masuk kembali.");
    if (response.status === 413) throw new Error("Foto terlalu besar. Pilih foto di bawah 4 MB.");
    if (response.status === 429) throw new Error("Terlalu banyak permintaan. Coba lagi nanti.");
    if (response.status === 400 || response.status === 403) {
      const detail = await response.json().catch(() => null);
      if (detail?.message) throw new Error(detail.message);
    }
    throw new Error("Postingan belum tersedia. Coba lagi nanti.");
  }
  return response.status === 204 ? undefined as T : response.json();
}

export const foodPostsApi = {
  list(view: PostView, q: string, cursor: string | null = null, signal?: AbortSignal) {
    const params = new URLSearchParams({ view, q: q.trim().slice(0, 100) });
    if (cursor) params.set("cursor", cursor);
    return request<FoodPostPage>("?" + params.toString(), { signal });
  },
  publish(post: FoodPostContent & { photo: string; chefTemplate: boolean }) {
    return request<{ id: string }>("", { method: "POST", body: JSON.stringify(post) });
  },
  photo(id: string, signal: AbortSignal) {
    return request<{ photo: string }>("/" + encodeURIComponent(id) + "/photo", { signal });
  },
  remove(id: string) {
    return request<void>("/" + encodeURIComponent(id), { method: "DELETE" });
  },
};
