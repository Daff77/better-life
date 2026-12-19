import { Image, Platform, View, type ImageSourcePropType } from "react-native";

type Props = {
  source: ImageSourcePropType;
  aspectRatio?: number;
  maxWidth?: number;
};

export function Illustration({ source, aspectRatio = 3 / 2, maxWidth }: Props) {
  return (
    <View
      className="w-full self-center overflow-hidden rounded-[16px]"
      style={{ aspectRatio, maxWidth }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Image
        source={source}
        style={{ width: "100%", height: "100%" }}
        resizeMode="contain"
        fadeDuration={Platform.OS === "android" ? 0 : undefined}
        accessible={false}
      />
    </View>
  );
}
