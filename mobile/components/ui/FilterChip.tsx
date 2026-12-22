import React from "react";
import { View } from "react-native";
import { AppText } from "./AppText";
import { MealCheck, MealPressable } from "./MealFeedback";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

export interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: React.ReactNode;
}

/** A check distinguishes selected filters even without color. */
export const FilterChip: React.FC<FilterChipProps> = ({ label, selected, onPress, icon }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
  <MealPressable
    onPress={onPress}
    pressedScale={0.96}
    className={`min-h-[44px] h-11 border rounded-full flex-row items-center justify-center ${
      selected ? "bg-selected border-selected-line px-2" : "bg-card border-line px-4"
    }`}
    accessibilityRole="button"
    accessibilityState={{ selected }}
    accessibilityLabel={t("ui.filterA11y", { label })}
  >
    {selected || icon ? (
      <View className="mr-1">
        {selected ? <MealCheck size={12} strokeWidth={2.5} color={colors.primaryText} /> : icon}
      </View>
    ) : null}
    <AppText
      weight="semibold"
      className={`text-[13.5px] ${selected ? "text-primary-text" : "text-ink-2"}`}
    >
      {label}
    </AppText>
  </MealPressable>
  );
};
