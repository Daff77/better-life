import { Image, Platform } from "react-native";
import { MascotImages } from "@/constants/Assets";

type MascotProps = {
  pose: keyof typeof MascotImages;
  size: number;
  marginBottom?: number;
};

/** Decorative artwork. The surrounding text conveys the full message. */
export function Mascot({ pose, size, marginBottom = 0 }: MascotProps) {
  return (
    <Image
      source={MascotImages[pose]}
      resizeMode="contain"
      fadeDuration={Platform.OS === "android" ? 0 : undefined}
      style={{ width: size, height: size, flexShrink: 0, marginBottom }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      aria-hidden
    />
  );
}
