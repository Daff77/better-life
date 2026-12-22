import { useTheme } from "@/components/ThemeProvider";
import React, { useMemo, useState } from "react";
import { calculateBmi, bmiCategory } from "@/lib/bmi";
import { ageOn } from "@better-life/shared";
import {
  View,
  ScrollView,
  TextInput,
  Platform,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  Avatar,
  PressableScale,
  FadeInView,
  ModalSheet,
  Surface,
  CardHead,
  RingButton,
  ColorBlock,
  ListRow,
  RowIcon,
  StatusPill,
  PillButton,
  LineIcon,
} from "@/components/ui";
import { useAuthStore } from "@/stores/useAuthStore";
import {
  useOnboardingStore,
  calculatePersonalizedPlan,
} from "@/stores/useOnboardingStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { NAV_DESKTOP_BREAKPOINT } from "@/components/layout/ResponsiveTabBar";
import {
  daysInBirthMonth,
  formatBirthDate,
  getBirthMonthOptions,
  validateBirthDate,
} from "@/lib/birthDate";
import {
  pickAvatarFromGallery,
  takeAvatarPhotoWithCamera,
} from "@/lib/imagePicker";
import { formatNumber, useTranslation } from "@/lib/i18n";

const GOALS = ["Eat balanced", "Lose weight", "Gain muscle"] as const;
const GOAL_KEYS: Record<(typeof GOALS)[number], "goals.eatBalanced" | "goals.loseWeight" | "goals.gainMuscle"> = {
  "Eat balanced": "goals.eatBalanced",
  "Lose weight": "goals.loseWeight",
  "Gain muscle": "goals.gainMuscle",
};

const GENDERS = ["Female", "Male"] as const;
const GENDER_KEYS: Record<(typeof GENDERS)[number], "gender.female" | "gender.male"> = {
  Female: "gender.female",
  Male: "gender.male",
};

const tnum = { fontVariant: ["tabular-nums" as const] };

export default function ProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t, language } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight } = useWindowDimensions();
  const hasDesktopNav = width >= NAV_DESKTOP_BREAKPOINT;
  const pinModalFooter = windowHeight >= 620;
  const modalBottomPadding = Platform.OS === "web" ? 20 : Math.max(insets.bottom, 16);

  const user = useAuthStore((state) => state.user);
  const updateProfileIdentity = useAuthStore((state) => state.updateProfileIdentity);
  const personalization = useOnboardingStore((state) => state.personalization);
  const savePersonalization = useOnboardingStore((state) => state.savePersonalization);
  const isPremium = useSubscriptionStore((state) => state.isPremium);

  const [bmiVisible, setBmiVisible] = useState(false);
  const hasMeasurements = useOnboardingStore((state) => state.onboardingCompleted);
  const userAge = ageOn(personalization.birthDate);
  const bmi = hasMeasurements ? calculateBmi(personalization.weight, personalization.height) : null;
  const category = bmiCategory(bmi, userAge, language);
  const monthOptions = useMemo(() => getBirthMonthOptions(language), [language]);

  const [photoModalVisible, setPhotoModalVisible] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editName, setEditName] = useState<string>(user?.name || "");
  const [editGoal, setEditGoal] = useState<"Eat balanced" | "Lose weight" | "Gain muscle">(
    personalization.goal
  );
  const [editWeight, setEditWeight] = useState<string>(personalization.weight.toString());
  const [editTargetWeight, setEditTargetWeight] = useState<string>(
    (personalization.targetWeight ?? personalization.weight).toString()
  );
  const [editHeight, setEditHeight] = useState<string>(personalization.height.toString());
  const [editBirthDay, setEditBirthDay] = useState<string>(
    String(personalization.birthDate?.day ?? 15)
  );
  const [editBirthMonth, setEditBirthMonth] = useState<string>(
    personalization.birthDate?.month || "June"
  );
  const [editBirthYear, setEditBirthYear] = useState<string>(
    String(personalization.birthDate?.year ?? 2000)
  );
  const [editGender, setEditGender] = useState<"Female" | "Male">(personalization.gender);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const parsedPreviewWeight = Number(editWeight.replace(",", "."));
  const parsedPreviewHeight = Number(editHeight.replace(",", "."));
  const parsedBirthDay = parseInt(editBirthDay, 10);
  const parsedBirthYear = parseInt(editBirthYear, 10);

  const birthDateValidation = useMemo(
    () =>
      validateBirthDate(
        {
          day: parsedBirthDay,
          month: editBirthMonth,
          year: parsedBirthYear,
        },
        new Date(),
        language
      ),
    [parsedBirthDay, editBirthMonth, parsedBirthYear, language]
  );

  const previewWeight =
    Number.isFinite(parsedPreviewWeight) && parsedPreviewWeight >= 30 && parsedPreviewWeight <= 300
      ? parsedPreviewWeight
      : personalization.weight;
  const previewHeight =
    Number.isFinite(parsedPreviewHeight) && parsedPreviewHeight >= 100 && parsedPreviewHeight <= 250
      ? parsedPreviewHeight
      : personalization.height;

  const previewPlan = useMemo(
    () =>
      calculatePersonalizedPlan({
        weight: previewWeight,
        height: previewHeight,
        gender: editGender,
        birthDate: birthDateValidation.valid
          ? birthDateValidation.birthDate
          : personalization.birthDate,
        goal: editGoal,
      }),
    [
      previewWeight,
      previewHeight,
      editGender,
      birthDateValidation,
      personalization.birthDate,
      editGoal,
    ]
  );

  const currentKcal = personalization.targetCalories || 2253;
  const calorieDelta = previewPlan.targetCalories - currentKcal;
  const maxDaysForSelectedMonth = daysInBirthMonth(
    editBirthMonth,
    Number.isInteger(parsedBirthYear) ? parsedBirthYear : 2000
  );

  const handleOpenEdit = () => {
    setEditName(user?.name || "");
    setEditGoal(personalization.goal);
    setEditWeight(personalization.weight.toString());
    setEditTargetWeight((personalization.targetWeight ?? personalization.weight).toString());
    setEditHeight(personalization.height.toString());
    setEditBirthDay(String(personalization.birthDate?.day ?? 15));
    setEditBirthMonth(personalization.birthDate?.month || "June");
    setEditBirthYear(String(personalization.birthDate?.year ?? 2000));
    setEditGender(personalization.gender);
    setFormError(null);
    setIsSaving(false);
    setSaveSuccess(false);
    setEditModalVisible(true);
  };

  const handleSaveProfile = async () => {
    if (isSaving) return;

    const trimmedName = editName.trim();
    const weightNum = Number(editWeight.replace(",", "."));
    const targetWeightNum = Number(editTargetWeight.replace(",", "."));
    const heightNum = Number(editHeight.replace(",", "."));

    if (user && trimmedName.length < 2) {
      setFormError(t("profile.err.nameMin"));
      return;
    }

    if (!birthDateValidation.valid) {
      setFormError(birthDateValidation.error);
      return;
    }

    if (isNaN(weightNum) || weightNum < 30 || weightNum > 300) {
      setFormError(t("profile.err.weightRange"));
      return;
    }

    if (isNaN(targetWeightNum) || targetWeightNum < 30 || targetWeightNum > 300) {
      setFormError(t("profile.err.targetWeightRange"));
      return;
    }

    if (isNaN(heightNum) || heightNum < 100 || heightNum > 250) {
      setFormError(t("profile.err.heightRange"));
      return;
    }

    setIsSaving(true);
    setFormError(null);

    if (trimmedName && user && trimmedName !== user.name) {
      const nameRes = await updateProfileIdentity({ name: trimmedName });
      if (!nameRes.success) {
        setIsSaving(false);
        setFormError(nameRes.error || t("profile.err.saveName"));
        return;
      }
    }

    const res = await savePersonalization({
      weight: weightNum,
      targetWeight: targetWeightNum,
      height: heightNum,
      gender: editGender,
      goal: editGoal,
      birthDate: birthDateValidation.birthDate,
    });

    if (!res.success) {
      setIsSaving(false);
      setFormError(res.error || t("profile.err.saveProfile"));
      return;
    }

    setSaveSuccess(true);
    setTimeout(() => {
      setIsSaving(false);
      setSaveSuccess(false);
      setEditModalVisible(false);
    }, 650);
  };

  const handlePickAvatar = async (source: "gallery" | "camera") => {
    if (photoBusy) return;
    setPhotoError(null);
    const picked =
      source === "camera" ? await takeAvatarPhotoWithCamera() : await pickAvatarFromGallery();
    if (picked.canceled) return;
    if (picked.error || !picked.uri) {
      setPhotoError(picked.error || t("profile.photoLoadError"));
      return;
    }

    setPhotoBusy(true);
    const res = await updateProfileIdentity({ photoUrl: picked.uri });
    setPhotoBusy(false);
    if (!res.success) {
      setPhotoError(res.error || t("profile.photoUploadError"));
      return;
    }
    setPhotoModalVisible(false);
  };

  const handleRemoveAvatar = async () => {
    if (photoBusy) return;
    setPhotoError(null);
    setPhotoBusy(true);
    const res = await updateProfileIdentity({ photoUrl: null });
    setPhotoBusy(false);
    if (!res.success) {
      setPhotoError(res.error || t("profile.photoRemoveError"));
      return;
    }
    setPhotoModalVisible(false);
  };

  const targetKcal = personalization.targetCalories || 2253;
  const targetP = personalization.targetProteinGrams || 141;
  const targetK = personalization.targetCarbGrams || 282;
  const targetL = personalization.targetFatGrams || 63;

  const agePart = userAge !== null ? ` · ${t("common.yearsShort", { count: userAge })}` : "";

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingTop: hasDesktopNav ? 12 : 20, paddingBottom: hasDesktopNav ? 56 : 120 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Minimalist Header with Top-Right Settings Gear */}
        <FadeInView index={0} className="flex-row items-center justify-between mb-4">
          <AppText
            weight="semibold"
            className="text-[26px] sm:text-[30px] text-ink"
            style={{ letterSpacing: -0.7, lineHeight: 32 }}
            accessibilityRole="header"
          >
            {t("profile.title")}
          </AppText>
          <RingButton
            icon="settings"
            variant="solid"
            onPress={() => router.push("/(app)/settings" as any)}
            accessibilityLabel={t("profile.settings")}
          />
        </FadeInView>

        <View className="gap-3.5">
          {/* 1. Identity Card with Avatar Photo, Membership Pill, Edit Action, & Metrics */}
          <FadeInView index={1}>
            <Surface>
              <View className="flex-row items-center justify-between gap-2.5">
                <View className="flex-row items-center flex-1 min-w-0">
                  <PressableScale
                    onPress={() => {
                      setPhotoError(null);
                      setPhotoModalVisible(true);
                    }}
                    pressedScale={0.95}
                    className="mr-3 min-h-[44px] min-w-[44px] items-center justify-center flex-shrink-0"
                    accessibilityRole="button"
                    accessibilityLabel={t("profile.editPhoto")}
                  >
                    <Avatar
                      name={user?.name || t("common.userFallback")}
                      imageSource={user?.photoUrl ? { uri: user.photoUrl } : undefined}
                      size={56}
                      showBadge
                      editBadge
                    />
                  </PressableScale>
                  <View className="flex-1 min-w-0">
                    <AppText
                      weight="semibold"
                      className="text-[18px] text-ink leading-[22px]"
                      style={{ letterSpacing: -0.3 }}
                      numberOfLines={3}
                    >
                      {user?.name || t("common.betterLifeUser")}
                    </AppText>
                    <PressableScale
                      onPress={() => router.push("/(app)/upgrade")}
                      pressedScale={0.96}
                      className="self-start min-h-[44px] justify-center mt-0.5"
                      accessibilityRole="button"
                      accessibilityLabel={t("profile.membershipLabel")}
                    >
                      <StatusPill
                        label={isPremium ? t("common.premium") : t("common.free")}
                        tone={isPremium ? "good" : "plain"}
                      />
                    </PressableScale>
                  </View>
                </View>

                <RingButton
                  icon="edit"
                  variant="ring"
                  onPress={handleOpenEdit}
                  accessibilityLabel={t("profile.editDataAndTarget")}
                />
              </View>
              <AppText weight="medium" className="text-[12.5px] text-muted mt-1" selectable>
                {user?.email || t("profile.storedOnDevice")}
              </AppText>

              {/* 2x2 Summary Metrics Grid */}
              <PressableScale
                onPress={handleOpenEdit}
                pressedScale={0.99}
                className="bg-card-2 border border-line rounded-[18px] p-3.5 mt-3 min-h-[44px]"
                accessibilityRole="button"
                accessibilityLabel={t("profile.summaryA11y")}
              >
                <View className="flex-row items-center">
                  <View className="flex-1 min-w-0 pr-3">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      {t("profile.energyTarget")}
                    </AppText>
                    <AppText weight="bold" className="text-[16px] text-ink mt-0.5" style={tnum}>
                      {formatNumber(targetKcal, language)}{" "}
                      <AppText weight="semibold" className="text-[12px] text-muted">
                        kcal
                      </AppText>
                    </AppText>
                  </View>

                  <View className="w-px h-8 bg-line" />

                  <View className="flex-1 min-w-0 pl-3.5">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      {t("profile.mainFocus")}
                    </AppText>
                    <AppText weight="bold" className="text-[15px] text-ink mt-0.5">
                      {GOAL_KEYS[personalization.goal] ? t(GOAL_KEYS[personalization.goal]) : personalization.goal}
                    </AppText>
                  </View>
                </View>

                <View className="h-px bg-line my-3" />

                <View className="flex-row items-center">
                  <View className="flex-1 min-w-0 pr-3">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      {t("profile.weightAndTarget")}
                    </AppText>
                    <AppText weight="bold" className="text-[15px] text-ink mt-0.5" style={tnum}>
                      {personalization.weight} → {personalization.targetWeight ?? personalization.weight} kg
                    </AppText>
                  </View>

                  <View className="w-px h-8 bg-line" />

                  <View className="flex-1 min-w-0 pl-3.5">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      {t("profile.physicalProfile")}
                    </AppText>
                    <AppText weight="bold" className="text-[15px] text-ink mt-0.5" style={tnum}>
                      {t("profile.physicalMetric", { height: personalization.height, agePart })}
                    </AppText>
                  </View>
                </View>
              </PressableScale>

              {/* 3-Column Macro Target Pills */}
              <View className="mt-3.5">
                <AppText weight="medium" className="text-[12px] text-muted mb-2 px-0.5">
                  {t("profile.dailyMacroTarget")}
                </AppText>
                <View className="flex-row flex-wrap gap-2">
                  {[
                    { label: t("macro.protein"), val: `${targetP}g`, color: colors.macroProtein },
                    { label: t("macro.carbs"), val: `${targetK}g`, color: colors.macroCarbs },
                    { label: t("macro.fat"), val: `${targetL}g`, color: colors.macroFat },
                  ].map((m) => (
                    <View
                      key={m.label}
                      className="flex-1 min-w-[92px] bg-card-2 border border-line rounded-[13px] px-2.5 py-2 flex-row items-center justify-between gap-1.5"
                    >
                      <View className="flex-row items-center gap-1.5 min-w-0 flex-shrink">
                        <View className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: m.color }} />
                        <AppText weight="medium" className="text-[12px] text-muted">
                          {m.label}
                        </AppText>
                      </View>
                      <AppText weight="bold" className="text-[12.5px] text-ink flex-shrink-0" style={tnum}>
                        {m.val}
                      </AppText>
                    </View>
                  ))}
                </View>
              </View>
            </Surface>
          </FadeInView>

          {/* 2. One-Line Profile Feature & Content Shortcuts */}
          <FadeInView index={2}>
            <Surface dense>
              <ListRow
                first
                onPress={() => router.push("/(app)/upgrade")}
                accessibilityLabel={t("nav.betterLifePremium")}
                leading={<RowIcon icon="crown" tone="amber" />}
                title={t("nav.betterLifePremium")}
                trailing={
                  <View className="flex-row items-center gap-2">
                    <StatusPill
                      label={isPremium ? t("common.active") : t("common.free")}
                      tone={isPremium ? "good" : "plain"}
                    />
                    <LineIcon name="chevronRight" size={18} color={colors.iconMuted} />
                  </View>
                }
              />

              <ListRow
                onPress={() => setBmiVisible(true)}
                accessibilityLabel={t("profile.checkBmi")}
                leading={<RowIcon icon="scale" tone="soft" />}
                title={t("profile.checkBmi")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                onPress={() => router.push("/(app)/analytics")}
                accessibilityLabel={t("profile.nutritionAnalytics")}
                leading={<RowIcon icon="chart" tone="green" />}
                title={t("profile.nutritionAnalytics")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                onPress={() => router.push("/(app)/(tabs)/recipes?view=mine" as any)}
                accessibilityLabel={t("profile.myRecipes")}
                leading={<RowIcon icon="utensils" tone="soft" />}
                title={t("profile.myRecipes")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                onPress={() => router.push("/(app)/food-posts?view=mine" as any)}
                accessibilityLabel={t("profile.myPosts")}
                leading={<RowIcon icon="image" tone="plain" />}
                title={t("profile.myPosts")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />

              <ListRow
                last
                onPress={() => router.push("/(app)/community")}
                accessibilityLabel={t("profile.articlesAndTips")}
                leading={<RowIcon icon="book" tone="accent" />}
                title={t("profile.articlesAndTips")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>

      <ModalSheet
        visible={bmiVisible}
        onClose={() => setBmiVisible(false)}
        accessibilityLabel={t("profile.checkBmi")}
        contentClassName="w-full max-w-md bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <ScrollView
          style={{ flexShrink: 1, minHeight: 0 }}
          contentContainerStyle={{ padding: 20, paddingBottom: modalBottomPadding, gap: 14 }}
        >
          <CardHead
            title={t("bmi.title")}
            right={<RingButton icon="close" onPress={() => setBmiVisible(false)} accessibilityLabel={t("common.close")} />}
          />
          {bmi !== null ? (
            <>
              <ColorBlock tone="mist">
                <View className="flex-row items-baseline flex-wrap gap-2">
                  <AppText weight="bold" className="text-[36px] text-primary-text" style={tnum}>
                    {bmi.toFixed(1)}
                  </AppText>
                  <AppText weight="medium" className="text-[15px] text-muted">{t("bmi.unit")}</AppText>
                </View>
                {category && <AppText weight="semibold" className="text-[16px] text-ink">{category}</AppText>}
              </ColorBlock>
              <AppText weight="medium" className="text-[15px] text-ink" style={tnum}>
                {t("profile.bmiMetrics", { weight: personalization.weight, height: personalization.height, agePart })}
              </AppText>
              <AppText className="text-[14px] leading-5 text-muted">
                {category
                  ? t("bmi.detailSummaryNote")
                  : userAge === null
                    ? t("bmi.missingDobNote")
                    : t("bmi.under20Note")}
              </AppText>
            </>
          ) : (
            <AppText className="text-[14px] text-muted">{t("bmi.missingMeasurements")}</AppText>
          )}
        </ScrollView>
      </ModalSheet>

      {/* Profile Photo Action Sheet */}
      <ModalSheet
        visible={photoModalVisible}
        onClose={() => !photoBusy && setPhotoModalVisible(false)}
        dismissible={!photoBusy}
        variant="sheet"
        accessibilityLabel={t("profile.photoModalTitle")}
        contentClassName="w-full max-w-md bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <View className="px-5 pt-2" style={{ paddingBottom: modalBottomPadding }}>
          <CardHead
            title={t("profile.photoModalTitle")}
            caption={t("profile.photoModalCaption")}
            right={
              <RingButton
                icon="close"
                disabled={photoBusy}
                onPress={() => !photoBusy && setPhotoModalVisible(false)}
                accessibilityLabel={t("common.close")}
              />
            }
          />

          {photoError && (
            <View className="p-3 mb-3 bg-bad-soft rounded-2xl">
              <AppText weight="semibold" className="text-xs text-bad text-center">
                {photoError}
              </AppText>
            </View>
          )}

          <Surface dense className="mb-3">
            <ListRow
              first
              onPress={() => void handlePickAvatar("gallery")}
              accessibilityLabel={t("profile.photoPickGallery")}
              leading={<RowIcon icon="image" tone="soft" />}
              title={photoBusy ? t("profile.photoProcessing") : t("profile.photoPickGallery")}
              trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
            />
            <ListRow
              last={!user?.photoUrl}
              onPress={() => void handlePickAvatar("camera")}
              accessibilityLabel={t("profile.photoTakeCamera")}
              leading={<RowIcon icon="camera" tone="accent" />}
              title={t("profile.photoTakeCamera")}
              trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
            />
            {user?.photoUrl && (
              <ListRow
                last
                onPress={() => void handleRemoveAvatar()}
                accessibilityLabel={t("profile.photoRemove")}
                leading={<RowIcon icon="trash" tone="plain" />}
                title={t("profile.photoRemove")}
                trailing={<LineIcon name="chevronRight" size={18} color={colors.iconMuted} />}
              />
            )}
          </Surface>

          <PillButton
            label={t("common.cancel")}
            onPress={() => setPhotoModalVisible(false)}
            disabled={photoBusy}
          />
        </View>
      </ModalSheet>

      {/* Edit Profile & Personalization Modal */}
      <ModalSheet
        visible={editModalVisible}
        onClose={() => !isSaving && setEditModalVisible(false)}
        dismissible={!isSaving}
        variant="sheet"
        accessibilityLabel={t("profile.editDataAndTarget")}
        contentClassName="w-full max-w-lg bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
          <View className="px-5 sm:px-6 pt-2 flex-shrink-0">
            <CardHead
              title={t("profile.editModalTitle")}
              caption={t("profile.editModalCaption")}
              right={
                <RingButton
                  icon="close"
                  disabled={isSaving}
                  onPress={() => !isSaving && setEditModalVisible(false)}
                  accessibilityLabel={t("common.close")}
                />
              }
            />
          </View>

          <ScrollView
            style={{ flexShrink: 1, minHeight: 0 }}
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: pinModalFooter ? 16 : modalBottomPadding,
            }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {formError && (
              <View className="p-3 mb-4 bg-bad-soft rounded-2xl">
                <AppText weight="semibold" className="text-xs text-bad text-center">
                  {formError}
                </AppText>
              </View>
            )}

            {saveSuccess && (
              <View className="p-3 mb-4 bg-primary-light rounded-2xl items-center flex-row justify-center gap-x-2">
                <LineIcon name="check" size={16} color={colors.primary} strokeWidth={2.4} />
                <AppText weight="bold" className="text-xs text-primary-text">
                  {t("profile.editSuccessBanner")}
                </AppText>
              </View>
            )}

            {/* Account Name */}
            <View className="mb-4">
              <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                {t("profile.fullName")}
              </AppText>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder={t("profile.fullName")}
                placeholderTextColor={colors.placeholder}
                keyboardAppearance={colors.keyboardAppearance}
                editable={!isSaving}
                className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                style={{ fontFamily: "Urbanist-SemiBold", fontSize: 15, includeFontPadding: false }}
                accessibilityLabel={t("profile.fullName")}
              />
            </View>

            {/* Goal Selector */}
            <View className="mb-4">
              <AppText weight="semibold" className="text-[13px] text-muted mb-2">
                {t("profile.mainFocus")}
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {GOALS.map((g) => {
                  const isSelected = editGoal === g;
                  return (
                    <PressableScale
                      key={g}
                      onPress={() => setEditGoal(g)}
                      disabled={isSaving}
                      pressedScale={0.96}
                      className={`flex-1 min-w-[90px] min-h-[44px] py-2 px-2.5 rounded-full items-center justify-center border ${
                        isSelected ? "bg-selected border-selected-line" : "bg-card border-line-2"
                      }`}
                      accessibilityRole="button"
                    >
                      <AppText
                        weight="semibold"
                        className={`text-xs text-center ${isSelected ? "text-primary-dark" : "text-ink"}`}
                      >
                        {t(GOAL_KEYS[g])}
                      </AppText>
                    </PressableScale>
                  );
                })}
              </View>
            </View>

            {/* Gender Selector */}
            <View className="mb-4">
              <AppText weight="semibold" className="text-[13px] text-muted mb-2">
                {t("profile.genderLabel")}
              </AppText>
              <View className="flex-row gap-2">
                {GENDERS.map((g) => {
                  const isSelected = editGender === g;
                  return (
                    <PressableScale
                      key={g}
                      onPress={() => setEditGender(g)}
                      disabled={isSaving}
                      pressedScale={0.96}
                      className={`flex-1 min-h-[44px] py-2 rounded-full items-center justify-center border ${
                        isSelected ? "bg-selected border-selected-line" : "bg-card border-line-2"
                      }`}
                      accessibilityRole="button"
                    >
                      <AppText
                        weight="semibold"
                        className={`text-xs ${isSelected ? "text-primary-dark" : "text-ink"}`}
                      >
                        {t(GENDER_KEYS[g])}
                      </AppText>
                    </PressableScale>
                  );
                })}
              </View>
            </View>

            {/* Weight, Target Weight, Height */}
            <View className="flex-row gap-2.5 mb-3">
              <View className="flex-1">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  {t("profile.currentWeightLabel")}
                </AppText>
                <TextInput
                  value={editWeight}
                  onChangeText={setEditWeight}
                  keyboardType="numeric"
                  placeholder="65"
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  editable={!isSaving}
                  className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                  style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                  accessibilityLabel={t("profile.currentWeightA11y")}
                />
              </View>

              <View className="flex-1">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  {t("profile.targetWeightLabel")}
                </AppText>
                <TextInput
                  value={editTargetWeight}
                  onChangeText={setEditTargetWeight}
                  keyboardType="numeric"
                  placeholder="60"
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  editable={!isSaving}
                  className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                  style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                  accessibilityLabel={t("profile.targetWeightA11y")}
                />
              </View>

              <View className="w-[96px]">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  {t("profile.heightLabel")}
                </AppText>
                <TextInput
                  value={editHeight}
                  onChangeText={setEditHeight}
                  keyboardType="numeric"
                  placeholder="170"
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  editable={!isSaving}
                  className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3 text-ink text-base"
                  style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                  accessibilityLabel={t("profile.heightA11y")}
                />
              </View>
            </View>

            <View className="bg-card-2 border border-line rounded-2xl px-3.5 py-2.5 mb-4">
              <AppText weight="medium" className="text-[12px] text-muted leading-snug">
                {t("profile.targetWeightHint")}
              </AppText>
            </View>

            {/* Direct Date of Birth Editor */}
            <View className="mb-4">
              <View className="flex-row items-center justify-between mb-2">
                <AppText weight="semibold" className="text-[13px] text-muted">
                  {t("profile.birthDateLabel")}
                </AppText>
                <AppText weight="bold" className="text-[12.5px] text-primary-text" style={tnum}>
                  {birthDateValidation.valid
                    ? `${formatBirthDate(birthDateValidation.birthDate, language)} · ${t("common.yearsShort", { count: birthDateValidation.age })}`
                    : t("profile.birthDateInvalid")}
                </AppText>
              </View>

              <View className="flex-row gap-2.5 mb-2.5">
                <View className="flex-1">
                  <AppText weight="semibold" className="text-[12px] text-muted mb-1">
                    {t("profile.birthDayRange", { maxDay: maxDaysForSelectedMonth })}
                  </AppText>
                  <TextInput
                    value={editBirthDay}
                    onChangeText={(val) => setEditBirthDay(val.replace(/[^0-9]/g, "").slice(0, 2))}
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="15"
                    placeholderTextColor={colors.placeholder}
                    keyboardAppearance={colors.keyboardAppearance}
                    editable={!isSaving}
                    className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                    style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                    accessibilityLabel={t("profile.birthDayA11y")}
                  />
                </View>

                <View className="flex-1">
                  <AppText weight="semibold" className="text-[12px] text-muted mb-1">
                    {t("profile.birthYear")}
                  </AppText>
                  <TextInput
                    value={editBirthYear}
                    onChangeText={(val) => setEditBirthYear(val.replace(/[^0-9]/g, "").slice(0, 4))}
                    keyboardType="number-pad"
                    maxLength={4}
                    placeholder="2000"
                    placeholderTextColor={colors.placeholder}
                    keyboardAppearance={colors.keyboardAppearance}
                    editable={!isSaving}
                    className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                    style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                    accessibilityLabel={t("profile.birthYearA11y")}
                  />
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
              >
                {monthOptions.map((m) => {
                  const selected =
                    editBirthMonth.trim().toLowerCase() === m.value.toLowerCase();
                  return (
                    <PressableScale
                      key={m.value}
                      onPress={() => setEditBirthMonth(m.value)}
                      disabled={isSaving}
                      pressedScale={0.96}
                      className={`min-h-[44px] px-3.5 rounded-full items-center justify-center border ${
                        selected ? "bg-selected border-selected-line" : "bg-card border-line"
                      }`}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={t("profile.monthA11y", { label: m.label })}
                    >
                      <AppText
                        weight={selected ? "bold" : "semibold"}
                        className={`text-xs ${selected ? "text-primary-dark" : "text-muted"}`}
                      >
                        {m.shortLabel}
                      </AppText>
                    </PressableScale>
                  );
                })}
              </ScrollView>
            </View>

            {/* Live Old vs New Target Calorie Preview */}
            <ColorBlock tone="mist" className="mb-5">
              <View className="flex-row items-center justify-between gap-2 mb-2">
                <View className="flex-1">
                  <AppText weight="medium" className="text-[11.5px] text-muted">
                    {t("profile.targetCurrent")}
                  </AppText>
                  <AppText weight="bold" className="text-[16px] text-ink mt-0.5" style={tnum}>
                    {formatNumber(currentKcal, language)} kcal
                  </AppText>
                </View>
                <LineIcon name="chevronRight" size={16} color={colors.muted} />
                <View className="flex-1 items-end">
                  <AppText weight="medium" className="text-[11.5px] text-muted">
                    {t("profile.targetNew")}
                  </AppText>
                  <AppText weight="bold" className="text-[18px] text-primary-text mt-0.5" style={tnum}>
                    {formatNumber(previewPlan.targetCalories, language)} kcal
                  </AppText>
                </View>
              </View>

              <View className="flex-row items-center justify-between pt-2 border-t border-line/60 flex-wrap gap-2">
                <StatusPill
                  label={
                    calorieDelta === 0
                      ? t("profile.caloriesUnchanged")
                      : `${calorieDelta > 0 ? "+" : ""}${calorieDelta} kcal`
                  }
                  tone={calorieDelta === 0 ? "plain" : "good"}
                />
                <AppText weight="bold" className="text-xs text-ink" style={tnum}>
                  {t("macro.pShort")} {previewPlan.targetProteinGrams}g · {t("macro.cShort")} {previewPlan.targetCarbGrams}g · {t("macro.fShort")} {previewPlan.targetFatGrams}g
                </AppText>
              </View>

              <AppText weight="medium" className="text-[11.5px] text-muted mt-2 leading-snug">
                {t("profile.previewFormulaNote")}
              </AppText>
            </ColorBlock>

            {!pinModalFooter && (
              <View className="flex-row gap-2.5 pt-1 pb-2">
                <PillButton
                  label={t("common.cancel")}
                  onPress={() => setEditModalVisible(false)}
                  disabled={isSaving}
                  className="flex-1"
                />
                <PillButton
                  label={isSaving ? t("common.saving") : t("common.save")}
                  variant="primary"
                  onPress={handleSaveProfile}
                  disabled={isSaving}
                  className="flex-1"
                />
              </View>
            )}
          </ScrollView>

          {pinModalFooter && (
            <View
              style={{ paddingBottom: modalBottomPadding }}
              className="flex-row gap-2.5 px-5 pt-3 border-t border-line bg-card flex-shrink-0"
            >
              <PillButton
                label={t("common.cancel")}
                onPress={() => setEditModalVisible(false)}
                disabled={isSaving}
                className="flex-1"
              />
              <PillButton
                label={isSaving ? t("common.saving") : t("common.save")}
                variant="primary"
                onPress={handleSaveProfile}
                disabled={isSaving}
                className="flex-1"
              />
            </View>
          )}
        </View>
      </ModalSheet>
    </ScreenWrapper>
  );
}
