import React from "react";
import { ScrollView } from "react-native";
import { Link } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { AppText, Button } from "@/components/ui";
import { Mascot } from "@/components/ui/Mascot";
import { useTranslation } from "@/lib/i18n";

export default function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <ScreenWrapper className="flex-1 bg-canvas" maxWidth="narrow">
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: 24 }}
      >
        <Mascot pose="bowl" size={112} marginBottom={16} />
        <AppText weight="semibold" accessibilityRole="header" className="text-2xl text-ink mb-2 text-center">
          {t("notFound.title")}
        </AppText>
        <AppText weight="medium" className="text-sm text-muted mb-6 text-center max-w-xs">
          {t("notFound.body")}
        </AppText>

        <Link href="/" asChild>
          <Button title={t("notFound.cta")} variant="primary" />
        </Link>
      </ScrollView>
    </ScreenWrapper>
  );
}
