import { fetchApi } from "@/lib/api/transport";
import { LoggedMeal, LoggedMealSchema } from "@/lib/schemas";
import { sessionStorage } from "@/lib/sessionStorage";
import { accountRevision } from "@/lib/accountScope";
import { API_BASE_URL } from "./config";
import { getCurrentLanguage } from "@/lib/i18n";

const msg = (id: string, en: string) => (getCurrentLanguage() === "en" ? en : id);

function mapServerMealToLoggedMeal(raw: any): LoggedMeal | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = LoggedMealSchema.safeParse({
    id: String(raw.id || ""),
    type: raw.type || "Lunch",
    name: String(raw.name || raw.title || ""),
    calories: Math.max(0, Number(raw.calories) || 0),
    proteinGrams: Math.max(0, Number(raw.proteinGrams) || 0),
    carbsGrams: Math.max(0, Number(raw.carbsGrams) || 0),
    fatGrams: Math.max(0, Number(raw.fatGrams) || 0),
    fiberGrams: Math.max(0, Number(raw.fiberGrams) || 0),
    quantity: Number(raw.quantity) > 0 ? Number(raw.quantity) : 1,
    time:
      typeof raw.time === "string" && raw.time
        ? raw.time
        : raw.loggedAt
        ? new Date(raw.loggedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "",
  });
  return parsed.success ? parsed.data : null;
}

export const mealsApi = {
  getLoggedMeals: async (): Promise<LoggedMeal[]> => {
    const session = await sessionStorage.getSession();
    if (!session?.token) return [];
    const res = await fetchApi(`${API_BASE_URL}/meals`, {
      headers: {
        Authorization: `Bearer ${session.token}`,
        "Content-Type": "application/json",
      },
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => []);
    const list = Array.isArray(data) ? data : Array.isArray(data?.meals) ? data.meals : [];
    return list
      .map(mapServerMealToLoggedMeal)
      .filter((item: LoggedMeal | null): item is LoggedMeal => item !== null);
  },

  logMeal: async (meal: Omit<LoggedMeal, "id" | "time">): Promise<LoggedMeal> => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const newEntry: LoggedMeal = LoggedMealSchema.parse({
      ...meal,
      id: `meal-${Date.now()}`,
      time: timeStr,
    });

    const session = await sessionStorage.getSession();
    if (session?.token) {
      const res = await fetchApi(`${API_BASE_URL}/meals`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(newEntry),
      });
      if (!res.ok) {
        throw new Error(msg("Gagal menyimpan makanan ke server.", "Failed to save meal to the server."));
      }
    }
    return newEntry;
  },

  resetMeals: async (): Promise<void> => {
    const revision = accountRevision();
    const session = await sessionStorage.getSession();
    if (!session?.token || accountRevision() !== revision) {
      throw new Error(
        msg(
          "Silakan masuk kembali sebelum mengosongkan jurnal.",
          "Please sign in again before clearing your journal."
        )
      );
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetchApi(`${API_BASE_URL}/meals/reset-all`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.token}`,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(
          res.status === 401
            ? msg(
                "Sesi Anda telah berakhir. Silakan masuk kembali sebelum mengosongkan jurnal.",
                "Your session expired. Please sign in again before clearing your journal."
              )
            : msg(
                "Gagal mengosongkan jurnal di server. Coba lagi nanti.",
                "Failed to clear journal on the server. Please try again later."
              )
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(
          msg(
            "Permintaan ke server melebihi batas waktu. Periksa koneksi Anda lalu coba lagi.",
            "Server request timed out. Check your connection and try again."
          )
        );
      }
      throw err instanceof Error
        ? err
        : new Error(
            msg(
              "Gagal mengosongkan jurnal di server. Periksa koneksi Anda lalu coba lagi.",
              "Failed to clear journal on the server. Check your connection and try again."
            )
          );
    } finally {
      clearTimeout(timeoutId);
    }
  },
};
