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
import { useTranslation } from "@/lib/i18n";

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
  const { t } = useTranslation();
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
        setErrorMessage(authResult.error || t("googleAuth.confirmPassword"));
        return;
      }
      if (!authResult.success) {
        setErrorMessage(authResult.error || t("googleAuth.loginFailed"));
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
          ? t("googleAuth.unavailable")
          : result.error || t("googleAuth.authFailed")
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
      accessibilityLabel={t("googleAuth.title")}
      contentClassName="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl border border-neutral-border"
    >
      <View className="items-center mb-4">
        <View className="w-14 h-14 rounded-full bg-white shadow-sm border border-neutral-border items-center justify-center mb-2.5">
          <IconRenderer name="Google" size={28} />
        </View>
        <AppText weight="bold" className="text-xl text-neutral-dark text-center">
          {t("googleAuth.title")}
        </AppText>
        <AppText weight="medium" className="text-xs text-neutral-muted text-center mt-0.5">
          {t("googleAuth.subtitle")}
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
              {t("googleAuth.connecting")}
            </AppText>
            <AppText weight="medium" className="text-xs text-neutral-muted text-center max-w-xs">
              {t("googleAuth.connectingHint")}
            </AppText>
          </View>
        ) : (
          <View className="w-full gap-y-3">
            {pendingLink && (
              <Input
                placeholder={t("googleAuth.passwordPlaceholder")}
                accessibilityLabel={t("googleAuth.passwordPlaceholder")}
                value={linkPassword}
                onChangeText={setLinkPassword}
                secureTextEntry
              />
            )}
            <Button
              title={
                pendingLink
                  ? t("googleAuth.linkAccount")
                  : t("googleAuth.continueGoogle")
              }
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
              accessibilityLabel={t("googleAuth.cancelA11y")}
            >
              <AppText weight="bold" className="text-xs text-neutral-dark">
                {t("common.cancel")}
              </AppText>
            </PressableScale>
          </View>
        )}
      </FadeInView>
    </ModalSheet>
  );
};
