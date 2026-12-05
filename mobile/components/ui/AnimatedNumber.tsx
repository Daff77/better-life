import React from "react";
import { AppText, AppTextProps } from "./AppText";

export interface AnimatedNumberProps extends Omit<AppTextProps, "children"> {
  value: number;
  decimals?: number;
  duration?: number;
  formatter?: (val: number) => string;
  formatValue?: (val: number) => string;
  animateOnMount?: boolean;
}

/**
 * Displays formatted numeric values immediately without JS-thread
 * requestAnimationFrame setState loops so screens mount with zero lag.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = React.memo(
  ({
    value,
    decimals = 0,
    duration: _duration,
    formatter,
    formatValue,
    animateOnMount: _animateOnMount,
    className,
    ...props
  }) => {
    const safeValue = Number.isFinite(value) ? value : 0;
    const customFormatter = formatter || formatValue;
    const formatted = customFormatter
      ? customFormatter(safeValue)
      : decimals > 0
      ? safeValue.toFixed(decimals)
      : Math.round(safeValue).toLocaleString();

    return (
      <AppText className={className} {...props}>
        {formatted}
      </AppText>
    );
  }
);

AnimatedNumber.displayName = "AnimatedNumber";
