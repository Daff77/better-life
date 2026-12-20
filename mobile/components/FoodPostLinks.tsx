import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { JournalCategory } from "@/lib/schemas";
import { AppText } from "./ui/AppText";
import { LineIcon } from "./ui/LineIcon";
import { PressableScale } from "./ui/PressableScale";

type Props = {
  recipes?: boolean;
  mealTime?: JournalCategory;
  onNavigate?: () => void;
};

export function FoodPostLinks({ recipes, mealTime, onNavigate }: Props) {
  const router = useRouter();
  const open = (view: "all" | "recipes" | "chef") => {
    onNavigate?.();
    router.push({ pathname: "/(app)/food-posts", params: { view, ...(mealTime && { mealTime }) } });
  };
  return (
    <View className="flex-row gap-2">
      <PressableScale accessibilityRole="button" accessibilityLabel={recipes ? "Resep komunitas" : "Postingan"}
        onPress={() => open(recipes ? "recipes" : "all")}
        className="flex-1 min-h-[48px] py-2 px-2 gap-1.5 rounded-2xl bg-primary-light flex-row items-center justify-center">
        <LineIcon name={recipes ? "book" : "utensils"} size={17} color="#0a6544" />
        <AppText weight="bold" className="text-primary-dark text-[14px] flex-shrink text-center">
          {recipes ? "Resep komunitas" : "Postingan"}
        </AppText>
      </PressableScale>
      <PressableScale accessibilityRole="button" accessibilityLabel="Terverifikasi"
        onPress={() => open("chef")}
        className="flex-1 min-h-[48px] py-2 px-2 gap-1.5 rounded-2xl bg-card border border-line flex-row items-center justify-center">
        <LineIcon name="checkCircle" size={17} color="#0a6544" />
        <AppText weight="bold" className="text-primary-dark text-[14px] flex-shrink text-center">
          Terverifikasi
        </AppText>
      </PressableScale>
    </View>
  );
}
