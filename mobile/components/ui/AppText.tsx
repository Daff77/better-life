import React from "react";
import { Text, TextProps, TextStyle } from "react-native";
import { Fonts } from "@/constants/Theme";

type FontWeightKey = "regular" | "medium" | "semibold" | "bold" | "extrabold" | "black";

export interface AppTextProps extends TextProps {
  weight?: FontWeightKey;
  className?: string;
}

const TEXT_COLOR_CLASS_RE =
  /(?:^|\s)text-(?:\[(?:#|rgb|hsl|var)[^\]]+\]|(?:inherit|current|transparent|white|black|ink|muted|primary|on|secondary|accent|neutral|good|bad|warn|info|block|slate|gray|zinc|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:[-/]|$|\s))/;

export const AppText: React.FC<AppTextProps> = ({
  weight = "regular",
  style,
  className,
  children,
  ...props
}) => {
  const fontStyle: TextStyle = {
    fontFamily: Fonts[weight],
  };
  const resolvedClassName =
    className && TEXT_COLOR_CLASS_RE.test(className)
      ? className
      : className
      ? `text-ink ${className}`
      : "text-ink";

  return (
    <Text
      maxFontSizeMultiplier={props.maxFontSizeMultiplier ?? 1.35}
      style={[fontStyle, style]}
      className={resolvedClassName}
      {...props}
    >
      {children}
    </Text>
  );
};
