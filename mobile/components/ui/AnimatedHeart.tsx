import React from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

export interface AnimatedHeartProps {
  filled: boolean;
  size?: number;
  activeColor?: string;
  inactiveColor?: string;
  children?: React.ReactNode;
}

/**
 * Lightweight heart toggle icon with zero per-card Reanimated worklet allocation.
 */
export const AnimatedHeart: React.FC<AnimatedHeartProps> = React.memo(
  ({
    filled,
    size = 18,
    activeColor = "#e11d48",
    inactiveColor = "#64748b",
    children,
  }) => {
    return (
      <View style={{ alignItems: "center", justifyContent: "center" }}>
        {children ?? (
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
              d="M12 20.6C12 20.6 3.5 14.9 3.5 8.9C3.5 6.08 5.65 4 8.35 4C10 4 11.4 4.82 12 6.02C12.6 4.82 14 4 15.65 4C18.35 4 20.5 6.08 20.5 8.9C20.5 14.9 12 20.6 12 20.6Z"
              fill={filled ? activeColor : "none"}
              stroke={filled ? activeColor : inactiveColor}
              strokeWidth={1.85}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        )}
      </View>
    );
  }
);

AnimatedHeart.displayName = "AnimatedHeart";
