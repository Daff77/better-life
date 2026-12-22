import React from "react";
import { View, Image, Platform, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { AppText, Button, FadeInView, FlowScreen, LineIcon, LineIconName } from "@/components/ui";
import { BrandImages } from "@/constants/Assets";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

const FACT_ITEMS: Array<{
  icon: LineIconName;
  textKey: "auth.getStarted.fact1" | "auth.getStarted.fact2" | "auth.getStarted.fact3";
}> = [
  { icon: "target", textKey: "auth.getStarted.fact1" },
  { icon: "utensils", textKey: "auth.getStarted.fact2" },
  { icon: "wallet", textKey: "auth.getStarted.fact3" },
];

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const WORDMARK_STYLE = { width: 132, height: 42 } as const;

export default function GetStartedScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const compact = height < 720;
  const shortScreen = height < 640;

  return (
    <FlowScreen
      footer={
        <View className="gap-2.5">
          <Button
            title={t("auth.getStarted.startBtn")}
            size="lg"
            onPress={() => router.push("/(auth)/signup")}
            accessibilityLabel={t("auth.getStarted.startA11y")}
          />
          <Button
            title={t("auth.getStarted.haveAccountBtn")}
            size="lg"
            variant="social"
            onPress={() => router.push("/(auth)/login")}
            accessibilityLabel={t("auth.getStarted.haveAccountA11y")}
          />
        </View>
      }
    >
      <FadeInView index={0}>
        <View className={`flex-row items-center justify-between ${shortScreen ? "mb-2.5" : "mb-5"}`}>
          <Image
            source={BrandImages.wordmarkPng}
            style={WORDMARK_STYLE}
            resizeMode="contain"
            fadeDuration={ANDROID_ZERO_FADE}
            accessibilityLabel="Better Life"
          />
          <AppText weight="semibold" className="text-[13px] text-muted">
            {t("auth.tagline")}
          </AppText>
        </View>
      </FadeInView>

      <FadeInView index={1}>
        <View
          className="w-full self-center rounded-[22px] overflow-hidden"
          style={{ maxWidth: shortScreen ? 188 : compact ? 248 : 336, aspectRatio: 4 / 3 }}
        >
          <Image
            source={BrandImages.onboardingPng}
            style={{ width: "100%", height: "100%" }}
            resizeMode="contain"
            fadeDuration={ANDROID_ZERO_FADE}
            accessible={false}
            accessibilityElementsHidden
            aria-hidden
          />
        </View>
      </FadeInView>

      <FadeInView index={2}>
        <AppText
          weight="semibold"
          className={`text-ink ${shortScreen ? "mt-3.5" : "mt-7"}`}
          style={{
            fontSize: shortScreen ? 24 : compact ? 28 : 32,
            lineHeight: shortScreen ? 29 : compact ? 33 : 37,
            letterSpacing: -0.9,
          }}
          accessibilityRole="header"
        >
          {t("auth.getStarted.headline")}
        </AppText>
        <AppText weight="medium" className={`text-[15px] text-muted ${shortScreen ? "mt-1.5" : "mt-2.5"}`} style={{ lineHeight: 21 }}>
          {t("auth.getStarted.subhead")}
        </AppText>
      </FadeInView>

      <FadeInView index={3}>
        <View className={shortScreen ? "mt-3" : "mt-6"}>
          {FACT_ITEMS.map((f, i) => (
            <View
              key={f.icon}
              className={`flex-row items-center gap-3.5 ${shortScreen ? "py-2" : "py-3"} ${i < FACT_ITEMS.length - 1 ? "border-b border-line" : ""}`}
            >
              <View className="w-9 h-9 rounded-full bg-primary-light items-center justify-center">
                <LineIcon name={f.icon} size={18} color={colors.primaryText} />
              </View>
              <AppText weight="semibold" className="text-[14.5px] text-ink flex-1">
                {t(f.textKey)}
              </AppText>
            </View>
          ))}
        </View>
      </FadeInView>
    </FlowScreen>
  );
}
