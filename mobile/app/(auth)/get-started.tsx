import React from "react";
import { View, Image, Platform, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { AppText, Button, FadeInView, FlowScreen, LineIcon, LineIconName } from "@/components/ui";
import { BrandImages } from "@/constants/Assets";

const FACTS: Array<{ icon: LineIconName; text: string }> = [
  { icon: "target", text: "Target kalori sesuai profil tubuh" },
  { icon: "utensils", text: "Catat makan dalam hitungan detik" },
  { icon: "wallet", text: "Resep & menu hemat harian" },
];

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const WORDMARK_STYLE = { width: 132, height: 42 } as const;

export default function GetStartedScreen() {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const compact = height < 720;
  const shortScreen = height < 640;

  return (
    <FlowScreen
      footer={
        <View className="gap-2.5">
          <Button
            title="Mulai sekarang"
            size="lg"
            onPress={() => router.push("/(auth)/signup")}
            accessibilityLabel="Buat akun baru"
          />
          <Button
            title="Saya sudah punya akun"
            size="lg"
            variant="social"
            onPress={() => router.push("/(auth)/login")}
            accessibilityLabel="Masuk ke akun"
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
            Nutrisi harian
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
          Makan lebih terarah setiap hari.
        </AppText>
        <AppText weight="medium" className={`text-[15px] text-muted ${shortScreen ? "mt-1.5" : "mt-2.5"}`} style={{ lineHeight: 21 }}>
          Hitung target, catat asupan, dan pilih menu sesuai kebutuhan.
        </AppText>
      </FadeInView>

      <FadeInView index={3}>
        <View className={shortScreen ? "mt-3" : "mt-6"}>
          {FACTS.map((f, i) => (
            <View
              key={f.icon}
              className={`flex-row items-center gap-3.5 ${shortScreen ? "py-2" : "py-3"} ${i < FACTS.length - 1 ? "border-b border-line" : ""}`}
            >
              <View className="w-9 h-9 rounded-full bg-primary-light items-center justify-center">
                <LineIcon name={f.icon} size={18} color="#0b6b47" />
              </View>
              <AppText weight="semibold" className="text-[14.5px] text-ink flex-1">
                {f.text}
              </AppText>
            </View>
          ))}
        </View>
      </FadeInView>
    </FlowScreen>
  );
}
