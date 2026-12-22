import { ageOn, birthDateKey } from "@better-life/shared";
import React, { useMemo, useState } from "react";
import { calculateBmi } from "@/lib/bmi";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  AppText,
  Button,
  FadeInView,
  FlowScreen,
  FlowTitle,
  TextField,
  ChoiceTile,
  FormAlert,
  LineIcon,
  ModalSheet,
  PressableScale,
  Surface,
} from "@/components/ui";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import {
  IconRenderer,
  FemaleIconSvg,
  MaleIconSvg,
} from "@/constants/Assets";
import { useTheme } from "@/components/ThemeProvider";
import { getBirthMonthOptions, validateBirthDate } from "@/lib/birthDate";
import { useTranslation } from "@/lib/i18n";

const TOTAL_STEPS = 8;

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t, language } = useTranslation();
  const monthOptions = useMemo(() => getBirthMonthOptions(language), [language]);
  const personalization = useOnboardingStore((state) => state.personalization);
  const savePersonalization = useOnboardingStore((state) => state.savePersonalization);

  // Steps 1..7 are input steps; Step 8 is the Personalized Results screen (/(onboarding)/plan)
  const [currentStep, setCurrentStep] = useState(1);
  const [stepDir, setStepDir] = useState<1 | -1>(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Step 1: Main Goal
  const [goal, setGoal] = useState<"Eat balanced" | "Lose weight" | "Gain muscle">(
    personalization.goal
  );

  // Step 2: Weight, Target Weight & Height
  const [weight, setWeight] = useState(personalization.weight.toString());
  const [targetWeight, setTargetWeight] = useState(
    (personalization.targetWeight || personalization.weight || 65).toString()
  );
  const [height, setHeight] = useState(personalization.height.toString());

  // Step 3: Gender
  const [gender, setGender] = useState<"Female" | "Male">(personalization.gender);

  // Step 4: Birth Date
  const [birthDay, setBirthDay] = useState(personalization.birthDate.day.toString());
  const [birthMonth, setBirthMonth] = useState(() => {
    const date = birthDateKey(personalization.birthDate);
    return date ? getBirthMonthOptions("en")[Number(date.slice(5, 7)) - 1]?.value ?? "June" : "June";
  });
  const [birthYear, setBirthYear] = useState(personalization.birthDate.year.toString());
  const [showMonthPicker, setShowMonthPicker] = useState(false);

  // Step 5: Cooking Skill Level
  const [cookingSkill, setCookingSkill] = useState<"Low" | "Middle" | "High">(
    personalization.cookingSkill
  );

  // Step 6: Diet Type
  const [dietType, setDietType] = useState(personalization.dietType || "Omnivore");

  // Step 7: Food Allergies & Intolerances
  const [allergies, setAllergies] = useState<string[]>(personalization.allergies || []);

  // The birth date is entered later, so show the measurement only here.
  const bmi = calculateBmi(Number(weight), Number(height));

  // Live Age calculation for Step 4
  const calculatedAge = ageOn({ day: Number(birthDay), month: birthMonth, year: Number(birthYear) });
  const selectedMonthLabel =
    monthOptions.find((m) => m.value.toLowerCase() === birthMonth.trim().toLowerCase())?.label ||
    birthMonth;

  const validateCurrentStep = (): boolean => {
    setStepError(null);
    switch (currentStep) {
      case 1:
        if (!goal) {
          setStepError(t("onboarding.errGoal"));
          return false;
        }
        return true;
      case 2: {
        const w = Number(weight);
        const tw = Number(targetWeight);
        const h = Number(height);
        if (isNaN(w) || w < 30 || w > 300) {
          setStepError(t("onboarding.errWeight"));
          return false;
        }
        if (isNaN(tw) || tw < 30 || tw > 300) {
          setStepError(t("onboarding.errTargetWeight"));
          return false;
        }
        if (isNaN(h) || h < 100 || h > 250) {
          setStepError(t("onboarding.errHeight"));
          return false;
        }
        return true;
      }
      case 3:
        if (!gender) {
          setStepError(t("onboarding.errGender"));
          return false;
        }
        return true;
      case 4: {
        const d = parseInt(birthDay, 10);
        const y = parseInt(birthYear, 10);
        const check = validateBirthDate({ day: d, month: birthMonth, year: y }, new Date(), language);
        if (!check.valid) {
          setStepError(check.error);
          return false;
        }
        return true;
      }
      case 5:
        if (!cookingSkill) {
          setStepError(t("onboarding.errSkill"));
          return false;
        }
        return true;
      case 6:
        if (!dietType) {
          setStepError(t("onboarding.errDiet"));
          return false;
        }
        return true;
      case 7:
        return true;
      default:
        return true;
    }
  };

  const handleNext = async () => {
    if (isSaving || !validateCurrentStep()) return;
    if (currentStep < 7) {
      setStepDir(1);
      setCurrentStep(currentStep + 1);
      return;
    }

    const payload = {
      goal,
      weight: Number(weight),
      targetWeight: Number(targetWeight),
      height: Number(height),
      gender,
      birthDate: {
        day: Number(birthDay),
        month: birthMonth,
        year: Number(birthYear),
      },
      cookingSkill,
      dietType,
      allergies,
    };
    setIsSaving(true);
    try {
      const result = await savePersonalization(payload);
      if (!result.success) {
        setStepError(result.error || t("onboarding.errSave"));
        return;
      }
      router.push("/(onboarding)/plan");
    } catch {
      setStepError(t("onboarding.errSave"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleBack = () => {
    if (isSaving) return;
    setStepError(null);
    if (currentStep > 1) {
      setStepDir(-1);
      setCurrentStep(currentStep - 1);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(auth)/get-started");
    }
  };

  const toggleAllergy = (name: string) => {
    if (allergies.includes(name)) {
      setAllergies(allergies.filter((a) => a !== name));
    } else {
      setAllergies([...allergies, name]);
    }
  };

  const adjustMetric = (
    currentVal: string,
    delta: number,
    min: number,
    max: number,
    setter: (v: string) => void
  ) => {
    const parsed = parseFloat(currentVal) || min;
    const next = Math.max(min, Math.min(max, Math.round((parsed + delta) * 10) / 10));
    setter(String(next));
    if (stepError) setStepError(null);
  };

  return (
    <FlowScreen
      onBack={handleBack}
      step={{ current: currentStep, total: TOTAL_STEPS }}
      footer={
        <Button
          title={
            currentStep === 7
              ? isSaving
                ? t("onboarding.btnCalculating")
                : t("onboarding.btnSeePlan")
              : t("onboarding.btnContinue")
          }
          size="lg"
          loading={isSaving}
          onPress={handleNext}
          accessibilityLabel={
            currentStep === 7 ? t("onboarding.btnSeePlanA11y") : t("onboarding.btnContinueA11y")
          }
        />
      }
    >
      <FormAlert message={stepError} />

      {/* STEP 1: MAIN GOAL */}
      {currentStep === 1 && (
        <FadeInView key="onboard-step-1" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("onboarding.step1.eyebrow")}
            title={t("onboarding.step1.title")}
            caption={t("onboarding.step1.caption")}
          />

          <View className="gap-3">
            <ChoiceTile
              title={t("onboarding.step1.balancedTitle")}
              caption={t("onboarding.step1.balancedCaption")}
              leading={
                <View className="w-11 h-11 rounded-2xl bg-primary-light items-center justify-center">
                  <LineIcon name="leaf" size={20} color={colors.primaryText} />
                </View>
              }
              selected={goal === "Eat balanced"}
              onPress={() => setGoal("Eat balanced")}
            />

            <ChoiceTile
              title={t("onboarding.step1.loseTitle")}
              caption={t("onboarding.step1.loseCaption")}
              leading={
                <View className="w-11 h-11 rounded-2xl bg-warn-soft items-center justify-center">
                  <LineIcon name="flame" size={20} color={colors.warn} />
                </View>
              }
              selected={goal === "Lose weight"}
              onPress={() => setGoal("Lose weight")}
            />

            <ChoiceTile
              title={t("onboarding.step1.gainTitle")}
              caption={t("onboarding.step1.gainCaption")}
              leading={
                <View className="w-11 h-11 rounded-2xl bg-info-soft items-center justify-center">
                  <LineIcon name="target" size={20} color={colors.info} />
                </View>
              }
              selected={goal === "Gain muscle"}
              onPress={() => setGoal("Gain muscle")}
            />
          </View>
        </FadeInView>
      )}

      {/* STEP 2: WEIGHT AND HEIGHT */}
      {currentStep === 2 && (
        <FadeInView key="onboard-step-2" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("onboarding.step2.eyebrow")}
            title={t("onboarding.step2.title")}
            caption={t("onboarding.step2.caption")}
          />

          <View className="gap-4">
            {/* Weight Card */}
            <Surface>
              <View className="flex-row items-center justify-between gap-2 mb-2.5">
                <View className="flex-row items-center gap-2 flex-1 min-w-0">
                  <View className="w-8 h-8 rounded-full bg-primary-light items-center justify-center flex-shrink-0">
                    <LineIcon name="scale" size={16} color={colors.primaryText} />
                  </View>
                  <AppText weight="semibold" numberOfLines={1} className="text-[15px] text-ink flex-1">
                    {t("onboarding.step2.weight")}
                  </AppText>
                </View>
                <AppText weight="medium" className="text-[12px] text-muted flex-shrink-0">
                  30–300 kg
                </AppText>
              </View>

              <View className="flex-row items-center gap-3">
                <PressableScale
                  onPress={() => adjustMetric(weight, -1, 30, 300, setWeight)}
                  pressedScale={0.93}
                  className="w-12 h-12 rounded-2xl bg-card-2 border border-line items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("onboarding.step2.weightMinusA11y")}
                >
                  <LineIcon name="minus" size={18} color={colors.ink} />
                </PressableScale>

                <View className="flex-1">
                  <TextField
                    label=""
                    big
                    suffix="kg"
                    value={weight}
                    onChangeText={(val) => {
                      setWeight(val.replace(",", ".").replace(/[^0-9.]/g, ""));
                      if (stepError) setStepError(null);
                    }}
                    keyboardType="numeric"
                    placeholder="65"
                    accessibilityLabel={t("onboarding.step2.weightInputA11y")}
                  />
                </View>

                <PressableScale
                  onPress={() => adjustMetric(weight, 1, 30, 300, setWeight)}
                  pressedScale={0.93}
                  className="w-12 h-12 rounded-2xl bg-card-2 border border-line items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("onboarding.step2.weightPlusA11y")}
                >
                  <LineIcon name="plus" size={18} color={colors.ink} />
                </PressableScale>
              </View>
            </Surface>

            {/* Target Weight Card */}
            <Surface>
              <View className="flex-row items-center justify-between gap-2 mb-2.5">
                <View className="flex-row items-center gap-2 flex-1 min-w-0">
                  <View className="w-8 h-8 rounded-full bg-primary-light items-center justify-center flex-shrink-0">
                    <LineIcon name="target" size={16} color={colors.primaryText} />
                  </View>
                  <AppText weight="semibold" numberOfLines={1} className="text-[15px] text-ink flex-1">
                    {t("onboarding.step2.targetWeight")}
                  </AppText>
                </View>
                <AppText weight="medium" className="text-[12px] text-muted flex-shrink-0">
                  30–300 kg
                </AppText>
              </View>

              <View className="flex-row items-center gap-3">
                <PressableScale
                  onPress={() => adjustMetric(targetWeight, -1, 30, 300, setTargetWeight)}
                  pressedScale={0.93}
                  className="w-12 h-12 rounded-2xl bg-card-2 border border-line items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("onboarding.step2.targetMinusA11y")}
                >
                  <LineIcon name="minus" size={18} color={colors.ink} />
                </PressableScale>

                <View className="flex-1">
                  <TextField
                    label=""
                    big
                    suffix="kg"
                    value={targetWeight}
                    onChangeText={(val) => {
                      setTargetWeight(val.replace(",", ".").replace(/[^0-9.]/g, ""));
                      if (stepError) setStepError(null);
                    }}
                    keyboardType="numeric"
                    placeholder="60"
                    accessibilityLabel={t("onboarding.step2.targetInputA11y")}
                  />
                </View>

                <PressableScale
                  onPress={() => adjustMetric(targetWeight, 1, 30, 300, setTargetWeight)}
                  pressedScale={0.93}
                  className="w-12 h-12 rounded-2xl bg-card-2 border border-line items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("onboarding.step2.targetPlusA11y")}
                >
                  <LineIcon name="plus" size={18} color={colors.ink} />
                </PressableScale>
              </View>
            </Surface>

            {/* Height Card */}
            <Surface>
              <View className="flex-row items-center justify-between gap-2 mb-2.5">
                <View className="flex-row items-center gap-2 flex-1 min-w-0">
                  <View className="w-8 h-8 rounded-full bg-primary-light items-center justify-center flex-shrink-0">
                    <LineIcon name="ruler" size={16} color={colors.primaryText} />
                  </View>
                  <AppText weight="semibold" numberOfLines={1} className="text-[15px] text-ink flex-1">
                    {t("onboarding.step2.height")}
                  </AppText>
                </View>
                <AppText weight="medium" className="text-[12px] text-muted flex-shrink-0">
                  100–250 cm
                </AppText>
              </View>

              <View className="flex-row items-center gap-3">
                <PressableScale
                  onPress={() => adjustMetric(height, -1, 100, 250, setHeight)}
                  pressedScale={0.93}
                  className="w-12 h-12 rounded-2xl bg-card-2 border border-line items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("onboarding.step2.heightMinusA11y")}
                >
                  <LineIcon name="minus" size={18} color={colors.ink} />
                </PressableScale>

                <View className="flex-1">
                  <TextField
                    label=""
                    big
                    suffix="cm"
                    value={height}
                    onChangeText={(val) => {
                      setHeight(val.replace(",", ".").replace(/[^0-9.]/g, ""));
                      if (stepError) setStepError(null);
                    }}
                    keyboardType="numeric"
                    placeholder="170"
                    accessibilityLabel={t("onboarding.step2.heightInputA11y")}
                  />
                </View>

                <PressableScale
                  onPress={() => adjustMetric(height, 1, 100, 250, setHeight)}
                  pressedScale={0.93}
                  className="w-12 h-12 rounded-2xl bg-card-2 border border-line items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("onboarding.step2.heightPlusA11y")}
                >
                  <LineIcon name="plus" size={18} color={colors.ink} />
                </PressableScale>
              </View>
            </Surface>

            {bmi !== null && (
              <FadeInView duration={220} translateY={4}>
                <View className="flex-row items-center justify-between gap-2 px-4 py-3 rounded-[16px] bg-card border border-line">
                  <View className="flex-1 min-w-0">
                    <AppText weight="semibold" className="text-[13px] text-ink">
                      {t("onboarding.step2.bmiLabel")}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <AppText
                      weight="bold"
                      className="text-[18px] text-ink"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {bmi.toFixed(1)} {t("bmi.unit")}
                    </AppText>
                  </View>
                </View>
              </FadeInView>
            )}
          </View>
        </FadeInView>
      )}

      {/* STEP 3: GENDER */}
      {currentStep === 3 && (
        <FadeInView key="onboard-step-3" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("onboarding.step3.eyebrow")}
            title={t("onboarding.step3.title")}
            caption={t("onboarding.step3.caption")}
          />

          <View className="gap-3.5">
            <ChoiceTile
              title={t("gender.female")}
              leading={
                <View className="w-11 h-11 rounded-2xl bg-primary-light items-center justify-center">
                  <FemaleIconSvg size={22} color={colors.primaryText} strokeWidth={2.3} />
                </View>
              }
              selected={gender === "Female"}
              onPress={() => setGender("Female")}
            />

            <ChoiceTile
              title={t("gender.male")}
              leading={
                <View className="w-11 h-11 rounded-2xl bg-primary-light items-center justify-center">
                  <MaleIconSvg size={22} color={colors.primaryText} strokeWidth={2.3} />
                </View>
              }
              selected={gender === "Male"}
              onPress={() => setGender("Male")}
            />
          </View>
        </FadeInView>
      )}

      {/* STEP 4: BIRTH DATE */}
      {currentStep === 4 && (
        <FadeInView key="onboard-step-4" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("onboarding.step4.eyebrow")}
            title={t("onboarding.step4.title")}
            caption={t("onboarding.step4.caption")}
          />

          <View className="flex-row gap-2">
            <View className="flex-[0.9] min-w-0">
              <TextField
                label={t("onboarding.step4.dayLabel")}
                placeholder="15"
                value={birthDay}
                onChangeText={(val) => {
                  setBirthDay(val.replace(/[^0-9]/g, "").slice(0, 2));
                  if (stepError) setStepError(null);
                }}
                keyboardType="number-pad"
                maxLength={2}
                accessibilityLabel={t("onboarding.step4.dayA11y")}
              />
            </View>

            <View className="flex-[1.5] min-w-0">
              <AppText weight="semibold" className="text-[13.5px] text-ink-2 mb-2">
                {t("onboarding.step4.monthLabel")}
              </AppText>
              <PressableScale
                onPress={() => setShowMonthPicker(true)}
                pressedScale={0.98}
                className="h-[54px] px-3 rounded-[16px] bg-card border border-line-2 flex-row items-center justify-between gap-1"
                accessibilityRole="button"
                accessibilityLabel={t("onboarding.step4.monthPickA11y", { month: selectedMonthLabel })}
              >
                <AppText weight="semibold" className="text-[15px] text-ink flex-1 min-w-0" numberOfLines={1}>
                  {selectedMonthLabel}
                </AppText>
                <LineIcon name="chevronDown" size={16} color={colors.muted} />
              </PressableScale>
            </View>

            <View className="flex-[1.15] min-w-0">
              <TextField
                label={t("onboarding.step4.yearLabel")}
                placeholder="2000"
                value={birthYear}
                onChangeText={(val) => {
                  setBirthYear(val.replace(/[^0-9]/g, "").slice(0, 4));
                  if (stepError) setStepError(null);
                }}
                keyboardType="number-pad"
                maxLength={4}
                accessibilityLabel={t("onboarding.step4.yearA11y")}
              />
            </View>
          </View>

          {calculatedAge !== null && (
            <FadeInView duration={220} translateY={4}>
              <View className="mt-4 px-4 py-3 rounded-[16px] bg-primary-light flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <LineIcon name="calendar" size={17} color={colors.primaryText} />
                  <AppText weight="semibold" className="text-[13.5px] text-primary-text">
                    {t("onboarding.step4.ageLabel")}
                  </AppText>
                </View>
                <AppText
                  weight="bold"
                  className="text-[15px] text-primary-text"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("common.yearsFull", { count: calculatedAge })}
                </AppText>
              </View>
            </FadeInView>
          )}
        </FadeInView>
      )}

      {/* STEP 5: COOKING SKILL LEVEL */}
      {currentStep === 5 && (
        <FadeInView key="onboard-step-5" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("onboarding.step5.eyebrow")}
            title={t("onboarding.step5.title")}
            caption={t("onboarding.step5.caption")}
          />

          <View className="gap-3">
            <ChoiceTile
              title={t("foodPref.skill.low.title")}
              caption={t("foodPref.skill.low.caption")}
              leading={<IconRenderer name="Clock" size={24} />}
              selected={cookingSkill === "Low"}
              onPress={() => setCookingSkill("Low")}
            />

            <ChoiceTile
              title={t("foodPref.skill.middle.title")}
              caption={t("foodPref.skill.middle.caption")}
              leading={<IconRenderer name="Cook" size={24} />}
              selected={cookingSkill === "Middle"}
              onPress={() => setCookingSkill("Middle")}
            />

            <ChoiceTile
              title={t("foodPref.skill.high.title")}
              caption={t("foodPref.skill.high.caption")}
              leading={<IconRenderer name="Fire" size={24} />}
              selected={cookingSkill === "High"}
              onPress={() => setCookingSkill("High")}
            />
          </View>
        </FadeInView>
      )}

      {/* STEP 6: DIET TYPE */}
      {currentStep === 6 && (
        <FadeInView key="onboard-step-6" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("onboarding.step6.eyebrow")}
            title={t("onboarding.step6.title")}
            caption={t("onboarding.step6.caption")}
          />

          <View className="gap-2.5">
            {[
              {
                id: "Omnivore",
                title: t("foodPref.diet.omnivore.title"),
                caption: t("foodPref.diet.omnivore.caption"),
              },
              {
                id: "Mediterranean",
                title: t("foodPref.diet.mediterranean.title"),
                caption: t("foodPref.diet.mediterranean.caption"),
              },
              {
                id: "Pescatarian",
                title: t("foodPref.diet.pescatarian.title"),
                caption: t("foodPref.diet.pescatarian.caption"),
              },
              {
                id: "Vegetarian",
                title: t("foodPref.diet.vegetarian.title"),
                caption: t("foodPref.diet.vegetarian.caption"),
              },
              {
                id: "Vegan",
                title: t("foodPref.diet.vegan.title"),
                caption: t("foodPref.diet.vegan.caption"),
              },
            ].map((item) => (
              <ChoiceTile
                key={item.id}
                title={item.title}
                caption={item.caption}
                selected={dietType === item.id}
                onPress={() => setDietType(item.id)}
              />
            ))}
          </View>
        </FadeInView>
      )}

      {/* STEP 7: FOOD ALLERGIES & INTOLERANCES */}
      {currentStep === 7 && (
        <FadeInView key="onboard-step-7" index={0} translateX={stepDir * 18} translateY={0}>
          <FlowTitle
            eyebrow={t("onboarding.step7.eyebrow")}
            title={t("onboarding.step7.title")}
            caption={t("onboarding.step7.caption")}
          />

          <View className="gap-2.5">
            <ChoiceTile
              title={t("onboarding.step7.none")}
              selected={allergies.length === 0}
              onPress={() => setAllergies([])}
            />

            <ChoiceTile
              title={t("foodPref.allergen.lactose.title")}
              caption={t("foodPref.allergen.lactose.caption")}
              leading={<IconRenderer name="Lactose" size={24} />}
              multi
              selected={allergies.includes("Lactose")}
              onPress={() => toggleAllergy("Lactose")}
            />

            <ChoiceTile
              title={t("foodPref.allergen.gluten.title")}
              caption={t("foodPref.allergen.gluten.caption")}
              leading={<IconRenderer name="Gluten" size={24} />}
              multi
              selected={allergies.includes("Gluten")}
              onPress={() => toggleAllergy("Gluten")}
            />

            <ChoiceTile
              title={t("foodPref.allergen.nuts.title")}
              caption={t("foodPref.allergen.nuts.caption")}
              leading={<IconRenderer name="Nuts" size={24} />}
              multi
              selected={allergies.includes("Nuts")}
              onPress={() => toggleAllergy("Nuts")}
            />

            <ChoiceTile
              title={t("foodPref.allergen.seafood.title")}
              caption={t("foodPref.allergen.seafood.caption")}
              leading={<IconRenderer name="Seafood" size={24} />}
              multi
              selected={allergies.includes("Seafood")}
              onPress={() => toggleAllergy("Seafood")}
            />

            <ChoiceTile
              title={t("foodPref.allergen.eggs.title")}
              caption={t("foodPref.allergen.eggs.caption")}
              leading={<IconRenderer name="Egg" size={24} />}
              multi
              selected={allergies.includes("Eggs")}
              onPress={() => toggleAllergy("Eggs")}
            />
          </View>
        </FadeInView>
      )}

      {/* Month Picker Modal */}
      <ModalSheet
        visible={showMonthPicker}
        onClose={() => setShowMonthPicker(false)}
        variant="dialog"
        showHandle={false}
        accessibilityLabel={t("onboarding.step4.monthModalTitle")}
        contentClassName="bg-card rounded-[24px] p-5 w-full max-w-sm border border-line"
      >
        <View className="flex-row items-center justify-between mb-4">
          <AppText weight="bold" className="text-[17px] text-ink">
            {t("onboarding.step4.monthModalTitle")}
          </AppText>
          <PressableScale
            onPress={() => setShowMonthPicker(false)}
            pressedScale={0.92}
            className="w-11 h-11 rounded-full bg-card-2 items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
          >
            <LineIcon name="close" size={18} color={colors.muted} />
          </PressableScale>
        </View>

        <View className="flex-row flex-wrap gap-2 justify-between">
          {monthOptions.map((m) => {
            const isSelected = birthMonth.trim().toLowerCase() === m.value.toLowerCase();
            return (
              <PressableScale
                key={m.value}
                onPress={() => {
                  setBirthMonth(m.value);
                  setShowMonthPicker(false);
                }}
                pressedScale={0.95}
                style={{
                  width: "31%",
                  backgroundColor: isSelected ? colors.primary : colors.card2,
                  borderColor: isSelected ? colors.primary : colors.line,
                  borderWidth: 1,
                }}
                className="min-h-[44px] py-3 px-2 rounded-[12px] items-center justify-center"
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={t("profile.monthA11y", { label: m.label })}
              >
                <AppText
                  weight="semibold"
                  className={`text-[13px] ${isSelected ? "text-on-primary" : "text-ink"}`}
                >
                  {m.shortLabel}
                </AppText>
              </PressableScale>
            );
          })}
        </View>
      </ModalSheet>
    </FlowScreen>
  );
}
