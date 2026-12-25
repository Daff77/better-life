import { useState } from "react";
import { Linking, Platform, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { AppText } from "@/components/ui";
import { AppButton } from "@/components/ui/AppButton";
import { Mascot, useTunasMode } from "@/components/ui/Mascot";
import { useTranslation } from "@/lib/i18n";

export default function CheckoutReturn() {
  const router = useRouter();
  const { t } = useTranslation();
  const tunasMode = useTunasMode();
  const { checkout, session_id } = useLocalSearchParams<{ checkout?: string; session_id?: string }>();
  const [openFailed, setOpenFailed] = useState(false);
  const paid = checkout === "success" && typeof session_id === "string" &&
    /^cs_live_[A-Za-z0-9_]{1,235}$/.test(session_id);
  const params = paid ? { checkout: "success", session_id } : { checkout: "cancelled" };
  if (Platform.OS !== "web") {
    return <Redirect href={{ pathname: "/(app)/upgrade", params }} />;
  }
  const nativeUrl = paid
    ? `betterlife://upgrade?checkout=success&session_id=${encodeURIComponent(session_id)}`
    : "betterlife://upgrade?checkout=cancelled";

  return (
    <ScreenWrapper maxWidth="narrow">
      <View style={{ gap: 16, padding: 24 }}>
        {tunasMode !== "off" && (
          <View style={{ alignItems: "center", paddingBottom: 4 }}>
            <Mascot
              pose={paid ? "heart" : "wave"}
              size={paid ? 80 : 76}
              bubbleText={
                paid
                  ? t("tunas.bubble.checkoutPending")
                  : t("tunas.bubble.checkoutClosed")
              }
              touchFeedback
            />
          </View>
        )}
        <AppText weight="bold" className="text-ink" style={{ fontSize: 24, textAlign: "center" }}>
          {t(paid ? "checkout.paidTitle" : "checkout.cancelledTitle")}
        </AppText>
        <AppText className="text-muted" style={{ textAlign: "center" }}>{t("checkout.subtitle")}</AppText>
        <AppButton title={t("checkout.openAppBtn")} onPress={() => {
          void Linking.openURL(nativeUrl).catch(() => setOpenFailed(true));
        }} />
        <AppButton title={t("checkout.continueWebBtn")} variant="outline" onPress={() =>
          router.replace({ pathname: "/(app)/upgrade", params })
        } />
        {openFailed && <AppText accessibilityRole="alert">{t("checkout.openFailed")}</AppText>}
      </View>
    </ScreenWrapper>
  );
}
