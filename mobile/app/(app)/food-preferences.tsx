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
  Surface,
} from "@/components/ui";
import { useOnboardingStore } from "@/stores/useOnboardingStore";
import { useMealPlannerStore } from "@/stores/useMealPlannerStore";
import { RECIPES_QUERY_KEY } from "@/hooks/useRecipesQuery";

const DIET_OPTIONS = [
  {
    id: "Omnivore",
    title: "Omnivora",
    caption: "Semua bahan segar: ayam, daging, ikan, telur, sayur",
  },
  {
    id: "Mediterranean",
    title: "Mediterania",
    caption: "Kaya sayuran, ikan, minyak zaitun, dan biji-bijian utuh",
  },
  {
    id: "Pescatarian",
    title: "Pescatarian",
    caption: "Ikan, boga bahari, telur, dan pangan nabati tanpa daging",
  },
  {
    id: "Vegetarian",
    title: "Vegetarian",
    caption: "Pangan nabati, telur, dan susu tanpa daging atau ikan",
  },
  {
    id: "Vegan",
    title: "Vegan",
    caption: "Pangan nabati murni tanpa produk hewani",
  },
] as const;

const COOKING_OPTIONS: ReadonlyArray<{
  id: "Low" | "Middle" | "High";
  title: string;
  caption: string;
}> = [
  { id: "Low", title: "Pemula", caption: "Menu cepat di bawah 15 menit" },
  { id: "Middle", title: "Menengah", caption: "Nyaman memasak hidangan harian" },
  { id: "High", title: "Mahir", caption: "Siap mengolah resep lengkap" },
];

const STANDARD_ALLERGENS = [
  { id: "Lactose", title: "Susu dan laktosa", caption: "Susu sapi, keju lembut, krim" },
  { id: "Gluten", title: "Gluten dan gandum", caption: "Terigu, roti, mie gandum, pasta" },
  { id: "Nuts", title: "Kacang-kacangan", caption: "Kacang tanah, almond, mete, kenari" },
  { id: "Seafood", title: "Makanan laut", caption: "Ikan, udang, kepiting, kerang, cumi" },
  { id: "Eggs", title: "Telur", caption: "Telur ayam, bebek, dan olahan mayones" },
] as const;

const STANDARD_IDS = new Set<string>(STANDARD_ALLERGENS.map((item) => item.id.toLowerCase()));

export default function FoodPreferencesScreen() {
  const router = useRouter();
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
      setInputError("Masukkan minimal 3 karakter agar bahan dapat difilter pada resep.");
      return;
    }
    if (clean.length > 48) {
      setInputError("Nama bahan maksimal 48 karakter.");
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
      setInputError("Bahan tersebut sudah ada dalam daftar.");
      return;
    }
    if (avoidedIngredients.length >= 25) {
      setInputError("Maksimal 25 bahan tambahan yang dihindari.");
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
        text: res.error || "Gagal menyimpan preferensi pola makan.",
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
      text: "Preferensi disimpan. Periksa kembali menu yang sudah direncanakan.",
    });
  };

  return (
    <ScreenWrapper maxWidth="narrow" className="flex-1 bg-canvas">
      <Header onBack={handleBack} title="Pola makan dan alergi" />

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
                Pola makan
              </AppText>
              <View className="gap-2">
                {DIET_OPTIONS.map((item) => (
                  <ChoiceTile
                    key={item.id}
                    title={item.title}
                    caption={item.caption}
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
                  Alergi makanan
                </AppText>
                <PressableScale
                  onPress={() => {
                    setSaveStatus(null);
                    setSelectedStandardAllergens([]);
                  }}
                  className="min-h-[44px] px-2.5 justify-center"
                  accessibilityRole="button"
                  accessibilityLabel="Kosongkan alergi standar"
                >
                  <AppText weight="semibold" className="text-xs text-primary-text">
                    Reset alergi
                  </AppText>
                </PressableScale>
              </View>
              <View className="gap-2">
                {STANDARD_ALLERGENS.map((item) => (
                  <ChoiceTile
                    key={item.id}
                    multi
                    title={item.title}
                    caption={item.caption}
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
                Bahan yang dihindari
              </AppText>
              <AppText weight="medium" className="text-[12.5px] text-muted mt-1 mb-3 leading-snug">
                Tambahkan bahan spesifik seperti santan, bawang putih, cabai, atau daging merah agar resep yang memuatnya ikut disaring.
              </AppText>

              <View className="flex-row gap-2 items-center">
                <TextInput
                  value={customInput}
                  onChangeText={(text) => {
                    setCustomInput(text);
                    if (inputError) setInputError(null);
                  }}
                  placeholder="Contoh: santan, udang, wijen"
                  placeholderTextColor="#8c9690"
                  returnKeyType="done"
                  onSubmitEditing={handleAddAvoidedIngredient}
                  className="flex-1 h-12 bg-card-2 border border-line rounded-2xl px-3.5 text-ink text-sm"
                  style={{ fontFamily: "Urbanist-SemiBold", includeFontPadding: false }}
                  accessibilityLabel="Masukkan bahan yang dihindari"
                />
                <PillButton
                  label="Tambah"
                  variant="soft"
                  icon="plus"
                  size="sm"
                  onPress={handleAddAvoidedIngredient}
                  accessibilityLabel="Tambahkan bahan yang dihindari"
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
                      accessibilityLabel={`Hapus ${item} dari bahan yang dihindari`}
                    >
                      <AppText weight="semibold" className="text-xs text-primary-dark">
                        {item}
                      </AppText>
                      <LineIcon name="close" size={14} color="#0b6b47" strokeWidth={2.2} />
                    </PressableScale>
                  ))}
                </View>
              ) : (
                <AppText weight="medium" className="text-xs text-muted mt-3">
                  Belum ada bahan khusus yang ditambahkan.
                </AppText>
              )}
            </Surface>
          </FadeInView>

          {/* Cooking Skill */}
          <FadeInView index={3}>
            <Surface>
              <AppText weight="semibold" className="text-[16px] text-ink mb-2.5">
                Keahlian memasak
              </AppText>
              <View className="gap-2">
                {COOKING_OPTIONS.map((item) => (
                  <ChoiceTile
                    key={item.id}
                    title={item.title}
                    caption={item.caption}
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
                  ? "bg-primary-light border-[#bfe0d2]"
                  : "bg-bad-soft border-[#f5c2be]"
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
              label={isSaving ? "Menyimpan preferensi..." : "Simpan preferensi"}
              variant="primary"
              icon="check"
              onPress={() => void handleSave()}
              disabled={isSaving}
              accessibilityLabel="Simpan pola makan dan alergi"
            />
          </View>
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}
