import React, { useMemo, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  ChoiceTile,
  FadeInView,
  Header,
  LineIcon,
  PillButton,
  PressableScale,
  RingButton,
  Surface,
} from "@/components/ui";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { useMealPlannerStore } from "@/stores/useMealPlannerStore";
import { RECIPES_QUERY_KEY } from "@/hooks/useRecipesQuery";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

const DIET_OPTIONS = [
  { id: "Omnivore", titleKey: "foodPref.diet.omnivore.title", captionKey: "foodPref.diet.omnivore.caption" },
  { id: "Mediterranean", titleKey: "foodPref.diet.mediterranean.title", captionKey: "foodPref.diet.mediterranean.caption" },
  { id: "Pescatarian", titleKey: "foodPref.diet.pescatarian.title", captionKey: "foodPref.diet.pescatarian.caption" },
  { id: "Vegetarian", titleKey: "foodPref.diet.vegetarian.title", captionKey: "foodPref.diet.vegetarian.caption" },
  { id: "Vegan", titleKey: "foodPref.diet.vegan.title", captionKey: "foodPref.diet.vegan.caption" },
] as const;

const COOKING_OPTIONS = [
  { id: "Low", titleKey: "foodPref.skill.low.title", captionKey: "foodPref.skill.low.caption" },
  { id: "Middle", titleKey: "foodPref.skill.middle.title", captionKey: "foodPref.skill.middle.caption" },
  { id: "High", titleKey: "foodPref.skill.high.title", captionKey: "foodPref.skill.high.caption" },
] as const;

const STANDARD_ALLERGENS = [
  { id: "Lactose", titleKey: "foodPref.allergen.lactose.title", captionKey: "foodPref.allergen.lactose.caption" },
  { id: "Gluten", titleKey: "foodPref.allergen.gluten.title", captionKey: "foodPref.allergen.gluten.caption" },
  { id: "Nuts", titleKey: "foodPref.allergen.nuts.title", captionKey: "foodPref.allergen.nuts.caption" },
  { id: "Seafood", titleKey: "foodPref.allergen.seafood.title", captionKey: "foodPref.allergen.seafood.caption" },
  { id: "Eggs", titleKey: "foodPref.allergen.eggs.title", captionKey: "foodPref.allergen.eggs.caption" },
] as const;

const STANDARD_IDS = new Set<string>(STANDARD_ALLERGENS.map((item) => item.id.toLowerCase()));

export default function FoodPreferencesScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const personalization = useOnboardingStore((state) => state.personalization);
  const savePersonalization = useOnboardingStore((state) => state.savePersonalization);

  const [dietType, setDietType] = useState<string>(personalization.dietType || "Omnivore");
  const [cookingSkill, setCookingSkill] = useState<"Low" | "Middle" | "High">(
    personalization.cookingSkill || "Middle"
  );
  const [selectedStandardAllergens, setSelectedStandardAllergens] = useState<string[]>(() =>
    personalization.allergies.filter((item) => STANDARD_IDS.has(item.trim().toLowerCase()))
  );
  const [avoidedIngredients, setAvoidedIngredients] = useState<string[]>(() =>
    personalization.allergies.filter((item) => !STANDARD_IDS.has(item.trim().toLowerCase()))
  );
  const [customInput, setCustomInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const combinedAllergies = useMemo(() => {
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const item of [...selectedStandardAllergens, ...avoidedIngredients]) {
      const clean = item.trim();
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      merged.push(clean);
    }
    return merged;
  }, [selectedStandardAllergens, avoidedIngredients]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/settings" as any);
    }
  };

  const toggleStandardAllergen = (id: string) => {
    setSaveStatus(null);
    setSelectedStandardAllergens((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAddAvoidedIngredient = () => {
    const clean = customInput.trim().replace(/\s+/g, " ");
    setInputError(null);
    setSaveStatus(null);
    if (clean.length < 3) {
      setInputError(t("foodPref.errMinChars"));
      return;
    }
    if (clean.length > 48) {
      setInputError(t("foodPref.errMaxChars"));
      return;
    }
    const lower = clean.toLowerCase();
    const matchedStandard = STANDARD_ALLERGENS.find((item) => item.id.toLowerCase() === lower);
    if (matchedStandard) {
      if (!selectedStandardAllergens.includes(matchedStandard.id)) {
        setSelectedStandardAllergens((prev) => [...prev, matchedStandard.id]);
      }
      setCustomInput("");
      return;
    }
    if (avoidedIngredients.some((item) => item.toLowerCase() === lower)) {
      setInputError(t("foodPref.errDuplicate"));
      return;
    }
    if (avoidedIngredients.length >= 25) {
      setInputError(t("foodPref.errMaxItems"));
      return;
    }
    setAvoidedIngredients((prev) => [...prev, clean]);
    setCustomInput("");
  };

  const handleRemoveAvoidedIngredient = (target: string) => {
    setSaveStatus(null);
    setAvoidedIngredients((prev) => prev.filter((item) => item !== target));
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveStatus(null);

    const res = await savePersonalization({
      dietType,
      cookingSkill,
      allergies: combinedAllergies,
    });

    setIsSaving(false);
    if (!res.success) {
      setSaveStatus({
        tone: "err",
        text: res.error || t("foodPref.errSave"),
      });
      return;
    }

    const plannerState = useMealPlannerStore.getState();
    if (!plannerState.activePlan && !plannerState.hasUnsavedChanges) {
      useMealPlannerStore.setState((state) => ({
        preferences: {
          ...state.preferences,
          allergies: combinedAllergies,
          dietaryRestrictions: dietType && dietType !== "Omnivore" ? [dietType] : [],
        },
      }));
    }

    void queryClient.invalidateQueries({ queryKey: RECIPES_QUERY_KEY });

    setSaveStatus({
      tone: "ok",
      text: t("foodPref.saveSuccess"),
    });
  };

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header onBack={handleBack} title={t("foodPref.title")} />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 72 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View className="gap-4">
          {/* Diet Type */}
          <FadeInView index={0}>
            <Surface>
              <AppText weight="semibold" className="text-[16px] text-ink mb-2.5">
                {t("foodPref.dietSection")}
              </AppText>
              <View className="gap-2">
                {DIET_OPTIONS.map((item) => (
                  <ChoiceTile
                    key={item.id}
                    title={t(item.titleKey)}
                    caption={t(item.captionKey)}
                    selected={dietType === item.id}
                    onPress={() => {
                      setSaveStatus(null);
                      setDietType(item.id);
                    }}
                  />
                ))}
              </View>
            </Surface>
          </FadeInView>

          {/* Standard Allergies */}
          <FadeInView index={1}>
            <Surface>
              <View className="flex-row items-center justify-between mb-2.5">
                <AppText weight="semibold" className="text-[16px] text-ink">
                  {t("foodPref.allergySection")}
                </AppText>
                <PressableScale
                  onPress={() => {
                    setSaveStatus(null);
                    setSelectedStandardAllergens([]);
                  }}
                  className="min-h-[44px] px-2.5 justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("foodPref.resetAllergyA11y")}
                >
                  <AppText weight="semibold" className="text-xs text-primary-text">
                    {t("foodPref.resetAllergy")}
                  </AppText>
                </PressableScale>
              </View>
              <View className="gap-2">
                {STANDARD_ALLERGENS.map((item) => (
                  <ChoiceTile
                    key={item.id}
                    multi
                    title={t(item.titleKey)}
                    caption={t(item.captionKey)}
                    selected={selectedStandardAllergens.includes(item.id)}
                    onPress={() => toggleStandardAllergen(item.id)}
                  />
                ))}
              </View>
            </Surface>
          </FadeInView>

          {/* Custom Avoided Ingredients */}
          <FadeInView index={2}>
            <Surface>
              <AppText weight="semibold" className="text-[16px] text-ink">
                {t("foodPref.avoidedTitle")}
              </AppText>
              <AppText weight="medium" className="text-[12.5px] text-muted mt-1 mb-3 leading-snug">
                {t("foodPref.avoidedCaption")}
              </AppText>

              <View className="flex-row gap-2 items-center">
                <TextInput
                  value={customInput}
                  onChangeText={(text) => {
                    setCustomInput(text);
                    if (inputError) setInputError(null);
                  }}
                  placeholder={t("foodPref.avoidedPlaceholder")}
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  returnKeyType="done"
                  onSubmitEditing={handleAddAvoidedIngredient}
                  className="flex-1 h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-sm"
                  style={{ fontFamily: "Urbanist-SemiBold", includeFontPadding: false }}
                  accessibilityLabel={t("foodPref.avoidedInputA11y")}
                />
                <RingButton
                  icon="plus"
                  variant="solid"
                  size="md"
                  onPress={handleAddAvoidedIngredient}
                  accessibilityLabel={t("foodPref.addBtnA11y")}
                />
              </View>

              {inputError && (
                <AppText weight="semibold" className="text-xs text-bad mt-2">
                  {inputError}
                </AppText>
              )}

              {avoidedIngredients.length > 0 ? (
                <View className="flex-row flex-wrap gap-2 mt-3">
                  {avoidedIngredients.map((item) => (
                    <PressableScale
                      key={item}
                      onPress={() => handleRemoveAvoidedIngredient(item)}
                      className="min-h-[44px] px-3.5 rounded-full bg-selected border border-selected-line flex-row items-center gap-2"
                      accessibilityRole="button"
                      accessibilityLabel={t("foodPref.removeAvoidedA11y", { item })}
                    >
                      <AppText weight="semibold" className="text-xs text-primary-dark">
                        {item}
                      </AppText>
                      <LineIcon name="close" size={14} color={colors.blockMintFg} strokeWidth={2.2} />
                    </PressableScale>
                  ))}
                </View>
              ) : (
                <AppText weight="medium" className="text-xs text-muted mt-3">
                  {t("foodPref.avoidedEmpty")}
                </AppText>
              )}
            </Surface>
          </FadeInView>

          {/* Cooking Skill */}
          <FadeInView index={3}>
            <Surface>
              <AppText weight="semibold" className="text-[16px] text-ink mb-2.5">
                {t("foodPref.cookingSection")}
              </AppText>
              <View className="gap-2">
                {COOKING_OPTIONS.map((item) => (
                  <ChoiceTile
                    key={item.id}
                    title={t(item.titleKey)}
                    caption={t(item.captionKey)}
                    selected={cookingSkill === item.id}
                    onPress={() => {
                      setSaveStatus(null);
                      setCookingSkill(item.id);
                    }}
                  />
                ))}
              </View>
            </Surface>
          </FadeInView>

          {saveStatus && (
            <View
              className={`p-3.5 rounded-[18px] border ${
                saveStatus.tone === "ok"
                  ? "bg-primary-light border-selected-line"
                  : "bg-bad-soft border-bad/30"
              }`}
            >
              <AppText
                weight="semibold"
                className={`text-xs leading-relaxed ${
                  saveStatus.tone === "ok" ? "text-primary-text" : "text-bad"
                }`}
              >
                {saveStatus.text}
              </AppText>
            </View>
          )}

          <View className="pt-1">
            <PillButton
              label={isSaving ? t("foodPref.savingBtn") : t("foodPref.saveBtn")}
              variant="primary"
              onPress={() => void handleSave()}
              disabled={isSaving}
              accessibilityLabel={t("foodPref.saveBtnA11y")}
            />
          </View>
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}
