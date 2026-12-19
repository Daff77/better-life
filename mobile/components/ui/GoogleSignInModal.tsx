import React, { useState, useEffect } from "react";
import { View, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { AppText } from "./AppText";
import { FadeInView } from "./FadeInView";
import { Input } from "./Input";
import { Button } from "./Button";
import { ModalSheet } from "./ModalSheet";
import { PressableScale } from "./PressableScale";
import { IconRenderer } from "@/constants/Assets";
import { useAuthStore } from "@/stores/useAuthStore";
import { googleAuthService } from "@/lib/googleAuth";

export interface GoogleSignInModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (user: { name: string; email: string; isNewUser?: boolean }) => void;
}

export const GoogleSignInModal: React.FC<GoogleSignInModalProps> = ({
  visible,
  onClose,
  onSuccess,
}) => {
  const router = useRouter();
  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<
    NonNullable<Awaited<ReturnType<typeof googleAuthService.signInWithGoogle>>["user"]> | null
  >(null);
  const [linkPassword, setLinkPassword] = useState("");

  useEffect(() => {
    if (visible) {
      setErrorMessage(null);
      setIsLoading(false);
      setPendingLink(null);
      setLinkPassword("");
    }
  }, [visible]);

  const launchRealGoogleLogin = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const result = pendingLink
      ? { success: true, user: pendingLink, error: undefined }
      : await googleAuthService.signInWithGoogle();

    if (result.success && result.user) {
      const authResult = await loginWithGoogle({
        ...result.user,
        ...(pendingLink ? { password: linkPassword } : {}),
      });
      setIsLoading(false);
      if (authResult.needsLinkPassword) {
        setPendingLink(result.user);
        setLinkPassword("");
        setErrorMessage(authResult.error || "Konfirmasi kata sandi Better Life.");
        return;
      }
      if (!authResult.success) {
        setErrorMessage(authResult.error || "Login Google gagal.");
        return;
      }
      setPendingLink(null);
      setLinkPassword("");
      onClose();

      if (onSuccess) {
        onSuccess({
          name: result.user.name,
          email: result.user.email,
          isNewUser: authResult.isNewUser,
        });
        return;
      }

      const onboardingCompleted = useAuthStore.getState().onboardingCompleted;
      if (!onboardingCompleted || authResult.isNewUser) {
        router.replace("/(onboarding)");
      } else {
        router.replace("/(app)/(tabs)");
      }
    } else {
      setIsLoading(false);
      setErrorMessage(
        result.error === "NO_CLIENT_ID"
          ? "Masuk dengan Google sedang tidak tersedia. Gunakan email dan kata sandi."
          : result.error || "Gagal melakukan autentikasi Google."
      );
    }
  };

  const handleModalClose = () => {
    if (isLoading) return;
    setErrorMessage(null);
    setPendingLink(null);
    setLinkPassword("");
    onClose();
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={handleModalClose}
      variant="dialog"
      showHandle={false}
      accessibilityLabel="Masuk dengan Google"
      contentClassName="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl border border-neutral-border"
    >
      <View className="items-center mb-4">
        <View className="w-14 h-14 rounded-full bg-white shadow-sm border border-neutral-border items-center justify-center mb-2.5">
          <IconRenderer name="Google" size={28} />
        </View>
        <AppText weight="bold" className="text-xl text-neutral-dark text-center">
          Masuk dengan Google
        </AppText>
        <AppText weight="medium" className="text-xs text-neutral-muted text-center mt-0.5">
          Gunakan akun Google Anda untuk melanjutkan
        </AppText>
      </View>

      {!!errorMessage && (
        <FadeInView duration={180} translateY={4}>
          <View className="mb-4 p-3 bg-bad-soft border border-bad/25 rounded-xl">
            <AppText weight="medium" className="text-xs text-bad text-center">
              {errorMessage}
            </AppText>
          </View>
        </FadeInView>
      )}

      <FadeInView key="mode-connecting" duration={180} translateY={4} className="py-2 items-center w-full">
        {isLoading ? (
          <View className="items-center py-4">
            <ActivityIndicator size="large" color="#4285F4" className="mb-3" />
            <AppText weight="bold" className="text-sm text-neutral-dark text-center mb-1">
              Menghubungkan ke Google...
            </AppText>
            <AppText weight="medium" className="text-xs text-neutral-muted text-center max-w-xs">
              Selesaikan masuk pada jendela yang terbuka.
            </AppText>
          </View>
        ) : (
          <View className="w-full gap-y-3">
            {pendingLink && (
              <Input
                placeholder="Kata sandi Better Life"
                accessibilityLabel="Kata sandi Better Life"
                value={linkPassword}
                onChangeText={setLinkPassword}
                secureTextEntry
              />
            )}
            <Button
              title={pendingLink ? "Hubungkan akun Google" : "Lanjutkan dengan Google"}
              variant="primary"
              onPress={launchRealGoogleLogin}
              disabled={Boolean(pendingLink && linkPassword.length < 6)}
              className="w-full"
            />

            <PressableScale
              onPress={handleModalClose}
              pressedScale={0.97}
              className="min-h-[44px] py-2.5 items-center justify-center rounded-xl bg-card-2 border border-neutral-border mt-1"
              accessibilityRole="button"
              accessibilityLabel="Batal masuk dengan Google"
            >
              <AppText weight="bold" className="text-xs text-neutral-dark">
                Batal
              </AppText>
            </PressableScale>
          </View>
        )}
      </FadeInView>
    </ModalSheet>
  );
};
