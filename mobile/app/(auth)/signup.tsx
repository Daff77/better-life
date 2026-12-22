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
  LineIcon,
  PressableScale,
} from "@/components/ui";
import { supportsGoogleSignIn } from "@/lib/googleAuth";
import { useAuthStore } from "@/stores/useAuthStore";
import { BrandImages, IconRenderer } from "@/constants/Assets";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

const TOTAL_SIGNUP_STEPS = 3;
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const WORDMARK_STYLE = { width: 122, height: 38 } as const;

export default function SignupScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const shortScreen = height < 640;
  const signup = useAuthStore((state) => state.signup);
  const requestEmailVerification = useAuthStore((state) => state.requestEmailVerification);

  const [step, setStep] = useState<number>(1);
  const [stepDir, setStepDir] = useState<1 | -1>(1);

  // Step 1: Email
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState("");
  const [sendingCode, setSendingCode] = useState(false);

  // Step 2: Username / Name & Phone
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [fullNameError, setFullNameError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const phoneRef = useRef<any>(null);

  // Step 3: Password & Confirmation
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const confirmRef = useRef<any>(null);

  const [generalError, setGeneralError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showGoogleModal, setShowGoogleModal] = useState(false);

  const handleBack = () => {
    setGeneralError("");
    if (step > 1) {
      setStepDir(-1);
      setStep(step - 1);
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(auth)/get-started");
    }
  };

  const handleStep1Continue = async () => {
    if (isLoading) return;
    setEmailError("");
    setGeneralError("");

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setEmailError(t("auth.signup.errEmailReq"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEmailError(t("auth.signup.errEmailInvalid"));
      return;
    }

    if (!fullName.trim()) {
      const prefix = trimmedEmail.split("@")[0].replace(/[._-]/g, " ");
      const formatted = prefix
        .split(" ")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      if (formatted.length >= 2) {
        setFullName(formatted);
      }
    }

    setStepDir(1);
    setStep(2);
  };

  const handleStep2ProfileContinue = () => {
    setFullNameError("");
    setPhoneError("");
    setGeneralError("");
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();
    let valid = true;
    if (!trimmedName || trimmedName.length < 2) {
      setFullNameError(t("auth.signup.errNameMin"));
      valid = false;
    }
    if (trimmedPhone && (trimmedPhone.length < 6 || trimmedPhone.length > 30)) {
      setPhoneError(t("auth.signup.errPhoneLen"));
      valid = false;
    }
    if (!valid) return;
    setStepDir(1);
    setStep(3);
  };

  const handleFinalSignup = async () => {
    if (isLoading) return;
    setPasswordError("");
    setConfirmError("");
    setGeneralError("");

    let valid = true;
    if (!password) {
      setPasswordError(t("auth.login.errPasswordReq"));
      valid = false;
    } else if (password.length < 8) {
      setPasswordError(t("auth.signup.errPassMin"));
      valid = false;
    } else if (password.length > 72) {
      setPasswordError(t("auth.signup.errPassMax"));
      valid = false;
    }

    if (!confirmPassword) {
      setConfirmError(t("auth.signup.errConfirmReq"));
      valid = false;
    } else if (password !== confirmPassword) {
      setConfirmError(t("auth.signup.errConfirmMatch"));
      valid = false;
    }

    if (!valid) return;
    if (!/^[0-9A-F]{12}$/i.test(verificationCode.trim())) {
      setGeneralError(t("auth.signup.errCodeFormat"));
      return;
    }

    setIsLoading(true);
    try {
      const result = await signup({
        name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        verificationCode: verificationCode.trim(),
        phone: phone.trim() || undefined,
      });

      setIsLoading(false);

      if (!result.success) {
        setGeneralError(result.error || t("auth.signup.errFailed"));
        return;
      }

      router.replace("/(onboarding)");
    } catch {
      setIsLoading(false);
      setGeneralError(t("auth.signup.errGeneric"));
    }
  };

  const handlePrimaryAction = () => {
    if (step === 1) handleStep1Continue();
    else if (step === 2) handleStep2ProfileContinue();
    else handleFinalSignup();
  };

  const primaryTitle =
    step === 1
      ? isLoading
        ? t("auth.signup.btnChecking")
        : t("auth.signup.btnContinue")
      : step === 2
      ? t("auth.signup.btnToPassword")
      : isLoading
      ? t("auth.signup.btnCreating")
      : t("auth.signup.btnFinish");

  return (
    <FlowScreen
      onBack={handleBack}
      step={{ current: step, total: TOTAL_SIGNUP_STEPS }}
      footer={
        <View className="gap-2.5">
          <Button
            title={primaryTitle}
            size="lg"
            loading={isLoading}
            onPress={handlePrimaryAction}
            accessibilityLabel={primaryTitle}
          />
          <View className="flex-row items-center justify-center gap-1.5 pt-1">
            <AppText weight="medium" className="text-[14px] text-muted">
              {t("auth.signup.haveAccount")}
            </AppText>
            <TextLink
              label={t("auth.signup.loginHere")}
              onPress={() => router.replace("/(auth)/login")}
            />
          </View>
        </View>
      }
    >
      <View className="flex-row items-center gap-2.5 mb-3">
        <Image
          source={BrandImages.wordmarkPng}
          style={WORDMARK_STYLE}
          resizeMode="contain"
          fadeDuration={ANDROID_ZERO_FADE}
          accessibilityLabel={t("ui.brandLogoA11y")}
        />
      </View>

      <FormAlert message={generalError} />

      {/* STEP 1: EMAIL REGISTRATION */}
      {step === 1 && (
        <FadeInView key="signup-step-1" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("auth.signup.step1Eyebrow")}
            title={t("auth.signup.step1Title")}
            caption={t("auth.signup.step1Caption")}
          />

          <TextField
            label={t("auth.signup.emailLabel")}
            icon="mail"
            placeholder={t("auth.login.identifierPlaceholder")}
            value={email}
            onChangeText={(val) => {
              setEmail(val);
              if (emailError) setEmailError("");
              if (generalError) setGeneralError("");
            }}
            error={emailError}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={handleStep1Continue}
            accessibilityLabel={t("auth.signup.emailA11y")}
          />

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
                className={`w-full ${shortScreen ? "h-[48px]" : "h-[52px]"} flex-row items-center justify-center rounded-full gap-x-3`}
                accessibilityRole="button"
                accessibilityLabel={t("auth.signup.googleA11y")}
              >
                <IconRenderer name="Google" size={20} />
                <AppText weight="bold" className="text-[15px] text-ink">
                  {t("auth.signup.googleBtn")}
                </AppText>
              </PressableScale>
            </>
          )}
        </FadeInView>
      )}

      {/* STEP 2: USERNAME / PROFILE CREATION */}
      {step === 2 && (
        <FadeInView key="signup-step-2" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("auth.signup.step2Eyebrow")}
            title={t("auth.signup.step2Title")}
          />

          <View className="gap-4">
            <TextField
              label={t("auth.signup.nameLabel")}
              icon="user"
              placeholder={t("auth.signup.namePlaceholder")}
              value={fullName}
              onChangeText={(val) => {
                setFullName(val);
                if (fullNameError) setFullNameError("");
              }}
              error={fullNameError}
              autoCapitalize="words"
              returnKeyType="next"
              onSubmitEditing={() => phoneRef.current?.focus()}
              accessibilityLabel={t("auth.signup.nameA11y")}
            />

            <TextField
              ref={phoneRef}
              label={t("auth.signup.phoneLabel")}
              placeholder={t("auth.signup.phonePlaceholder")}
              value={phone}
              onChangeText={(val) => {
                setPhone(val);
                if (phoneError) setPhoneError("");
              }}
              error={phoneError}
              keyboardType="phone-pad"
              returnKeyType="done"
              onSubmitEditing={handleStep2ProfileContinue}
              accessibilityLabel={t("auth.signup.phoneA11y")}
            />
          </View>
        </FadeInView>
      )}

      {/* STEP 3: PASSWORD & CONFIRMATION */}
      {step === 3 && (
        <FadeInView key="signup-step-3" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("auth.signup.step3Eyebrow")}
            title={t("auth.signup.step3Title")}
            caption={t("auth.signup.step3Caption")}
          />

          <View className="gap-4">
            <Button
              title={sendingCode ? t("auth.signup.sendingCode") : codeSentTo === email.trim().toLowerCase() ? t("auth.signup.resendCode") : t("auth.signup.sendCode")}
              disabled={sendingCode || isLoading}
              onPress={async () => {
                const address = email.trim().toLowerCase();
                setSendingCode(true);
                setGeneralError("");
                const result = await requestEmailVerification(address);
                setSendingCode(false);
                if (result.success) setCodeSentTo(address);
                else setGeneralError(result.error || t("auth.signup.errSendCode"));
              }}
            />
            <TextField
              label={t("auth.signup.codeLabel")}
              value={verificationCode}
              onChangeText={setVerificationCode}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={12}
              hint={codeSentTo === email.trim().toLowerCase() ? t("auth.signup.codeHint", { email: codeSentTo }) : undefined}
            />
            <TextField
              label={t("auth.signup.newPassLabel")}
              icon="lock"
              password
              placeholder={t("auth.signup.newPassPlaceholder")}
              value={password}
              onChangeText={(val) => {
                setPassword(val);
                if (passwordError) setPasswordError("");
                if (generalError) setGeneralError("");
              }}
              error={passwordError}
              returnKeyType="next"
              onSubmitEditing={() => confirmRef.current?.focus()}
              accessibilityLabel={t("auth.signup.newPassA11y")}
            />

            <TextField
              ref={confirmRef}
              label={t("auth.signup.confirmPassLabel")}
              icon="lock"
              password
              placeholder={t("auth.signup.confirmPassPlaceholder")}
              value={confirmPassword}
              onChangeText={(val) => {
                setConfirmPassword(val);
                if (confirmError) setConfirmError("");
                if (generalError) setGeneralError("");
              }}
              error={confirmError}
              returnKeyType="done"
              onSubmitEditing={handleFinalSignup}
              accessibilityLabel={t("auth.signup.confirmPassA11y")}
            />
          </View>

          {/* Live Password Checklist */}
          <View className="mt-4 p-3.5 rounded-[16px] bg-card border border-line gap-2">
            {[
              {
                ok: password.length >= 8,
                text: t("auth.signup.ruleMinChars"),
              },
              {
                ok: password.length > 0 && password === confirmPassword,
                text: t("auth.signup.ruleMatch"),
              },
            ].map((rule, idx) => (
              <View key={idx} className="flex-row items-center gap-2.5">
                <View
                  className="w-5 h-5 rounded-full items-center justify-center"
                  style={{
                    backgroundColor: rule.ok ? colors.primary : colors.line,
                  }}
                >
                  <LineIcon
                    name="check"
                    size={12}
                    color={rule.ok ? colors.onPrimary : colors.iconMuted}
                    strokeWidth={2.5}
                  />
                </View>
                <AppText
                  weight={rule.ok ? "semibold" : "medium"}
                  className={`text-[13px] ${rule.ok ? "text-ink" : "text-muted"}`}
                >
                  {rule.text}
                </AppText>
              </View>
            ))}
          </View>
        </FadeInView>
      )}

      <GoogleSignInModal
        visible={showGoogleModal}
        onClose={() => setShowGoogleModal(false)}
      />
    </FlowScreen>
  );
}
