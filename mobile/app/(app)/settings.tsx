import React from "react";
import { ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  FadeInView,
  Header,
  LineIcon,
  ListRow,
  RowIcon,
  Surface,
} from "@/components/ui";
import { useAuthStore } from "@/stores/useAuthStore";

export default function SettingsScreen() {
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/(tabs)/profile");
    }
  };

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header onBack={handleBack} title="Pengaturan" />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="gap-4">
          <FadeInView index={0}>
            <Surface dense>
              <ListRow
                first
                onPress={() => router.push("/(app)/food-preferences" as any)}
                accessibilityLabel="Pola makan dan alergi"
                leading={<RowIcon icon="utensils" tone="soft" />}
                title="Pola makan dan alergi"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                onPress={() => router.push("/(app)/reminders" as any)}
                accessibilityLabel="Pengingat"
                leading={<RowIcon icon="bell" tone="amber" />}
                title="Pengingat"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                onPress={() => router.push("/(app)/steps" as any)}
                accessibilityLabel="Langkah dan perangkat"
                leading={<RowIcon icon="steps" tone="green" />}
                title="Langkah dan perangkat"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                onPress={() => router.push("/(app)/account-data" as any)}
                accessibilityLabel="Akun dan data"
                leading={<RowIcon icon="shield" tone="accent" />}
                title="Akun dan data"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                last
                onPress={() => router.push("/(app)/help" as any)}
                accessibilityLabel="Bantuan"
                leading={<RowIcon icon="book" tone="plain" />}
                title="Bantuan"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />
            </Surface>
          </FadeInView>

          <FadeInView index={1}>
            <Surface dense>
              <ListRow
                first
                last
                onPress={async () => {
                  await logout();
                  router.replace("/(auth)/get-started");
                }}
                accessibilityLabel="Keluar akun"
                leading={<RowIcon icon="logout" tone="mint" />}
                title="Keluar akun"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}
