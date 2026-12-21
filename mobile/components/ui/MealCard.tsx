import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Image,
  ImageSourcePropType,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from "react-native";
import { AppText } from "./AppText";
import { PressableScale } from "./PressableScale";
import { AnimatedHeart } from "./AnimatedHeart";
import { LineIcon } from "./LineIcon";
import { PlusIconSvg, getMealLogImage } from "@/constants/Assets";
import { SURFACE_SHADOW } from "./Surface";
import { mealLabel } from "@/constants/MealLabels";
import { formatCurrencyIdr, useTranslation } from "@/lib/i18n";

export interface MealCardProps {
  title?: string;
  mealType: "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Drink" | string;
  calories: number;
  description: string;
  prepTimeMinutes?: number;
  estimatedCostIdr?: number;
  imageUrl?: string;
  imageSource?: ImageSourcePropType;
  svgElement?: React.ReactNode;
  onLogMeal?: () => void;
  onPress?: () => void;
  isLogging?: boolean;
  showLogButton?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  /** "stack": compact vertical card (carousels/grids). "row": horizontal list tile (mobile lists). */
  layout?: "stack" | "row";
  className?: string;
}

const tnum = { fontVariant: ["tabular-nums" as const] };
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;

export const MealCard: React.FC<MealCardProps> = React.memo(({
  title,
  mealType,
  calories,
  description,
  prepTimeMinutes,
  estimatedCostIdr,
  imageUrl,
  imageSource,
  svgElement,
  onLogMeal,
  onPress,
  isLogging = false,
  showLogButton = false,
  isFavorite = false,
  onToggleFavorite,
  layout = "stack",
  className,
}) => {
  const { language, t } = useTranslation();
  const displayTitle = title || mealType;
  const { width } = useWindowDimensions();
  const stackRowMeta = layout === "row" && width < 420;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl, imageSource, mealType]);

  const effectiveImageSource = useMemo(
    () =>
      imageSource ||
      (imageUrl && !imgFailed ? { uri: imageUrl } : getMealLogImage(mealType)),
    [imageSource, imageUrl, imgFailed, mealType]
  );

  const meta = [
    mealLabel(mealType, language),
    prepTimeMinutes ? `${prepTimeMinutes} ${t("ui.minUnit")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const artwork = svgElement ? (
    <View className="w-full h-full items-center justify-center">{svgElement}</View>
  ) : (
    <Image
      source={effectiveImageSource}
      style={FULL_IMAGE_STYLE}
      resizeMode="cover"
      fadeDuration={ANDROID_ZERO_FADE}
      onError={() => {
        if (imageUrl && !imageSource) {
          setImgFailed(true);
        }
      }}
    />
  );

  const favoriteButton = onToggleFavorite ? (
    <PressableScale
      onPress={onToggleFavorite}
      className={`w-11 h-11 rounded-full items-center justify-center flex-shrink-0 border ${
        isFavorite ? "bg-[#fde9e7] border-[#f5c2be]" : "bg-card-2 border-line"
      }`}
      accessibilityRole="button"
      accessibilityState={{ selected: isFavorite }}
      accessibilityLabel={
        isFavorite
          ? t("ui.removeFavoriteA11y", { title: displayTitle })
          : t("ui.addFavoriteA11y", { title: displayTitle })
      }
    >
      <AnimatedHeart
        filled={isFavorite}
        size={16}
        activeColor="#b92d26"
        inactiveColor="#6c7670"
      />
    </PressableScale>
  ) : null;

  const logButton = showLogButton ? (
    <PressableScale
      onPress={onLogMeal}
      disabled={isLogging}
      className="w-11 h-11 rounded-full bg-primary items-center justify-center flex-shrink-0"
      accessibilityRole="button"
      accessibilityLabel={t("ui.logMealA11y", { title: displayTitle })}
    >
      {isLogging ? (
        <ActivityIndicator size="small" color="#ffffff" />
      ) : (
        <PlusIconSvg size={15} color="#ffffff" strokeWidth={2.5} />
      )}
    </PressableScale>
  ) : null;

  if (layout === "row") {
    if (stackRowMeta) {
      return (
        <View
          className={`w-full bg-card rounded-[18px] border border-line p-2.5 gap-2.5 ${className || ""}`}
          style={{ boxShadow: SURFACE_SHADOW } as any}
        >
          <PressableScale
            onPress={onPress}
            pressedScale={0.985}
            className="w-full flex-row items-center min-w-0"
            accessibilityRole="button"
            accessibilityLabel={t("ui.mealCaloriesA11y", { title: displayTitle, calories })}
          >
            <View className="w-16 h-16 rounded-[13px] overflow-hidden bg-card-2 flex-shrink-0 border border-line">
              {artwork}
            </View>
            <View className="flex-1 min-w-0 ml-3">
              <AppText weight="medium" numberOfLines={1} className="text-[11.5px] text-muted">
                {meta}
              </AppText>
              <AppText weight="semibold" numberOfLines={2} className="text-[14.5px] text-ink leading-[19px] mt-0.5">
                {displayTitle}
              </AppText>
            </View>
          </PressableScale>

          <View className="flex-row items-center justify-between gap-2 pt-2 border-t border-line">
            <View className="flex-1 min-w-0">
              <AppText weight="bold" className="text-[13px] text-primary-text" style={tnum}>
                {calories} kcal
              </AppText>
              {estimatedCostIdr !== undefined && (
                <AppText weight="medium" className="text-[12px] text-muted" style={tnum}>
                  {formatCurrencyIdr(estimatedCostIdr, language)}
                </AppText>
              )}
            </View>
            <View className="flex-row items-center gap-2 flex-shrink-0">
              {favoriteButton}
              {logButton}
            </View>
          </View>
        </View>
      );
    }

    return (
      <View
        className={`w-full flex-row items-center bg-card rounded-[18px] border border-line p-2.5 pr-3 ${className || ""}`}
        style={{ boxShadow: SURFACE_SHADOW } as any}
      >
        <PressableScale
          onPress={onPress}
          pressedScale={0.985}
          className="flex-1 flex-row items-center min-w-0 mr-2.5"
          accessibilityRole="button"
          accessibilityLabel={t("ui.mealCaloriesA11y", { title: displayTitle, calories })}
        >
          <View className="w-16 h-16 rounded-[13px] overflow-hidden bg-card-2 flex-shrink-0 border border-line">
            {artwork}
          </View>
          <View className="flex-1 min-w-0 ml-3">
            <AppText weight="medium" numberOfLines={1} className="text-[11.5px] text-muted">
              {meta}
            </AppText>
            <AppText weight="semibold" numberOfLines={2} className="text-[14.5px] text-ink leading-[19px] mt-0.5">
              {displayTitle}
            </AppText>
            <View className="flex-row items-center flex-wrap gap-x-2 gap-y-0.5 mt-1">
              <AppText weight="bold" className="text-[13px] text-primary-text" style={tnum}>
                {calories} kcal
              </AppText>
              {estimatedCostIdr !== undefined && (
                <AppText weight="medium" className="text-[12px] text-muted" style={tnum}>
                  · {formatCurrencyIdr(estimatedCostIdr, language)}
                </AppText>
              )}
            </View>
          </View>
        </PressableScale>
        <View className="flex-row items-center gap-2 flex-shrink-0">
          {favoriteButton}
          {logButton}
        </View>
      </View>
    );
  }

  return (
    <View
      className={`w-full flex-1 justify-between bg-card rounded-[18px] overflow-hidden border border-line ${className || ""}`}
      style={{ boxShadow: SURFACE_SHADOW } as any}
    >
      <PressableScale
        onPress={onPress}
        pressedScale={0.985}
        className="flex-1"
        accessibilityRole="button"
        accessibilityLabel={t("ui.mealCaloriesA11y", { title: displayTitle, calories })}
      >
        <View className="h-[104px] w-full bg-card-2 relative">
          {artwork}
          <View
            className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full"
            style={{ backgroundColor: "rgba(251, 253, 252, 0.96)" }}
          >
            <AppText weight="bold" className="text-[11px] text-primary-dark" style={tnum}>
              {calories} kcal
            </AppText>
          </View>
        </View>
        <View className="px-3 pt-2.5">
          <AppText weight="medium" numberOfLines={1} className="text-[11.5px] text-muted">
            {meta}
          </AppText>
          <AppText
            weight="semibold"
            numberOfLines={2}
            className="text-[14.5px] text-ink leading-[19px] mt-0.5"
          >
            {displayTitle}
          </AppText>
          {Boolean(description) && (
            <AppText
              weight="regular"
              numberOfLines={1}
              className="text-[11.5px] text-muted mt-0.5"
            >
              {description}
            </AppText>
          )}
        </View>
      </PressableScale>
      <View className="px-3 pb-2.5 pt-2 flex-row items-center justify-between gap-2">
        <AppText weight="semibold" numberOfLines={2} className="text-[12px] text-muted flex-1 min-w-0" style={tnum}>
          {estimatedCostIdr !== undefined ? formatCurrencyIdr(estimatedCostIdr, language) : `${calories} kcal`}
        </AppText>
        <View className="flex-row items-center gap-2 flex-shrink-0">
          {favoriteButton}
          {logButton}
        </View>
      </View>
    </View>
  );
});

MealCard.displayName = "MealCard";
