import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  ImageSourcePropType,
  Image,
  Platform,
  ViewStyle,
} from "react-native";
import { AppText } from "./AppText";
import { PressableScale } from "./PressableScale";
import { AnimatedHeart } from "./AnimatedHeart";
import { LineIcon } from "./LineIcon";
import { Mascot } from "./Mascot";
import { FoodPostPhoto } from "@/components/FoodPostPhoto";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { StatusPill } from "./Surface";
import { useTheme } from "@/components/ThemeProvider";
import { difficultyLabel, mealLabel } from "@/constants/MealLabels";
import { formatRatingAverage } from "@/lib/recipeSort";
import { formatCurrencyIdr, useTranslation } from "@/lib/i18n";

export interface RecipeCardProps {
  title: string;
  category: "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Drink";
  calories: number;
  prepTimeMinutes: number;
  difficulty?: "Easy" | "Medium" | "Hard";
  estimatedCostIdr?: number;
  ratingAverage?: number | null;
  ratingCount?: number;
  authorName?: string | null;
  authorPhotoUrl?: string | null;
  verified?: boolean;
  communityPostId?: string;
  imageUrl?: string;
  imageSource?: ImageSourcePropType;
  isPremium?: boolean;
  isLocked?: boolean;
  isCustom?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onDelete?: () => void;
  onPress?: () => void;
  className?: string;
}

const tnum = { fontVariant: ["tabular-nums" as const] };
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;

export const RecipeCard: React.FC<RecipeCardProps> = React.memo(({
  title,
  category,
  calories,
  prepTimeMinutes,
  difficulty = "Easy",
  estimatedCostIdr,
  ratingAverage,
  ratingCount = 0,
  authorName,
  authorPhotoUrl,
  verified = false,
  communityPostId,
  imageUrl,
  imageSource,
  isPremium,
  isLocked,
  isCustom,
  isFavorite = false,
  onToggleFavorite,
  onDelete,
  onPress,
  className,
}) => {
  const { language, localeTag, t } = useTranslation();
  const { colors, isDark } = useTheme();
  const overlayBg = isDark ? "rgba(29, 36, 33, 0.92)" : "rgba(251, 253, 252, 0.94)";
  const overlayFavoriteBg = isFavorite
    ? isDark
      ? "rgba(54, 29, 26, 0.95)"
      : "rgba(253, 233, 231, 0.96)"
    : overlayBg;
  const [imgFailed, setImgFailed] = useState(false);
  const [authorImgFailed, setAuthorImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl, imageSource, communityPostId]);

  useEffect(() => {
    setAuthorImgFailed(false);
  }, [authorPhotoUrl]);

  const effectiveImageSource = useMemo(
    () => (imgFailed ? null : imageSource ?? (imageUrl ? { uri: imageUrl } : null)),
    [imageSource, imageUrl, imgFailed]
  );

  const hasRating = ratingAverage !== null && ratingAverage !== undefined && ratingCount > 0;
  const formattedAvg = hasRating ? formatRatingAverage(ratingAverage, localeTag) : null;
  const hasPrice = estimatedCostIdr !== undefined && estimatedCostIdr > 0;
  const hasAuthor = Boolean(authorName && authorName.trim().length > 0);
  const authorInitial = hasAuthor ? authorName!.trim().charAt(0).toUpperCase() : "";

  const metaLine =
    prepTimeMinutes > 0
      ? `${prepTimeMinutes} ${t("ui.minUnit")} · ${difficultyLabel(difficulty, language)}`
      : communityPostId ? t("recipes.communityBadge") : mealLabel(category, language);

  return (
    <View
      className={`grow shrink-0 bg-card rounded-[20px] border border-line overflow-hidden ${className || ""}`}
      style={{ boxShadow: colors.surfaceShadow } as ViewStyle}
    >
      <View className="relative">
        <PressableScale
          onPress={onPress}
          pressedScale={0.985}
          accessibilityRole="button"
          accessibilityLabel={t("ui.recipeCardA11y", {
            title,
            verified: verified ? t("ui.verifiedTag") : "",
            calories,
            minutes: prepTimeMinutes,
            locked: isLocked ? t("ui.premiumLockedTag") : "",
          })}
        >
          <View className="h-[188px] w-full bg-card-2 items-center justify-center flex-shrink-0 overflow-hidden">
            {communityPostId && !effectiveImageSource ? (
              <FoodPostPhoto id={communityPostId} title={title} />
            ) : effectiveImageSource ? (
              <Image
                source={effectiveImageSource}
                style={FULL_IMAGE_STYLE}
                resizeMode="cover"
                fadeDuration={ANDROID_ZERO_FADE}
                onError={() => setImgFailed(true)}
              />
            ) : (
              <Mascot pose="bowl" size={72} />
            )}
          </View>
        </PressableScale>

        {(isCustom || isPremium) && (
          <View className="absolute top-3 left-3 flex-row items-center gap-1.5" pointerEvents="none">
            {isCustom ? (
              <StatusPill label={t("recipes.myRecipeBadge")} tone="accent" />
            ) : isPremium ? (
              <StatusPill
                label={isLocked ? "Premium" : t("recipes.premiumUnlocked")}
                tone={isLocked ? "warn" : "good"}
              />
            ) : null}
          </View>
        )}

        {(isCustom && onDelete) || onToggleFavorite ? (
          <View className="absolute top-2.5 right-2.5 z-10 flex-row items-center gap-1.5">
            {isCustom && onDelete ? (
              <PressableScale
                onPress={onDelete}
                className="w-11 h-11 rounded-full items-center justify-center border border-line"
                style={{ backgroundColor: overlayBg }}
                accessibilityRole="button"
                accessibilityLabel={t("ui.deleteTitleA11y", { title })}
              >
                <LineIcon name="trash" size={16} color={colors.bad} />
              </PressableScale>
            ) : null}
            {onToggleFavorite ? (
              <PressableScale
                onPress={onToggleFavorite}
                className="w-11 h-11 rounded-full items-center justify-center border border-line"
                style={{
                  backgroundColor: overlayFavoriteBg,
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isFavorite }}
                accessibilityLabel={
                  isFavorite
                    ? t("ui.removeFavoriteA11y", { title })
                    : t("ui.addFavoriteA11y", { title })
                }
              >
                <AnimatedHeart
                  filled={isFavorite}
                  size={17}
                  activeColor={colors.bad}
                  inactiveColor={colors.ink}
                />
              </PressableScale>
            ) : null}
          </View>
        ) : null}
      </View>

      <PressableScale
        onPress={onPress}
        pressedScale={0.985}
        className="grow shrink-0 justify-between px-4 pt-3 pb-3.5 gap-2"
        accessibilityRole="button"
        accessibilityLabel={t("ui.recipeCardA11y", {
          title,
          verified: verified ? t("ui.verifiedTag") : "",
          calories,
          minutes: prepTimeMinutes,
          locked: isLocked ? t("ui.premiumLockedTag") : "",
        })}
      >
        <View className="gap-1.5">
          <View className="gap-1">
            <AppText
              weight="semibold"
              numberOfLines={2}
              className="text-[16.5px] text-ink leading-[22px]"
            >
              {title}
            </AppText>
            {verified && <VerifiedBadge />}
          </View>

          <View className="flex-row items-center gap-3 flex-wrap">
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
                size={13}
                color={hasRating ? colors.warn : colors.iconMuted}
              />
              <AppText
                weight={hasRating ? "semibold" : "medium"}
                className={`text-[12.5px] ${hasRating ? "text-ink-2" : "text-muted"}`}
                style={tnum}
              >
                {hasRating
                  ? `${formattedAvg} (${ratingCount})`
                  : t("recipes.unrated")}
              </AppText>
            </View>

            <AppText weight="medium" numberOfLines={1} className="text-[12.5px] text-muted" style={tnum}>
              {metaLine}
            </AppText>
          </View>
        </View>

        <View className="flex-row items-end justify-between gap-2 pt-0.5">
          <View className="flex-1 min-w-0 gap-1.5">
            <View className="flex-row items-center flex-wrap gap-x-1.5">
              <AppText weight="bold" className="text-[14.5px] text-primary-text" style={tnum}>
                {calories} kcal
              </AppText>
              {hasPrice && (
                <AppText weight="medium" numberOfLines={1} className="text-[12.5px] text-muted" style={tnum}>
                  · {t("recipes.costPerPortion", { cost: formatCurrencyIdr(estimatedCostIdr!, language) })}
                </AppText>
              )}
            </View>

            {hasAuthor && (
              <View className="flex-row items-center gap-1.5">
                {authorPhotoUrl && !authorImgFailed ? (
                  <Image
                    source={{ uri: authorPhotoUrl }}
                    style={{ width: 20, height: 20, borderRadius: 10 }}
                    resizeMode="cover"
                    fadeDuration={ANDROID_ZERO_FADE}
                    onError={() => setAuthorImgFailed(true)}
                  />
                ) : (
                  <View className="w-5 h-5 rounded-full bg-primary-light items-center justify-center">
                    <AppText weight="bold" className="text-[10px] text-primary-text">
                      {authorInitial}
                    </AppText>
                  </View>
                )}
                <AppText weight="medium" numberOfLines={1} className="text-[12px] text-muted flex-1 min-w-0">
                  {t("recipes.byAuthor", { author: authorName!.trim() })}
                </AppText>
              </View>
            )}
          </View>

          <View className="w-8 h-8 rounded-full border border-line-2 items-center justify-center flex-shrink-0">
            <LineIcon name={isLocked ? "lock" : "arrowUpRight"} size={14} color={colors.ink} />
          </View>
        </View>
      </PressableScale>
    </View>
  );
});

RecipeCard.displayName = "RecipeCard";
