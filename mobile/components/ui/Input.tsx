import React, { useState, useRef, useImperativeHandle } from "react";
import {
  View,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  Pressable,
  Platform,
  StyleProp,
  ViewStyle,
} from "react-native";
import { AppText } from "./AppText";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  leftAccessory?: React.ReactNode;
  rightAccessory?: React.ReactNode;
  isPassword?: boolean;
  containerClassName?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

export const Input = React.forwardRef<TextInput, InputProps>(
  (
    {
      label,
      error,
      helperText,
      leftAccessory,
      rightAccessory,
      isPassword = false,
      secureTextEntry = false,
      value,
      onChangeText,
      placeholder,
      editable = true,
      className,
      style,
      onFocus,
      onBlur,
      containerClassName,
      containerStyle,
      ...props
    },
    ref
  ) => {
    const { t } = useTranslation();
    const { colors } = useTheme();
    const isSecure = isPassword || secureTextEntry;
    const [isFocused, setIsFocused] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const innerInputRef = useRef<any>(null);

    useImperativeHandle(ref, () => innerInputRef.current);

    const hasError = !!error;

    // React Native dynamic style values instead of dynamic NativeWind class interpolation
    const borderColor = hasError
      ? colors.bad
      : isFocused
      ? colors.primary
      : colors.line2;

    const labelColor = hasError
      ? colors.bad
      : isFocused
      ? colors.primaryText
      : colors.muted;

    const handleContainerPress = () => {
      if (editable) {
        innerInputRef.current?.focus();
      }
    };

    return (
      <View
        className={["w-full mb-3", containerClassName].filter(Boolean).join(" ")}
        style={containerStyle}
      >
        <Pressable
          onPress={handleContainerPress}
          disabled={!editable}
          accessible={false}
          {...(Platform.OS === "web" ? ({ tabIndex: -1 } as any) : {})}
          className="w-full min-h-[68px] bg-card rounded-xl border px-3.5 py-2.5 justify-center overflow-hidden"
          style={[
            { borderColor },
            !editable ? { opacity: 0.5, backgroundColor: colors.canvas } : null,
          ]}
        >
          {Boolean(label) && (
            <AppText
              weight="extrabold"
              className="text-xs uppercase tracking-wider mb-0.5"
              style={{ color: labelColor }}
            >
              {label}
            </AppText>
          )}

          <View className="flex-row items-center flex-1 min-w-0 w-full overflow-hidden">
            {Boolean(leftAccessory) && <View className="mr-2 flex-shrink-0">{leftAccessory}</View>}

            <TextInput
              ref={innerInputRef}
              className="flex-1 min-h-[44px] text-neutral-dark text-[17px] p-0 min-w-0 w-full"
              style={[
                {
                  fontFamily: "Urbanist-SemiBold",
                  includeFontPadding: false,
                  minHeight: 44,
                  width: "100%",
                  minWidth: 0,
                  ...(Platform.OS === "web"
                    ? ({
                        outlineStyle: "none",
                        outlineWidth: 0,
                        outlineColor: "transparent",
                        boxShadow: "none",
                      } as any)
                    : {}),
                },
                style,
              ]}
              placeholder={placeholder}
              placeholderTextColor={colors.placeholder}
              keyboardAppearance={colors.keyboardAppearance}
              value={value}
              onChangeText={onChangeText}
              editable={editable}
              secureTextEntry={isSecure && !showPassword}
              onFocus={(e) => {
                setIsFocused(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setIsFocused(false);
                onBlur?.(e);
              }}
              accessibilityLabel={props.accessibilityLabel || label || placeholder}
              accessibilityHint={hasError ? `${t("ui.errorPrefix")}: ${error}` : helperText}
              accessibilityState={{ disabled: !editable }}
              {...props}
            />

            {isSecure ? (
              <TouchableOpacity
                className="p-1 min-w-[44px] min-h-[44px] items-center justify-center flex-shrink-0"
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel={showPassword ? t("ui.hidePassword") : t("ui.showPassword")}
                accessibilityRole="button"
              >
                <AppText weight="bold" className="text-xs text-primary">
                  {showPassword ? t("ui.hideShort") : t("ui.showShort")}
                </AppText>
              </TouchableOpacity>
            ) : (
              Boolean(rightAccessory) && <View className="ml-2 flex-shrink-0">{rightAccessory}</View>
            )}
          </View>
        </Pressable>

        {hasError ? (
          <AppText weight="medium" className="text-xs text-bad mt-1 ml-1">
            {error}
          </AppText>
        ) : helperText ? (
          <AppText weight="medium" className="text-xs text-neutral-muted mt-1 ml-1">
            {helperText}
          </AppText>
        ) : null}
      </View>
    );
  }
);

Input.displayName = "Input";
