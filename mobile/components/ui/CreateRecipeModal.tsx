import React, { useState, useMemo, useEffect } from "react";
import {
  View,
  ScrollView,
  TextInput,
  Platform,
  Image,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "./AppText";
import { ModalSheet } from "./ModalSheet";
import { PressableScale } from "./PressableScale";
import { LineIcon } from "./LineIcon";
import { MixBar, RingButton, PillButton } from "./Surface";
import { useTheme } from "@/components/ThemeProvider";
import { MealLogImages, getMealLogImage } from "@/constants/Assets";
import { difficultyLabel, mealLabel } from "@/constants/MealLabels";
import { useTranslation } from "@/lib/i18n";
import {
  pickImageFromGallery,
  takePhotoWithCamera,
} from "@/lib/imagePicker";
import { isSafeImageUrl, isLocalUploadedUri } from "@better-life/shared";
import {
  IngredientItem,
  calculateIngredientNutrition,
  calculateRecipeTotalNutrition,
  suggestIngredients,
} from "@/data/ingredientsDatabase";
import { matchIngredientToCatalog } from "@/lib/recipeIngredients";
import { FoodItem } from "@/data/mockRecipes";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";

export interface CreateRecipeModalProps {
  visible: boolean;
  onClose: () => void;
  onRecipeCreated?: (recipe: FoodItem) => void;
}

const CATEGORY_META: ReadonlyArray<{
  id: FoodItem["category"];
  svgIcon: FoodItem["svgIcon"];
  image: any;
}> = [
  { id: "Breakfast", svgIcon: "Breakfast", image: MealLogImages.Breakfast },
  { id: "Lunch", svgIcon: "Lunch", image: MealLogImages.Lunch },
  { id: "Dinner", svgIcon: "Dinner", image: MealLogImages.Dinner },
  { id: "Snack", svgIcon: "Snacks", image: MealLogImages.Snacks },
  { id: "Drink", svgIcon: "Drinks", image: MealLogImages.Drinks },
];

const DIFFICULTY_IDS: ReadonlyArray<FoodItem["difficulty"]> = [
  "Easy",
  "Medium",
  "Hard",
];

/** Curated food photography options for quick 1-tap selection on Web & Mobile */
const PHOTO_PRESETS: ReadonlyArray<{
  id: string;
  url: string;
  source: { uri: string };
}> = [
  {
    id: "photo-chicken-bowl",
    url: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80",
    source: {
      uri: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80",
    },
  },
  {
    id: "photo-salmon",
    url: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80",
    source: {
      uri: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80",
    },
  },
  {
    id: "photo-oat-berry",
    url: "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=800&q=80",
    source: {
      uri: "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=800&q=80",
    },
  },
  {
    id: "photo-avocado-egg",
    url: "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=800&q=80",
    source: {
      uri: "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=800&q=80",
    },
  },
  {
    id: "photo-soup",
    url: "https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80",
    source: {
      uri: "https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80",
    },
  },
  {
    id: "photo-smoothie",
    url: "https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=800&q=80",
    source: {
      uri: "https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=800&q=80",
    },
  },
];

const tnum = { fontVariant: ["tabular-nums" as const] };
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;
const FULL_IMAGE_STYLE = { width: "100%", height: "100%" } as const;

export const CreateRecipeModal: React.FC<CreateRecipeModalProps> = React.memo(({
  visible,
  onClose,
  onRecipeCreated,
}) => {
  const { language, t } = useTranslation();
  const { colors, isDark } = useTheme();
  const overlayPillBg = isDark ? "rgba(29, 36, 33, 0.94)" : "rgba(251, 253, 252, 0.96)";
  const loadingOverlayBg = isDark ? "rgba(29, 36, 33, 0.92)" : "rgba(240, 250, 245, 0.94)";
  const addCustomRecipe = useCustomRecipesStore((state) => state.addCustomRecipe);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const pinFooter = windowHeight >= 620;

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<FoodItem["category"]>("Lunch");
  const [prepTime, setPrepTime] = useState("15");
  const [difficulty, setDifficulty] = useState<FoodItem["difficulty"]>("Easy");
  const [servings, setServings] = useState(1);

  // Image / Photo state
  const [imageUrl, setImageUrl] = useState<string>("");
  const [imageSourceKind, setImageSourceKind] = useState<
    "default" | "gallery" | "camera" | "preset" | "url"
  >("default");
  const [urlDraft, setUrlDraft] = useState<string>("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);

  const [ingNameInput, setIngNameInput] = useState("");
  const [ingGramsInput, setIngGramsInput] = useState("100");

  const [selectedIngredients, setSelectedIngredients] = useState<
    Array<{ ingredient: IngredientItem; grams: number }>
  >([]);

  const [steps, setSteps] = useState([""]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ingredientError, setIngredientError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setErrorMsg(null);
      setIngredientError(null);
    }
  }, [visible]);

  const categories = useMemo(
    () =>
      CATEGORY_META.map((item) => ({
        ...item,
        label: mealLabel(item.id, language),
      })),
    [language]
  );

  const difficulties = useMemo(
    () =>
      DIFFICULTY_IDS.map((id) => ({
        id,
        label: difficultyLabel(id, language),
      })),
    [language]
  );

  const inlineSuggestions = useMemo(
    () => suggestIngredients(ingNameInput, 4),
    [ingNameInput]
  );

  const matchedIngredient = useMemo(() => matchIngredientToCatalog(ingNameInput).catalogItem, [ingNameInput]);
  const enteredGrams = Number(ingGramsInput);
  const validAmount = enteredGrams >= 1 && enteredGrams <= 2000;
  const liveTypedPreview = matchedIngredient && validAmount
    ? calculateIngredientNutrition(matchedIngredient, enteredGrams)
    : null;

  const calculatedTotal = useMemo(
    () => calculateRecipeTotalNutrition(selectedIngredients, servings),
    [selectedIngredients, servings]
  );

  const handlePickGalleryPhoto = async () => {
    if (isPickingPhoto) return;
    setErrorMsg(null);
    setIsPickingPhoto(true);
    try {
      const res = await pickImageFromGallery();
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (!res.canceled && res.uri) {
        setImageUrl(res.uri);
        setImageSourceKind("gallery");
        setUrlDraft("");
        setShowUrlInput(false);
      }
    } finally {
      setIsPickingPhoto(false);
    }
  };

  const handleTakeCameraPhoto = async () => {
    if (isPickingPhoto) return;
    setErrorMsg(null);
    setIsPickingPhoto(true);
    try {
      const res = await takePhotoWithCamera();
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      if (!res.canceled && res.uri) {
        setImageUrl(res.uri);
        setImageSourceKind("camera");
        setUrlDraft("");
        setShowUrlInput(false);
      }
    } finally {
      setIsPickingPhoto(false);
    }
  };

  const handleUrlDraftChange = (text: string) => {
    setUrlDraft(text);
    const trimmed = text.trim();
    if (trimmed) {
      setImageUrl(trimmed);
      setImageSourceKind("url");
    } else if (imageSourceKind === "url") {
      setImageUrl("");
      setImageSourceKind("default");
    }
  };

  const handleSelectPreset = (presetUrl: string) => {
    setImageUrl(presetUrl);
    setImageSourceKind("preset");
    setUrlDraft("");
    setShowUrlInput(false);
  };

  const handleResetPhoto = () => {
    setImageUrl("");
    setImageSourceKind("default");
    setUrlDraft("");
  };

  const handleAddTypedIngredient = (presetItem?: IngredientItem) => {
    setErrorMsg(null);
    setIngredientError(null);
    const ingredient = presetItem ?? matchedIngredient;
    if (!ingredient) {
      setIngredientError(t(ingNameInput.trim() ? "createRecipe.errUnknownIngredient" : "createRecipe.errTypeIngredient"));
      return;
    }
    if (!validAmount) {
      setIngredientError(t("createRecipe.errIngredientGrams"));
      return;
    }
    setSelectedIngredients((prev) => [...prev, {
      ingredient: {
        ...ingredient,
        id: `${ingredient.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      },
      grams: enteredGrams,
    }]);
    setIngNameInput("");
    setIngGramsInput("100");
  };

  const handleAdjustGrams = (id: string, delta: number) => {
    setSelectedIngredients((prev) =>
      prev
        .map((item) =>
          item.ingredient.id === id
            ? { ...item, grams: Math.min(2000, Math.max(0, item.grams + delta)) }
            : item
        )
        .filter((item) => item.grams > 0)
    );
  };

  const handleSetGramsText = (id: string, text: string) => {
    const num = parseInt(text.replace(/[^0-9]/g, ""), 10);
    setSelectedIngredients((prev) =>
      prev.map((item) =>
        item.ingredient.id === id
          ? { ...item, grams: isNaN(num) ? 0 : Math.min(2000, num) }
          : item
      )
    );
  };

  const handleRemoveIngredient = (id: string) => {
    setSelectedIngredients((prev) => prev.filter((item) => item.ingredient.id !== id));
  };

  const handleUpdateStep = (idx: number, text: string) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? text : s)));
  };

  const handleAddStep = () => {
    setSteps((prev) => [...prev, ""]);
  };

  const handleRemoveStep = (idx: number) => {
    if (steps.length <= 1) return;
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveRecipe = async () => {
    if (isSaving || isPickingPhoto) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg(t("createRecipe.errTitle"));
      return;
    }
    if (ingNameInput.trim()) {
      setErrorMsg(t("createRecipe.errPendingIngredient"));
      return;
    }
    const validIngredients = selectedIngredients.filter((i) => i.grams > 0);
    if (validIngredients.length === 0) {
      setErrorMsg(t("createRecipe.errNoIngredients"));
      return;
    }

    const trimmedImg = imageUrl.trim();
    if (trimmedImg && !(isSafeImageUrl(trimmedImg) || isLocalUploadedUri(trimmedImg))) {
      setErrorMsg(t("createRecipe.errImageUrl"));
      return;
    }

    const catMeta = categories.find((c) => c.id === category) ?? categories[1];
    const validSteps = steps.map((s) => s.trim()).filter(Boolean);
    const itemsList = validIngredients
      .slice(0, 3)
      .map((i) => i.ingredient.name.split("(")[0].trim())
      .join(", ");
    const autoDescription = t("createRecipe.autoDesc", { items: itemsList });

    const newRecipe: FoodItem = {
      id: `custom-recipe-${Date.now()}`,
      title: cleanTitle,
      category,
      calories: calculatedTotal.calories,
      prepTimeMinutes: Math.max(1, parseInt(prepTime, 10) || 15),
      difficulty,
      description: autoDescription,
      svgIcon: catMeta.svgIcon,
      imageUrl: trimmedImg ? trimmedImg : undefined,
      estimatedCostIdr: calculatedTotal.estimatedCostIdr,
      nutrition: {
        proteinGrams: calculatedTotal.proteinGrams,
        carbsGrams: calculatedTotal.carbsGrams,
        fatGrams: calculatedTotal.fatGrams,
        fiberGrams: calculatedTotal.fiberGrams,
      },
      ingredients: validIngredients.map(({ ingredient, grams }) => ({
        name: ingredient.name,
        amount: `${Number((grams / Math.max(1, servings)).toFixed(2))} g`,
      })),
      instructions: validSteps.map((text, idx) => ({ step: idx + 1, text })),
      dietaryTags: ["Resep Saya", ...calculatedTotal.dietaryTags.slice(0, 3)],
      allergens: calculatedTotal.allergens,
    };

    setIsSaving(true);
    try {
      await addCustomRecipe(newRecipe);
    } catch {
      setErrorMsg(t("createRecipe.errSave"));
      return;
    } finally {
      setIsSaving(false);
    }
    setTitle("");
    setCategory("Lunch");
    setPrepTime("15");
    setDifficulty("Easy");
    setServings(1);
    setSelectedIngredients([]);
    setIngNameInput("");
    setIngGramsInput("100");
    setSteps([""]);
    handleResetPhoto();
    setShowUrlInput(false);
    onRecipeCreated?.(newRecipe);
    onClose();
  };

  useEffect(() => {
    setPreviewImgFailed(false);
  }, [imageUrl, category]);

  const trimmedPreviewUri = imageUrl.trim();
  const isSafePreviewUri =
    Boolean(trimmedPreviewUri) &&
    !previewImgFailed &&
    (isSafeImageUrl(trimmedPreviewUri) || isLocalUploadedUri(trimmedPreviewUri));
  const previewImageSource = useMemo(
    () => (isSafePreviewUri ? { uri: trimmedPreviewUri } : getMealLogImage(category)),
    [isSafePreviewUri, trimmedPreviewUri, category]
  );
  const uploadedThumbSource = useMemo(
    () => (imageUrl ? { uri: imageUrl } : undefined),
    [imageUrl]
  );

  const bottomPadding = Platform.OS === "web" ? 20 : Math.max(insets.bottom, 20);

  const footerActions = (
    <View className="flex-row gap-2.5">
      <PillButton label={t("common.cancel")} onPress={onClose} className="flex-1" />
      <PillButton
        label={isSaving ? t("common.saving") : t("common.save")}
        disabled={isSaving || isPickingPhoto}
        variant="primary"
        onPress={handleSaveRecipe}
        className="flex-1"
      />
    </View>
  );

  const pShort = t("macro.pShort");
  const cShort = t("macro.cShort");
  const fShort = t("macro.fShort");

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      variant="sheet"
      accessibilityLabel={t("createRecipe.modalA11y")}
      contentClassName="w-full max-w-[520px] bg-card rounded-t-[28px] sm:rounded-[28px] border border-line overflow-hidden"
    >
      <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
        {/* Minimalist Header */}
        <View className="flex-row items-center justify-between px-5 pt-2.5 pb-3 border-b border-line flex-shrink-0">
          <AppText
            weight="semibold"
            className="text-[19px] text-ink"
            style={{ letterSpacing: -0.4 }}
          >
            {t("createRecipe.headerTitle")}
          </AppText>
          <RingButton icon="close" onPress={onClose} accessibilityLabel={t("common.close")} />
        </View>
        {errorMsg && (
          <View className="px-4 py-2 bg-bad-soft">
            <AppText accessibilityRole="alert" weight="semibold" className="text-[12.5px] text-bad">
              {errorMsg}
            </AppText>
          </View>
        )}

        <ScrollView
          style={{ flexShrink: 1, minHeight: 0 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 18,
            paddingTop: 18,
            paddingBottom: pinFooter ? 20 : bottomPadding + 12,
          }}
        >
              {/* 1. Foto / Gambar Resep + Ringkasan Nutrisi */}
              <View className="rounded-[20px] overflow-hidden border border-line bg-card-2 mb-4">
                <View className="w-full h-[148px] bg-card relative overflow-hidden">
                  <Image
                    source={previewImageSource}
                    style={FULL_IMAGE_STYLE}
                    resizeMode="cover"
                    fadeDuration={ANDROID_ZERO_FADE}
                    onError={() => {
                      if (trimmedPreviewUri) setPreviewImgFailed(true);
                    }}
                  />

                  <View
                    className="absolute top-3 left-3 px-3 py-1 rounded-full"
                    style={{ backgroundColor: overlayPillBg }}
                  >
                    <AppText weight="bold" className="text-[13px] text-primary-text" style={tnum}>
                      {calculatedTotal.calories} kcal
                    </AppText>
                  </View>

                  {Boolean(imageUrl) && (
                    <View className="absolute top-3 right-3 flex-row items-center gap-1.5">
                      <View
                        className="px-2.5 py-1 rounded-full"
                        style={{ backgroundColor: colors.primary }}
                      >
                        <AppText weight="semibold" className="text-[11px] text-on-primary">
                          {imageSourceKind === "gallery"
                            ? t("createRecipe.badgeGallery")
                            : imageSourceKind === "camera"
                            ? t("createRecipe.badgeCamera")
                            : imageSourceKind === "url"
                            ? t("createRecipe.badgeUrl")
                            : t("createRecipe.badgePreset")}
                        </AppText>
                      </View>
                      <PressableScale
                        onPress={handleResetPhoto}
                        pressedScale={0.94}
                        className="w-11 h-11 rounded-full items-center justify-center"
                        style={{ backgroundColor: overlayPillBg }}
                        accessibilityRole="button"
                        accessibilityLabel={t("createRecipe.removePhotoA11y")}
                      >
                        <LineIcon name="close" size={16} color={colors.primaryText} />
                      </PressableScale>
                    </View>
                  )}

                  {isPickingPhoto && (
                    <View
                      className="absolute inset-0 items-center justify-center flex-row gap-2"
                      style={{ backgroundColor: loadingOverlayBg }}
                    >
                      <ActivityIndicator size="small" color={colors.primary} />
                      <AppText weight="semibold" className="text-[12.5px] text-primary-text">
                        {t("createRecipe.loadingPhoto")}
                      </AppText>
                    </View>
                  )}
                </View>

                <View className="px-3 pt-2.5 pb-2.5 border-b border-line bg-card">
                  <View className="flex-row items-center gap-2 mb-2.5 flex-wrap">
                    <PressableScale
                      onPress={handlePickGalleryPhoto}
                      disabled={isPickingPhoto}
                      pressedScale={0.96}
                      className={`flex-1 min-w-[120px] min-h-[44px] h-11 px-3 rounded-full flex-row items-center justify-center gap-1.5 border ${
                        imageSourceKind === "gallery"
                          ? "bg-selected border-selected-line"
                          : "bg-card-2 border-line"
                      }`}
                      accessibilityRole="button"
                      accessibilityLabel={t("createRecipe.galleryA11y")}
                    >
                      <LineIcon
                        name="image"
                        size={14}
                        color={imageSourceKind === "gallery" ? colors.primaryText : colors.ink2}
                      />
                      <AppText
                        weight="bold"
                        numberOfLines={1}
                        className={`text-[12px] ${
                          imageSourceKind === "gallery" ? "text-primary-text" : "text-ink"
                        }`}
                      >
                        {t("createRecipe.galleryBtn")}
                      </AppText>
                    </PressableScale>

                    <PressableScale
                      onPress={handleTakeCameraPhoto}
                      disabled={isPickingPhoto}
                      pressedScale={0.96}
                      className={`min-h-[44px] h-11 px-3.5 rounded-full flex-row items-center justify-center gap-1.5 border ${
                        imageSourceKind === "camera"
                          ? "bg-selected border-selected-line"
                          : "bg-card-2 border-line"
                      }`}
                      accessibilityRole="button"
                      accessibilityLabel={t("createRecipe.cameraA11y")}
                    >
                      <LineIcon
                        name="camera"
                        size={14}
                        color={imageSourceKind === "camera" ? colors.primaryText : colors.ink2}
                      />
                      <AppText
                        weight="semibold"
                        className={`text-[12px] ${
                          imageSourceKind === "camera" ? "text-primary-text" : "text-ink"
                        }`}
                      >
                        {t("createRecipe.cameraBtn")}
                      </AppText>
                    </PressableScale>

                    <PressableScale
                      onPress={() => setShowUrlInput((v) => !v)}
                      pressedScale={0.96}
                      className={`min-h-[44px] h-11 px-3.5 rounded-full flex-row items-center justify-center gap-1.5 border ${
                        showUrlInput || imageSourceKind === "url"
                          ? "bg-selected border-selected-line"
                          : "bg-card-2 border-line"
                      }`}
                      accessibilityRole="button"
                      accessibilityLabel={t("createRecipe.urlA11y")}
                    >
                      <LineIcon
                        name="edit"
                        size={13}
                        color={showUrlInput || imageSourceKind === "url" ? colors.primaryText : colors.ink2}
                      />
                      <AppText
                        weight="semibold"
                        className={`text-[12px] ${
                          showUrlInput || imageSourceKind === "url" ? "text-primary-text" : "text-ink"
                        }`}
                      >
                        {t("createRecipe.urlBtn")}
                      </AppText>
                    </PressableScale>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, alignItems: "center" }}
                  >
                    {isLocalUploadedUri(imageUrl) && uploadedThumbSource && (
                      <PressableScale
                        onPress={handlePickGalleryPhoto}
                        pressedScale={0.95}
                        className="w-12 h-11 rounded-[10px] overflow-hidden border-2 border-primary"
                        accessibilityRole="button"
                        accessibilityLabel={t("createRecipe.uploadedPhotoA11y")}
                      >
                        <Image
                          source={uploadedThumbSource}
                          style={FULL_IMAGE_STYLE}
                          resizeMode="cover"
                          fadeDuration={ANDROID_ZERO_FADE}
                        />
                      </PressableScale>
                    )}

                    <PressableScale
                      onPress={handleResetPhoto}
                      pressedScale={0.95}
                      className={`w-12 h-11 rounded-[10px] overflow-hidden border-2 ${
                        !imageUrl ? "border-primary" : "border-line"
                      }`}
                      accessibilityRole="button"
                      accessibilityLabel={t("createRecipe.defaultArtA11y")}
                    >
                      <Image
                        source={getMealLogImage(category)}
                        style={FULL_IMAGE_STYLE}
                        resizeMode="cover"
                        fadeDuration={ANDROID_ZERO_FADE}
                      />
                    </PressableScale>

                    {PHOTO_PRESETS.map((p) => {
                      const selected = imageUrl === p.url;
                      return (
                        <PressableScale
                          key={p.id}
                          onPress={() => handleSelectPreset(p.url)}
                          pressedScale={0.95}
                          className={`w-12 h-11 rounded-[10px] overflow-hidden border-2 ${
                            selected ? "border-primary" : "border-line"
                          }`}
                        >
                          <Image
                            source={p.source}
                            style={FULL_IMAGE_STYLE}
                            resizeMode="cover"
                            fadeDuration={ANDROID_ZERO_FADE}
                          />
                        </PressableScale>
                      );
                    })}
                  </ScrollView>

                  {showUrlInput && (
                    <View className="mt-2.5 flex-row items-center gap-2">
                      <TextInput
                        value={urlDraft}
                        onChangeText={handleUrlDraftChange}
                        placeholder={t("createRecipe.urlPlaceholder")}
                        placeholderTextColor={colors.placeholder}
                        keyboardAppearance={colors.keyboardAppearance}
                        autoCapitalize="none"
                        autoCorrect={false}
                        className="flex-1 min-h-[44px] h-11 bg-card-2 border border-line rounded-[12px] px-3 text-[16px] text-ink"
                        style={{ fontFamily: "Urbanist-Medium", includeFontPadding: false }}
                      />
                      {Boolean(urlDraft) && (
                        <PressableScale
                          onPress={() => handleUrlDraftChange("")}
                          pressedScale={0.94}
                          className="w-11 h-11 rounded-[12px] bg-card-2 border border-line items-center justify-center"
                          accessibilityRole="button"
                          accessibilityLabel={t("createRecipe.clearUrlA11y")}
                        >
                          <LineIcon name="close" size={16} color={colors.muted} />
                        </PressableScale>
                      )}
                    </View>
                  )}
                </View>

                <View className="p-3">
                  <MixBar
                    height={6}
                    accessibilityLabel={t("createRecipe.mixBarA11y")}
                    segments={[
                      { key: "p", value: Math.max(1, calculatedTotal.proteinGrams), color: colors.macroProtein },
                      { key: "c", value: Math.max(1, calculatedTotal.carbsGrams), color: colors.macroCarbs },
                      { key: "f", value: Math.max(1, calculatedTotal.fatGrams), color: colors.macroFat },
                      { key: "fib", value: Math.max(1, calculatedTotal.fiberGrams), color: colors.macroFiber },
                    ]}
                  />
                  <View className="flex-row items-center justify-between mt-2">
                    {[
                      { key: "p", label: t("macro.protein"), val: `${calculatedTotal.proteinGrams}g`, color: colors.macroProtein },
                      { key: "c", label: t("macro.carbs"), val: `${calculatedTotal.carbsGrams}g`, color: colors.macroCarbs },
                      { key: "f", label: t("macro.fat"), val: `${calculatedTotal.fatGrams}g`, color: colors.macroFat },
                      { key: "fib", label: t("macro.fiber"), val: `${calculatedTotal.fiberGrams}g`, color: colors.macroFiber },
                    ].map((m) => (
                      <View key={m.key} className="flex-row items-center gap-1">
                        <View className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
                        <AppText weight="medium" className="text-[11px] text-muted">
                          {m.label}{" "}
                          <AppText weight="bold" className="text-ink" style={tnum}>
                            {m.val}
                          </AppText>
                        </AppText>
                      </View>
                    ))}
                  </View>
                </View>
              </View>

              {/* 2. Nama Resep */}
              <View className="mb-3.5">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  {t("createRecipe.titleLabel")}
                </AppText>
                <TextInput
                  value={title}
                  onChangeText={(txt) => {
                    setTitle(txt);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder={t("createRecipe.titlePlaceholder")}
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  className="w-full h-11 bg-card-2 border border-line rounded-[14px] px-3.5 text-ink text-[14px]"
                  style={{ fontFamily: "Urbanist-SemiBold", includeFontPadding: false }}
                />
              </View>

              {/* 3. Waktu Makan */}
              <View className="mb-3.5">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  {t("createRecipe.categoryLabel")}
                </AppText>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 7 }}
                >
                  {categories.map((cat) => {
                    const active = category === cat.id;
                    return (
                      <PressableScale
                        key={cat.id}
                        onPress={() => setCategory(cat.id)}
                        pressedScale={0.96}
                        className={`min-h-[44px] flex-row items-center gap-1.5 px-3 py-2 rounded-full border ${
                          active ? "bg-selected border-selected-line" : "bg-card-2 border-line"
                        }`}
                      >
                        <View className="w-5 h-5 rounded-full overflow-hidden bg-card">
                          <Image
                            source={cat.image}
                            style={FULL_IMAGE_STYLE}
                            resizeMode="cover"
                            fadeDuration={ANDROID_ZERO_FADE}
                          />
                        </View>
                        <AppText
                          weight="semibold"
                          className={`text-[12px] ${active ? "text-primary-text" : "text-ink"}`}
                        >
                          {cat.label}
                        </AppText>
                      </PressableScale>
                    );
                  })}
                </ScrollView>
              </View>

              {/* 4. Waktu, Porsi & Kesulitan */}
              <View className="flex-row gap-2.5 mb-3">
                <View className="flex-1">
                  <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                    {t("createRecipe.prepTimeLabel")}
                  </AppText>
                  <TextInput
                    value={prepTime}
                    onChangeText={setPrepTime}
                    keyboardType="numeric"
                    placeholder="15"
                    placeholderTextColor={colors.placeholder}
                    keyboardAppearance={colors.keyboardAppearance}
                    className="min-h-[48px] bg-card-2 border border-line rounded-[12px] px-3 text-ink text-[16px] text-center"
                    style={{ fontFamily: "Urbanist-Bold", includeFontPadding: false }}
                  />
                </View>

                <View className="flex-1">
                  <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                    {t("createRecipe.servingsLabel")}
                  </AppText>
                  <View className="min-h-[48px] bg-card-2 border border-line rounded-[12px] flex-row items-center justify-between px-1 gap-2">
                    <PressableScale
                      onPress={() => setServings((s) => Math.max(1, s - 1))}
                      pressedScale={0.9}
                      className="w-11 h-11 rounded-full bg-card items-center justify-center border border-line"
                      accessibilityRole="button"
                      accessibilityLabel={t("createRecipe.reduceServingsA11y")}
                    >
                      <LineIcon name="minus" size={14} color={colors.ink} />
                    </PressableScale>
                    <AppText weight="bold" className="text-[14px] text-ink" style={tnum}>
                      {servings}x
                    </AppText>
                    <PressableScale
                      onPress={() => setServings((s) => Math.min(10, s + 1))}
                      pressedScale={0.9}
                      className="w-11 h-11 rounded-full bg-card items-center justify-center border border-line"
                      accessibilityRole="button"
                      accessibilityLabel={t("createRecipe.increaseServingsA11y")}
                    >
                      <LineIcon name="plus" size={14} color={colors.ink} />
                    </PressableScale>
                  </View>
                </View>
              </View>

              <View className="mb-4">
                <AppText weight="semibold" className="text-[11.5px] text-muted mb-1">
                  {t("createRecipe.difficultyLabel")}
                </AppText>
                <View className="min-h-[48px] bg-card-2 border border-line rounded-[12px] flex-row p-1 gap-1">
                  {difficulties.map((d) => {
                    const active = difficulty === d.id;
                    return (
                      <PressableScale
                        key={d.id}
                        onPress={() => setDifficulty(d.id)}
                        pressedScale={0.96}
                        className={`flex-1 min-h-[44px] rounded-[9px] items-center justify-center ${
                          active ? "bg-selected" : ""
                        }`}
                      >
                        <AppText
                          weight="semibold"
                          className={`text-[12px] ${active ? "text-primary-text" : "text-muted"}`}
                        >
                          {d.label}
                        </AppText>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>

              {/* 5. Bahan Makanan */}
              <View className="mb-4">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  {t("createRecipe.ingredientsLabel", { count: selectedIngredients.length })}
                </AppText>

                <View className="flex-row items-center gap-2">
                  <View className="flex-1 h-11 bg-card-2 border border-line rounded-[13px] px-3 justify-center">
                    <TextInput
                      value={ingNameInput}
                      onChangeText={(txt) => {
                        setIngNameInput(txt);
                        setIngredientError(null);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      onSubmitEditing={() => handleAddTypedIngredient()}
                      placeholder={t("createRecipe.ingNamePlaceholder")}
                      accessibilityLabel={t("createRecipe.ingNameA11y")}
                      placeholderTextColor={colors.placeholder}
                      keyboardAppearance={colors.keyboardAppearance}
                      className="min-h-[44px] text-[13px] text-ink"
                      style={{ fontFamily: "Urbanist-Medium", includeFontPadding: false, padding: 0, minHeight: 44 }}
                    />
                  </View>

                  <View className="w-[70px] h-11 bg-card-2 border border-line rounded-[13px] px-2 flex-row items-center justify-center">
                    <TextInput
                      value={ingGramsInput}
                      onChangeText={(txt) => {
                        setIngGramsInput(txt.replace(/[^0-9]/g, ""));
                        setIngredientError(null);
                      }}
                      keyboardType="numeric"
                      accessibilityLabel={t("createRecipe.ingGramsA11y")}
                      placeholder="100"
                      placeholderTextColor={colors.placeholder}
                      keyboardAppearance={colors.keyboardAppearance}
                      className="flex-1 min-h-[44px] text-center text-[13px] text-ink"
                      style={{ fontFamily: "Urbanist-Bold", includeFontPadding: false, padding: 0, minHeight: 44 }}
                    />
                    <AppText weight="semibold" className="text-[11px] text-muted">
                      g
                    </AppText>
                  </View>

                  <PressableScale
                    onPress={() => handleAddTypedIngredient()}
                    pressedScale={0.93}
                    className="w-11 h-11 rounded-[13px] bg-primary items-center justify-center flex-shrink-0"
                    accessibilityRole="button"
                    accessibilityLabel={t("createRecipe.addIngA11y")}
                  >
                    <LineIcon name="plus" size={18} color={colors.onPrimary} strokeWidth={2.4} />
                  </PressableScale>
                </View>
                {ingredientError && (
                  <AppText accessibilityRole="alert" className="mt-2 text-xs text-bad">
                    {ingredientError}
                  </AppText>
                )}

                {(liveTypedPreview || inlineSuggestions.length > 0) && (
                  <View className="mt-2 bg-primary-light/60 border border-primary/20 rounded-[12px] px-3 py-2">
                    {liveTypedPreview && (
                      <View className="flex-row items-center justify-between">
                        <AppText weight="bold" className="text-[11.5px] text-primary-text" style={tnum}>
                          {liveTypedPreview.calories} kcal ({enteredGrams}g)
                        </AppText>
                        <AppText weight="medium" className="text-[11px] text-ink-2" style={tnum}>
                          {`${pShort} ${liveTypedPreview.proteinGrams}g · ${cShort} ${liveTypedPreview.carbsGrams}g · ${fShort} ${liveTypedPreview.fatGrams}g`}
                        </AppText>
                      </View>
                    )}

                    {inlineSuggestions.length > 0 && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 6, marginTop: 6 }}
                        keyboardShouldPersistTaps="handled"
                      >
                        {inlineSuggestions.map((sug) => (
                          <PressableScale
                            key={sug.id}
                            accessibilityRole="button"
                            onPress={() => handleAddTypedIngredient(sug)}
                            pressedScale={0.96}
                            className="min-h-[44px] px-3 py-2 rounded-full bg-card border border-line flex-row items-center gap-1"
                          >
                            <LineIcon name="plus" size={10} color={colors.primaryText} />
                            <AppText weight="semibold" className="text-[11px] text-ink">
                              {sug.name}
                            </AppText>
                          </PressableScale>
                        ))}
                      </ScrollView>
                    )}
                  </View>
                )}

                <View className="gap-2 mt-2.5">
                  {selectedIngredients.map(({ ingredient, grams }) => {
                    const calc = calculateIngredientNutrition(ingredient, grams);
                    return (
                      <View
                        key={ingredient.id}
                        className="bg-card-2 border border-line rounded-[14px] px-3 py-2.5 flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <View className="flex-1 min-w-0">
                          <AppText weight="semibold" numberOfLines={1} className="text-[13px] text-ink">
                            {ingredient.name}
                          </AppText>
                          <AppText
                            weight="medium"
                            className="text-[11px] text-muted mt-0.5"
                            style={tnum}
                          >
                            <AppText weight="bold" className="text-primary-text">
                              {calc.calories} kcal
                            </AppText>{" "}
                            {`· ${pShort} ${calc.proteinGrams}g · ${cShort} ${calc.carbsGrams}g · ${fShort} ${calc.fatGrams}g`}
                          </AppText>
                        </View>

                        <View className="flex-row items-center justify-end gap-2 flex-shrink-0">
                          <PressableScale
                            onPress={() => handleAdjustGrams(ingredient.id, -20)}
                            pressedScale={0.9}
                            className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                            accessibilityRole="button"
                            accessibilityLabel={t("createRecipe.reduceGramsA11y", {
                              name: ingredient.name,
                            })}
                          >
                            <LineIcon name="minus" size={14} color={colors.ink} />
                          </PressableScale>

                          <View className="flex-row items-center bg-card border border-line rounded-[10px] px-2 h-11">
                            <TextInput
                              value={String(grams)}
                              onChangeText={(txt) => handleSetGramsText(ingredient.id, txt)}
                              keyboardType="numeric"
                              keyboardAppearance={colors.keyboardAppearance}
                              className="w-12 min-h-[44px] text-center text-[14px] text-ink"
                              style={{ fontFamily: "Urbanist-Bold", includeFontPadding: false, padding: 0, minHeight: 44 }}
                            />
                            <AppText weight="semibold" className="text-[11px] text-muted">
                              g
                            </AppText>
                          </View>

                          <PressableScale
                            onPress={() => handleAdjustGrams(ingredient.id, 20)}
                            pressedScale={0.9}
                            className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                            accessibilityRole="button"
                            accessibilityLabel={t("createRecipe.increaseGramsA11y", {
                              name: ingredient.name,
                            })}
                          >
                            <LineIcon name="plus" size={14} color={colors.ink} />
                          </PressableScale>

                          <PressableScale
                            onPress={() => handleRemoveIngredient(ingredient.id)}
                            pressedScale={0.9}
                            className="w-11 h-11 rounded-full items-center justify-center"
                            accessibilityRole="button"
                            accessibilityLabel={t("createRecipe.removeIngA11y", {
                              name: ingredient.name,
                            })}
                          >
                            <LineIcon name="close" size={16} color={colors.iconMuted} />
                          </PressableScale>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* 6. Langkah Memasak */}
              <View className="mb-5">
                <View className="flex-row items-center justify-between mb-2">
                  <AppText weight="semibold" className="text-[12.5px] text-muted">
                    {t("createRecipe.stepsTitle")}
                  </AppText>
                  <RingButton
                    icon="plus"
                    size="sm"
                    onPress={handleAddStep}
                    accessibilityLabel={t("createRecipe.addStepA11y")}
                  />
                </View>

                <View className="gap-2">
                  {steps.map((stepText, idx) => (
                    <View key={idx} className="flex-row items-center gap-2">
                      <View className="w-6 h-6 rounded-full bg-primary items-center justify-center flex-shrink-0">
                        <AppText weight="bold" className="text-[11px] text-on-primary" style={tnum}>
                          {idx + 1}
                        </AppText>
                      </View>
                      <TextInput
                        value={stepText}
                        onChangeText={(txt) => handleUpdateStep(idx, txt)}
                        placeholder={t("createRecipe.stepPlaceholder", { step: idx + 1 })}
                        placeholderTextColor={colors.placeholder}
                        keyboardAppearance={colors.keyboardAppearance}
                        className="flex-1 min-h-[44px] bg-card-2 border border-line rounded-[12px] px-3 py-2 text-[12.5px] text-ink"
                        style={{ fontFamily: "Urbanist-Medium", includeFontPadding: false, minHeight: 44 }}
                      />
                      {steps.length > 1 && (
                        <PressableScale
                          onPress={() => handleRemoveStep(idx)}
                          className="w-11 h-11 rounded-full items-center justify-center"
                          accessibilityRole="button"
                          accessibilityLabel={t("createRecipe.removeStepA11y", { step: idx + 1 })}
                        >
                          <LineIcon name="close" size={16} color={colors.iconMuted} />
                        </PressableScale>
                      )}
                    </View>
                  ))}
                </View>
              </View>

              {!pinFooter && footerActions}
        </ScrollView>

        {pinFooter && (
          <View
            style={{ paddingBottom: bottomPadding }}
            className="px-5 pt-3 border-t border-line bg-card flex-shrink-0"
          >
            {footerActions}
          </View>
        )}
      </View>
    </ModalSheet>
  );
});

CreateRecipeModal.displayName = "CreateRecipeModal";
