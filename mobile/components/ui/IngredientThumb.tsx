import React, { useState } from "react";
import { Image, Platform, View, type ImageSourcePropType } from "react-native";
import { LineIcon } from "./LineIcon";
import {
  formatIngredientPhotoLabel,
  type IngredientPhotoEntry,
  getIngredientFallbackVisual,
  getIngredientPhoto,
} from "@/lib/ingredientPhotos";
import type { IngredientCategory } from "@/data/ingredientsDatabase";
import { useTranslation } from "@/lib/i18n";

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const INGREDIENT_PHOTO_ASSETS: Record<IngredientPhotoEntry["asset"], ImageSourcePropType> = {
  chicken: require("../../assets/images/ingredients/chicken.jpg"),
  carrot: require("../../assets/images/ingredients/carrot.jpg"),
  spinach: require("../../assets/images/ingredients/spinach.jpg"),
  rice: require("../../assets/images/ingredients/rice.jpg"),
  tofu: require("../../assets/images/ingredients/tofu.jpg"),
  oats: require("../../assets/images/ingredients/oats.jpg"),
  apple: require("../../assets/images/ingredients/apple.jpg"),
  avocado: require("../../assets/images/ingredients/avocado.jpg"),
  banana: require("../../assets/images/ingredients/banana.jpg"),
  broccoli: require("../../assets/images/ingredients/broccoli.jpg"),
  egg: require("../../assets/images/ingredients/egg.jpg"),
  salmon: require("../../assets/images/ingredients/salmon.jpg"),
  tomato: require("../../assets/images/ingredients/tomato.jpg"),
};

export interface IngredientThumbProps {
  catalogId?: string | null;
  category?: IngredientCategory | null;
  name: string;
  size?: number;
  rounded?: "full" | "md";
}

/**
 * Displays a verified raw-ingredient photograph when registered in
 * `INGREDIENT_VERIFIED_PHOTOS`, otherwise renders a calm category-toned
 * icon fallback. Never reuses finished dish photos or unverified URLs.
 */
export const IngredientThumb: React.FC<IngredientThumbProps> = React.memo(
  ({ catalogId, category, name, size = 40, rounded = "full" }) => {
    const { language } = useTranslation();
    const photo = getIngredientPhoto(catalogId);
    const fallback = getIngredientFallbackVisual(category, language);
    const photoKey = photo?.asset ?? null;

    const [failedKey, setFailedKey] = useState<string | null>(null);
    const canShowPhoto = Boolean(photo && photoKey && failedKey !== photoKey);
    const radius = rounded === "full" ? size / 2 : 12;
    const iconSize = Math.max(14, Math.round(size * 0.46));

    if (canShowPhoto && photo) {
      return (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={formatIngredientPhotoLabel(name, photo, language)}
          style={{
            width: size,
            height: size,
            borderRadius: radius,
            overflow: "hidden",
            backgroundColor: fallback.bg,
            flexShrink: 0,
          }}
        >
          <Image
            source={INGREDIENT_PHOTO_ASSETS[photo.asset]}
            fadeDuration={ANDROID_ZERO_FADE}
            resizeMode="cover"
            onError={() => setFailedKey(photoKey)}
            style={{ width: size, height: size }}
          />
        </View>
      );
    }

    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${name}, ${fallback.label}`}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: fallback.bg,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <LineIcon
          name={fallback.icon}
          size={iconSize}
          color={fallback.fg}
          strokeWidth={1.7}
        />
      </View>
    );
  }
);

IngredientThumb.displayName = "IngredientThumb";
