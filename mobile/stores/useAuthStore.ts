import { fetchApi, isBrowserSession } from "@/lib/api/transport";
import { create } from "zustand";
import { AuthUser, AuthUserSchema } from "@/lib/schemas";
import { sessionStorage } from "@/lib/sessionStorage";
import { API_BASE_URL } from "@/lib/api/config";
import { activateAccount } from "@/lib/accountLifecycle";
import { accountRevision } from "@/lib/accountScope";
import { wipeLocalAccountData } from "@/lib/accountDeletion";
import { flushAllBackgroundSync, initBackgroundSyncListeners } from "@/lib/backgroundSync";
import {
  isJwtTokenExpired,
  registerUnauthorizedSessionHandler,
} from "@/lib/authToken";
import { calculatePersonalizedPlan } from "@/lib/nutritionDomain";

export interface DeleteAccountResult {
  success: boolean;
  error?: string;
  code?: string;
  deletedAt?: string;
  message?: string;
  retainedData?: string[];
  subscriptionNotice?: string;
  timeframe?: string;
}

function buildAuthUser(raw: any): AuthUser {
  return {
    id: raw?.id,
    name: String(raw?.name || "").trim(),
    email: String(raw?.email || "").trim().toLowerCase(),
    phone: raw?.phone ? String(raw.phone) : undefined,
    photoUrl: typeof raw?.photoUrl === "string" && raw.photoUrl ? raw.photoUrl : undefined,
    hasPassword: typeof raw?.hasPassword === "boolean" ? raw.hasPassword : undefined,
    googleLinked: typeof raw?.googleLinked === "boolean" ? raw.googleLinked : undefined,
    isAuthenticated: true,
  };
}

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  onboardingCompleted: boolean;
  sessionNotice: string | null;
  initializeAuth: () => Promise<void>;
  login: (identifier: string, password?: string) => Promise<{ success: boolean; error?: string }>;
  loginWithGoogle: (data: {
    name?: string;
    email: string;
    photoUrl?: string;
    idToken?: string;
    password?: string;
  }) => Promise<{ success: boolean; error?: string; isNewUser?: boolean; needsLinkPassword?: boolean }>;
  signup: (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    verificationCode?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  requestEmailVerification: (email: string) => Promise<{ success: boolean; error?: string }>;
  logout: (options?: { reason?: string }) => Promise<void>;
  updateProfileIdentity: (patch: {
    name?: string;
    phone?: string;
    photoUrl?: string | null;
  }) => Promise<{ success: boolean; error?: string; user?: AuthUser }>;
  deleteAccount: (payload: {
    confirmation: string;
    password?: string;
    confirmEmail?: string;
    googleIdToken?: string;
  }) => Promise<DeleteAccountResult>;
  clearSessionNotice: () => void;
  setOnboardingCompleted: (completed: boolean) => Promise<void>;
  updateUser: (data: Partial<AuthUser>) => void;
}

const AUTH_REQUEST_TIMEOUT_MS = 12000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = AUTH_REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetchApi(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function hydrateServerProfileIntoAccountScope(serverProfile: any): Promise<void> {
  if (!serverProfile || typeof serverProfile !== "object") return;
  try {
    const existingLocal = await sessionStorage.getPersonalization();
    if (existingLocal) return;

    const birthDate =
      serverProfile.birthDate && typeof serverProfile.birthDate === "object"
        ? serverProfile.birthDate
        : { day: 15, month: "June", year: 2000 };

    const computed = calculatePersonalizedPlan({
      weight: Number(serverProfile.weight) || 70,
      height: Number(serverProfile.height) || 170,
      gender: serverProfile.gender === "Female" ? "Female" : "Male",
      birthDate,
      goal:
        serverProfile.goal === "Lose weight" || serverProfile.goal === "Gain muscle"
          ? serverProfile.goal
          : "Eat balanced",
    });

    await sessionStorage.savePersonalization({
      goal:
        serverProfile.goal === "Lose weight" || serverProfile.goal === "Gain muscle"
          ? serverProfile.goal
          : "Eat balanced",
      weight: Number(serverProfile.weight) || 70,
      targetWeight:
        serverProfile.targetWeight !== null && serverProfile.targetWeight !== undefined
          ? Number(serverProfile.targetWeight)
          : undefined,
      height: Number(serverProfile.height) || 170,
      gender: serverProfile.gender === "Female" ? "Female" : "Male",
      birthDate,
      cookingSkill:
        serverProfile.cookingSkill === "Low" || serverProfile.cookingSkill === "High"
          ? serverProfile.cookingSkill
          : "Middle",
      dietType: String(serverProfile.dietType || "Omnivore"),
      allergies: Array.isArray(serverProfile.allergies) ? serverProfile.allergies : [],
      targetCalories: Number(serverProfile.targetCalories) || computed.targetCalories,
      bmr: computed.bmr,
      tdee: computed.tdee,
      targetProteinGrams: computed.targetProteinGrams,
      targetCarbGrams: computed.targetCarbGrams,
      targetFatGrams: computed.targetFatGrams,
    });
  } catch {
    // non-fatal hydration helper
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  onboardingCompleted: false,
  sessionNotice: null,

  clearSessionNotice: () => set({ sessionNotice: null }),

  initializeAuth: async () => {
    initBackgroundSyncListeners();
    const startRev = accountRevision();
    try {
      const [, session] = await Promise.all([
        sessionStorage.sanitizeLegacyStorage(),
        sessionStorage.getSession(),
      ]);
      if (startRev !== accountRevision()) return;

      if (
        !session ||
        !session.isAuthenticated ||
        !session.user ||
        !session.token
      ) {
        if (session || isBrowserSession()) {
          await sessionStorage.clearSession();
          if (startRev !== accountRevision()) return;
        }
        await activateAccount();
        set({
          user: null,
          isAuthenticated: false,
          onboardingCompleted: false,
          isLoading: false,
        });
        return;
      }

      if (isJwtTokenExpired(session.token)) {
        await sessionStorage.clearSession();
        if (startRev !== accountRevision()) return;
        await activateAccount();
        set({
          user: null,
          isAuthenticated: false,
          onboardingCompleted: false,
          isLoading: false,
          sessionNotice: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali.",
        });
        return;
      }

      await activateAccount(session.user.email);
      const rev = accountRevision();

      const user: AuthUser = {
        ...session.user,
        isAuthenticated: true,
      };
      set({
        user,
        isAuthenticated: true,
        onboardingCompleted: Boolean(session.onboardingCompleted),
        isLoading: false,
      });

      void flushAllBackgroundSync();

      // Background server token validation when reachable (does NOT sign out on offline error)
      void (async () => {
        try {
          const res = await fetchWithTimeout(
            `${API_BASE_URL}/auth/me`,
            {
              headers: {
                Authorization: `Bearer ${session.token}`,
                "Content-Type": "application/json",
              },
            },
            6000
          );

          if (rev !== accountRevision()) return;

          if (res.status === 401 || res.status === 404) {
            const errBody: any = await res.json().catch(() => ({}));
            if (errBody?.error === "Unauthorized" || errBody?.error === "Not Found") {
              await get().logout({
                reason: "Sesi Anda sudah berakhir atau tidak lagi valid. Silakan masuk kembali.",
              });
            }
            return;
          }

          if (res.ok) {
            const meData: any = await res.json();
            if (rev !== accountRevision()) return;
            if (meData?.user && AuthUserSchema.safeParse(meData.user).success) {
              const verifiedUser = buildAuthUser(meData.user);
              const resolvedOnboarding =
                typeof meData.onboardingCompleted === "boolean"
                  ? meData.onboardingCompleted || Boolean(session.onboardingCompleted)
                  : Boolean(session.onboardingCompleted);

              await Promise.all([
                sessionStorage.saveAccountMeta({
                  id: String(verifiedUser.id || ""),
                  name: verifiedUser.name,
                  email: verifiedUser.email,
                  phone: verifiedUser.phone,
                  photoUrl: verifiedUser.photoUrl,
                  hasPassword: verifiedUser.hasPassword,
                  googleLinked: verifiedUser.googleLinked,
                  onboardingCompleted: resolvedOnboarding,
                }),
                sessionStorage.saveSession({
                  user: verifiedUser,
                  isAuthenticated: true,
                  onboardingCompleted: resolvedOnboarding,
                  token: session.token,
                }),
              ]);

              if (rev === accountRevision()) {
                set({
                  user: verifiedUser,
                  onboardingCompleted: resolvedOnboarding,
                });
              }
            }
          }
        } catch {
          // Offline: preserve valid non-expired local session
        }
      })();
    } catch {
      set({
        user: null,
        isAuthenticated: false,
        onboardingCompleted: false,
        isLoading: false,
      });
    }
  },

  login: async (identifier: string, password?: string) => {
    const trimmed = identifier?.trim();
    if (!trimmed) {
      return { success: false, error: "Masukkan email atau username Anda." };
    }
    if (!password) {
      return { success: false, error: "Kata sandi wajib diisi." };
    }

    let authData: any;
    try {
      const payload = trimmed.includes("@")
        ? { email: trimmed.toLowerCase(), password }
        : { identifier: trimmed, password };

      const res = await fetchWithTimeout(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errBody: any = await res.json().catch(() => ({}));
        if (res.status === 401) {
          return {
            success: false,
            error: "Email/username atau kata sandi tidak sesuai.",
          };
        }
        return {
          success: false,
          error: errBody?.message || "Login ditolak server. Periksa kembali isian Anda.",
        };
      }

      authData = await res.json();
      if (!authData?.token || !AuthUserSchema.safeParse(authData?.user).success) {
        return {
          success: false,
          error: "Respons server autentikasi tidak valid.",
        };
      }
    } catch {
      return {
        success: false,
        error: "Server login tidak dapat dihubungi. Periksa koneksi internet Anda.",
      };
    }

    const sessionUser = buildAuthUser(authData.user);
    const verifiedEmail = sessionUser.email;
    const cachedMeta = await sessionStorage.getAccountMeta(verifiedEmail);
    const onboardingCompleted =
      Boolean(authData.onboardingCompleted) || Boolean(cachedMeta?.onboardingCompleted);

    await Promise.all([
      sessionStorage.saveAccountMeta({
        id: String(authData.user.id),
        name: sessionUser.name,
        email: verifiedEmail,
        phone: sessionUser.phone,
        photoUrl: sessionUser.photoUrl,
        hasPassword: sessionUser.hasPassword,
        googleLinked: sessionUser.googleLinked,
        onboardingCompleted,
      }),
      sessionStorage.saveSession({
        user: sessionUser,
        isAuthenticated: true,
        onboardingCompleted,
        token: authData.token,
      }),
    ]);

    // Scope storage to this account BEFORE hydrating server profile so it writes to the right namespace
    await activateAccount(sessionUser.email);
    if (authData.profile) {
      await hydrateServerProfileIntoAccountScope(authData.profile);
      const { useOnboardingStore } = require("./useOnboardingStore");
      await useOnboardingStore.getState().initializePersonalization();
    }

    set({
      user: sessionUser,
      isAuthenticated: true,
      onboardingCompleted,
      sessionNotice: null,
      isLoading: false,
    });

    initBackgroundSyncListeners();
    void flushAllBackgroundSync();

    return { success: true };
  },

  loginWithGoogle: async (data: {
    name?: string;
    email: string;
    photoUrl?: string;
    idToken?: string;
    password?: string;
  }) => {
    if (!data.idToken) {
      return {
        success: false,
        error: "Token Google tidak tersedia. Silakan login ulang melalui Google.",
      };
    }

    let verified: any;
    try {
      const response = await fetchWithTimeout(`${API_BASE_URL}/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: data.idToken, password: data.password }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        if (error.code === "GOOGLE_LINK_REAUTH_REQUIRED") {
          return { success: false, needsLinkPassword: true, error: error.message };
        }
        if (response.status >= 500) {
          return {
            success: false,
            error: "Layanan masuk sedang tidak tersedia. Coba lagi nanti.",
          };
        }
        return {
          success: false,
          error: "Identitas Google ditolak server. Silakan login ulang.",
        };
      }
      verified = await response.json();
      if (!verified?.token || !AuthUserSchema.safeParse(verified?.user).success) {
        throw new Error("Invalid response");
      }
    } catch {
      return {
        success: false,
        error: "Login Google belum dapat diverifikasi. Periksa koneksi lalu coba lagi.",
      };
    }

    const sessionUser = buildAuthUser(verified.user);
    const trimmedEmail = sessionUser.email;
    const existingMeta = await sessionStorage.getAccountMeta(trimmedEmail);
    const isNew = verified.isNewUser ?? !existingMeta;
    const onboardingCompleted =
      Boolean(verified.onboardingCompleted) || Boolean(existingMeta?.onboardingCompleted);

    await Promise.all([
      sessionStorage.saveAccountMeta({
        id: String(verified.user.id),
        name: sessionUser.name,
        email: trimmedEmail,
        phone: sessionUser.phone,
        photoUrl: sessionUser.photoUrl,
        hasPassword: sessionUser.hasPassword,
        googleLinked: sessionUser.googleLinked,
        onboardingCompleted,
      }),
      sessionStorage.saveSession({
        user: sessionUser,
        isAuthenticated: true,
        onboardingCompleted,
        token: verified.token,
      }),
    ]);

    await activateAccount(sessionUser.email);
    if (verified.profile) {
      await hydrateServerProfileIntoAccountScope(verified.profile);
      const { useOnboardingStore } = require("./useOnboardingStore");
      await useOnboardingStore.getState().initializePersonalization();
    }

    set({
      user: sessionUser,
      isAuthenticated: true,
      onboardingCompleted,
      sessionNotice: null,
      isLoading: false,
    });

    initBackgroundSyncListeners();
    void flushAllBackgroundSync();

    return { success: true, isNewUser: isNew };
  },

  requestEmailVerification: async (email) => {
    try {
      const response = await fetchWithTimeout(`${API_BASE_URL}/auth/email-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (response.ok) return { success: true };
    } catch {
      // Report the same recovery message for transport and delivery failures.
    }
    return { success: false, error: "Kode belum dapat dikirim. Silakan coba lagi." };
  },

  signup: async (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    verificationCode?: string;
  }) => {
    const trimmedEmail = data.email.trim().toLowerCase();
    const trimmedName = data.name.trim();

    if (!trimmedName || trimmedName.length < 2) {
      return { success: false, error: "Nama lengkap minimal 2 karakter." };
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return { success: false, error: "Format alamat email belum valid." };
    }
    if (!data.password || data.password.trim().length === 0 || data.password.length < 8) {
      return { success: false, error: "Kata sandi minimal 8 karakter." };
    }

    const trimmedPhone = data.phone?.trim() || "";
    if (trimmedPhone && trimmedPhone.length < 6) {
      return { success: false, error: "Nomor telepon minimal 6 karakter bila diisi." };
    }

    let resData: any;
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          phone: trimmedPhone,
          password: data.password,
          verificationCode: data.verificationCode,
        }),
      });

      if (!res.ok) {
        const errBody: any = await res.json().catch(() => ({}));
        if (res.status === 409) {
          return {
            success: false,
            error: "Email ini sudah terdaftar. Silakan masuk ke akun Anda.",
          };
        }
        return {
          success: false,
          error: errBody?.message || "Pendaftaran ditolak server. Periksa kembali data Anda.",
        };
      }

      resData = await res.json();
      if (!resData?.token || !AuthUserSchema.safeParse(resData?.user).success) {
        return {
          success: false,
          error: "Respons pendaftaran dari server tidak valid.",
        };
      }
    } catch {
      return {
        success: false,
        error: "Server pendaftaran tidak dapat dihubungi. Periksa koneksi internet Anda.",
      };
    }

    const sessionUser = buildAuthUser({
      ...resData.user,
      phone: resData.user.phone || data.phone?.trim() || undefined,
    });
    const verifiedEmail = sessionUser.email;

    await Promise.all([
      sessionStorage.saveAccountMeta({
        id: String(resData.user.id),
        name: sessionUser.name,
        email: verifiedEmail,
        phone: sessionUser.phone,
        photoUrl: sessionUser.photoUrl,
        hasPassword: sessionUser.hasPassword,
        googleLinked: sessionUser.googleLinked,
        onboardingCompleted: false,
      }),
      sessionStorage.saveSession({
        user: sessionUser,
        isAuthenticated: true,
        onboardingCompleted: false,
        token: resData.token,
      }),
    ]);

    await activateAccount(sessionUser.email);

    set({
      user: sessionUser,
      isAuthenticated: true,
      onboardingCompleted: false,
      sessionNotice: null,
      isLoading: false,
    });

    initBackgroundSyncListeners();

    return { success: true };
  },

  logout: async (options?: { reason?: string }) => {
    const session = await sessionStorage.getSession();
    const revoke = session?.token
      ? fetchWithTimeout(`${API_BASE_URL}/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.token}` },
        }, 3000).catch(() => undefined)
      : undefined;
    await sessionStorage.clearSession();
    await activateAccount();
    set({
      user: null,
      isAuthenticated: false,
      onboardingCompleted: false,
      sessionNotice: options?.reason ?? null,
      isLoading: false,
    });
    await revoke;
  },

  updateProfileIdentity: async (patch) => {
    const rev = accountRevision();
    const session = await sessionStorage.getSession();
    const current = get().user;
    if (!session?.token || !current) {
      return { success: false, error: "Masuk ke akun terlebih dahulu." };
    }

    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/profile/me`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${session.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
      });

      const body: any = await res.json().catch(() => ({}));
      if (!res.ok || !body?.user) {
        return {
          success: false,
          error: body?.message || "Gagal memperbarui profil.",
        };
      }
      if (rev !== accountRevision()) {
        return { success: false, error: "Akun berubah saat menyimpan." };
      }

      const nextUser = buildAuthUser({
        ...current,
        ...body.user,
        photoUrl: body.user.photoUrl,
      });

      const existingMeta = await sessionStorage.getAccountMeta(nextUser.email);
      await Promise.all([
        sessionStorage.saveSession({
          ...session,
          user: nextUser,
          isAuthenticated: true,
          onboardingCompleted: get().onboardingCompleted,
        }),
        sessionStorage.saveAccountMeta({
          id: String(nextUser.id || existingMeta?.id || ""),
          name: nextUser.name,
          email: nextUser.email,
          phone: nextUser.phone,
          photoUrl: nextUser.photoUrl,
          hasPassword: nextUser.hasPassword,
          googleLinked: nextUser.googleLinked,
          onboardingCompleted: get().onboardingCompleted || Boolean(existingMeta?.onboardingCompleted),
        }),
      ]);

      if (rev === accountRevision()) {
        set({ user: nextUser });
      }
      return { success: true, user: nextUser };
    } catch {
      return {
        success: false,
        error: "Tidak dapat terhubung ke server Better Life. Periksa koneksi Anda.",
      };
    }
  },

  deleteAccount: async (payload) => {
    const rev = accountRevision();
    const session = await sessionStorage.getSession();
    const current = get().user;
    if (!session?.token || !current) {
      return { success: false, error: "Sesi akun tidak ditemukan. Masuk kembali lalu coba lagi." };
    }

    let res: Response;
    let body: any = {};
    try {
      res = await fetchWithTimeout(`${API_BASE_URL}/auth/account`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${session.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }, 15000);

      body = await res.json().catch(() => ({}));
    } catch {
      return {
        success: false,
        error: "Server tidak dapat dihubungi. Pastikan perangkat terhubung ke internet untuk menghapus akun secara permanen.",
      };
    }

    if (!res.ok || !body?.deleted) {
      return {
        success: false,
        code: typeof body?.code === "string" ? body.code : undefined,
        error: body?.message || "Penghapusan akun tidak dapat diproses.",
      };
    }

    if (rev !== accountRevision()) {
      return { success: true };
    }

    try {
      await wipeLocalAccountData(current.email, current.id);
    } catch {
      await sessionStorage.clearSession().catch(() => undefined);
      await activateAccount().catch(() => undefined);
    }
    set({
      user: null,
      isAuthenticated: false,
      onboardingCompleted: false,
      sessionNotice: null,
      isLoading: false,
    });

    return {
      success: true,
      deletedAt: body.deletedAt,
      message: body.message,
      retainedData: Array.isArray(body.retainedData) ? body.retainedData : undefined,
      subscriptionNotice: typeof body.subscriptionNotice === "string" ? body.subscriptionNotice : undefined,
      timeframe: typeof body.timeframe === "string" ? body.timeframe : undefined,
    };
  },

  setOnboardingCompleted: async (completed: boolean) => {
    const revision = accountRevision();
    const session = await sessionStorage.getSession();
    const { user } = get();
    if (user && session?.user.email === user.email && revision === accountRevision()) {
      await sessionStorage.updateAccountOnboarding(user.email, completed);
      if (revision !== accountRevision()) return;
      await sessionStorage.saveSession({
        ...session,
        user,
        isAuthenticated: true,
        onboardingCompleted: completed,
      });
      if (revision === accountRevision()) {
        set({ onboardingCompleted: completed });
      }
    }
  },

  updateUser: (data: Partial<AuthUser>) => {
    set((state) => {
      if (!state.user) return state;
      const updated = { ...state.user, ...data };
      AuthUserSchema.safeParse(updated);
      return { user: updated };
    });
  },
}));

// Register centralized 401 token-expired handler so protected API calls automatically clean stale sessions
let verifyingUnauthorized = false;
registerUnauthorizedSessionHandler(async (expectedRevision?: number) => {
  if (expectedRevision !== undefined && expectedRevision !== accountRevision()) {
    return;
  }
  const current = useAuthStore.getState();
  if (!current.isAuthenticated || verifyingUnauthorized) return;

  const session = await sessionStorage.getSession();
  if (!session?.token) {
    await current.logout({
      reason: "Sesi login Anda telah kedaluwarsa. Silakan masuk kembali.",
    });
    return;
  }

  if (isJwtTokenExpired(session.token)) {
    await current.logout({
      reason: "Sesi login Anda telah kedaluwarsa. Silakan masuk kembali.",
    });
    return;
  }

  // Confirm with /auth/me so route-level errors or custom test mocks without auth errors don't falsely drop active sessions
  verifyingUnauthorized = true;
  try {
    const rev = accountRevision();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/auth/me`,
      {
        headers: {
          Authorization: `Bearer ${session.token}`,
          "Content-Type": "application/json",
        },
      },
      5000
    );
    if (rev !== accountRevision()) return;
    if (res.status === 401 || res.status === 404) {
      const body: any = await res.json().catch(() => ({}));
      if (body?.error === "Unauthorized" || body?.error === "Not Found") {
        await useAuthStore.getState().logout({
          reason: "Sesi login Anda telah kedaluwarsa. Silakan masuk kembali.",
        });
      }
    }
  } catch {
    // Offline: keep valid non-expired local session intact
  } finally {
    verifyingUnauthorized = false;
  }
});
