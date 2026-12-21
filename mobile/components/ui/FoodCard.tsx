import React, { useEffect, useMemo, useState } from "react";
import { View, Image, ImageSourcePropType, Platform } from "react-native";
import { AppText } from "./AppText";
import { Badge } from "./Badge";
import { PressableScale } from "./PressableScale";
import { getMealIllustration } from "@/constants/Assets";

import { mealLabel } from "@/constants/MealLabels";
import { useTranslation } from "@/lib/i18n";

export interface FoodCardProps {
  title: string;
  calories: number;
  prepTimeMinutes?: number;
  category?: string;
  imageUrl?: string;
  imageSource?: ImageSourcePropType;
  onPress?: () => void;
}

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const THUMB_STYLE = { width: 56, height: 56, borderRadius: 12 } as const;

export const FoodCard: React.FC<FoodCardProps> = React.memo(({
  title,
  calories,
  prepTimeMinutes,
  category,
  imageUrl,
  imageSource,
  onPress,
}) => {
  const { t, language } = useTranslation();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl, imageSource, category, title]);

  const effectiveImage = useMemo(
    () =>
      imageSource ||
      (imageUrl && !imgFailed ? { uri: imageUrl } : getMealIllustration(category || title)),
    [imageSource, imageUrl, imgFailed, category, title]
  );

  return (
    <PressableScale
      onPress={onPress}
      pressedScale={0.985}
      className="bg-white rounded-2xl border border-neutral-border-light/80 p-4 mb-3.5 shadow-sm flex-row items-center justify-between"
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${t("common.kcal", { value: calories })}`}
    >
      <View className="flex-row items-center flex-1 mr-3">
        <Image
          source={effectiveImage}
          style={THUMB_STYLE}
          resizeMode="cover"
          fadeDuration={ANDROID_ZERO_FADE}
          className="mr-3 border border-line"
          onError={() => {
            if (imageUrl && !imageSource) {
              setImgFailed(true);
            }
          }}
        />
        <View className="flex-1">
          <AppText weight="extrabold" className="text-base text-neutral-dark">
            {title}
          </AppText>
          <View className="flex-row items-center gap-x-2 mt-1">
            <AppText
              weight="bold"
              className="text-xs text-primary"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {calories} kcal
            </AppText>
            {Boolean(prepTimeMinutes) && (
              <>
                <AppText weight="medium" className="text-xs text-neutral-muted">•</AppText>
                <AppText
                  weight="medium"
                  className="text-xs text-neutral-muted"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("common.minShort", { count: prepTimeMinutes! })}
                </AppText>
              </>
            )}
          </View>
        </View>
      </View>

      {category ? <Badge label={mealLabel(category, language)} variant="secondary" size="sm" /> : null}
    </PressableScale>
  );
});

FoodCard.displayName = "FoodCard";
