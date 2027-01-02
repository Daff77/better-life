import { fetchApi } from "@/lib/api/transport";
import React, { useEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { AppText, Header, Input } from "@/components/ui";
import { AssistantChat } from "@/components/AssistantChat";
import { Illustration } from "@/components/ui/Illustration";
import { Mascot } from "@/components/ui/Mascot";
import { LineIcon } from "@/components/ui/LineIcon";
import { Pressable } from "react-native";
import { AppButton } from "@/components/ui/AppButton";
import { API_BASE_URL } from "@/lib/api/config";
import { sessionStorage } from "@/lib/sessionStorage";
import { accountRevision } from "@/lib/accountScope";
import { useJournalStore, getTodayDateKey } from "@/stores/useJournalStore";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { JournalCategorySchema, type JournalCategory } from "@/lib/schemas";
import type { PhotoEstimate, summarizePhoto } from "@/lib/photoMeal";
import { PhotoMealReview } from "@/components/PhotoMealReview";
import { formatShortDateRange } from "@/lib/dateFormat";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

export default function AssistantScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isPremium = useSubscriptionStore(state => state.isPremium);
  const { mode, mealTime, date } = useLocalSearchParams<{ mode?: string; mealTime?: string; date?: string }>();
  const initialCategory = JournalCategorySchema.safeParse(mealTime).data ?? "Lunch";
  const activeDate = useJournalStore(state => state.activeDate);
  const journalDate = date && date === activeDate ? date : getTodayDateKey();
  const scroller = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [photoFromChat, setPhotoFromChat] = useState(false);
  const goBack = () => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)");
  const [image, setImage] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [estimate, setEstimate] = useState<PhotoEstimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedDate, setSavedDate] = useState<string | null>(null);

  const locked = useRef(false);
  const mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); }; }, []);

  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError("");
    try { await task(); } catch (err) { if (mounted.current) setError(err instanceof Error ? err.message : t("assistant.errGeneric")); }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  async function request(path: string, body: unknown) {
    const revision = accountRevision();
    const session = await sessionStorage.getSession();
    if (!session?.token) throw new Error(t("assistant.errSignIn"));
    const abort = new AbortController(); controller.current = abort;
    const timer = setTimeout(() => abort.abort(), 55000);
    try {
      const response = await fetchApi(`${API_BASE_URL}/assistant/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.token}` }, body: JSON.stringify(body), signal: abort.signal });
      if (revision !== accountRevision() || !mounted.current) throw new Error(t("assistant.errSessionChanged"));
      if (response.status >= 500) throw new Error(t("assistant.errUnavailable"));
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || t("assistant.errRequestFailed"));
      return data;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") throw new Error(t("assistant.errTimeout"));
      throw err;
    } finally { clearTimeout(timer); }
  }
  const pick = (camera: boolean) => run(async () => {
    if (!isPremium) return;
    if (camera && Platform.OS !== "web") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) throw new Error(t("assistant.errCameraPerm"));
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.65, base64: true };
    const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset.base64 || asset.base64.length > 5500000) throw new Error(t("assistant.errPhotoSize"));
    const mime = asset.mimeType || "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) throw new Error(t("assistant.errPhotoFormat"));
    setImage(`data:${mime};base64,${asset.base64}`); setEstimate(null); setSavedDate(null);
  });
  const analyze = () => run(async () => {
    if (!isPremium) return;
    const data = await request("photo", { image, description });
    setEstimate(data.estimate); setSavedDate(null);
  });
  const save = (
    title: string, category: JournalCategory, totals: NonNullable<ReturnType<typeof summarizePhoto>>
  ) => run(async () => {
    if (!estimate || savedDate || !isPremium) return;
    const revision = accountRevision();
    await useJournalStore.getState().addEntry({ title, category, ...totals }, journalDate);
    if (mounted.current && revision === accountRevision()) {
      setSavedDate(journalDate);
      setImage(null);
      setDescription("");
      setEstimate(null);
    }
  });

  useEffect(() => {
    if (!estimate && !savedDate) return;
    const id = requestAnimationFrame(() => scroller.current?.scrollTo({ y: 0, animated: false }));
    return () => cancelAnimationFrame(id);
  }, [estimate, savedDate]);

  if (mode !== "photo" && !photoFromChat) return <ScreenWrapper maxWidth="narrow" edges={["top", "left", "right", "bottom"]} style={{ backgroundColor: colors.canvas }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line2 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.back")} onPress={goBack} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}><LineIcon name="arrowLeft" size={23} color={colors.iconDefault} /></Pressable>
        <View style={{ flex: 1, minWidth: 0 }}><AppText weight="bold" numberOfLines={1} style={{ fontSize: 21, color: colors.ink }}>{t("assistant.headerTitle")}</AppText><AppText numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>{t("assistant.headerSubtitle")}</AppText></View>
        <Pressable accessibilityRole="button" accessibilityLabel={t("assistant.photoBtnA11y")} onPress={() => setPhotoFromChat(true)} style={{ minHeight: 48, minWidth: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}><LineIcon name="camera" size={22} color={colors.primary} /><AppText style={{ fontSize: 12, color: colors.primary }}>{t("common.premium")}</AppText></Pressable>
      </View>
      <AssistantChat request={request} />
    </KeyboardAvoidingView>
  </ScreenWrapper>;

  return <ScreenWrapper maxWidth="narrow" style={{ backgroundColor: colors.canvas }}>
    <Header
      title={t("assistant.photoHeaderTitle")}
      onBack={() => {
        if (mode === "photo") return goBack();
        setPhotoFromChat(false);
        setError("");
      }}
    />
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        ref={scroller}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingVertical: 12,
          gap: 16,
          paddingBottom: Math.max(insets.bottom, 24) + 20,
        }}
      >
        {!estimate && !savedDate && (
          <AppText style={{ color: colors.muted, fontSize: 13 }}>{t("assistant.openAiDisclaimer")}</AppText>
        )}
        {!isPremium ? (
          <View style={{ padding: 20, backgroundColor: colors.card, borderRadius: 22, gap: 14 }}>
            <Illustration
              source={require("../../assets/images/features/feature-ai-scanner.png")}
              maxWidth={252}
            />
            <AppText weight="semibold" style={{ fontSize: 20 }}>{t("assistant.premiumTitle")}</AppText>
            <AppText>{t("assistant.premiumDesc")}</AppText>
            <AppButton title={t("assistant.viewPlansBtn")} onPress={() => router.push("/(app)/upgrade")} />
          </View>
        ) : savedDate ? (
          <View className="p-5 bg-card rounded-[22px] gap-3">
            <AppText accessibilityLiveRegion="polite" weight="bold" className="text-lg text-ink">{t("assistant.loggedTitle")}</AppText>
            <AppButton title={t("assistant.viewJournalBtn")} onPress={() => {
              useJournalStore.getState().setActiveDate(savedDate);
              router.navigate("/(app)/(tabs)");
            }} />
            <AppButton title={t("assistant.anotherPhotoBtn")} variant="outline" onPress={() => setSavedDate(null)} />
          </View>
        ) : estimate ? (
          <PhotoMealReview estimate={estimate} initialCategory={initialCategory} busy={busy}
            dateLabel={journalDate === getTodayDateKey() ? t("assistant.todayLabel") : formatShortDateRange(journalDate, journalDate, language)}
            onSave={save} onDiscard={() => { setEstimate(null); setError(""); }} />
        ) : <>
          <View style={{ padding: 20, backgroundColor: colors.card, borderRadius: 22, gap: 14 }}>
            <View className="flex-row items-center gap-3">
              <AppText weight="bold" className="flex-1">{t("assistant.pickTitle")}</AppText>
              {!image && (
                <Mascot
                  pose="scan"
                  size={64}
                  motion="welcome"
                  bubbleText={t("tunas.bubble.scan")}
                  bubbleAlign="right"
                  touchFeedback
                />
              )}
            </View>
            {image && <Image source={{ uri: image }} accessibilityLabel={t("assistant.pickedPhotoA11y")} style={{ width: "100%", height: 210, borderRadius: 16 }} resizeMode="contain" />}
            <AppButton title={t("assistant.pickGalleryBtn")} variant="outline" disabled={busy} onPress={() => pick(false)} />
            <AppButton title={t("assistant.takePhotoBtn")} variant="outline" disabled={busy} onPress={() => pick(true)} />
            <Input label={t("assistant.portionDescLabel")} value={description} onChangeText={setDescription} maxLength={1000} editable={!busy} placeholder={t("assistant.portionDescPlaceholder")} />
            <AppButton title={t("assistant.estimateCalBtn")} loading={busy} disabled={!image} onPress={analyze} />
          </View>
        </>}
        {!!error && <View accessibilityRole="alert"><AppText style={{ color: colors.bad }}>{error}</AppText></View>}
      </ScrollView>
    </KeyboardAvoidingView>
  </ScreenWrapper>;
}
