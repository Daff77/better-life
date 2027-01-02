import React from "react";
import { ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  FadeInView,
  Header,
  LineIcon,
  ListRow,
  RowIcon,
  Segmented,
  Surface,
} from "@/components/ui";
import { useAuthStore } from "@/stores/useAuthStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

export default function SettingsScreen() {
  const router = useRouter();
  const { language, setLanguage, t } = useTranslation();
  const { preference, isDark, colors, setTheme } = useTheme();
  const tunasMode = usePreferencesStore((state) => state.preferences.tunasMode ?? "active");
  const setTunasMode = usePreferencesStore((state) => state.setTunasMode);
  const logout = useAuthStore((state) => state.logout);
  const isModerator = useAuthStore((state) => Boolean(state.user?.isModerator));

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/(tabs)/profile");
    }
  };

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header onBack={handleBack} title={t("settings.title")} />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="gap-4">
          <FadeInView index={0}>
            <Surface dense>
              <View className="flex-row items-center gap-3 pb-2.5 pt-1">
                <RowIcon icon={isDark ? "moon" : "sun"} tone="soft" />
                <AppText weight="semibold" className="text-[14.5px] text-ink flex-1">
                  {t("settings.appearance")}
                </AppText>
              </View>
              <Segmented
                stretch
                value={preference}
                onChange={(next, origin) => setTheme(next, origin)}
                accessibilityLabel={t("settings.appearance")}
                options={[
                  { value: "light", label: t("settings.appearanceLight") },
                  { value: "dark", label: t("settings.appearanceDark") },
                  { value: "system", label: t("settings.appearanceSystem") },
                ]}
              />

              <View className="h-px bg-line my-3.5" />

              <View className="flex-row items-center gap-3 pb-2.5">
                <RowIcon icon="globe" tone="soft" />
                <AppText weight="semibold" className="text-[14.5px] text-ink flex-1">
                  {t("settings.language")}
                </AppText>
              </View>
              <Segmented
                stretch
                value={language}
                onChange={setLanguage}
                accessibilityLabel={t("settings.language")}
                options={[
                  { value: "id", label: t("settings.languageId") },
                  { value: "en", label: t("settings.languageEn") },
                ]}
              />

              <View className="h-px bg-line my-3.5" />

              <View className="flex-row items-center gap-3 pb-2.5">
                <RowIcon icon="sparkle" tone="mint" />
                <AppText weight="semibold" className="text-[14.5px] text-ink flex-1">
                  {t("settings.tunas")}
                </AppText>
              </View>
              <Segmented
                stretch
                value={tunasMode}
                onChange={setTunasMode}
                accessibilityLabel={t("settings.tunas")}
                options={[
                  { value: "active", label: t("settings.tunasActive") },
                  { value: "quiet", label: t("settings.tunasQuiet") },
                  { value: "off", label: t("settings.tunasOff") },
                ]}
              />
            </Surface>
          </FadeInView>

          <FadeInView index={1}>
            <Surface dense>
              <ListRow
                first
                onPress={() => router.push("/(app)/food-preferences" as any)}
                accessibilityLabel={t("settings.foodPreferences")}
                leading={<RowIcon icon="utensils" tone="soft" />}
                title={t("settings.foodPreferences")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                onPress={() => router.push("/(app)/reminders" as any)}
                accessibilityLabel={t("settings.reminders")}
                leading={<RowIcon icon="bell" tone="amber" />}
                title={t("settings.reminders")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                onPress={() => router.push("/(app)/steps" as any)}
                accessibilityLabel={t("settings.stepsAndDevices")}
                leading={<RowIcon icon="steps" tone="green" />}
                title={t("settings.stepsAndDevices")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                onPress={() => router.push("/(app)/account-data" as any)}
                accessibilityLabel={t("settings.accountAndData")}
                leading={<RowIcon icon="lock" tone="accent" />}
                title={t("settings.accountAndData")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              {isModerator && (
                <ListRow
                  onPress={() => router.push("/(app)/moderation" as any)}
                  accessibilityLabel={t("settings.moderation")}
                  leading={<RowIcon icon="shield" tone="amber" />}
                  title={t("settings.moderation")}
                  trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
                />
              )}

              <ListRow
                last
                onPress={() => router.push("/(app)/help" as any)}
                accessibilityLabel={t("settings.help")}
                leading={<RowIcon icon="book" tone="plain" />}
                title={t("settings.help")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />
            </Surface>
          </FadeInView>

          <FadeInView index={2}>
            <Surface dense>
              <ListRow
                first
                last
                onPress={async () => {
                  await logout();
                  router.replace("/(auth)/get-started");
                }}
                accessibilityLabel={t("settings.logout")}
                leading={<RowIcon icon="logout" tone="mint" />}
                title={t("settings.logout")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}
