import { fetchApi } from "@/lib/api/transport";
import { create } from "zustand";
import { accountRevision, accountStorageKey } from "@/lib/accountScope";
import { deleteStorageItem, getStorageItem, setStorageItem } from "@/lib/journalStorage";
import { sessionStorage } from "@/lib/sessionStorage";
import { API_BASE_URL } from "@/lib/api/config";
import { notifyUnauthorizedSession } from "@/lib/authToken";
import { FoodItem } from "@/data/mockRecipes";

export interface FavoriteFoodItem {
  itemId: string;
  title: string;
  category: "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Drink";
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  estimatedCostIdr?: number;
  imageUrl?: string | null;
  savedAt: string;
}

const FAVORITES_STORAGE_PREFIX = "betterlife_favorites_v1";
const FAVORITES_PENDING_SYNC_PREFIX = "betterlife_favorites_pending_sync_v1";

interface PendingFavoriteOps {
  upserts: string[];
  deletes: string[];
}

async function readPendingFavoriteOps(): Promise<PendingFavoriteOps> {
  try {
    const raw = await getStorageItem(accountStorageKey(FAVORITES_PENDING_SYNC_PREFIX));
    if (!raw) return { upserts: [], deletes: [] };
    const parsed = JSON.parse(raw);
    return {
      upserts: Array.isArray(parsed?.upserts)
        ? parsed.upserts.filter((id: unknown): id is string => typeof id === "string")
        : [],
      deletes: Array.isArray(parsed?.deletes)
        ? parsed.deletes.filter((id: unknown): id is string => typeof id === "string")
        : [],
    };
  } catch {
    return { upserts: [], deletes: [] };
  }
}

async function writePendingFavoriteOps(ops: PendingFavoriteOps): Promise<void> {
  const key = accountStorageKey(FAVORITES_PENDING_SYNC_PREFIX);
  try {
    const upserts = Array.from(new Set(ops.upserts));
    const deletes = Array.from(new Set(ops.deletes));
    if (upserts.length === 0 && deletes.length === 0) {
      await deleteStorageItem(key);
    } else {
      await setStorageItem(key, JSON.stringify({ upserts, deletes }));
    }
  } catch {
    // Non-fatal marker error
  }
}

let pendingOpsLock: Promise<void> = Promise.resolve();
const favoriteOpSeq = new Map<string, number>();

function withPendingOpsLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = pendingOpsLock.then(fn, fn);
  pendingOpsLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function nextFavoriteOpSeq(itemId: string): number {
  const next = (favoriteOpSeq.get(itemId) ?? 0) + 1;
  favoriteOpSeq.set(itemId, next);
  return next;
}

function currentFavoriteOpSeq(itemId: string): number {
  return favoriteOpSeq.get(itemId) ?? 0;
}

function recordPendingFavoriteOp(kind: "upsert" | "delete", itemId: string): Promise<number> {
  return withPendingOpsLock(async () => {
    const seq = nextFavoriteOpSeq(itemId);
    const current = await readPendingFavoriteOps();
    if (kind === "upsert") {
      await writePendingFavoriteOps({
        upserts: [...current.upserts, itemId],
        deletes: current.deletes.filter((id) => id !== itemId),
      });
    } else {
      await writePendingFavoriteOps({
        upserts: current.upserts.filter((id) => id !== itemId),
        deletes: [...current.deletes, itemId],
      });
    }
    return seq;
  });
}

function clearPendingFavoriteOp(
  kind: "upsert" | "delete",
  itemId: string,
  expectedSeq?: number
): Promise<void> {
  return withPendingOpsLock(async () => {
    if (expectedSeq !== undefined && expectedSeq !== currentFavoriteOpSeq(itemId)) {
      return;
    }
    const current = await readPendingFavoriteOps();
    await writePendingFavoriteOps({
      upserts: kind === "upsert" ? current.upserts.filter((id) => id !== itemId) : current.upserts,
      deletes: kind === "delete" ? current.deletes.filter((id) => id !== itemId) : current.deletes,
    });
  });
}

async function pushFavoriteUpsert(
  fav: FavoriteFoodItem,
  token: string,
  rev: number,
  expectedSeq?: number
): Promise<boolean> {
  try {
    const res = await fetchApi(`${API_BASE_URL}/profile/favorites`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        itemId: fav.itemId,
        title: fav.title,
        category: fav.category,
        calories: fav.calories,
        proteinGrams: fav.proteinGrams,
        carbsGrams: fav.carbsGrams,
        fatGrams: fav.fatGrams,
        fiberGrams: fav.fiberGrams,
        estimatedCostIdr: fav.estimatedCostIdr ?? 0,
        imageUrl: fav.imageUrl ?? null,
      }),
    });
    if (res.status === 401 && rev === accountRevision()) {
      await notifyUnauthorizedSession("Sesi berakhir. Silakan masuk kembali.");
      return false;
    }
    if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
      if (rev === accountRevision()) {
        await clearPendingFavoriteOp("upsert", fav.itemId, expectedSeq);
      }
      return res.ok;
    }
    return false;
  } catch {
    return false;
  }
}

async function pushFavoriteDelete(
  itemId: string,
  token: string,
  rev: number,
  expectedSeq?: number
): Promise<boolean> {
  try {
    const res = await fetchApi(
      `${API_BASE_URL}/profile/favorites/${encodeURIComponent(itemId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (res.status === 401 && rev === accountRevision()) {
      await notifyUnauthorizedSession("Sesi berakhir. Silakan masuk kembali.");
      return false;
    }
    if (res.ok || res.status === 404 || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
      if (rev === accountRevision()) {
        await clearPendingFavoriteOp("delete", itemId, expectedSeq);
      }
      return res.ok || res.status === 404;
    }
    return false;
  } catch {
    return false;
  }
}

function normalizeCategory(raw: string): FavoriteFoodItem["category"] {
  if (raw === "Breakfast" || raw === "Lunch" || raw === "Dinner" || raw === "Snack" || raw === "Drink") {
    return raw;
  }
  return "Snack";
}

function dedupeFavorites(items: FavoriteFoodItem[]): FavoriteFoodItem[] {
  const byId = new Map<string, FavoriteFoodItem>();
  for (const item of items) {
    if (!item || typeof item.itemId !== "string" || !item.itemId.trim()) continue;
    const clean: FavoriteFoodItem = {
      itemId: item.itemId.trim(),
      title: String(item.title || "Menu Favorit").trim(),
      category: normalizeCategory(item.category),
      calories: Math.max(0, Number(item.calories) || 0),
      proteinGrams: Math.max(0, Number(item.proteinGrams) || 0),
      carbsGrams: Math.max(0, Number(item.carbsGrams) || 0),
      fatGrams: Math.max(0, Number(item.fatGrams) || 0),
      fiberGrams: Math.max(0, Number(item.fiberGrams) || 0),
      estimatedCostIdr:
        item.estimatedCostIdr !== undefined ? Math.max(0, Number(item.estimatedCostIdr) || 0) : undefined,
      imageUrl: item.imageUrl ?? undefined,
      savedAt: typeof item.savedAt === "string" ? item.savedAt : new Date().toISOString(),
    };
    const existing = byId.get(clean.itemId);
    if (!existing || Date.parse(clean.savedAt) >= Date.parse(existing.savedAt)) {
      byId.set(clean.itemId, clean);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)
  );
}

async function readFavoritesStorage(): Promise<FavoriteFoodItem[]> {
  const key = accountStorageKey(FAVORITES_STORAGE_PREFIX);
  try {
    const raw = await getStorageItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? dedupeFavorites(parsed) : [];
  } catch {
    return [];
  }
}

async function writeFavoritesStorage(items: FavoriteFoodItem[]): Promise<void> {
  const key = accountStorageKey(FAVORITES_STORAGE_PREFIX);
  const raw = JSON.stringify(items);
  try {
    await setStorageItem(key, raw);
  } catch {
    // Non-fatal storage error
  }
}

export function favoriteToFoodItem(fav: FavoriteFoodItem): FoodItem {
  return {
    id: fav.itemId,
    title: fav.title,
    category: fav.category,
    calories: fav.calories,
    prepTimeMinutes: 10,
    difficulty: "Easy",
    description: `Menu favorit · P ${Math.round(fav.proteinGrams)}g · K ${Math.round(fav.carbsGrams)}g · L ${Math.round(fav.fatGrams)}g`,
    svgIcon:
      fav.category === "Drink"
        ? "Drinks"
        : fav.category === "Snack"
        ? "Snacks"
        : fav.category,
    estimatedCostIdr: fav.estimatedCostIdr,
    imageUrl: fav.imageUrl ?? undefined,
    nutrition: {
      proteinGrams: fav.proteinGrams,
      carbsGrams: fav.carbsGrams,
      fatGrams: fav.fatGrams,
      fiberGrams: fav.fiberGrams,
    },
    ingredients: [],
    instructions: [],
  };
}

interface FavoritesState {
  favorites: FavoriteFoodItem[];
  isHydrated: boolean;

  hydrateForAccount: (syncLocal?: boolean) => Promise<void>;
  resetForLogout: () => void;
  isFavorite: (itemId: string) => boolean;
  toggleFavorite: (meal: FoodItem | FavoriteFoodItem) => Promise<boolean>;
  mergeFromBackup: (incoming: Array<Partial<FavoriteFoodItem>>, syncRemote?: boolean) => Promise<number>;
  flushPendingSync: () => Promise<void>;
}

export const useFavoritesStore = create<FavoritesState>((set, get) => ({
  favorites: [],
  isHydrated: false,

  hydrateForAccount: async (syncLocal = true) => {
    const rev = accountRevision();
    const local = await readFavoritesStorage();
    if (rev !== accountRevision()) return;

    let merged = local;

    try {
      const session = await sessionStorage.getSession();
      if (session?.token && rev === accountRevision()) {
        if (syncLocal) await get().flushPendingSync();
        if (rev !== accountRevision()) return;

        const pendingAfterFlush = await readPendingFavoriteOps();
        const pendingDeleteSet = new Set(pendingAfterFlush.deletes);

        const res = await fetchApi(`${API_BASE_URL}/profile/favorites`, {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (res.status === 401 && rev === accountRevision()) {
          await notifyUnauthorizedSession("Sesi berakhir. Silakan masuk kembali.");
          return;
        }
        if (res.ok && rev === accountRevision()) {
          const payload = await res.json();
          if (Array.isArray(payload?.favorites)) {
            const remoteMapped: FavoriteFoodItem[] = payload.favorites
              .filter((r: any) => !pendingDeleteSet.has(String(r?.itemId || "")))
              .map((r: any) => ({
                itemId: r.itemId,
                title: r.title,
                category: normalizeCategory(r.category),
                calories: r.calories,
                proteinGrams: r.proteinGrams ?? 0,
                carbsGrams: r.carbsGrams ?? 0,
                fatGrams: r.fatGrams ?? 0,
                fiberGrams: r.fiberGrams ?? 0,
                estimatedCostIdr: r.estimatedCostIdr ?? undefined,
                imageUrl: r.imageUrl ?? undefined,
                savedAt: r.createdAt ?? new Date().toISOString(),
              }));
            merged = dedupeFavorites([...local, ...remoteMapped]);
            await writeFavoritesStorage(merged);
          }
        }
      }
    } catch {
      // Offline fallback uses local account-scoped favorites
    }

    if (rev !== accountRevision()) return;
    set({ favorites: merged, isHydrated: true });
  },

  resetForLogout: () => {
    set({ favorites: [], isHydrated: false });
  },

  isFavorite: (itemId: string) => {
    return get().favorites.some((f) => f.itemId === itemId);
  },

  toggleFavorite: async (input) => {
    const rev = accountRevision();
    const itemId = "itemId" in input ? input.itemId : input.id;
    const currentlyFav = get().favorites.some((f) => f.itemId === itemId);

    if (currentlyFav) {
      const next = get().favorites.filter((f) => f.itemId !== itemId);
      set({ favorites: next });
      await writeFavoritesStorage(next);

      try {
        const session = await sessionStorage.getSession();
        if (session?.token && rev === accountRevision()) {
          const seq = await recordPendingFavoriteOp("delete", itemId);
          await pushFavoriteDelete(itemId, session.token, rev, seq);
        }
      } catch {
        // Offline safe
      }
      return false;
    }

    const newItem: FavoriteFoodItem =
      "itemId" in input
        ? {
            ...input,
            savedAt: new Date().toISOString(),
          }
        : {
            itemId: input.id,
            title: input.title,
            category: normalizeCategory(input.category),
            calories: input.calories,
            proteinGrams: input.nutrition?.proteinGrams ?? 0,
            carbsGrams: input.nutrition?.carbsGrams ?? 0,
            fatGrams: input.nutrition?.fatGrams ?? 0,
            fiberGrams: input.nutrition?.fiberGrams ?? 0,
            estimatedCostIdr: input.estimatedCostIdr,
            imageUrl: input.imageUrl,
            savedAt: new Date().toISOString(),
          };

    const next = dedupeFavorites([newItem, ...get().favorites]);
    set({ favorites: next });
    await writeFavoritesStorage(next);

    try {
      const session = await sessionStorage.getSession();
      if (session?.token && rev === accountRevision()) {
        const seq = await recordPendingFavoriteOp("upsert", newItem.itemId);
        await pushFavoriteUpsert(newItem, session.token, rev, seq);
      }
    } catch {
      // Offline safe
    }

    return true;
  },

  mergeFromBackup: async (incoming, syncRemote = true) => {
    const rev = accountRevision();
    const mapped: FavoriteFoodItem[] = incoming
      .filter((i): i is Partial<FavoriteFoodItem> & { itemId: string; title: string } =>
        Boolean(i && typeof i.itemId === "string" && typeof i.title === "string")
      )
      .map((i) => ({
        itemId: i.itemId,
        title: i.title,
        category: normalizeCategory(String(i.category || "Snack")),
        calories: Math.max(0, Number(i.calories) || 0),
        proteinGrams: Math.max(0, Number(i.proteinGrams) || 0),
        carbsGrams: Math.max(0, Number(i.carbsGrams) || 0),
        fatGrams: Math.max(0, Number(i.fatGrams) || 0),
        fiberGrams: Math.max(0, Number(i.fiberGrams) || 0),
        estimatedCostIdr:
          i.estimatedCostIdr !== undefined ? Math.max(0, Number(i.estimatedCostIdr) || 0) : undefined,
        imageUrl: i.imageUrl ?? undefined,
        savedAt: typeof i.savedAt === "string" ? i.savedAt : new Date().toISOString(),
      }));

    const existing = get().favorites;
    const existingIds = new Set(existing.map((f) => f.itemId));
    const added = dedupeFavorites(mapped).filter((item) => !existingIds.has(item.itemId));
    const merged = dedupeFavorites([...existing, ...added]);

    set({ favorites: merged, isHydrated: true });
    await writeFavoritesStorage(merged);

    if (syncRemote && rev === accountRevision()) {
      try {
        const session = await sessionStorage.getSession();
        if (session?.token) {
          for (const fav of added) {
            await fetchApi(`${API_BASE_URL}/profile/favorites`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${session.token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                itemId: fav.itemId,
                title: fav.title,
                category: fav.category,
                calories: fav.calories,
                proteinGrams: fav.proteinGrams,
                carbsGrams: fav.carbsGrams,
                fatGrams: fav.fatGrams,
                fiberGrams: fav.fiberGrams,
                estimatedCostIdr: fav.estimatedCostIdr ?? 0,
                imageUrl: fav.imageUrl ?? null,
              }),
            });
          }
        }
      } catch {
        // Offline safe
      }
    }

    return added.length;
  },

  flushPendingSync: async () => {
    const rev = accountRevision();
    const pending = await withPendingOpsLock(() => readPendingFavoriteOps());
    if (pending.deletes.length === 0 && pending.upserts.length === 0) return;

    const session = await sessionStorage.getSession();
    if (!session?.token || rev !== accountRevision()) return;

    for (const itemId of pending.deletes) {
      if (rev !== accountRevision()) return;
      await pushFavoriteDelete(itemId, session.token, rev, currentFavoriteOpSeq(itemId));
    }

    const currentFavs = get().favorites.length > 0 ? get().favorites : await readFavoritesStorage();
    const byId = new Map(currentFavs.map((f) => [f.itemId, f]));

    for (const itemId of pending.upserts) {
      if (rev !== accountRevision()) return;
      const seq = currentFavoriteOpSeq(itemId);
      const item = byId.get(itemId);
      if (!item) {
        await clearPendingFavoriteOp("upsert", itemId, seq);
        continue;
      }
      await pushFavoriteUpsert(item, session.token, rev, seq);
    }
  },
}));
