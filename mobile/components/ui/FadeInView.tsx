import React from "react";
import { View, ViewProps } from "react-native";

export interface FadeInViewProps extends ViewProps {
  children: React.ReactNode;
  /** Kept for API compatibility; renders immediately with zero stagger delay. */
  index?: number;
  /** Kept for API compatibility; renders immediately with zero artificial delay. */
  delay?: number;
  /** Kept for API compatibility. */
  distance?: number;
  /** Kept for API compatibility. */
  translateY?: number;
  /** Kept for API compatibility. */
  translateX?: number;
  /** Kept for API compatibility. */
  duration?: number;
  className?: string;
}

/**
 * Instant-render layout container with zero Reanimated worklet or stagger delay
 * overhead so screen transitions and scrolling stay immediate on Android.
 */
export const FadeInView: React.FC<FadeInViewProps> = ({
  children,
  className,
  style,
  // Destructure motion props so they are not forwarded to native View
  index: _index,
  delay: _delay,
  distance: _distance,
  translateY: _translateY,
  translateX: _translateX,
  duration: _duration,
  ...props
}) => {
  return (
    <View className={className} style={style} {...props}>
      {children}
    </View>
  );
};
