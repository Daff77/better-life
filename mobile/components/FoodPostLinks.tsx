import React from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { JournalCategory } from "@/lib/schemas";
import { AppText } from "./ui/AppText";
import { LineIcon } from "./ui/LineIcon";
import { PressableScale } from "./ui/PressableScale";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

type Props = {
  recipes?: boolean;
  mealTime?: JournalCategory;
  onNavigate?: () => void;
};

export function FoodPostLinks({ recipes, mealTime, onNavigate }: Props) {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const open = (view: "meals" | "recipes" | "chef") => {
    onNavigate?.();
    router.push({ pathname: "/(app)/food-posts", params: { view, ...(mealTime && { mealTime }) } });
  };
  const primaryLabel = t(recipes ? "community.links.recipes" : "community.links.posts");
  const verifiedLabel = t("community.verified");
  return (
    <View className="flex-row gap-2">
      <PressableScale accessibilityRole="button" accessibilityLabel={primaryLabel}
        onPress={() => open(recipes ? "recipes" : "meals")}
        className="flex-1 min-h-[48px] py-2 px-2 gap-1.5 rounded-2xl bg-primary-light flex-row items-center justify-center">
        <LineIcon name={recipes ? "book" : "utensils"} size={17} color={colors.primaryDark} />
        <AppText weight="bold" className="text-primary-dark text-[14px] flex-shrink text-center">
          {primaryLabel}
        </AppText>
      </PressableScale>
      <PressableScale accessibilityRole="button" accessibilityLabel={verifiedLabel}
        onPress={() => open("chef")}
        className="flex-1 min-h-[48px] py-2 px-2 gap-1.5 rounded-2xl bg-card border border-line flex-row items-center justify-center">
        <LineIcon name="checkCircle" size={17} color={colors.primaryDark} />
        <AppText weight="bold" className="text-primary-dark text-[14px] flex-shrink text-center">
          {verifiedLabel}
        </AppText>
      </PressableScale>
    </View>
  );
}
