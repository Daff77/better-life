import React from "react";
import {
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
  Platform,
} from "react-native";

export interface PressableScaleProps extends Omit<PressableProps, "style"> {
  children?: React.ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Scale target when pressed; defaults to 0.975 for cards/buttons, use 0.96 for small pills. */
  pressedScale?: number;
  /** Opacity target when pressed; defaults to 0.94. */
  pressedOpacity?: number;
  /** Optional subtle hover scale on Web; kept for API compatibility. */
  hoverScale?: number;
}

/**
 * Lightweight tactile press wrapper using native Pressable states directly
 * with zero per-item Reanimated worklet allocation for instant 60fps response.
 */
export const PressableScale: React.FC<PressableScaleProps> = ({
  children,
  className,
  style,
  pressedScale = 0.975,
  pressedOpacity = 0.92,
  disabled,
  ...props
}) => {
  return (
    <Pressable
      disabled={disabled}
      className={`${Platform.OS === "web" ? "cursor-pointer select-none" : ""} ${
        disabled ? "opacity-45" : ""
      } ${className || ""}`}
      style={({ pressed }) => [
        style,
        !disabled && pressed
          ? {
              opacity: pressedOpacity,
              transform: [{ scale: pressedScale }],
            }
          : null,
      ]}
      {...props}
    >
      {children}
    </Pressable>
  );
};
