import React from "react";
import { View } from "react-native";
import { AppText } from "./AppText";
import { PressableScale } from "./PressableScale";
import { LineIcon } from "./LineIcon";

export interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: React.ReactNode;
}

/** A check distinguishes selected filters even without color. */
export const FilterChip: React.FC<FilterChipProps> = ({ label, selected, onPress, icon }) => (
  <PressableScale
    onPress={onPress}
    pressedScale={0.96}
    className={`min-h-[44px] h-11 border rounded-full flex-row items-center justify-center ${
      selected ? "bg-selected border-selected-line px-2" : "bg-card border-line px-4"
    }`}
    accessibilityRole="button"
    accessibilityState={{ selected }}
    accessibilityLabel={`Filter ${label}`}
  >
    {selected || icon ? (
      <View className="mr-1">
        {selected ? <LineIcon name="check" size={12} strokeWidth={2.5} color="#0a6544" /> : icon}
      </View>
    ) : null}
    <AppText
      weight="semibold"
      className={`text-[13.5px] ${selected ? "text-primary-dark" : "text-ink-2"}`}
    >
      {label}
    </AppText>
  </PressableScale>
);
