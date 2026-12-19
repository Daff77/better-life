import { fetchApi } from "@/lib/api/transport";
import React, { useEffect, useRef, useState } from "react";
import { Colors as AssistantColors } from "@/constants/DesignTokens";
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
import { formatShortDateRangeId } from "@/lib/dateFormat";

export default function AssistantScreen() {
  const router = useRouter();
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
    try { await task(); } catch (err) { if (mounted.current) setError(err instanceof Error ? err.message : "Terjadi kesalahan. Coba lagi."); }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  async function request(path: string, body: unknown) {
    const revision = accountRevision();
    const session = await sessionStorage.getSession();
    if (!session?.token) throw new Error("Silakan masuk kembali.");
    const abort = new AbortController(); controller.current = abort;
    const timer = setTimeout(() => abort.abort(), 55000);
    try {
      const response = await fetchApi(`${API_BASE_URL}/assistant/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.token}` }, body: JSON.stringify(body), signal: abort.signal });
      if (revision !== accountRevision() || !mounted.current) throw new Error("Sesi telah berubah.");
      if (response.status >= 500) throw new Error("Asisten sedang tidak tersedia. Coba lagi nanti.");
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Permintaan gagal. Coba lagi.");
      return data;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") throw new Error("Waktu permintaan habis. Coba lagi.");
      throw err;
    } finally { clearTimeout(timer); }
  }
  const pick = (camera: boolean) => run(async () => {
    if (!isPremium) return;
    if (camera && Platform.OS !== "web") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) throw new Error("Izinkan kamera di pengaturan perangkat untuk mengambil foto.");
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.65, base64: true };
    const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset.base64 || asset.base64.length > 5500000) throw new Error("Foto terlalu besar. Gunakan foto di bawah 4 MB.");
    const mime = asset.mimeType || "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) throw new Error("Gunakan foto JPEG, PNG, atau WebP.");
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

  if (mode !== "photo" && !photoFromChat) return <ScreenWrapper maxWidth="narrow" edges={["top", "left", "right", "bottom"]} style={{ backgroundColor: "#edf1ee" }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#d5dbd7" }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Kembali" onPress={goBack} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}><LineIcon name="arrowLeft" size={23} /></Pressable>
        <View style={{ flex: 1, minWidth: 0 }}><AppText weight="bold" numberOfLines={1} style={{ fontSize: 21 }}>Asisten AI</AppText><AppText numberOfLines={1} style={{ fontSize: 12, color: "#56605a" }}>Nutrisi & kebiasaan sehat</AppText></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Foto makanan Premium" onPress={() => setPhotoFromChat(true)} style={{ minHeight: 48, minWidth: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 }}><LineIcon name="camera" size={22} color={AssistantColors.primary.DEFAULT} /><AppText style={{ fontSize: 12, color: AssistantColors.primary.DEFAULT }}>Premium</AppText></Pressable>
      </View>
      <AssistantChat request={request} />
    </KeyboardAvoidingView>
  </ScreenWrapper>;

  return <ScreenWrapper maxWidth="narrow" style={{ backgroundColor: "#edf1ee" }}>
    <Header
      title="Estimasi foto makanan"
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
          <AppText style={{ color: "#56605a", fontSize: 13 }}>Foto dan keterangan dikirim ke OpenAI untuk estimasi. Better Life tidak menyimpan foto di riwayat chat. Hindari informasi pribadi.</AppText>
        )}
        {!isPremium ? (
          <View style={{ padding: 20, backgroundColor: "#fbfdfc", borderRadius: 22, gap: 14 }}>
            <Illustration
              source={require("../../assets/images/features/feature-ai-scanner.png")}
              maxWidth={252}
            />
            <AppText weight="semibold" style={{ fontSize: 20 }}>Estimasi foto untuk Premium</AppText>
            <AppText>Kenali makanan dari foto lalu simpan ke jurnal.</AppText>
            <AppButton title="Lihat paket Premium" onPress={() => router.push("/(app)/upgrade")} />
          </View>
        ) : savedDate ? (
          <View className="p-5 bg-card rounded-[22px] gap-3">
            <AppText accessibilityLiveRegion="polite" weight="bold" className="text-lg text-ink">Makanan sudah dicatat</AppText>
            <AppButton title="Lihat jurnal" onPress={() => {
              useJournalStore.getState().setActiveDate(savedDate);
              router.navigate("/(app)/(tabs)");
            }} />
            <AppButton title="Foto makanan lain" variant="outline" onPress={() => setSavedDate(null)} />
          </View>
        ) : estimate ? (
          <PhotoMealReview estimate={estimate} initialCategory={initialCategory} busy={busy}
            dateLabel={journalDate === getTodayDateKey() ? "Hari ini" : formatShortDateRangeId(journalDate, journalDate)}
            onSave={save} onDiscard={() => { setEstimate(null); setError(""); }} />
        ) : <>
          <View style={{ padding: 20, backgroundColor: "#fbfdfc", borderRadius: 22, gap: 14 }}>
            <View className="flex-row items-center gap-3">
              <AppText weight="bold" className="flex-1">Ambil atau pilih foto makanan</AppText>
              {!image && <Mascot pose="scan" size={64} />}
            </View>
            {image && <Image source={{ uri: image }} accessibilityLabel="Foto makanan yang dipilih" style={{ width: "100%", height: 210, borderRadius: 16 }} resizeMode="contain" />}
            <AppButton title="Pilih dari galeri" variant="outline" disabled={busy} onPress={() => pick(false)} />
            <AppButton title="Ambil foto" variant="outline" disabled={busy} onPress={() => pick(true)} />
            <Input label="Keterangan porsi (opsional)" value={description} onChangeText={setDescription} maxLength={1000} editable={!busy} placeholder="Misal nasi 150 g" />
            <AppButton title="Estimasi kalori" loading={busy} disabled={!image} onPress={analyze} />
          </View>
        </>}
        {!!error && <View accessibilityRole="alert"><AppText style={{ color: "#b3301b" }}>{error}</AppText></View>}
      </ScrollView>
    </KeyboardAvoidingView>
  </ScreenWrapper>;
}
