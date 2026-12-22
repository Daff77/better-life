import React from "react";
import { View } from "react-native";
import { AppText } from "./ui/AppText";
import { LineIcon } from "./ui/LineIcon";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

export function VerifiedBadge({ label }: { label?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const displayLabel = label ?? t("community.verified");
  return (
    <View
      accessible
      accessibilityLabel={displayLabel}
      className="self-start flex-row items-center gap-1 rounded-full bg-primary-light px-2 py-0.5"
    >
      <LineIcon name="checkCircle" size={12} color={colors.primaryDark} strokeWidth={2.2} />
      <AppText weight="bold" className="text-[11px] text-primary-dark">
        {displayLabel}
      </AppText>
    </View>
  );
}
