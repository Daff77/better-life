import React, { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  FadeInView,
  Header,
  LineIcon,
  ListRow,
  PillButton,
  PressableScale,
  RowIcon,
  Surface,
} from "@/components/ui";
import { Mascot } from "@/components/ui/Mascot";
import { API_BASE_URL } from "@/lib/api/config";
import { showAlert } from "@/lib/confirm";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

export default function HelpScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const appVersion = Constants.expoConfig?.version || "1.0.0";
  const publicDeletionUrl = API_BASE_URL.replace(/\/api\/?$/i, "") + "/hapus-akun";
  const [openFaqId, setOpenFaqId] = useState<string | null>("faq1");

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/settings" as any);
    }
  };

  const handleOpenMail = async () => {
    const mailto = `mailto:support@betterlife.id?subject=${encodeURIComponent(
      t("help.emailSubject")
    )}`;
    try {
      await Linking.openURL(mailto);
    } catch {
      showAlert(t("help.emailFallbackTitle"), t("help.emailFallbackBody"), {
        tone: "info",
        icon: "mail",
      });
    }
  };

  const faqItems = [
    { id: "faq1", q: t("help.faq1Q"), a: t("help.faq1A") },
    { id: "faq2", q: t("help.faq2Q"), a: t("help.faq2A") },
    { id: "faq3", q: t("help.faq3Q"), a: t("help.faq3A") },
  ];

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header onBack={handleBack} title={t("help.title")} />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="gap-4">
          {/* Welcome Overview */}
          <FadeInView index={0}>
            <Surface>
              <View className="flex-row items-center gap-3.5">
                <Mascot
                  pose="wave"
                  size={60}
                  motion="welcome"
                  bubbleText={t("tunas.bubble.help")}
                  bubbleAlign="left"
                  touchFeedback
                />
                <View className="flex-1 min-w-0">
                  <AppText
                    weight="semibold"
                    className="text-[16px] text-ink leading-5"
                    accessibilityRole="header"
                  >
                    {t("help.welcomeTitle")}
                  </AppText>
                  <AppText
                    weight="medium"
                    className="text-[12.5px] text-muted mt-1 leading-[18px]"
                  >
                    {t("help.welcomeBody")}
                  </AppText>
                </View>
              </View>
            </Surface>
          </FadeInView>

          {/* Usage Guide */}
          <FadeInView index={1}>
            <Surface dense>
              <AppText
                weight="semibold"
                className="text-[15px] text-ink pt-1 pb-1"
                accessibilityRole="header"
              >
                {t("help.usageGuide")}
              </AppText>
              <ListRow
                first
                leading={<RowIcon icon="home" tone="green" />}
                title={t("help.guide1Title")}
                caption={t("help.guide1Body")}
              />
              <ListRow
                leading={<RowIcon icon="utensils" tone="amber" />}
                title={t("help.guide2Title")}
                caption={t("help.guide2Body")}
              />
              <ListRow
                last
                leading={<RowIcon icon="chart" tone="soft" />}
                title={t("help.guide3Title")}
                caption={t("help.guide3Body")}
              />
            </Surface>
          </FadeInView>

          {/* Quick Answers */}
          <FadeInView index={2}>
            <Surface dense>
              <AppText
                weight="semibold"
                className="text-[15px] text-ink pt-1 pb-2"
                accessibilityRole="header"
              >
                {t("help.faqTitle")}
              </AppText>
              {faqItems.map((item, idx) => {
                const isOpen = openFaqId === item.id;
                const isLast = idx === faqItems.length - 1;
                return (
                  <View
                    key={item.id}
                    className={isLast ? "" : "border-b border-line"}
                  >
                    <PressableScale
                      onPress={() =>
                        setOpenFaqId((prev) => (prev === item.id ? null : item.id))
                      }
                      pressedScale={0.985}
                      className="flex-row items-center justify-between gap-3 py-3 min-h-[48px]"
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isOpen }}
                      accessibilityLabel={item.q}
                    >
                      <AppText
                        weight="semibold"
                        className="text-[14px] text-ink flex-1 leading-5"
                      >
                        {item.q}
                      </AppText>
                      <View
                        style={{
                          transform: [{ rotate: isOpen ? "180deg" : "0deg" }],
                        }}
                      >
                        <LineIcon name="chevronDown" size={18} color={colors.iconMuted} />
                      </View>
                    </PressableScale>
                    {isOpen && (
                      <AppText
                        weight="medium"
                        className="text-[12.5px] text-muted pb-3 leading-[18px]"
                      >
                        {item.a}
                      </AppText>
                    )}
                  </View>
                );
              })}
            </Surface>
          </FadeInView>

          {/* Developer & Contact */}
          <FadeInView index={3}>
            <Surface dense>
              <AppText
                weight="semibold"
                className="text-[15px] text-ink pt-1 pb-1"
                accessibilityRole="header"
              >
                {t("help.contactDeveloper")}
              </AppText>
              <ListRow
                first
                leading={<RowIcon icon="user" tone="soft" />}
                title={t("help.developerLabel")}
                caption="Daffa Danendra Fairuzza"
              />
              <ListRow
                onPress={() => void handleOpenMail()}
                accessibilityLabel={t("help.emailA11y")}
                leading={<RowIcon icon="mail" tone="accent" />}
                title="support@betterlife.id"
                caption={t("help.supportHours")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />
              <ListRow
                last
                leading={<RowIcon icon="info" tone="plain" />}
                title={t("help.appVersion")}
                caption={`Better Life v${appVersion}`}
              />
            </Surface>
          </FadeInView>

          {/* Privacy & Web Account Deletion */}
          <FadeInView index={4}>
            <Surface>
              <View className="flex-row items-center gap-2.5 mb-2">
                <RowIcon icon="shield" tone="soft" />
                <AppText weight="semibold" className="text-[15px] text-ink flex-1">
                  {t("help.privacyTitle")}
                </AppText>
              </View>
              <AppText weight="medium" className="text-xs text-muted leading-relaxed mb-3">
                {t("help.privacyBody")}
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                <PillButton
                  label={t("help.manageDeleteAccount")}
                  variant="soft"
                  size="sm"
                  onPress={() => router.push("/(app)/account-data" as any)}
                />
                <PillButton
                  label={t("help.webDeletionForm")}
                  variant="plain"
                  size="sm"
                  onPress={() =>
                    void Linking.openURL(publicDeletionUrl).catch(() =>
                      showAlert(t("help.openLinkTitle"), publicDeletionUrl, {
                        tone: "info",
                        icon: "globe",
                      })
                    )
                  }
                />
              </View>
              <AppText weight="medium" className="text-[11.5px] text-muted leading-4 mt-3" selectable>
                {publicDeletionUrl}
              </AppText>
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}
