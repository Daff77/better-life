import React from "react";
import { View } from "react-native";
import { AppText } from "./ui/AppText";
import { LineIcon } from "./ui/LineIcon";

export function VerifiedBadge({ label = "Terverifikasi" }: { label?: string }) {
  return (
    <View
      accessible
      accessibilityLabel={label}
      className="self-start flex-row items-center gap-1 rounded-full bg-primary-light px-2 py-0.5"
    >
      <LineIcon name="checkCircle" size={12} color="#0a6544" strokeWidth={2.2} />
      <AppText weight="bold" className="text-[11px] text-primary-dark">
        {label}
      </AppText>
    </View>
  );
}
