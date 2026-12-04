import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Crypto from "expo-crypto";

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

const STORAGE_KEY_CLIENT_ID = "betterlife_custom_google_client_id";

export const googleAuthService = {
  getClientId(): string {
    // 1. Check custom client ID from storage if valid and not the blocked Android client ID
    if (typeof window !== "undefined" && window.localStorage) {
      const stored = window.localStorage.getItem(STORAGE_KEY_CLIENT_ID);
      if (stored && stored.trim()) {
        const clean = stored.trim();
        // If user previously pasted Android client ID, fallback to Web Client ID to prevent Google Error 400
        if (clean === KNOWN_ANDROID_CLIENT_ID) {
          return DEFAULT_WEB_CLIENT_ID;
        }
        return clean;
      }
    }

    // 2. Check environment variable for Web Client ID
    const webId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "";
    if (webId.trim() && webId.trim() !== KNOWN_ANDROID_CLIENT_ID) {
      return webId.trim();
    }

    // 3. Fallback to tested and verified Web Client ID
    return DEFAULT_WEB_CLIENT_ID;
  },

  setClientId(clientId: string): void {
    if (typeof window !== "undefined" && window.localStorage) {
      if (clientId.trim()) {
        window.localStorage.setItem(STORAGE_KEY_CLIENT_ID, clientId.trim());
      } else {
        window.localStorage.removeItem(STORAGE_KEY_CLIENT_ID);
      }
    }
  },

  resetClientId(): void {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY_CLIENT_ID);
    }
  },

  getRedirectUri(): string {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.location) {
        // Use current origin if available, fallback to 8081
        return `${window.location.origin}/google-auth-callback`;
      }
      return "http://localhost:8081/google-auth-callback";
    }

    throw new Error("Google browser redirect is only used on web.");
  },

  buildAuthUrl(clientId: string): string {
    // Prevent sending Android client ID to web auth endpoint
    const safeClientId =
      clientId === KNOWN_ANDROID_CLIENT_ID ? DEFAULT_WEB_CLIENT_ID : (clientId || DEFAULT_WEB_CLIENT_ID);

    const redirectUri = this.getRedirectUri();
    const state = Crypto.randomUUID();
    if (Platform.OS === "web" && typeof window !== "undefined") window.sessionStorage.setItem("betterlife_google_state", state);
    const params = new URLSearchParams({
      client_id: safeClientId,
      redirect_uri: redirectUri,
      response_type: "id_token token",
      nonce: Crypto.randomUUID(),
      state,
      scope: "openid https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email",
      prompt: "select_account",
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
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
      return this.signInWebPopup(this.buildAuthUrl(clientId));
    }
    if (Platform.OS === "android" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
      return this.signInAndroid(clientId);
    }
    return { success: false, error: "Gunakan development build Android untuk masuk dengan Google." };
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

      const popup = window.open(
        authUrl,
        "google_oauth_popup",
        `width=${width},height=${height},left=${left},top=${top},status=0,toolbar=0,location=1`
      );

      if (!popup) {
        resolve({
          success: false,
          error: "Popup window was blocked by browser. Please allow popups for this site.",
        });
        return;
      }

      let isResolved = false;
      const expectedState = new URL(authUrl).searchParams.get("state");
      const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(`betterlife_google_${expectedState}`) : null;

      const messageListener = (event: MessageEvent) => {
        if (event.origin !== window.location.origin || event.source !== popup || event.data?.state !== expectedState) return;
        if (!event.data || typeof event.data !== "object") return;

        if (event.data.type === "GOOGLE_AUTH_SUCCESS") {
          isResolved = true;
          window.removeEventListener("message", messageListener);
          channel?.close();
          clearInterval(checkPopupClosed);
          resolve({
            success: true,
            user: { ...event.data.user, idToken: event.data.idToken },
          });
        } else if (event.data.type === "GOOGLE_AUTH_ERROR") {
          isResolved = true;
          window.removeEventListener("message", messageListener);
          channel?.close();
          clearInterval(checkPopupClosed);
          resolve({
            success: false,
            error: event.data.error || "Authentication cancelled or failed.",
          });
        }
      };

      window.addEventListener("message", messageListener);
      if (channel) channel.onmessage = (event) => messageListener({ origin: window.location.origin, source: popup, data: event.data } as MessageEvent);

      // Check if user manually closed popup
      const checkPopupClosed = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkPopupClosed);
          window.removeEventListener("message", messageListener);
          channel?.close();
          if (!isResolved) {
            resolve({
              success: false,
              error: "Google Sign-In popup was closed before completion.",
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
      if (result.type !== "success") return { success: false, error: "Login Google dibatalkan." };
      const { user, idToken } = result.data;
      if (!idToken) return { success: false, error: "Google tidak mengembalikan ID token." };
      return { success: true, user: {
        name: user.name || user.email, email: user.email,
        photoUrl: user.photo || undefined, googleId: user.id, idToken,
      } };
    } catch {
      return { success: false, error: "Login Google memerlukan development build Android dan konfigurasi SHA-1 yang sesuai." };
    }
  },
};
