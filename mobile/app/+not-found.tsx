import React from "react";
import { ScrollView } from "react-native";
import { Link } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { AppText, Button } from "@/components/ui";
import { Mascot } from "@/components/ui/Mascot";

export default function NotFoundScreen() {
  return (
    <ScreenWrapper className="flex-1 bg-canvas" maxWidth="narrow">
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: 24 }}
      >
        <Mascot pose="bowl" size={112} marginBottom={16} />
        <AppText weight="semibold" accessibilityRole="header" className="text-2xl text-ink mb-2 text-center">
          Halaman tidak ditemukan
        </AppText>
        <AppText weight="medium" className="text-sm text-muted mb-6 text-center max-w-xs">
          Tautan yang Anda buka tidak tersedia atau telah dipindahkan.
        </AppText>

        <Link href="/" asChild>
          <Button title="Kembali ke Beranda" variant="primary" />
        </Link>
      </ScrollView>
    </ScreenWrapper>
  );
}
