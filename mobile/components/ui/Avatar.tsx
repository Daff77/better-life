import React, { useMemo, useRef } from "react";
import { View, Image, ImageSourcePropType, Platform } from "react-native";
import { AppText } from "./AppText";

export interface AvatarProps {
  name: string;
  imageSource?: ImageSourcePropType;
  size?: number | "sm" | "md" | "lg";
  showBadge?: boolean;
}

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;

export const Avatar: React.FC<AvatarProps> = React.memo(({
  name,
  imageSource,
  size = "md",
  showBadge = false,
}) => {
  const pixelSize = typeof size === "number" ? size : size === "sm" ? 44 : size === "lg" ? 80 : 60;
  const initial = name?.trim() ? name.trim().charAt(0).toUpperCase() : "U";

  const isPlainUriObject =
    Boolean(imageSource) &&
    typeof imageSource === "object" &&
    !Array.isArray(imageSource) &&
    "uri" in (imageSource as Record<string, unknown>) &&
    Object.keys(imageSource as Record<string, unknown>).length === 1;
  const uriKey = isPlainUriObject ? (imageSource as { uri?: string }).uri : undefined;
  const prevSourceRef = useRef<ImageSourcePropType | undefined>(imageSource);

  const stableImageSource = useMemo(() => {
    if (isPlainUriObject && uriKey !== undefined) {
      const prev = prevSourceRef.current;
      if (
        prev &&
        typeof prev === "object" &&
        !Array.isArray(prev) &&
        "uri" in prev &&
        prev.uri === uriKey &&
        Object.keys(prev).length === 1
      ) {
        return prev;
      }
      const next = { uri: uriKey };
      prevSourceRef.current = next;
      return next;
    }
    prevSourceRef.current = imageSource;
    return imageSource;
  }, [isPlainUriObject, uriKey, imageSource]);

  return (
    <View style={{ width: pixelSize, height: pixelSize }} className="relative items-center justify-center">
      {stableImageSource ? (
        <Image
          source={stableImageSource}
          style={{ width: pixelSize, height: pixelSize, borderRadius: pixelSize / 2 }}
          resizeMode="cover"
          fadeDuration={ANDROID_ZERO_FADE}
        />
      ) : (
        <View
          style={{ width: pixelSize, height: pixelSize, borderRadius: pixelSize / 2 }}
          className="bg-primary/20 border-2 border-primary items-center justify-center"
        >
          <AppText weight="black" className="text-primary text-xl">
            {initial}
          </AppText>
        </View>
      )}

      {showBadge && (
        <View className="absolute bottom-0 right-0 w-5 h-5 bg-primary rounded-full border-2 border-white items-center justify-center" />
      )}
    </View>
  );
});

Avatar.displayName = "Avatar";
