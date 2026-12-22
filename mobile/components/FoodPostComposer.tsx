import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Image, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FoodPostContent } from "@better-life/shared";
import { AppText, Header, Input, PillButton, Segmented, ToggleSwitch } from "@/components/ui";
import { AppButton } from "@/components/ui/AppButton";
import type { FoodItem } from "@/data/mockRecipes";
import { foodPostsApi } from "@/lib/api/foodPostsApi";
import { accountRevision } from "@/lib/accountScope";
import { parseLegacyIngredientName } from "@/lib/recipeIngredients";
import { useAuthStore } from "@/stores/useAuthStore";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

interface FoodPostComposerProps {
  initialKind: FoodPostContent["kind"];
  canPublishTemplate: boolean;
  sourceRecipe?: FoodItem;
  onCancel: () => void;
  onPublished: (kind: FoodPostContent["kind"]) => void;
}

const MAX_PHOTO_LENGTH = 5_500_000;
const MAX_TITLE_LENGTH = 120;
const MAX_INGREDIENTS_LENGTH = 3000;
const MAX_STEPS_LENGTH = 5000;

function grams(text: string) {
  const decimal = text.trim().replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(decimal) ? Number(decimal) : NaN;
}

function photoData(asset: ImagePicker.ImagePickerAsset, t: (key: TranslationKey) => string) {
  // Native pickers can return JPEG bytes even when the original file was HEIC.
  const bytes = asset.base64 ?? "";
  const type = bytes.startsWith("/9j/") ? "jpeg"
    : bytes.startsWith("iVBORw0KGgo") ? "png"
    : bytes.startsWith("UklGR") ? "webp" : null;
  if (!type) throw new Error(t("community.composer.err.photoFormat"));
  const data = `data:image/${type};base64,${bytes}`;
  if (data.length > MAX_PHOTO_LENGTH) throw new Error(t("community.composer.err.photoSize"));
  return data;
}

export function FoodPostComposer({ initialKind, canPublishTemplate, sourceRecipe, onCancel, onPublished }: FoodPostComposerProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const kinds = [
    { value: "meal", label: t("community.composer.kindMeal") },
    { value: "recipe", label: t("community.composer.kindRecipe") },
  ] as const;
  const nutrients = [
    ["proteinGrams", t("community.composer.protein")],
    ["carbsGrams", t("community.composer.carbs")],
    ["fatGrams", t("community.composer.fat")],
    ["fiberGrams", t("community.composer.fiber")],
  ] as const;
  const insets = useSafeAreaInsets();
  const name = useAuthStore(state => state.user?.name);
  const [kind, setKind] = useState(initialKind);
  const [photo, setPhoto] = useState(() => {
    const uri = sourceRecipe?.imageUrl;
    // Reuse saved image uploads, never a recipe cover URL.
    return uri && uri.length <= MAX_PHOTO_LENGTH && /^data:image\/(jpeg|png|webp);base64,/.test(uri) ? uri : "";
  });
  const [title, setTitle] = useState(() => sourceRecipe?.title ?? "");
  const [caption, setCaption] = useState("");
  const [serving, setServing] = useState(() => sourceRecipe ? t("community.composer.oneServing") : "");
  const [calories, setCalories] = useState(() => sourceRecipe ? String(Math.round(sourceRecipe.calories)) : "");
  const [values, setValues] = useState(() => ({
    proteinGrams: sourceRecipe?.nutrition.proteinGrams?.toString() ?? "",
    carbsGrams: sourceRecipe?.nutrition.carbsGrams?.toString() ?? "",
    fatGrams: sourceRecipe?.nutrition.fatGrams?.toString() ?? "",
    fiberGrams: sourceRecipe?.nutrition.fiberGrams?.toString() ?? "",
  }));
  const [ingredients, setIngredients] = useState(() => sourceRecipe?.ingredients.map(({ name, amount }) =>
    [parseLegacyIngredientName(name).displayName, amount.trim()].filter(Boolean).join(" ")
  ).join("\n") ?? "");
  const [steps, setSteps] = useState(() => sourceRecipe?.instructions.map(({ text }) => text).join("\n") ?? "");
  const [chefTemplate, setChefTemplate] = useState(false);
  const [picking, setPicking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");
  const locked = useRef(false);
  const revision = useRef(accountRevision());
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const recipe = kind === "recipe";
  const busy = picking || publishing;

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!locked.current) onCancel();
      return true;
    });
    return () => back.remove();
  }, [onCancel]);

  async function pick(camera: boolean) {
    if (locked.current) return;
    locked.current = true;
    setPicking(true);
    setPhotoError("");
    setError("");
    try {
      if (camera && Platform.OS !== "web" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setPhotoError(t("community.composer.err.cameraPermission"));
        return;
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], base64: true, quality: 0.74 };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const asset = result.assets[0];
      try {
        setPhoto(photoData(asset, t));
      } catch (err) {
        setPhotoError(err instanceof Error ? err.message : t("community.composer.err.photoUnreadable"));
      } finally {
        if (Platform.OS === "web" && asset.uri.startsWith("blob:")) URL.revokeObjectURL(asset.uri);
      }
    } catch {
      setPhotoError(t("community.composer.err.photoOpenFailed"));
    } finally {
      setPicking(false);
      locked.current = false;
    }
  }

  async function publish() {
    if (locked.current) return;
    if (!photo) {
      setPhotoError(t("community.composer.err.photoRequired"));
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) return setError(t("community.composer.err.titleRequired"));
    if (cleanTitle.length > MAX_TITLE_LENGTH) return setError(t("community.composer.err.titleLength", { limit: MAX_TITLE_LENGTH }));
    if (recipe && (!ingredients.trim() || !steps.trim())) return setError(t("community.composer.err.recipeFieldsRequired"));
    if (recipe && (ingredients.trim().length > MAX_INGREDIENTS_LENGTH || steps.trim().length > MAX_STEPS_LENGTH)) {
      return setError(t("community.composer.err.recipeFieldsLength"));
    }
    if (!serving.trim()) return setError(t("community.composer.err.servingRequired"));
    const kcal = Number(calories);
    if (!/^\d+$/.test(calories.trim()) || kcal < 1 || kcal > 10_000) {
      return setError(t("community.composer.err.caloriesRange"));
    }
    const nutrition = {
      proteinGrams: grams(values.proteinGrams), carbsGrams: grams(values.carbsGrams),
      fatGrams: grams(values.fatGrams), fiberGrams: grams(values.fiberGrams),
    };
    for (const [key, label] of nutrients) {
      if (!Number.isFinite(nutrition[key]) || nutrition[key] > 2000) {
        return setError(t("community.composer.err.nutrientRange", { label }));
      }
    }
    if (revision.current !== accountRevision()) return setError(t("community.composer.err.accountChanged"));
    locked.current = true;
    setPublishing(true);
    setError("");
    try {
      await foodPostsApi.publish({
        kind, photo, title: cleanTitle, caption: caption.trim(), serving: serving.trim(),
        calories: kcal, nutrition, chefTemplate: recipe && canPublishTemplate && chefTemplate,
        ingredients: recipe ? ingredients.trim() : "", steps: recipe ? steps.trim() : "",
      });
      if (revision.current === accountRevision()) onPublished(kind);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("community.composer.err.publishFailed"));
      locked.current = false;
      setPublishing(false);
    }
  }

  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title={t(recipe ? "community.shareRecipe" : "community.composer.title")} onBack={publishing ? undefined : onCancel} />
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 24 }}>
        {!sourceRecipe && <Segmented options={kinds} value={kind} stretch accessibilityLabel={t("community.composer.kindA11y")}
          onChange={value => {
            if (!busy) {
              setKind(value);
              setChefTemplate(false);
              setError("");
            }
          }} />}
        <View className="gap-3 my-4">
          {photo ? (
            <Image source={{ uri: photo }} resizeMode="contain" accessibilityLabel={t("community.composer.photoSelectedA11y")}
              style={{ width: "100%", height: 210, borderRadius: 16 }} />
          ) : (
            <AppText className="text-sm text-muted">{t("community.composer.photoHint")}</AppText>
          )}
          <View className="flex-row flex-wrap gap-2">
            <PillButton label={t(photo ? "community.composer.changePhoto" : "community.composer.pickGallery")} variant="soft" disabled={busy} onPress={() => pick(false)} />
            <PillButton label={t("community.composer.takePhoto")} icon="camera" disabled={busy} onPress={() => pick(true)} />
          </View>
          {!!photoError && <AppText accessibilityRole="alert" className="text-bad">{photoError}</AppText>}
        </View>
        <Input label={t("community.composer.foodName")} value={title} onChangeText={setTitle} maxLength={MAX_TITLE_LENGTH} editable={!publishing} keyboardAppearance={colors.keyboardAppearance} />
        <Input label={t("community.composer.caption")} value={caption} onChangeText={setCaption} maxLength={1200}
          multiline textAlignVertical="top" editable={!publishing} keyboardAppearance={colors.keyboardAppearance} />
        {recipe && (
          <>
            <Input label={t("community.composer.ingredients")} value={ingredients} onChangeText={setIngredients} maxLength={MAX_INGREDIENTS_LENGTH}
              multiline textAlignVertical="top" style={{ minHeight: 88 }} editable={!publishing}
              placeholder={t("community.composer.ingredientsPlaceholder")} keyboardAppearance={colors.keyboardAppearance} />
            <Input label={t("community.composer.steps")} value={steps} onChangeText={setSteps} maxLength={MAX_STEPS_LENGTH}
              multiline textAlignVertical="top" style={{ minHeight: 108 }} editable={!publishing}
              placeholder={t("community.composer.stepsPlaceholder")} keyboardAppearance={colors.keyboardAppearance} />
          </>
        )}
        <AppText weight="bold" className="text-lg text-ink mt-2 mb-2">{t("community.composer.nutritionTitle")}</AppText>
        <Input label={t("community.composer.serving")} value={serving} onChangeText={setServing} maxLength={80}
          placeholder={t("community.composer.servingPlaceholder")} editable={!publishing} keyboardAppearance={colors.keyboardAppearance} />
        <Input label={t("community.composer.calories")} value={calories} onChangeText={setCalories} keyboardType="number-pad"
          editable={!publishing} keyboardAppearance={colors.keyboardAppearance} />
        <View className="flex-row flex-wrap justify-between">
          {nutrients.map(([key, label]) => (
            <View key={key} style={{ width: "48.5%" }}>
              <Input label={label} keyboardType="decimal-pad" value={values[key]}
                editable={!publishing} onChangeText={text => setValues(prev => ({ ...prev, [key]: text }))} keyboardAppearance={colors.keyboardAppearance} />
            </View>
          ))}
        </View>
        {recipe && canPublishTemplate && (
          <View className="flex-row items-center gap-3 mb-3">
            <AppText className="flex-1 text-ink" weight="semibold">{t("community.composer.markVerified")}</AppText>
            <ToggleSwitch value={chefTemplate} onValueChange={setChefTemplate} disabled={publishing}
              accessibilityLabel={t("community.composer.markVerified")} />
          </View>
        )}
        <AppText className="text-sm text-muted mb-3">
          {t("community.composer.visibilityNote", {
            kind: t(recipe ? "community.composer.visibilityRecipe" : "community.composer.visibilityMeal"),
            namePart: name ? ` (${name})` : "",
          })}
        </AppText>
        {!!error && <AppText accessibilityRole="alert" className="text-bad mb-3">{error}</AppText>}
        <AppButton title={t(recipe ? "community.composer.publishRecipe" : "community.composer.publishPost")}
          loading={publishing} disabled={busy} onPress={publish} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
