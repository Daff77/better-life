import React from "react";
import { View, Pressable, TextInput, Platform, ViewStyle } from "react-native";
import { PressableScale } from "./PressableScale";
import { LineIcon } from "./LineIcon";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

export interface SearchFieldProps {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  onSubmit?: () => void;
}

/**
 * Pill search input at 16px so iOS Safari does not zoom on focus.
 * Uses Vialo's surface elevation and turns its border emerald when focused.
 */
export const SearchField: React.FC<SearchFieldProps> = ({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [focused, setFocused] = React.useState(false);
  const inputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      accessible={false}
      {...(Platform.OS === "web" ? ({ tabIndex: -1 } as any) : {})}
      className={`flex-row items-center bg-card rounded-full px-4 min-h-[48px] border ${
        focused ? "border-primary" : "border-line"
      }`}
      style={{ boxShadow: colors.surfaceShadow } as ViewStyle}
    >
      <LineIcon name="search" size={18} color={focused ? colors.primaryText : colors.muted} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        keyboardAppearance={colors.keyboardAppearance}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        accessibilityLabel={accessibilityLabel}
        className="flex-1 min-h-[44px] ml-2.5 text-ink"
        style={{
          fontFamily: "Urbanist-Medium",
          fontSize: 16,
          minHeight: 44,
          includeFontPadding: false,
          ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
        }}
      />
      {Boolean(value) && (
        <PressableScale
          onPress={() => onChangeText("")}
          className="w-11 h-11 rounded-full items-center justify-center ml-0.5 -mr-1.5"
          accessibilityRole="button"
          accessibilityLabel={t("common.clearSearch")}
        >
          <View
            accessible={false}
            className="w-9 h-9 rounded-full bg-card-2 items-center justify-center"
          >
            <LineIcon name="close" size={13} color={colors.muted} />
          </View>
        </PressableScale>
      )}
    </Pressable>
  );
};
