import { Colors } from "@/constants/DesignTokens";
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
  BIRTH_MONTH_OPTIONS,
  daysInBirthMonth,
  formatBirthDateId,
  validateBirthDate,
} from "@/lib/birthDate";
import {
  pickAvatarFromGallery,
  takeAvatarPhotoWithCamera,
} from "@/lib/imagePicker";

const GOALS = ["Eat balanced", "Lose weight", "Gain muscle"] as const;
const GOAL_LABELS: Record<(typeof GOALS)[number], string> = {
  "Eat balanced": "Gizi seimbang",
  "Lose weight": "Turun berat",
  "Gain muscle": "Tambah otot",
};

const GENDERS = ["Female", "Male"] as const;
const GENDER_LABELS: Record<(typeof GENDERS)[number], string> = {
  Female: "Perempuan",
  Male: "Laki-laki",
};

const tnum = { fontVariant: ["tabular-nums" as const] };

export default function ProfileScreen() {
  const router = useRouter();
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
  const category = bmiCategory(bmi, userAge);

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
      validateBirthDate({
        day: parsedBirthDay,
        month: editBirthMonth,
        year: parsedBirthYear,
      }),
    [parsedBirthDay, editBirthMonth, parsedBirthYear]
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
      setFormError("Nama minimal terdiri dari 2 karakter.");
      return;
    }

    if (!birthDateValidation.valid) {
      setFormError(birthDateValidation.error);
      return;
    }

    if (isNaN(weightNum) || weightNum < 30 || weightNum > 300) {
      setFormError("Berat badan harus di antara 30 hingga 300 kg.");
      return;
    }

    if (isNaN(targetWeightNum) || targetWeightNum < 30 || targetWeightNum > 300) {
      setFormError("Berat sasaran harus di antara 30 hingga 300 kg.");
      return;
    }

    if (isNaN(heightNum) || heightNum < 100 || heightNum > 250) {
      setFormError("Tinggi badan harus di antara 100 hingga 250 cm.");
      return;
    }

    setIsSaving(true);
    setFormError(null);

    if (trimmedName && user && trimmedName !== user.name) {
      const nameRes = await updateProfileIdentity({ name: trimmedName });
      if (!nameRes.success) {
        setIsSaving(false);
        setFormError(nameRes.error || "Gagal menyimpan nama akun.");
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
      setFormError(res.error || "Gagal memperbarui profil. Periksa kembali isian Anda.");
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
      setPhotoError(picked.error || "Foto tidak dapat dimuat.");
      return;
    }

    setPhotoBusy(true);
    const res = await updateProfileIdentity({ photoUrl: picked.uri });
    setPhotoBusy(false);
    if (!res.success) {
      setPhotoError(res.error || "Gagal mengunggah foto profil.");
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
      setPhotoError(res.error || "Gagal menghapus foto profil.");
      return;
    }
    setPhotoModalVisible(false);
  };

  const targetKcal = personalization.targetCalories || 2253;
  const targetP = personalization.targetProteinGrams || 141;
  const targetK = personalization.targetCarbGrams || 282;
  const targetL = personalization.targetFatGrams || 63;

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
            Profil
          </AppText>
          <RingButton
            icon="settings"
            variant="solid"
            onPress={() => router.push("/(app)/settings" as any)}
            accessibilityLabel="Pengaturan"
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
                    accessibilityLabel="Ubah foto profil"
                  >
                    <Avatar
                      name={user?.name || "Pengguna"}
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
                      {user?.name || "Pengguna Better Life"}
                    </AppText>
                    <PressableScale
                      onPress={() => router.push("/(app)/upgrade")}
                      pressedScale={0.96}
                      className="self-start min-h-[44px] justify-center mt-0.5"
                      accessibilityRole="button"
                      accessibilityLabel="Status keanggotaan Better Life"
                    >
                      <StatusPill
                        label={isPremium ? "Premium" : "Gratis"}
                        tone={isPremium ? "good" : "plain"}
                      />
                    </PressableScale>
                  </View>
                </View>

                <RingButton
                  icon="edit"
                  variant="ring"
                  onPress={handleOpenEdit}
                  accessibilityLabel="Ubah data dan target"
                />
              </View>
              <AppText weight="medium" className="text-[12.5px] text-muted mt-1" selectable>
                {user?.email || "Akun tersimpan di perangkat"}
              </AppText>

              {/* 2x2 Summary Metrics Grid */}
              <PressableScale
                onPress={handleOpenEdit}
                pressedScale={0.99}
                className="bg-card-2 border border-line rounded-[18px] p-3.5 mt-3 min-h-[44px]"
                accessibilityRole="button"
                accessibilityLabel="Ringkasan target dan fisik, ketuk untuk mengubah"
              >
                <View className="flex-row items-center">
                  <View className="flex-1 min-w-0 pr-3">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      Target energi
                    </AppText>
                    <AppText weight="bold" className="text-[16px] text-ink mt-0.5" style={tnum}>
                      {targetKcal.toLocaleString("id-ID")}{" "}
                      <AppText weight="semibold" className="text-[12px] text-muted">
                        kcal
                      </AppText>
                    </AppText>
                  </View>

                  <View className="w-px h-8 bg-line" />

                  <View className="flex-1 min-w-0 pl-3.5">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      Fokus utama
                    </AppText>
                    <AppText weight="bold" className="text-[15px] text-ink mt-0.5">
                      {GOAL_LABELS[personalization.goal] ?? personalization.goal}
                    </AppText>
                  </View>
                </View>

                <View className="h-px bg-line my-3" />

                <View className="flex-row items-center">
                  <View className="flex-1 min-w-0 pr-3">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      Berat & target BB
                    </AppText>
                    <AppText weight="bold" className="text-[15px] text-ink mt-0.5" style={tnum}>
                      {personalization.weight} → {personalization.targetWeight ?? personalization.weight} kg
                    </AppText>
                  </View>

                  <View className="w-px h-8 bg-line" />

                  <View className="flex-1 min-w-0 pl-3.5">
                    <AppText weight="medium" className="text-[12px] text-muted">
                      Profil fisik
                    </AppText>
                    <AppText weight="bold" className="text-[15px] text-ink mt-0.5" style={tnum}>
                      {personalization.height} cm{userAge !== null ? ` · ${userAge} thn` : ""}
                    </AppText>
                  </View>
                </View>
              </PressableScale>

              {/* 3-Column Macro Target Pills */}
              <View className="mt-3.5">
                <AppText weight="medium" className="text-[12px] text-muted mb-2 px-0.5">
                  Target makro harian
                </AppText>
                <View className="flex-row flex-wrap gap-2">
                  {[
                    { label: "Protein", val: `${targetP}g`, color: "#0e7a52" },
                    { label: "Karbo", val: `${targetK}g`, color: "#f3b23c" },
                    { label: "Lemak", val: `${targetL}g`, color: Colors.macros.fat },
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
                accessibilityLabel="Better Life Premium"
                leading={<RowIcon icon="crown" tone="amber" />}
                title="Better Life Premium"
                trailing={
                  <View className="flex-row items-center gap-2">
                    <StatusPill
                      label={isPremium ? "Aktif" : "Gratis"}
                      tone={isPremium ? "good" : "plain"}
                    />
                    <LineIcon name="chevronRight" size={18} color="#7d8781" />
                  </View>
                }
              />

              <ListRow
                onPress={() => setBmiVisible(true)}
                accessibilityLabel="Cek BMI Anda"
                leading={<RowIcon icon="scale" tone="soft" />}
                title="Cek BMI Anda"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                onPress={() => router.push("/(app)/analytics")}
                accessibilityLabel="Analitik nutrisi"
                leading={<RowIcon icon="chart" tone="green" />}
                title="Analitik nutrisi"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                onPress={() => router.push("/(app)/(tabs)/recipes?view=mine" as any)}
                accessibilityLabel="Resep saya"
                leading={<RowIcon icon="utensils" tone="soft" />}
                title="Resep saya"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                onPress={() => router.push("/(app)/food-posts?view=mine" as any)}
                accessibilityLabel="Postingan saya"
                leading={<RowIcon icon="image" tone="plain" />}
                title="Postingan saya"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />

              <ListRow
                last
                onPress={() => router.push("/(app)/community")}
                accessibilityLabel="Artikel dan tips sehat"
                leading={<RowIcon icon="book" tone="accent" />}
                title="Artikel & tips sehat"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>

      <ModalSheet
        visible={bmiVisible}
        onClose={() => setBmiVisible(false)}
        accessibilityLabel="Cek BMI Anda"
        contentClassName="w-full max-w-md bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <ScrollView
          style={{ flexShrink: 1, minHeight: 0 }}
          contentContainerStyle={{ padding: 20, paddingBottom: modalBottomPadding, gap: 14 }}
        >
          <CardHead
            title="Indeks massa tubuh"
            right={<RingButton icon="close" onPress={() => setBmiVisible(false)} accessibilityLabel="Tutup" />}
          />
          {bmi !== null ? (
            <>
              <ColorBlock tone="mist">
                <View className="flex-row items-baseline flex-wrap gap-2">
                  <AppText weight="bold" className="text-[36px] text-primary-text" style={tnum}>
                    {bmi.toFixed(1)}
                  </AppText>
                  <AppText weight="medium" className="text-[15px] text-muted">kg/m²</AppText>
                </View>
                {category && <AppText weight="semibold" className="text-[16px] text-ink">{category}</AppText>}
              </ColorBlock>
              <AppText weight="medium" className="text-[15px] text-ink" style={tnum}>
                {personalization.weight} kg · {personalization.height} cm{userAge !== null ? ` · ${userAge} thn` : ""}
              </AppText>
              <AppText className="text-[14px] leading-5 text-muted">
                {category
                  ? "BMI merupakan ukuran awal untuk menilai berat badan terhadap tinggi badan. Komposisi tubuh juga memengaruhi hasilnya."
                  : userAge === null
                    ? "Lengkapi tanggal lahir untuk menilai BMI sesuai usia."
                    : "Untuk usia di bawah 20 tahun, penilaian BMI memerlukan kurva pertumbuhan sesuai usia dan jenis kelamin."}
              </AppText>
            </>
          ) : (
            <AppText className="text-[14px] text-muted">Lengkapi berat dan tinggi badan di profil untuk menghitung BMI.</AppText>
          )}
        </ScrollView>
      </ModalSheet>

      {/* Profile Photo Action Sheet */}
      <ModalSheet
        visible={photoModalVisible}
        onClose={() => !photoBusy && setPhotoModalVisible(false)}
        dismissible={!photoBusy}
        variant="sheet"
        accessibilityLabel="Foto profil"
        contentClassName="w-full max-w-md bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <View className="px-5 pt-2" style={{ paddingBottom: modalBottomPadding }}>
          <CardHead
            title="Foto profil"
            caption="Foto disimpan pada akun dan dapat diubah kapan saja."
            right={
              <RingButton
                icon="close"
                disabled={photoBusy}
                onPress={() => !photoBusy && setPhotoModalVisible(false)}
                accessibilityLabel="Tutup"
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
              accessibilityLabel="Pilih foto dari galeri"
              leading={<RowIcon icon="image" tone="soft" />}
              title={photoBusy ? "Memproses..." : "Pilih dari galeri"}
              trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
            />
            <ListRow
              last={!user?.photoUrl}
              onPress={() => void handlePickAvatar("camera")}
              accessibilityLabel="Ambil foto dengan kamera"
              leading={<RowIcon icon="camera" tone="accent" />}
              title="Ambil foto dengan kamera"
              trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
            />
            {user?.photoUrl && (
              <ListRow
                last
                onPress={() => void handleRemoveAvatar()}
                accessibilityLabel="Hapus foto profil"
                leading={<RowIcon icon="trash" tone="plain" />}
                title="Hapus foto profil"
                trailing={<LineIcon name="chevronRight" size={18} color="#7d8781" />}
              />
            )}
          </Surface>

          <PillButton
            label="Batal"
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
        accessibilityLabel="Ubah data dan target"
        contentClassName="w-full max-w-lg bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
      >
        <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
          <View className="px-5 sm:px-6 pt-2 flex-shrink-0">
            <CardHead
              title="Ubah data & target"
              caption="Tanggal lahir, berat badan, dan fokus menghitung target kalori harian."
              right={
                <RingButton
                  icon="close"
                  disabled={isSaving}
                  onPress={() => !isSaving && setEditModalVisible(false)}
                  accessibilityLabel="Tutup"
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
                <LineIcon name="check" size={16} color="#0e7a52" strokeWidth={2.4} />
                <AppText weight="bold" className="text-xs text-primary-text">
                  Profil dan target kalori berhasil diperbarui
                </AppText>
              </View>
            )}

            {/* Account Name */}
            <View className="mb-4">
              <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                Nama lengkap
              </AppText>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder="Nama lengkap"
                editable={!isSaving}
                className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                style={{ fontFamily: "Urbanist-SemiBold", fontSize: 15, includeFontPadding: false }}
                accessibilityLabel="Nama lengkap"
              />
            </View>

            {/* Goal Selector */}
            <View className="mb-4">
              <AppText weight="semibold" className="text-[13px] text-muted mb-2">
                Fokus utama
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
                        {GOAL_LABELS[g]}
                      </AppText>
                    </PressableScale>
                  );
                })}
              </View>
            </View>

            {/* Gender Selector */}
            <View className="mb-4">
              <AppText weight="semibold" className="text-[13px] text-muted mb-2">
                Jenis kelamin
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
                        {GENDER_LABELS[g]}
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
                  Berat saat ini (kg)
                </AppText>
                <TextInput
                  value={editWeight}
                  onChangeText={setEditWeight}
                  keyboardType="numeric"
                  placeholder="65"
                  editable={!isSaving}
                  className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                  style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                  accessibilityLabel="Berat saat ini kg"
                />
              </View>

              <View className="flex-1">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  Berat sasaran (kg)
                </AppText>
                <TextInput
                  value={editTargetWeight}
                  onChangeText={setEditTargetWeight}
                  keyboardType="numeric"
                  placeholder="60"
                  editable={!isSaving}
                  className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                  style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                  accessibilityLabel="Berat sasaran kg"
                />
              </View>

              <View className="w-[96px]">
                <AppText weight="semibold" className="text-[12.5px] text-muted mb-1.5">
                  Tinggi (cm)
                </AppText>
                <TextInput
                  value={editHeight}
                  onChangeText={setEditHeight}
                  keyboardType="numeric"
                  placeholder="170"
                  editable={!isSaving}
                  className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3 text-ink text-base"
                  style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                  accessibilityLabel="Tinggi badan cm"
                />
              </View>
            </View>

            <View className="bg-card-2 border border-line rounded-2xl px-3.5 py-2.5 mb-4">
              <AppText weight="medium" className="text-[12px] text-muted leading-snug">
                Berat sasaran dipakai untuk memantau progres. Mengubah angka ini saja tidak mengubah target kalori.
              </AppText>
            </View>

            {/* Direct Date of Birth Editor */}
            <View className="mb-4">
              <View className="flex-row items-center justify-between mb-2">
                <AppText weight="semibold" className="text-[13px] text-muted">
                  Tanggal lahir
                </AppText>
                <AppText weight="bold" className="text-[12.5px] text-primary-text" style={tnum}>
                  {birthDateValidation.valid
                    ? `${formatBirthDateId(birthDateValidation.birthDate)} · ${birthDateValidation.age} thn`
                    : "Tanggal belum valid"}
                </AppText>
              </View>

              <View className="flex-row gap-2.5 mb-2.5">
                <View className="flex-1">
                  <AppText weight="semibold" className="text-[12px] text-muted mb-1">
                    Tanggal (1 s/d {maxDaysForSelectedMonth})
                  </AppText>
                  <TextInput
                    value={editBirthDay}
                    onChangeText={(val) => setEditBirthDay(val.replace(/[^0-9]/g, "").slice(0, 2))}
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="15"
                    editable={!isSaving}
                    className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                    style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                    accessibilityLabel="Tanggal lahir hari"
                  />
                </View>

                <View className="flex-1">
                  <AppText weight="semibold" className="text-[12px] text-muted mb-1">
                    Tahun
                  </AppText>
                  <TextInput
                    value={editBirthYear}
                    onChangeText={(val) => setEditBirthYear(val.replace(/[^0-9]/g, "").slice(0, 4))}
                    keyboardType="number-pad"
                    maxLength={4}
                    placeholder="2000"
                    editable={!isSaving}
                    className="w-full h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-base"
                    style={{ fontFamily: "Urbanist-Bold", fontSize: 16, includeFontPadding: false }}
                    accessibilityLabel="Tahun lahir"
                  />
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
              >
                {BIRTH_MONTH_OPTIONS.map((m) => {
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
                      accessibilityLabel={`Bulan ${m.label}`}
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
                    Target saat ini
                  </AppText>
                  <AppText weight="bold" className="text-[16px] text-ink mt-0.5" style={tnum}>
                    {currentKcal.toLocaleString("id-ID")} kcal
                  </AppText>
                </View>
                <LineIcon name="chevronRight" size={16} color="#52635a" />
                <View className="flex-1 items-end">
                  <AppText weight="medium" className="text-[11.5px] text-muted">
                    Target baru
                  </AppText>
                  <AppText weight="bold" className="text-[18px] text-primary-text mt-0.5" style={tnum}>
                    {previewPlan.targetCalories.toLocaleString("id-ID")} kcal
                  </AppText>
                </View>
              </View>

              <View className="flex-row items-center justify-between pt-2 border-t border-line/60 flex-wrap gap-2">
                <StatusPill
                  label={
                    calorieDelta === 0
                      ? "Kalori tetap"
                      : `${calorieDelta > 0 ? "+" : ""}${calorieDelta} kcal`
                  }
                  tone={calorieDelta === 0 ? "plain" : "good"}
                />
                <AppText weight="bold" className="text-xs text-ink" style={tnum}>
                  P {previewPlan.targetProteinGrams}g · K {previewPlan.targetCarbGrams}g · L {previewPlan.targetFatGrams}g
                </AppText>
              </View>

              <AppText weight="medium" className="text-[11.5px] text-muted mt-2 leading-snug">
                Target dihitung dari berat saat ini, tinggi badan, tanggal lahir, jenis kelamin, dan fokus utama.
              </AppText>
            </ColorBlock>

            {!pinModalFooter && (
              <View className="flex-row gap-2.5 pt-1 pb-2">
                <PillButton
                  label="Batal"
                  onPress={() => setEditModalVisible(false)}
                  disabled={isSaving}
                  className="flex-1"
                />
                <PillButton
                  label={isSaving ? "Menyimpan..." : "Simpan"}
                  variant="primary"
                  icon="check"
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
                label="Batal"
                onPress={() => setEditModalVisible(false)}
                disabled={isSaving}
                className="flex-1"
              />
              <PillButton
                label={isSaving ? "Menyimpan..." : "Simpan"}
                variant="primary"
                icon="check"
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
