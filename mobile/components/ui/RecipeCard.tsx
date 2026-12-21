import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  TouchableOpacityProps,
  ImageSourcePropType,
  Image,
  Platform,
  ViewStyle,
} from "react-native";
import { AppText } from "./AppText";
import { PressableScale } from "./PressableScale";
import { LineIcon } from "./LineIcon";
import { SURFACE_SHADOW, StatusPill, RingButton } from "./Surface";
import { AppIconName, getMealLogImage } from "@/constants/Assets";
import { difficultyLabel, mealLabel } from "@/constants/MealLabels";
import { useTranslation } from "@/lib/i18n";

export interface RecipeCardProps extends Omit<TouchableOpacityProps, "children"> {
  title: string;
  category: "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Drink";
  calories: number;
  prepTimeMinutes: number;
  difficulty?: "Easy" | "Medium" | "Hard";
  description?: string;
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
  svgName?: AppIconName;
  imageUrl?: string;
  imageSource?: ImageSourcePropType;
  isPremium?: boolean;
  isLocked?: boolean;
  isCustom?: boolean;
  onDelete?: () => void;
  onPress?: () => void;
  className?: string;
}

const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;

/**
 * Recipe tile. Uses the shared surface elevation and a clean status pill for Premium recipes.
 */
export const RecipeCard: React.FC<RecipeCardProps> = React.memo(({
  title,
  category,
  calories,
  prepTimeMinutes,
  difficulty = "Easy",
  description,
  proteinGrams,
  carbsGrams,
  fatGrams,
  svgName,
  imageUrl,
  imageSource,
  isPremium,
  isLocked,
  isCustom,
  onDelete,
  onPress,
  className,
}) => {
  const { language, t } = useTranslation();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl, imageSource, category, svgName]);

  const effectiveImageSource = useMemo(
    () =>
      imageSource ||
      (imageUrl && !imgFailed ? { uri: imageUrl } : getMealLogImage(category || svgName)),
    [imageSource, imageUrl, imgFailed, category, svgName]
  );

  const hasMacros =
    proteinGrams !== undefined && carbsGrams !== undefined && fatGrams !== undefined;

  return (
    <PressableScale
      onPress={onPress}
      pressedScale={0.985}
      className={`grow shrink-0 bg-card rounded-[20px] border border-line overflow-hidden ${className || ""}`}
      style={{ boxShadow: SURFACE_SHADOW } as ViewStyle}
      accessibilityRole="button"
      accessibilityLabel={t("ui.recipeCardA11y", {
        title,
        verified: isCustom === false ? t("ui.verifiedTag") : "",
        calories,
        minutes: prepTimeMinutes,
        locked: isLocked ? t("ui.premiumLockedTag") : "",
      })}
    >
      <View className="h-[154px] w-full bg-card-2 items-center justify-center flex-shrink-0">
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

        {isCustom === false && (
          <View className="absolute top-3 right-3 w-6 h-6 rounded-full bg-primary border border-white items-center justify-center">
            <LineIcon name="check" size={15} color="#ffffff" strokeWidth={2.5} />
          </View>
        )}
        {(isCustom || isPremium) && (
          <View className="absolute top-3 left-3 flex-row items-center gap-1.5">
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

        {isCustom && onDelete && (
          <View className="absolute top-2.5 right-2.5">
            <RingButton
              icon="trash"
              size="sm"
              variant="solid"
              accessibilityLabel={t("ui.deleteTitleA11y", { title })}
              onPress={onDelete}
            />
          </View>
        )}
      </View>

      <View className="grow shrink-0 justify-between px-4 pt-3 pb-3.5">
        <View>
          <AppText weight="semibold" numberOfLines={1} className="text-[12px] text-muted">
            {mealLabel(category, language)} · {prepTimeMinutes} {t("ui.minUnit")} ·{" "}
            {difficultyLabel(difficulty, language)}
          </AppText>
          <AppText
            weight="semibold"
            numberOfLines={2}
            className="text-[16px] text-ink leading-5 mt-1"
          >
            {title}
          </AppText>
          {Boolean(description) && (
            <AppText
              weight="regular"
              numberOfLines={1}
              className="text-[12.5px] text-muted mt-0.5"
            >
              {description}
            </AppText>
          )}
        </View>
        <View className="flex-row items-center justify-between mt-2.5 pt-2 border-t border-line">
          <View className="flex-row items-center gap-2 flex-1 min-w-0 mr-2">
            <AppText
              weight="bold"
              className="text-[14px] text-primary-text"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {calories} kcal
            </AppText>
            <AppText
              weight="medium"
              numberOfLines={1}
              className="text-[12px] text-muted"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {hasMacros
                ? t("ui.macroSummary", {
                    p: proteinGrams,
                    c: carbsGrams,
                    f: fatGrams,
                  })
                : t("ui.perServing")}
            </AppText>
          </View>
          <View className="w-7 h-7 rounded-full border border-line-2 items-center justify-center flex-shrink-0">
            <LineIcon name={isLocked ? "lock" : "arrowUpRight"} size={14} color="#2e3a33" />
          </View>
        </View>
      </View>
    </PressableScale>
  );
});

RecipeCard.displayName = "RecipeCard";
