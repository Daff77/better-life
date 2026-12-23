import { useTheme } from "@/components/ThemeProvider";
import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  AnimatedNumber,
  AppText,
  Button,
  FadeInView,
  FlowScreen,
  FlowTitle,
  FormAlert,
  Surface,
  CardHead,
  ColorBlock,
  MixBar,
  ListRow,
  RowIcon,
  LineIcon,
} from "@/components/ui";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { Mascot } from "@/components/ui/Mascot";
import { useTranslation, type TranslationKey } from "@/lib/i18n";

const GOAL_KEYS: Record<string, TranslationKey> = {
  "Eat balanced": "goals.eatBalanced",
  "Lose weight": "goals.loseWeight",
  "Gain muscle": "goals.gainMuscle",
};

const SKILL_KEYS: Record<string, TranslationKey> = {
  Low: "foodPref.skill.low.title",
  Middle: "foodPref.skill.middle.title",
  High: "foodPref.skill.high.title",
};

const DIET_KEYS: Record<string, TranslationKey> = {
  Omnivore: "foodPref.diet.omnivore.title",
  Mediterranean: "foodPref.diet.mediterranean.title",
  Pescatarian: "foodPref.diet.pescatarian.title",
  Vegetarian: "foodPref.diet.vegetarian.title",
  Vegan: "foodPref.diet.vegan.title",
};

const ALLERGY_KEYS: Record<string, TranslationKey> = {
  lactose: "foodPref.allergen.lactose.title",
  gluten: "foodPref.allergen.gluten.title",
  nuts: "foodPref.allergen.nuts.title",
  seafood: "foodPref.allergen.seafood.title",
  eggs: "foodPref.allergen.eggs.title",
};

export default function PersonalizedPlanScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { t, localeTag } = useTranslation();
  const personalization = useOnboardingStore((state) => state.personalization);
  const completeOnboarding = useOnboardingStore((state) => state.completeOnboarding);
  const [isCompleting, setIsCompleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStartJourney = async () => {
    if (isCompleting) return;
    setError(null);
    setIsCompleting(true);
    try {
      await completeOnboarding();
      router.replace("/(app)/(tabs)");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("onboarding.plan.errSave"));
    } finally {
      setIsCompleting(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(onboarding)");
    }
  };

  const getGoalExplanation = () => {
    switch (personalization.goal) {
      case "Lose weight":
        return t("onboarding.plan.goalLose");
      case "Gain muscle":
        return t("onboarding.plan.goalGain");
      case "Eat balanced":
      default:
        return t("onboarding.plan.goalBalanced");
    }
  };

  const formatAllergyLabel = (item: string) => {
    const key = ALLERGY_KEYS[item.trim().toLowerCase()];
    return key ? t(key) : item;
  };

  const targetCalories = personalization.targetCalories || 2000;
  const bmr = personalization.bmr || Math.round(targetCalories * 0.74);
  const tdee = personalization.tdee || targetCalories;
  const proteinGrams = personalization.targetProteinGrams || Math.round((targetCalories * 0.25) / 4);
  const carbGrams = personalization.targetCarbGrams || Math.round((targetCalories * 0.5) / 4);
  const fatGrams = personalization.targetFatGrams || Math.round((targetCalories * 0.25) / 9);

  return (
    <FlowScreen
      onBack={handleBack}
      step={{ current: 8, total: 8 }}
      footer={
        <Button
          title={isCompleting ? t("onboarding.plan.starting") : t("onboarding.plan.startBtn")}
          size="lg"
          loading={isCompleting}
          onPress={handleStartJourney}
          accessibilityLabel={t("onboarding.plan.startA11y")}
        />
      }
    >
      <FormAlert message={error} />
      <FadeInView index={0}>
        <View className="flex-row items-start gap-2">
          <View className="flex-1 min-w-0">
            <FlowTitle
              eyebrow={t("onboarding.plan.eyebrow")}
              title={t("onboarding.plan.title")}
              caption={getGoalExplanation()}
            />
          </View>
          <Mascot pose="celebrate" size={80} motion="celebrate" />
        </View>
      </FadeInView>

      <View className="gap-4">
        {/* Hero Calorie Target Card */}
        <FadeInView index={1}>
          <ColorBlock tone="green">
            <View className="flex-row justify-between items-center mb-1.5">
              <AppText
                weight="bold"
                className="text-[11.5px] uppercase tracking-wider"
                style={{ color: colors.blockGreenFg, opacity: 0.8 }}
              >
                {t("onboarding.plan.dailyTargetTitle")}
              </AppText>
              <View
                className="px-2.5 py-0.5 rounded-full"
                style={{
                  backgroundColor: isDark
                    ? "rgba(11, 25, 20, 0.14)"
                    : "rgba(255, 255, 255, 0.15)",
                }}
              >
                <AppText
                  weight="semibold"
                  className="text-[11px]"
                  style={{ color: colors.blockGreenFg }}
                >
                  {GOAL_KEYS[personalization.goal] ? t(GOAL_KEYS[personalization.goal]) : personalization.goal}
                </AppText>
              </View>
            </View>

            <View className="my-1.5">
              <View className="flex-row items-baseline">
                <AnimatedNumber
                  value={targetCalories}
                  animateOnMount
                  formatValue={(v) => Math.round(v).toLocaleString(localeTag)}
                  weight="bold"
                  className="text-[44px]"
                  style={{
                    fontVariant: ["tabular-nums"],
                    letterSpacing: -1.2,
                    lineHeight: 48,
                    color: colors.blockGreenFg,
                  }}
                />
                <AppText
                  weight="medium"
                  className="text-[15px] ml-2"
                  style={{ color: colors.blockGreenFg, opacity: 0.85 }}
                >
                  {t("onboarding.plan.perDayUnit")}
                </AppText>
              </View>
              <AppText
                weight="regular"
                className="text-[12px] mt-1"
                style={{ color: colors.blockGreenSub }}
              >
                {t("onboarding.plan.bmrNote")}
              </AppText>
            </View>

            <View
              className="flex-row flex-wrap gap-x-4 gap-y-3 pt-3 mt-2.5 border-t"
              style={{
                borderTopColor: isDark
                  ? "rgba(11, 25, 20, 0.2)"
                  : "rgba(255, 255, 255, 0.2)",
              }}
            >
              <View className="min-w-[84px] flex-1">
                <AppText
                  weight="regular"
                  className="text-[11px]"
                  style={{ color: colors.blockGreenSub }}
                >
                  BMR
                </AppText>
                <AppText
                  weight="semibold"
                  className="text-[14px] mt-0.5"
                  style={{ fontVariant: ["tabular-nums"], color: colors.blockGreenFg }}
                >
                  {bmr.toLocaleString(localeTag)} kcal
                </AppText>
              </View>
              <View className="min-w-[84px] flex-1">
                <AppText
                  weight="regular"
                  className="text-[11px]"
                  style={{ color: colors.blockGreenSub }}
                >
                  TDEE
                </AppText>
                <AppText
                  weight="semibold"
                  className="text-[14px] mt-0.5"
                  style={{ fontVariant: ["tabular-nums"], color: colors.blockGreenFg }}
                >
                  {tdee.toLocaleString(localeTag)} kcal
                </AppText>
              </View>
              <View className="min-w-[100px]">
                <AppText
                  weight="regular"
                  className="text-[11px]"
                  style={{ color: colors.blockGreenSub }}
                >
                  {t("onboarding.plan.targetWeightShort")}
                </AppText>
                <AppText
                  weight="semibold"
                  className="text-[14px] mt-0.5"
                  style={{
                    fontVariant: ["tabular-nums"],
                    color: isDark ? colors.blockOnAmber : colors.blockAmberSolid,
                  }}
                >
                  {personalization.weight}kg → {personalization.targetWeight || personalization.weight}kg
                </AppText>
              </View>
            </View>
          </ColorBlock>
        </FadeInView>

        {/* Macronutrient Recommendations */}
        <FadeInView index={2}>
          <Surface>
            <CardHead
              title={t("onboarding.plan.macroCardTitle")}
            />

            <MixBar
              height={12}
              segments={[
                { key: "p", value: 25, color: colors.macroProtein },
                { key: "c", value: 50, color: colors.macroCarbs },
                { key: "f", value: 25, color: colors.macroFat },
              ]}
            />

            <View className="mt-2">
              <ListRow
                first
                left={
                  <RowIcon tone="green">
                    <LineIcon name="flame" size={15} color={colors.primary} />
                  </RowIcon>
                }
                title={t("onboarding.plan.proteinPct")}
                right={
                  <AppText
                    weight="bold"
                    className="text-[15px] text-primary-text"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {proteinGrams} g
                  </AppText>
                }
              />
              <ListRow
                left={
                  <RowIcon tone="amber">
                    <LineIcon name="sparkle" size={15} color={colors.warn} />
                  </RowIcon>
                }
                title={t("onboarding.plan.carbsPct")}
                right={
                  <AppText
                    weight="bold"
                    className="text-[15px] text-ink"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {carbGrams} g
                  </AppText>
                }
              />
              <ListRow
                last
                left={
                  <RowIcon tone="soft">
                    <LineIcon name="heart" size={15} color={colors.ink} />
                  </RowIcon>
                }
                title={t("onboarding.plan.fatPct")}
                right={
                  <AppText
                    weight="bold"
                    className="text-[15px] text-ink"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {fatGrams} g
                  </AppText>
                }
              />
            </View>
          </Surface>
        </FadeInView>

        {/* Personal Dietary & Skill Profile */}
        <FadeInView index={3}>
          <Surface>
            <CardHead
              title={t("onboarding.plan.prefCardTitle")}
            />
            <ListRow
              first
              left={
                <RowIcon tone="green">
                  <LineIcon name="leaf" size={15} color={colors.primary} />
                </RowIcon>
              }
              title={t("onboarding.plan.dietLabel")}
              right={
                <AppText weight="semibold" className="text-[13px] text-primary-text">
                  {DIET_KEYS[personalization.dietType] ? t(DIET_KEYS[personalization.dietType]) : (personalization.dietType || t("foodPref.diet.omnivore.title"))}
                </AppText>
              }
            />
            <ListRow
              left={
                <RowIcon tone="soft">
                  <LineIcon name="utensils" size={15} color={colors.ink} />
                </RowIcon>
              }
              title={t("onboarding.plan.skillLabel")}
              right={
                <AppText weight="semibold" className="text-[13px] text-ink">
                  {SKILL_KEYS[personalization.cookingSkill] ? t(SKILL_KEYS[personalization.cookingSkill]) : personalization.cookingSkill}
                </AppText>
              }
            />
            <ListRow
              last
              left={
                <RowIcon tone="amber">
                  <LineIcon name="shield" size={15} color={colors.warn} />
                </RowIcon>
              }
              title={t("onboarding.plan.allergiesLabel")}
              right={
                <AppText weight="semibold" className="text-[13px] text-ink text-right max-w-[56%]">
                  {personalization.allergies && personalization.allergies.length > 0
                    ? personalization.allergies.map(formatAllergyLabel).join(", ")
                    : t("onboarding.plan.noAllergies")}
                </AppText>
              }
            />
          </Surface>
        </FadeInView>
      </View>
    </FlowScreen>
  );
}
