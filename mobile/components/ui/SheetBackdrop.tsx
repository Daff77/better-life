import React, { createContext, useContext, useRef } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { BlurTargetView, BlurView } from "expo-blur";

type BlurTarget = React.ComponentRef<typeof View>;
const Background = createContext<React.RefObject<BlurTarget | null> | undefined>(undefined);

export function SheetBackground({ children }: React.PropsWithChildren) {
  const target = useRef<BlurTarget>(null);
  if (Platform.OS !== "android") return <>{children}</>;
  return (
    <Background.Provider value={target}>
      <BlurTargetView ref={target} style={{ flex: 1 }}>{children}</BlurTargetView>
    </Background.Provider>
  );
}

const webBlur = {
  backdropFilter: "blur(3px)",
  WebkitBackdropFilter: "blur(3px)",
} as ViewStyle;

export function SheetBackdrop() {
  const target = useContext(Background);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Platform.OS === "web" ? (
        <View style={[StyleSheet.absoluteFill, webBlur]} />
      ) : (
        <BlurView
          style={StyleSheet.absoluteFill}
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint="light"
          intensity={14}
        />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(20, 20, 24, 0.16)" }]} />
    </View>
  );
}
