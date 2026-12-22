import { PersonalizationMetrics } from "./schemas";
import { accountStorageKey } from "./accountScope";
import { COOKIE_SESSION_MARKER, isBrowserSession } from "./api/transport";
import { getStorageItem, setStorageItem, deleteStorageItem } from "./journalStorage";

export interface StoredUser {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  photoUrl?: string;
  hasPassword?: boolean;
  googleLinked?: boolean;
  isModerator?: boolean;
}

/**
 * Non-sensitive per-account metadata cached on device.
 * Raw passwords are NEVER stored on the client.
 */
export interface StoredAccountMeta {
  id: string;
  name: string;
  email: string;
  phone?: string;
  photoUrl?: string;
  hasPassword?: boolean;
  googleLinked?: boolean;
  isModerator?: boolean;
  onboardingCompleted: boolean;
}

export interface SessionData {
  user: StoredUser;
  isAuthenticated: boolean;
  onboardingCompleted: boolean;
  token?: string;
}

const SESSION_KEY = "betterlife_session_v2";
const LEGACY_USERS_KEY = "betterlife_registered_accounts_v1";
const ACCOUNT_META_KEY = "betterlife_account_meta_v2";
const PERSONALIZATION_KEY = "betterlife_personalization_v1";

export const sessionStorage = {
  async getSession(): Promise<SessionData | null> {
    const raw = await getStorageItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as SessionData & { password?: unknown };
      if (isBrowserSession() && parsed?.token !== COOKIE_SESSION_MARKER) {
        await deleteStorageItem(SESSION_KEY);
        return null;
      }
      // Ensure no legacy password field survives inside session payload
      if (parsed && typeof parsed === "object" && "password" in parsed) {
        delete parsed.password;
      }
      if (parsed?.user && typeof parsed.user === "object" && "password" in (parsed.user as any)) {
        delete (parsed.user as any).password;
      }
      return parsed;
    } catch {
      return null;
    }
  },

  async saveSession(session: SessionData): Promise<void> {
    const cleanUser: StoredUser = {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      ...(session.user.phone ? { phone: session.user.phone } : {}),
      ...(session.user.photoUrl ? { photoUrl: session.user.photoUrl } : {}),
      ...(typeof session.user.hasPassword === "boolean"
        ? { hasPassword: session.user.hasPassword }
        : {}),
      ...(typeof session.user.googleLinked === "boolean"
        ? { googleLinked: session.user.googleLinked }
        : {}),
      ...(typeof session.user.isModerator === "boolean"
        ? { isModerator: session.user.isModerator }
        : {}),
    };
    await setStorageItem(
      SESSION_KEY,
      JSON.stringify({
        user: cleanUser,
        isAuthenticated: Boolean(session.isAuthenticated),
        onboardingCompleted: Boolean(session.onboardingCompleted),
        ...(session.token ? { token: isBrowserSession() ? COOKIE_SESSION_MARKER : session.token } : {}),
      })
    );
  },

  async clearSession(): Promise<void> {
    await deleteStorageItem(SESSION_KEY);
    if (isBrowserSession()) {
      await deleteStorageItem(ACCOUNT_META_KEY);
    }
  },

  /**
   * Safely migrates legacy account registry by stripping all plaintext passwords
   * while preserving per-email onboarding completion metadata.
   * Global unowned journals/profiles (`betterlife_journals_v1`, `betterlife_personalization_v1`)
   * are intentionally NOT assigned to any user to prevent cross-account data leaks.
   */
  async sanitizeLegacyStorage(): Promise<void> {
    const legacyRaw = await getStorageItem(LEGACY_USERS_KEY);
    if (!legacyRaw) return;

    try {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed)) {
        const currentMeta = await this.getAccountMetaList();
        const byEmail = new Map<string, StoredAccountMeta>(
          currentMeta.map((m) => [m.email.toLowerCase(), m])
        );

        for (const item of parsed) {
          if (item && typeof item.email === "string" && item.email.trim()) {
            const normEmail = item.email.trim().toLowerCase();
            if (!byEmail.has(normEmail)) {
              byEmail.set(normEmail, {
                id: String(item.id || `user-${normEmail}`),
                name: String(item.name || normEmail.split("@")[0]),
                email: normEmail,
                phone: typeof item.phone === "string" ? item.phone : undefined,
                onboardingCompleted: Boolean(item.onboardingCompleted),
              });
            }
          }
        }

        await setStorageItem(ACCOUNT_META_KEY, JSON.stringify(Array.from(byEmail.values())));
      }
    } catch {
      // ignore malformed legacy value
    }

    // Permanently remove legacy plaintext-password registry key
    await deleteStorageItem(LEGACY_USERS_KEY);
  },

  async getAccountMetaList(): Promise<StoredAccountMeta[]> {
    const raw = await getStorageItem(ACCOUNT_META_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item) => ({
        id: String(item.id || ""),
        name: String(item.name || ""),
        email: String(item.email || "").toLowerCase(),
        phone: typeof item.phone === "string" ? item.phone : undefined,
        photoUrl: typeof item.photoUrl === "string" ? item.photoUrl : undefined,
        hasPassword: typeof item.hasPassword === "boolean" ? item.hasPassword : undefined,
        googleLinked: typeof item.googleLinked === "boolean" ? item.googleLinked : undefined,
        isModerator: typeof item.isModerator === "boolean" ? item.isModerator : undefined,
        onboardingCompleted: Boolean(item.onboardingCompleted),
      }));
    } catch {
      return [];
    }
  },

  async getAccountMeta(email: string): Promise<StoredAccountMeta | null> {
    const norm = email.trim().toLowerCase();
    const list = await this.getAccountMetaList();
    return list.find((a) => a.email.toLowerCase() === norm) ?? null;
  },

  async saveAccountMeta(meta: StoredAccountMeta): Promise<void> {
    const list = await this.getAccountMetaList();
    const normEmail = meta.email.trim().toLowerCase();
    const clean: StoredAccountMeta = {
      id: meta.id,
      name: meta.name,
      email: normEmail,
      ...(meta.phone ? { phone: meta.phone } : {}),
      ...(meta.photoUrl ? { photoUrl: meta.photoUrl } : {}),
      ...(typeof meta.hasPassword === "boolean" ? { hasPassword: meta.hasPassword } : {}),
      ...(typeof meta.googleLinked === "boolean" ? { googleLinked: meta.googleLinked } : {}),
      ...(typeof meta.isModerator === "boolean" ? { isModerator: meta.isModerator } : {}),
      onboardingCompleted: Boolean(meta.onboardingCompleted),
    };
    const idx = list.findIndex((a) => a.email.toLowerCase() === normEmail);
    if (idx >= 0) {
      list[idx] = clean;
    } else {
      list.push(clean);
    }
    await setStorageItem(ACCOUNT_META_KEY, JSON.stringify(list));
  },

  async removeAccountMeta(email: string): Promise<void> {
    const normEmail = email.trim().toLowerCase();
    if (!normEmail) return;
    const list = await this.getAccountMetaList();
    const filtered = list.filter((a) => a.email.toLowerCase() !== normEmail);
    if (filtered.length === 0) {
      await deleteStorageItem(ACCOUNT_META_KEY);
      return;
    }
    await setStorageItem(ACCOUNT_META_KEY, JSON.stringify(filtered));
  },

  async updateAccountOnboarding(email: string, onboardingCompleted: boolean): Promise<void> {
    const existing = await this.getAccountMeta(email);
    if (existing) {
      await this.saveAccountMeta({
        ...existing,
        onboardingCompleted,
      });
    }
  },

  async getPersonalization(): Promise<PersonalizationMetrics | null> {
    const raw = await getStorageItem(accountStorageKey(PERSONALIZATION_KEY));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PersonalizationMetrics;
    } catch {
      return null;
    }
  },

  async savePersonalization(metrics: PersonalizationMetrics): Promise<void> {
    await setStorageItem(accountStorageKey(PERSONALIZATION_KEY), JSON.stringify(metrics));
  },

  async clearPersonalization(): Promise<void> {
    await deleteStorageItem(accountStorageKey(PERSONALIZATION_KEY));
  },
};
