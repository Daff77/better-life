import React from "react";
import { View } from "react-native";
import { AppText } from "./AppText";
import { RingButton, StatusPill } from "./Surface";
import { LineIcon } from "./LineIcon";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

export interface HeaderProps {
  title?: string;
  step?: {
    current: number;
    total: number;
  };
  onBack?: () => void;
  rightElement?: React.ReactNode;
  rightComponent?: React.ReactNode;
  subtitle?: string;
  centered?: boolean;
  showLogo?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  step,
  onBack,
  rightElement,
  rightComponent,
  subtitle,
  centered = false,
  showLogo = false,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const resolvedRight = rightElement ?? rightComponent;
  const rightNode = step ? (
    <StatusPill
      label={t("common.stepCounter", { current: step.current, total: step.total })}
      tone="accent"
      dot={false}
    />
  ) : (
    resolvedRight || (centered ? <View className="w-11" /> : null)
  );

  return (
    <View className="w-full pt-3 pb-2.5">
      <View className="flex-row flex-wrap items-center justify-between min-h-[44px] gap-x-2.5 gap-y-2">
        <View className="flex-row items-center gap-2.5 flex-1 min-w-[160px]">
          {/* Left: Back Button */}
          {onBack ? (
            <RingButton
              icon="arrowLeft"
              variant="solid"
              size="md"
              onPress={onBack}
              accessibilityLabel={t("common.back")}
            />
          ) : showLogo ? (
            <View className="flex-row items-center gap-2.5">
              <View className="w-9 h-9 rounded-[11px] bg-primary items-center justify-center">
                <LineIcon name="leaf" size={18} color={colors.onPrimary} strokeWidth={2} />
              </View>
              <AppText weight="bold" className="text-[18px] text-ink" style={{ letterSpacing: -0.3 }}>
                {title || "Better Life"}
              </AppText>
            </View>
          ) : (
            <View className="w-11" />
          )}

          {/* Center: Title & Subtitle */}
          {!showLogo && (
            <View className={`flex-1 min-w-0 ${centered ? "items-center" : "items-start"}`}>
              {title ? (
                <AppText
                  weight="semibold"
                  numberOfLines={2}
                  className="text-[18px] sm:text-[19px] text-ink leading-[23px]"
                  style={{ letterSpacing: -0.3 }}
                >
                  {title}
                </AppText>
              ) : null}
              {subtitle ? (
                <AppText
                  weight="medium"
                  numberOfLines={2}
                  className="text-[12.5px] text-muted mt-0.5 leading-[17px]"
                >
                  {subtitle}
                </AppText>
              ) : null}
            </View>
          )}
        </View>

        {/* Right: Step Counter or Custom Action */}
        {rightNode ? (
          <View className="items-end justify-center flex-shrink-0 ml-auto">
            {rightNode}
          </View>
        ) : null}
      </View>
    </View>
  );
};
