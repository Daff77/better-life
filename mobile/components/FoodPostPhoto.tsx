import React from "react";
import { Image, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { foodPostsApi } from "@/lib/api/foodPostsApi";
import { accountRevision } from "@/lib/accountScope";
import { LineIcon } from "./ui/LineIcon";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

export function FoodPostPhoto({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { data, isPending } = useQuery({
    queryKey: ["food-post-photo", accountRevision(), id],
    queryFn: ({ signal }) => foodPostsApi.photo(id, signal),
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
  });
  if (!data) return (
    <View className="w-full h-full items-center justify-center bg-card-2" accessible
      accessibilityLabel={t(isPending ? "community.photoLoading" : "community.photoUnavailable")}>
      <LineIcon name="camera" size={20} color={colors.muted} />
    </View>
  );
  return <Image source={{ uri: data.photo }} resizeMode="cover" fadeDuration={0}
    style={{ width: "100%", height: "100%" }} accessibilityLabel={title} />;
}
