import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Crypto from "expo-crypto";
import { decodeJwtPayload } from "./authToken";

const msg = (id: string, en: string) => {
  try {
    const { getCurrentLanguage } = require("@/stores/usePreferencesStore");
    return getCurrentLanguage() === "en" ? en : id;
  } catch {
    return id;
  }
};

// Required for web and native auth session redirects to complete cleanly
WebBrowser.maybeCompleteAuthSession();

export interface GoogleUser {
  name: string;
  email: string;
  photoUrl?: string;
  googleId?: string;
  idToken?: string;
}

export const DEFAULT_WEB_CLIENT_ID = "340702974194-mqp84cjopen5b8rh4jaqt06g8o2t1c0g.apps.googleusercontent.com";
export const KNOWN_ANDROID_CLIENT_ID = "340702974194-jq0tckl1mqlea45rul20694h4r9mg61a.apps.googleusercontent.com";

export const GOOGLE_STATE_STORAGE_KEY = "betterlife_google_state";
export const GOOGLE_NONCE_STORAGE_KEY = "betterlife_google_nonce";
export const GOOGLE_FLOW_MODE_STORAGE_KEY = "betterlife_google_flow_mode";
const STORAGE_KEY_CLIENT_ID = "betterlife_custom_google_client_id";

export function isValidGoogleClientId(clientId: unknown): clientId is string {
  if (typeof clientId !== "string") return false;
  const trimmed = clientId.trim();
  if (!trimmed || trimmed === KNOWN_ANDROID_CLIENT_ID) return false;
  return /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(trimmed);
}

function generateCryptoToken(): string {
  try {
    if (typeof Crypto?.randomUUID === "function") {
      return Crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch {
    // Fallback below
  }
  if (typeof Crypto?.getRandomBytes === "function") {
    const bytes = Crypto.getRandomBytes(16);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  throw new Error("Cryptographic random generator is unavailable.");
}

export function verifyGoogleIdTokenNonce(
  idToken: string | undefined | null,
  expectedNonce: string | undefined | null
): boolean {
  if (!idToken || !expectedNonce) return false;
  const claims = decodeJwtPayload(idToken);
  if (!claims || typeof claims.nonce !== "string") return false;
  return claims.nonce === expectedNonce;
}

export function extractGoogleUserFromIdToken(idToken: string): GoogleUser | null {
  const claims = decodeJwtPayload(idToken);
  if (!claims || typeof claims.email !== "string" || !claims.email.trim()) {
    return null;
  }
  return {
    name:
      (typeof claims.name === "string" && claims.name.trim()) ||
      (typeof claims.given_name === "string" && claims.given_name.trim()) ||
      "Google User",
    email: claims.email.trim().toLowerCase(),
    photoUrl: typeof claims.picture === "string" ? claims.picture : undefined,
    googleId: typeof claims.sub === "string" ? claims.sub : undefined,
    idToken,
  };
}

export function supportsGoogleSignIn() {
  return Platform.OS === "web" ||
    (Platform.OS === "android" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient);
}

export const googleAuthService = {
  getClientId(): string {
    const webId = (process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "").trim();
    if (isValidGoogleClientId(webId)) {
      return webId;
    }

    return DEFAULT_WEB_CLIENT_ID;
  },

  setClientId(_clientId: string): void {
    // Runtime client ID override via localStorage is disabled for security; scrub any legacy key.
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.removeItem(STORAGE_KEY_CLIENT_ID);
      } catch {
        // ignore
      }
    }
  },

  resetClientId(): void {
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.removeItem(STORAGE_KEY_CLIENT_ID);
      } catch {
        // ignore
      }
    }
  },

  getRedirectUri(): string {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.location) {
        return `${window.location.origin}/google-auth-callback`;
      }
      return "http://localhost:8081/google-auth-callback";
    }

    throw new Error("Google browser redirect is only used on web.");
  },

  buildAuthUrl(clientId: string, flowMode: "redirect" | "popup" = "popup"): string {
    const safeClientId = isValidGoogleClientId(clientId)
      ? clientId.trim()
      : this.getClientId();

    const redirectUri = this.getRedirectUri();
    const state = generateCryptoToken();
    const nonce = generateCryptoToken();

    if (Platform.OS === "web" && typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(GOOGLE_STATE_STORAGE_KEY, state);
      window.sessionStorage.setItem(GOOGLE_NONCE_STORAGE_KEY, nonce);
      window.sessionStorage.setItem(GOOGLE_FLOW_MODE_STORAGE_KEY, flowMode);
    }

    const params = new URLSearchParams({
      client_id: safeClientId,
      redirect_uri: redirectUri,
      response_type: "id_token",
      nonce,
      state,
      scope: "openid profile email",
      prompt: "select_account",
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  },

  signInWebRedirect(authUrl: string): Promise<{
    success: boolean;
    user?: GoogleUser;
    error?: string;
  }> {
    return new Promise((resolve) => {
      const win = typeof window !== "undefined" ? window : undefined;
      if (!win || typeof win.location?.assign !== "function") {
        resolve({
          success: false,
          error: msg(
            "Pengalihan browser untuk masuk dengan Google tidak tersedia.",
            "Browser redirect for Google sign-in is unavailable."
          ),
        });
        return;
      }

      let settled = false;
      const finishCancelled = () => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        if (typeof win.removeEventListener === "function") {
          win.removeEventListener("pageshow", onPageShow);
        }
        resolve({
          success: false,
          error: msg(
            "Pengalihan ke Google dibatalkan atau terhenti. Silakan coba lagi.",
            "Google sign-in redirect was cancelled or interrupted. Please try again."
          ),
        });
      };
      const onPageShow = (event: PageTransitionEvent) => {
        if (event?.persisted) finishCancelled();
      };
      const fallbackTimer = setTimeout(finishCancelled, 12000);
      if (typeof (fallbackTimer as unknown as { unref?: () => void })?.unref === "function") {
        (fallbackTimer as unknown as { unref: () => void }).unref();
      }
      if (typeof win.addEventListener === "function") {
        win.addEventListener("pageshow", onPageShow);
      }

      win.location.assign(authUrl);
    });
  },

  async signInWithGoogle(): Promise<{
    success: boolean;
    user?: GoogleUser;
    error?: string;
  }> {
    const clientId = this.getClientId();
    if (!clientId) {
      return {
        success: false,
        error: "NO_CLIENT_ID",
      };
    }

    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && typeof window.location?.assign === "function") {
        return this.signInWebRedirect(this.buildAuthUrl(clientId, "redirect"));
      }
      return this.signInWebPopup(this.buildAuthUrl(clientId, "popup"));
    }
    if (supportsGoogleSignIn()) {
      return this.signInAndroid(clientId);
    }
    return {
      success: false,
      error: msg(
        "Masuk dengan Google belum tersedia di perangkat ini. Gunakan email dan kata sandi.",
        "Google sign-in is unavailable on this device. Please use email and password."
      ),
    };
  },

  signInWebPopup(authUrl: string): Promise<{
    success: boolean;
    user?: GoogleUser;
    error?: string;
  }> {
    return new Promise((resolve) => {
      const width = 500;
      const height = 620;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;

      const parsedAuthUrl = new URL(authUrl);
      const expectedState = parsedAuthUrl.searchParams.get("state");
      const expectedNonce = parsedAuthUrl.searchParams.get("nonce");

      if (!expectedState || !expectedNonce) {
        resolve({
          success: false,
          error: msg("Parameter keamanan OAuth tidak valid.", "Invalid OAuth security parameters."),
        });
        return;
      }

      const popup = window.open(
        authUrl,
        "google_oauth_popup",
        `width=${width},height=${height},left=${left},top=${top},status=0,toolbar=0,location=1`
      );

      if (!popup) {
        resolve({
          success: false,
          error: msg(
            "Jendela popup diblokir browser. Izinkan popup untuk situs ini.",
            "Popup window was blocked by browser. Please allow popups for this site."
          ),
        });
        return;
      }

      let isResolved = false;
      const channel =
        typeof BroadcastChannel !== "undefined"
          ? new BroadcastChannel(`betterlife_google_${expectedState}`)
          : null;

      const cleanup = () => {
        window.removeEventListener("message", messageListener);
        channel?.close();
        clearInterval(checkPopupClosed);
      };

      const messageListener = (event: MessageEvent) => {
        if (
          event.origin !== window.location.origin ||
          (event.source !== null && event.source !== popup) ||
          !event.data ||
          typeof event.data !== "object" ||
          event.data.state !== expectedState
        ) {
          return;
        }

        if (event.data.type === "GOOGLE_AUTH_SUCCESS") {
          const idToken = typeof event.data.idToken === "string" ? event.data.idToken : undefined;
          if (!verifyGoogleIdTokenNonce(idToken, expectedNonce)) {
            isResolved = true;
            cleanup();
            resolve({
              success: false,
              error: msg(
                "Sesi Google tidak dapat diverifikasi. Silakan masuk lagi.",
                "Google session could not be verified. Please sign in again."
              ),
            });
            return;
          }
          const extracted = idToken ? extractGoogleUserFromIdToken(idToken) : null;
          const resolvedUser: GoogleUser = extracted
            ? {
                ...extracted,
                ...(event.data.user?.name ? { name: String(event.data.user.name) } : {}),
                ...(event.data.user?.photoUrl ? { photoUrl: String(event.data.user.photoUrl) } : {}),
              }
            : { ...event.data.user, idToken };

          isResolved = true;
          cleanup();
          resolve({
            success: true,
            user: resolvedUser,
          });
        } else if (event.data.type === "GOOGLE_AUTH_ERROR") {
          isResolved = true;
          cleanup();
          resolve({
            success: false,
            error:
              event.data.error ||
              msg("Autentikasi dibatalkan atau gagal.", "Authentication cancelled or failed."),
          });
        }
      };

      window.addEventListener("message", messageListener);
      if (channel) {
        channel.onmessage = (event) => {
          if (!event.data || typeof event.data !== "object" || event.data.state !== expectedState) {
            return;
          }
          messageListener({
            origin: window.location.origin,
            source: popup,
            data: event.data,
          } as MessageEvent);
        };
      }

      // Check if user manually closed popup
      const checkPopupClosed = setInterval(() => {
        if (popup.closed) {
          cleanup();
          if (!isResolved) {
            resolve({
              success: false,
              error: msg(
                "Jendela masuk Google ditutup sebelum proses selesai.",
                "Google sign-in window was closed before completion."
              ),
            });
          }
        }
      }, 800);
    });
  },

  async signInAndroid(webClientId: string): Promise<{ success: boolean; user?: GoogleUser; error?: string }> {
    try {
      const { GoogleSignin } = await import("@react-native-google-signin/google-signin");
      GoogleSignin.configure({ webClientId });
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();
      if (result.type !== "success") {
        return { success: false, error: msg("Login Google dibatalkan.", "Google sign-in cancelled.") };
      }
      const { user, idToken } = result.data;
      if (!idToken) {
        return {
          success: false,
          error: msg("Google tidak mengembalikan ID token.", "Google did not return an ID token."),
        };
      }
      return { success: true, user: {
        name: user.name || user.email, email: user.email,
        photoUrl: user.photo || undefined, googleId: user.id, idToken,
      } };
    } catch {
      return {
        success: false,
        error: msg(
          "Gagal masuk dengan Google. Coba lagi atau gunakan email dan kata sandi.",
          "Could not sign in with Google. Try again or use email and password."
        ),
      };
    }
  },
};
