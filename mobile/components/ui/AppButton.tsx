import React from "react";
import { ActivityIndicator, StyleProp, ViewStyle } from "react-native";
import { AppText } from "./AppText";
import { PressableScale, PressableScaleProps } from "./PressableScale";
import { useTheme } from "@/components/ThemeProvider";

interface AppButtonProps extends Omit<PressableScaleProps, "children"> {
  title: string;
  variant?: "primary" | "secondary" | "outline";
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const AppButton: React.FC<AppButtonProps> = ({
  title,
  variant = "primary",
  loading = false,
  disabled,
  className,
  style,
  ...props
}) => {
  const { colors } = useTheme();
  const getVariantStyles = () => {
    switch (variant) {
      case "primary":
        return "bg-primary";
      case "secondary":
        return "bg-secondary";
      case "outline":
        return "bg-transparent border border-primary";
    }
  };

  const getTextColor = () => {
    switch (variant) {
      case "primary":
        return "text-on-primary";
      case "secondary":
        return "text-primary-text";
      case "outline":
        return "text-primary-text";
    }
  };

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      pressedScale={0.97}
      className={`min-h-[52px] py-2 rounded-xl flex-row items-center justify-center px-4 ${getVariantStyles()} ${
        className || ""
      }`}
      style={style}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? colors.onPrimary : colors.primary} />
      ) : (
        <AppText weight="bold" className={`text-[17px] flex-shrink text-center ${getTextColor()}`}>
          {title}
        </AppText>
      )}
    </PressableScale>
  );
};
