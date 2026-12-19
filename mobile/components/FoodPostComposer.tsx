import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Image, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FoodPostContent } from "@better-life/shared";
import { AppText, Header, Input, PillButton, Segmented, ToggleSwitch } from "@/components/ui";
import { AppButton } from "@/components/ui/AppButton";
import { foodPostsApi } from "@/lib/api/foodPostsApi";
import { accountRevision } from "@/lib/accountScope";
import { useAuthStore } from "@/stores/useAuthStore";

interface FoodPostComposerProps {
  initialKind: FoodPostContent["kind"];
  canPublishTemplate: boolean;
  onCancel: () => void;
  onPublished: () => void;
}

const kinds = [
  { value: "meal", label: "Postingan" },
  { value: "recipe", label: "Resep" },
] as const;

const nutrients = [
  ["proteinGrams", "Protein (g)"],
  ["carbsGrams", "Karbohidrat (g)"],
  ["fatGrams", "Lemak (g)"],
  ["fiberGrams", "Serat (g)"],
] as const;

function grams(text: string) {
  const decimal = text.trim().replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(decimal) ? Number(decimal) : NaN;
}

function photoData(asset: ImagePicker.ImagePickerAsset) {
  // Native pickers can return JPEG bytes even when the original file was HEIC.
  const bytes = asset.base64 ?? "";
  const type = bytes.startsWith("/9j/") ? "jpeg"
    : bytes.startsWith("iVBORw0KGgo") ? "png"
    : bytes.startsWith("UklGR") ? "webp" : null;
  if (!type) throw new Error("Pilih foto JPG, PNG, atau WebP.");
  const data = `data:image/${type};base64,${bytes}`;
  if (data.length > 5_500_000) throw new Error("Foto terlalu besar. Pilih foto di bawah 4 MB.");
  return data;
}

export function FoodPostComposer({ initialKind, canPublishTemplate, onCancel, onPublished }: FoodPostComposerProps) {
  const insets = useSafeAreaInsets();
  const name = useAuthStore(state => state.user?.name);
  const [kind, setKind] = useState(initialKind);
  const [photo, setPhoto] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [serving, setServing] = useState("");
  const [calories, setCalories] = useState("");
  const [values, setValues] = useState({ proteinGrams: "", carbsGrams: "", fatGrams: "", fiberGrams: "" });
  const [ingredients, setIngredients] = useState("");
  const [steps, setSteps] = useState("");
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
        setPhotoError("Izinkan akses kamera di pengaturan atau pilih foto dari galeri.");
        return;
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], base64: true, quality: 0.74 };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const asset = result.assets[0];
      try {
        setPhoto(photoData(asset));
      } catch (err) {
        setPhotoError(err instanceof Error ? err.message : "Foto tidak dapat dibaca.");
      } finally {
        if (Platform.OS === "web" && asset.uri.startsWith("blob:")) URL.revokeObjectURL(asset.uri);
      }
    } catch {
      setPhotoError("Foto belum bisa dibuka. Coba lagi atau pilih foto lain.");
    } finally {
      setPicking(false);
      locked.current = false;
    }
  }

  async function publish() {
    if (locked.current) return;
    if (!photo) {
      setPhotoError("Tambahkan foto asli makanan Anda.");
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    if (!title.trim()) return setError("Isi nama makanan.");
    if (recipe && (!ingredients.trim() || !steps.trim())) return setError("Lengkapi bahan, takaran, dan cara membuat.");
    if (!serving.trim()) return setError("Tuliskan ukuran satu porsi.");
    const kcal = Number(calories);
    if (!/^\d+$/.test(calories.trim()) || kcal < 1 || kcal > 10_000) {
      return setError("Isi kalori per porsi dengan angka bulat antara 1 dan 10.000.");
    }
    const nutrition = {
      proteinGrams: grams(values.proteinGrams), carbsGrams: grams(values.carbsGrams),
      fatGrams: grams(values.fatGrams), fiberGrams: grams(values.fiberGrams),
    };
    for (const [key, label] of nutrients) {
      if (!Number.isFinite(nutrition[key]) || nutrition[key] > 2000) {
        return setError(`Isi ${label} dengan angka antara 0 dan 2.000.`);
      }
    }
    if (revision.current !== accountRevision()) return setError("Akun berubah. Buka kembali formulir ini.");
    locked.current = true;
    setPublishing(true);
    setError("");
    try {
      await foodPostsApi.publish({
        kind, photo, title: title.trim(), caption: caption.trim(), serving: serving.trim(),
        calories: kcal, nutrition, chefTemplate: recipe && canPublishTemplate && chefTemplate,
        ingredients: recipe ? ingredients.trim() : "", steps: recipe ? steps.trim() : "",
      });
      if (revision.current === accountRevision()) onPublished();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Postingan belum terbit. Coba lagi.");
      locked.current = false;
      setPublishing(false);
    }
  }

  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title="Bagikan makanan" onBack={publishing ? undefined : onCancel} />
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 24 }}>
        <Segmented options={kinds} value={kind} stretch accessibilityLabel="Jenis postingan"
          onChange={value => {
            if (!busy) {
              setKind(value);
              setChefTemplate(false);
              setError("");
            }
          }} />
        <View className="gap-3 my-4">
          {photo ? (
            <Image source={{ uri: photo }} resizeMode="contain" accessibilityLabel="Foto makanan yang dipilih"
              style={{ width: "100%", height: 210, borderRadius: 16 }} />
          ) : (
            <AppText className="text-sm text-muted">Gunakan foto asli makanan yang Anda ambil sendiri.</AppText>
          )}
          <View className="flex-row flex-wrap gap-2">
            <PillButton label={photo ? "Ganti foto" : "Pilih dari galeri"} variant="soft" disabled={busy} onPress={() => pick(false)} />
            <PillButton label="Ambil foto" icon="camera" disabled={busy} onPress={() => pick(true)} />
          </View>
          {!!photoError && <AppText accessibilityRole="alert" className="text-bad">{photoError}</AppText>}
        </View>
        <Input label="Nama makanan" value={title} onChangeText={setTitle} maxLength={120} editable={!publishing} />
        <Input label="Cerita (opsional)" value={caption} onChangeText={setCaption} maxLength={1200}
          multiline textAlignVertical="top" editable={!publishing} />
        {recipe && (
          <>
            <Input label="Bahan dan takaran" value={ingredients} onChangeText={setIngredients} maxLength={3000}
              multiline textAlignVertical="top" style={{ minHeight: 88 }} editable={!publishing}
              placeholder="Satu bahan per baris" />
            <Input label="Cara membuat" value={steps} onChangeText={setSteps} maxLength={5000}
              multiline textAlignVertical="top" style={{ minHeight: 108 }} editable={!publishing}
              placeholder="Satu langkah per baris" />
          </>
        )}
        <AppText weight="bold" className="text-lg text-ink mt-2 mb-2">Gizi per porsi</AppText>
        <Input label="Ukuran satu porsi" value={serving} onChangeText={setServing} maxLength={80}
          placeholder="Misalnya 1 mangkuk (250 g)" editable={!publishing} />
        <Input label="Kalori (kkal)" value={calories} onChangeText={setCalories} keyboardType="number-pad"
          editable={!publishing} />
        <View className="flex-row flex-wrap justify-between">
          {nutrients.map(([key, label]) => (
            <View key={key} style={{ width: "48.5%" }}>
              <Input label={label} keyboardType="decimal-pad" value={values[key]}
                editable={!publishing} onChangeText={text => setValues(prev => ({ ...prev, [key]: text }))} />
            </View>
          ))}
        </View>
        {recipe && canPublishTemplate && (
          <View className="flex-row items-center gap-3 mb-3">
            <AppText className="flex-1 text-ink" weight="semibold">Jadikan template Chef Better Life</AppText>
            <ToggleSwitch value={chefTemplate} onValueChange={setChefTemplate} disabled={publishing}
              accessibilityLabel="Jadikan template Chef Better Life" />
          </View>
        )}
        <AppText className="text-sm text-muted mb-3">
          Semua anggota Better Life dapat melihat {recipe ? "resep" : "postingan"} ini beserta nama Anda
          {name ? ` (${name})` : ""} dan mencatatnya di jurnal mereka.
        </AppText>
        {!!error && <AppText accessibilityRole="alert" className="text-bad mb-3">{error}</AppText>}
        <AppButton title={recipe ? "Terbitkan resep" : "Terbitkan postingan"}
          loading={publishing} disabled={busy} onPress={publish} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
