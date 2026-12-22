import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Image,
  ImageSourcePropType,
  ActivityIndicator,
  Platform,
} from "react-native";
import { AppText } from "./AppText";
import { PressableScale } from "./PressableScale";
import { AnimatedHeart } from "./AnimatedHeart";
import { LineIcon } from "./LineIcon";
import { FoodPostPhoto } from "@/components/FoodPostPhoto";
import { PlusIconSvg, getMealLogImage } from "@/constants/Assets";
import { useTheme } from "@/components/ThemeProvider";
import { mealLabel } from "@/constants/MealLabels";
import { formatRatingAverage } from "@/lib/recipeSort";
import { formatCurrencyIdr, useTranslation } from "@/lib/i18n";

export interface MealCardProps {
  title?: string;
  mealType: "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Drink" | string;
  calories: number;
  description: string;
  prepTimeMinutes?: number;
  estimatedCostIdr?: number;
  ratingAverage?: number | null;
  ratingCount?: number;
  communityPostId?: string;
  imageUrl?: string;
  imageSource?: ImageSourcePropType;
  svgElement?: React.ReactNode;
  onLogMeal?: () => void;
  onPress?: () => void;
  isLogging?: boolean;
  showLogButton?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  /** "stack": vertical card (carousels/desktop grids). "row": compact horizontal tile (~96x96 photo). */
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
  ratingAverage,
  ratingCount = 0,
  communityPostId,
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
  const { language, localeTag, t } = useTranslation();
  const { colors, isDark } = useTheme();
  const displayTitle = title || mealType;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl, imageSource, mealType, communityPostId]);

  const effectiveImageSource = useMemo(
    () =>
      imageSource ||
      (imageUrl && !imgFailed ? { uri: imageUrl } : getMealLogImage(mealType)),
    [imageSource, imageUrl, imgFailed, mealType]
  );

  const hasRating = ratingAverage !== null && ratingAverage !== undefined && ratingCount > 0;
  const formattedAvg = hasRating ? formatRatingAverage(ratingAverage, localeTag) : null;
  const hasPrice = estimatedCostIdr !== undefined && estimatedCostIdr > 0;

  const meta = [
    communityPostId ? t("recipes.communityBadge") : mealLabel(mealType, language),
    prepTimeMinutes && prepTimeMinutes > 0 ? `${prepTimeMinutes} ${t("ui.minUnit")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const artwork = svgElement ? (
    <View className="w-full h-full items-center justify-center">{svgElement}</View>
  ) : communityPostId && !imageUrl && !imageSource ? (
    <FoodPostPhoto id={communityPostId} title={displayTitle} />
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

  const ratingRow = (
    <View
      className="flex-row items-center gap-1"
      accessibilityLabel={
        hasRating
          ? t("recipes.ratingA11y", { avg: formattedAvg!, count: ratingCount })
          : t("recipes.unrated")
      }
    >
      <LineIcon
        name={hasRating ? "starFilled" : "star"}
        size={12}
        color={hasRating ? colors.warn : colors.iconMuted}
      />
      <AppText
        weight={hasRating ? "semibold" : "medium"}
        numberOfLines={1}
        className={`text-[11.5px] ${hasRating ? "text-ink-2" : "text-muted"}`}
        style={tnum}
      >
        {hasRating ? `${formattedAvg} (${ratingCount})` : t("recipes.unrated")}
      </AppText>
    </View>
  );

  const favoriteButton = onToggleFavorite ? (
    <PressableScale
      onPress={onToggleFavorite}
      className={`w-11 h-11 rounded-full items-center justify-center flex-shrink-0 border ${
        isFavorite ? "bg-bad-soft border-bad/40" : "bg-card-2 border-line"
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
        activeColor={colors.bad}
        inactiveColor={colors.muted}
      />
    </PressableScale>
  ) : null;

  const overlayBg = isDark ? "rgba(29, 36, 33, 0.92)" : "rgba(251, 253, 252, 0.94)";
  const overlayPillBg = isDark ? "rgba(29, 36, 33, 0.94)" : "rgba(251, 253, 252, 0.96)";
  const overlayFavoriteBg = isFavorite
    ? isDark
      ? "rgba(54, 29, 26, 0.95)"
      : "rgba(253, 233, 231, 0.96)"
    : overlayBg;

  const overlayFavoriteButton = onToggleFavorite ? (
    <PressableScale
      onPress={onToggleFavorite}
      className="w-11 h-11 rounded-full items-center justify-center flex-shrink-0 border border-line"
      style={{
        backgroundColor: overlayFavoriteBg,
      }}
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
        activeColor={colors.bad}
        inactiveColor={colors.ink}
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
        <ActivityIndicator size="small" color={colors.onPrimary} />
      ) : (
        <PlusIconSvg size={15} color={colors.onPrimary} strokeWidth={2.5} />
      )}
    </PressableScale>
  ) : null;

  if (layout === "row") {
    return (
      <View
        className={`w-full flex-row items-stretch bg-card rounded-[18px] border border-line p-2.5 ${className || ""}`}
        style={{ boxShadow: colors.surfaceShadow } as any}
      >
        <PressableScale
          onPress={onPress}
          pressedScale={0.985}
          className="flex-1 flex-row items-center min-w-0"
          accessibilityRole="button"
          accessibilityLabel={t("ui.mealCaloriesA11y", { title: displayTitle, calories })}
        >
          <View className="w-24 h-24 rounded-[14px] overflow-hidden bg-card-2 flex-shrink-0">
            {artwork}
          </View>
          <View className="flex-1 min-w-0 ml-3 self-stretch justify-between py-0.5">
            <AppText weight="semibold" numberOfLines={2} className="text-[14.5px] text-ink leading-[19px]">
              {displayTitle}
            </AppText>
            {ratingRow}
            <AppText weight="medium" numberOfLines={1} className="text-[11.5px] text-muted">
              {meta}
            </AppText>
            <View className="flex-row items-center flex-wrap gap-x-1.5">
              <AppText weight="bold" className="text-[13px] text-primary-text" style={tnum}>
                {calories} kcal
              </AppText>
              {hasPrice && (
                <AppText weight="medium" numberOfLines={1} className="text-[12px] text-muted" style={tnum}>
                  · {formatCurrencyIdr(estimatedCostIdr!, language)}
                </AppText>
              )}
            </View>
          </View>
        </PressableScale>
        {(favoriteButton || logButton) && (
          <View className="ml-2 items-center justify-between flex-shrink-0 gap-2">
            {favoriteButton ?? <View className="w-11 h-11" />}
            {logButton ?? <View className="w-11 h-11" />}
          </View>
        )}
      </View>
    );
  }

  return (
    <View
      className={`w-full flex-1 justify-between bg-card rounded-[18px] overflow-hidden border border-line ${className || ""}`}
      style={{ boxShadow: colors.surfaceShadow } as any}
    >
      <View className="relative">
        <PressableScale
          onPress={onPress}
          pressedScale={0.985}
          accessibilityRole="button"
          accessibilityLabel={t("ui.mealCaloriesA11y", { title: displayTitle, calories })}
        >
          <View className="h-[124px] w-full bg-card-2 relative">
            {artwork}
            <View
              className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full"
              style={{ backgroundColor: overlayPillBg }}
            >
              <AppText weight="bold" className="text-[11px] text-primary-text" style={tnum}>
                {calories} kcal
              </AppText>
            </View>
          </View>
        </PressableScale>
        {overlayFavoriteButton && (
          <View className="absolute top-2 right-2 z-10">
            {overlayFavoriteButton}
          </View>
        )}
      </View>
      <PressableScale
        onPress={onPress}
        pressedScale={0.985}
        className="flex-1 px-3 pt-2.5 gap-1"
        accessibilityRole="button"
        accessibilityLabel={t("ui.mealCaloriesA11y", { title: displayTitle, calories })}
      >
        <AppText
          weight="semibold"
          numberOfLines={2}
          className="text-[14.5px] text-ink leading-[19px]"
        >
          {displayTitle}
        </AppText>
        {ratingRow}
        <AppText weight="medium" numberOfLines={1} className="text-[11.5px] text-muted">
          {meta}
        </AppText>
      </PressableScale>
      <View className="px-3 pb-2.5 pt-2 flex-row items-center justify-between gap-2">
        <AppText weight="semibold" numberOfLines={1} className="text-[12.5px] text-muted flex-1 min-w-0" style={tnum}>
          {hasPrice ? formatCurrencyIdr(estimatedCostIdr!, language) : description ? description : `${calories} kcal`}
        </AppText>
        {logButton}
      </View>
    </View>
  );
});

MealCard.displayName = "MealCard";
