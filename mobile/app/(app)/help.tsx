import React from "react";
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
  RowIcon,
  Surface,
} from "@/components/ui";
import { API_BASE_URL } from "@/lib/api/config";
import { showAlert } from "@/lib/confirm";

export default function HelpScreen() {
  const router = useRouter();
  const appVersion = Constants.expoConfig?.version || "1.0.0";
  const publicDeletionUrl = API_BASE_URL.replace(/\/api\/?$/i, "") + "/hapus-akun";

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/settings" as any);
    }
  };

  const handleOpenMail = async () => {
    const mailto = "mailto:support@betterlife.id?subject=Bantuan%20Better%20Life";
    try {
      await Linking.openURL(mailto);
    } catch {
      showAlert("Kontak Bantuan", "Hubungi kami melalui email ke support@betterlife.id.");
    }
  };

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header onBack={handleBack} title="Bantuan" />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="gap-4">
          {/* Usage Guide */}
          <FadeInView index={0}>
            <Surface dense>
              <AppText weight="semibold" className="text-[15px] text-ink px-4 pt-3 pb-1">
                Panduan penggunaan
              </AppText>
              <ListRow
                first
                title="1. Beranda & Catatan Harian"
                caption="Pantau kalori, makro, air minum, dan langkah harian."
              />
              <ListRow
                title="2. Resep, Filter Diet & Timer Memasak"
                caption="Atur diet dan alergi, saring resep otomatis, lalu nyalakan timer."
              />
              <ListRow
                last
                title="3. Analitik, Komunitas & Cadangan"
                caption="Lihat tren nutrisi, bagikan postingan sehat, dan ekspor JSON kapan saja."
              />
            </Surface>
          </FadeInView>

          {/* Developer & Contact */}
          <FadeInView index={1}>
            <Surface dense>
              <AppText weight="semibold" className="text-[15px] text-ink px-4 pt-3 pb-1">
                Kontak & pengembang
              </AppText>
              <ListRow
                first
                title="Tim Pengembang (Kelompok 4)"
                caption="Daffa Pratama · Muhammad Nabil · Muhammad Rifky (S1 SI UNESA)"
              />
              <ListRow
                onPress={() => void handleOpenMail()}
                accessibilityLabel="Kirim email bantuan ke support@betterlife.id"
                leading={<RowIcon icon="mail" tone="accent" />}
                title="support@betterlife.id"
                caption="Senin sampai Jumat (08.00 - 17.00 WIB)"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />
              <ListRow
                last
                title="Versi aplikasi"
                caption={`Better Life v${appVersion}`}
              />
            </Surface>
          </FadeInView>

          {/* Privacy & Web Account Deletion */}
          <FadeInView index={2}>
            <Surface>
              <View className="flex-row items-center gap-2.5 mb-2">
                <RowIcon icon="shield" tone="soft" />
                <AppText weight="semibold" className="text-[15px] text-ink flex-1">
                  Kebijakan privasi & kontrol data
                </AppText>
              </View>
              <AppText weight="medium" className="text-xs text-muted leading-relaxed mb-3">
                Better Life menyimpan data profil kesehatan, jurnal makan, aktivitas, dan foto hanya untuk menyajikan fitur pelacakan pribadi serta komunitas yang Anda publikasikan. Catatan pembayaran anonim disimpan terpisah dari identitas akun untuk audit akuntansi.
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                <PillButton
                  label="Kelola & hapus akun"
                  variant="soft"
                  size="sm"
                  onPress={() => router.push("/(app)/account-data" as any)}
                />
                <PillButton
                  label="Formulir web hapus akun"
                  variant="plain"
                  size="sm"
                  onPress={() => void Linking.openURL(publicDeletionUrl).catch(() =>
                    showAlert("Buka tautan di peramban", publicDeletionUrl)
                  )}
                />
              </View>
              <AppText weight="medium" className="text-[11.5px] text-muted mt-3" selectable>
                {publicDeletionUrl}
              </AppText>
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}
