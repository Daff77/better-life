import React, { useState, useRef } from "react";
import { View, Image, Platform, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import {
  AppText,
  Button,
  Divider,
  FadeInView,
  GoogleSignInModal,
  FlowScreen,
  FlowTitle,
  TextField,
  FormAlert,
  TextLink,
  PressableScale,
} from "@/components/ui";
import { supportsGoogleSignIn } from "@/lib/googleAuth";
import { useAuthStore } from "@/stores/useAuthStore";
import { BrandImages, IconRenderer } from "@/constants/Assets";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const WORDMARK_STYLE = { width: 132, height: 42 } as const;

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const shortScreen = height < 640;
  const login = useAuthStore((state) => state.login);
  const sessionNotice = useAuthStore((state) => state.sessionNotice);
  const clearSessionNotice = useAuthStore((state) => state.clearSessionNotice);
  const passwordRef = useRef<any>(null);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [identifierError, setIdentifierError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [generalError, setGeneralError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showGoogleModal, setShowGoogleModal] = useState(false);

  const validateForm = () => {
    let isValid = true;
    setIdentifierError("");
    setPasswordError("");
    setGeneralError("");

    const trimmed = identifier.trim();
    if (!trimmed) {
      setIdentifierError(t("auth.login.errIdentifierReq"));
      isValid = false;
    } else if (trimmed.includes("@") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setIdentifierError(t("auth.login.errIdentifierEmail"));
      isValid = false;
    } else if (trimmed.length < 2) {
      setIdentifierError(t("auth.login.errIdentifierMin"));
      isValid = false;
    }

    if (!password) {
      setPasswordError(t("auth.login.errPasswordReq"));
      isValid = false;
    } else if (password.length < 6) {
      setPasswordError(t("auth.login.errPasswordMin"));
      isValid = false;
    }

    return isValid;
  };

  const handleLogin = async () => {
    if (isLoading) return;
    if (!validateForm()) return;

    setIsLoading(true);
    setGeneralError("");

    try {
      const result = await login(identifier.trim(), password);
      setIsLoading(false);

      if (!result.success) {
        setGeneralError(result.error || t("auth.login.errInvalidCreds"));
        return;
      }

      const onboardingCompleted = useAuthStore.getState().onboardingCompleted;
      if (!onboardingCompleted) {
        router.replace("/(onboarding)");
      } else {
        router.replace("/(app)/(tabs)");
      }
    } catch {
      setIsLoading(false);
      setGeneralError(t("auth.login.errGeneric"));
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(auth)/get-started");
    }
  };

  const wordmark = (
    <Image
      source={BrandImages.wordmarkPng}
      style={WORDMARK_STYLE}
      resizeMode="contain"
      fadeDuration={ANDROID_ZERO_FADE}
      accessibilityLabel={t("ui.brandLogoA11y")}
    />
  );

  return (
    <FlowScreen
      onBack={handleBack}
      topRight={shortScreen ? wordmark : undefined}
      footer={
        <View className="gap-2.5">
          <Button
            title={isLoading ? t("auth.login.submitting") : t("auth.login.submitBtn")}
            size="lg"
            loading={isLoading}
            onPress={handleLogin}
            accessibilityLabel={t("auth.login.submitA11y")}
          />
          <View className="flex-row items-center justify-center gap-1.5 pt-1">
            <AppText weight="medium" className="text-[14px] text-muted">
              {t("auth.login.noAccount")}
            </AppText>
            <TextLink
              label={t("auth.login.signupLink")}
              onPress={() => router.replace("/(auth)/signup")}
            />
          </View>
        </View>
      }
    >
      <FadeInView index={0}>
        {!shortScreen && <View className="mb-4">{wordmark}</View>}
        <FlowTitle
          title={t("auth.login.title")}
        />
      </FadeInView>

      <FormAlert message={generalError || sessionNotice || ""} />

      <FadeInView index={1}>
        <View className={shortScreen ? "gap-2.5" : "gap-4"}>
          <TextField
            label={t("auth.login.identifierLabel")}
            icon="user"
            placeholder={t("auth.login.identifierPlaceholder")}
            value={identifier}
            onChangeText={(text) => {
              setIdentifier(text);
              if (identifierError) setIdentifierError("");
              if (generalError) setGeneralError("");
              if (sessionNotice) clearSessionNotice();
            }}
            error={identifierError}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            accessibilityLabel={t("auth.login.identifierA11y")}
          />

          <TextField
            ref={passwordRef}
            label={t("auth.login.passwordLabel")}
            icon="lock"
            password
            placeholder={t("auth.login.passwordPlaceholder")}
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (passwordError) setPasswordError("");
              if (generalError) setGeneralError("");
              if (sessionNotice) clearSessionNotice();
            }}
            error={passwordError}
            returnKeyType="done"
            onSubmitEditing={handleLogin}
            accessibilityLabel={t("auth.login.passwordA11y")}
          />
        </View>

        {supportsGoogleSignIn() && (
          <>
            <Divider label={t("auth.login.orDivider")} className={shortScreen ? "my-3" : "my-5"} />

            <PressableScale
              onPress={() => setShowGoogleModal(true)}
              pressedScale={0.98}
              style={{
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.line2,
              }}
              className={`w-full ${shortScreen ? "h-[48px]" : "h-[52px]"} flex-row items-center justify-center rounded-full gap-x-3 mt-0.5`}
              accessibilityRole="button"
              accessibilityLabel={t("auth.login.googleA11y")}
            >
              <IconRenderer name="Google" size={20} />
              <AppText weight="bold" className="text-[15px] text-ink">
                {t("auth.login.googleBtn")}
              </AppText>
            </PressableScale>
          </>
        )}
      </FadeInView>

      <GoogleSignInModal
        visible={showGoogleModal}
        onClose={() => setShowGoogleModal(false)}
      />
    </FlowScreen>
  );
}
