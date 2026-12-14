import React, { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { AppText, Button, FlowScreen, FlowTitle, TextField } from "@/components/ui";
import { CloseIconSvg } from "@/constants/Assets";
import { useAuthStore } from "@/stores/useAuthStore";

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export default function GoogleAuthCallback() {
  const router = useRouter();
  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);
  const [statusMessage, setStatusMessage] = useState("Memverifikasi kredensial Google...");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<{ email: string; idToken: string } | null>(null);
  const [password, setPassword] = useState("");
  const [linking, setLinking] = useState(false);

  function openAccount(isNewUser?: boolean) {
    router.replace(
      isNewUser || !useAuthStore.getState().onboardingCompleted
        ? "/(onboarding)"
        : "/(app)/(tabs)"
    );
  }

  useEffect(() => {
    if (typeof window === "undefined") return;

    const processAuth = async () => {
      try {
        const hash = window.location.hash.startsWith("#")
          ? window.location.hash.substring(1)
          : window.location.hash;
        const search = window.location.search.startsWith("?")
          ? window.location.search.substring(1)
          : window.location.search;

        const params = new URLSearchParams(hash || search);
        const idToken = params.get("id_token");
        const state = params.get("state");
        const error = params.get("error");

        // Immediately scrub sensitive fragments from browser URL history
        window.history.replaceState(null, "", window.location.pathname);

        const expectedState = window.sessionStorage.getItem("betterlife_google_state");
        const expectedNonce = window.sessionStorage.getItem("betterlife_google_nonce");
        const flowMode = window.sessionStorage.getItem("betterlife_google_flow_mode");
        window.sessionStorage.removeItem("betterlife_google_state");
        window.sessionStorage.removeItem("betterlife_google_nonce");
        window.sessionStorage.removeItem("betterlife_google_flow_mode");

        if (!state || !expectedState || state !== expectedState) {
          throw new Error("Sesi autentikasi Google tidak valid. Silakan ulangi.");
        }

        if (error) {
          const desc = params.get("error_description") || error;
          setErrorMessage(desc);
          if (window.opener) {
            window.opener.postMessage(
              { type: "GOOGLE_AUTH_ERROR", error: desc, state },
              window.location.origin
            );
            setTimeout(() => window.close(), 1000);
          }
          return;
        }

        if (!idToken) {
          setErrorMessage("Token identitas Google tidak ditemukan.");
          return;
        }

        const claims = decodeJwtPayload(idToken);
        if (!claims || typeof claims.email !== "string" || !claims.email) {
          throw new Error("Token Google tidak valid.");
        }

        if (!expectedNonce || claims.nonce !== expectedNonce) {
          throw new Error("Verifikasi keamanan Google gagal. Silakan ulangi.");
        }

        const googleUser = {
          name: String(claims.name || claims.given_name || "Pengguna Google"),
          email: claims.email,
          photoUrl: typeof claims.picture === "string" ? claims.picture : undefined,
          googleId: typeof claims.sub === "string" ? claims.sub : undefined,
          idToken,
        };

        if (flowMode !== "redirect" && !window.opener && typeof BroadcastChannel !== "undefined") {
          const channel = new BroadcastChannel(`betterlife_google_${state}`);
          channel.postMessage({ type: "GOOGLE_AUTH_SUCCESS", user: googleUser, idToken, state });
          setStatusMessage("Berhasil masuk. Kembali ke Better Life...");
          setTimeout(() => {
            channel.close();
            window.close();
          }, 400);
          return;
        }

        if (flowMode !== "redirect" && window.opener) {
          window.opener.postMessage(
            {
              type: "GOOGLE_AUTH_SUCCESS",
              user: googleUser,
              idToken,
              state,
            },
            window.location.origin
          );
          setStatusMessage("Berhasil masuk. Menutup jendela...");
          setTimeout(() => {
            window.close();
          }, 400);
          return;
        }

        setStatusMessage("Masuk ke Better Life...");
        const result = await loginWithGoogle(googleUser);
        if (result.needsLinkPassword) {
          setPendingLink({ email: googleUser.email, idToken });
          return;
        }
        if (!result.success) {
          throw new Error(result.error || "Login Google gagal.");
        }
        openAccount(result.isNewUser);
      } catch (err: any) {
        setErrorMessage(err.message || "Terjadi kendala saat autentikasi Google.");
      }
    };

    processAuth();
  }, []);

  async function confirmLink() {
    if (!pendingLink || linking) return;
    setLinking(true);
    setErrorMessage(null);
    const result = await loginWithGoogle({ ...pendingLink, password });
    setPassword("");
    setLinking(false);
    if (!result.success) {
      setErrorMessage(result.error || "Pengaitan akun Google gagal.");
      return;
    }
    setPendingLink(null);
    openAccount(result.isNewUser);
  }

  if (pendingLink) {
    return (
      <FlowScreen centered onBack={() => router.replace("/(auth)/login")}>
        <FlowTitle
          title="Hubungkan akun Google"
          caption={`Masukkan kata sandi akun ${pendingLink.email}.`}
        />
        <View className="gap-4">
          <TextField
            label="Kata sandi"
            value={password}
            onChangeText={setPassword}
            password
            error={errorMessage ?? undefined}
          />
          <Button
            title="Hubungkan akun"
            onPress={confirmLink}
            loading={linking}
            disabled={linking || password.length < 6}
          />
          <Button
            title="Batal"
            variant="ghost"
            onPress={() => router.replace("/(auth)/login")}
          />
        </View>
      </FlowScreen>
    );
  }

  return (
    <FlowScreen centered>
      <View className="items-center justify-center py-6">
        <View className="w-16 h-16 rounded-full bg-primary-light items-center justify-center mb-4">
          {errorMessage ? (
            <CloseIconSvg size={28} color="#b3301b" strokeWidth={2.6} />
          ) : (
            <ActivityIndicator size="large" color="#0e7a52" />
          )}
        </View>

        <AppText weight="bold" className="text-lg text-ink text-center mb-2">
          {errorMessage ? "Login Google Gagal" : "Memverifikasi Akun"}
        </AppText>

        <AppText weight="medium" className="text-sm text-muted text-center max-w-xs mb-6">
          {errorMessage || statusMessage}
        </AppText>

        {errorMessage ? (
          <Button
            title="Kembali ke Masuk"
            variant="primary"
            onPress={() => router.replace("/(auth)/login")}
          />
        ) : null}
      </View>
    </FlowScreen>
  );
}
