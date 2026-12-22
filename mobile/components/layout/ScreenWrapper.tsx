import React, { useContext } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, SafeAreaViewProps } from "react-native-safe-area-context";
import { useTheme } from "@/components/ThemeProvider";
import { TabSwipeSceneContext } from "@/lib/tabSwipeGuard";

interface ScreenWrapperProps extends SafeAreaViewProps {
  className?: string;
  maxWidth?: "narrow" | "default" | "wide" | "full";
  noPadding?: boolean;
  statusBarStyle?: "dark" | "light" | "auto";
}

export const ScreenWrapper: React.FC<ScreenWrapperProps> = ({
  className,
  maxWidth = "default",
  noPadding = false,
  statusBarStyle,
  children,
  style,
  edges = ["top", "left", "right"],
  ...props
}) => {
  const { colors } = useTheme();
  const tabSwipeStyle = useContext(TabSwipeSceneContext);

  const getMaxWidthClass = () => {
    switch (maxWidth) {
      case "narrow":
        return "max-w-[540px]";
      case "wide":
        return "max-w-[1280px]";
      case "full":
        return "max-w-full";
      case "default":
      default:
        return "max-w-[1120px]";
    }
  };

  const isDarkBg =
    className?.includes("bg-[#0") ||
    className?.includes("bg-[#1") ||
    className?.includes("bg-neutral-dark") ||
    className?.includes("bg-black");

  const innerContent = (
    <View
      className={`flex-1 w-full overflow-hidden ${getMaxWidthClass()} self-center ${
        noPadding ? "px-0" : "px-4 sm:px-6 lg:px-8"
      }`}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView
      className={`flex-1 overflow-hidden ${className || "bg-neutral-bg"}`}
      style={[{ flex: 1, width: "100%" }, style]}
      edges={edges}
      {...props}
    >
      <StatusBar style={statusBarStyle ?? (isDarkBg ? "light" : colors.statusBarStyle)} />
      {tabSwipeStyle ? (
        <Animated.View
          renderToHardwareTextureAndroid
          style={[{ flex: 1, width: "100%" }, tabSwipeStyle]}
        >
          {innerContent}
        </Animated.View>
      ) : (
        innerContent
      )}
    </SafeAreaView>
  );
};
