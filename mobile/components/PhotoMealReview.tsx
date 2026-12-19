import React, { useState } from "react";
import { View } from "react-native";
import { AppText, Input, StatusPill } from "@/components/ui";
import { AppButton } from "@/components/ui/AppButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { INGREDIENTS_DATABASE, calculateIngredientNutrition } from "@/data/ingredientsDatabase";
import { draftItem, nutrientKeys, photoItems, summarizePhoto, type PhotoEstimate } from "@/lib/photoMeal";
import { type JournalCategory } from "@/lib/schemas";
import { mealLabel } from "@/constants/MealLabels";

const times: JournalCategory[] = ["Breakfast", "Lunch", "Dinner", "Snack"];
const nutrients = ["Kalori (kkal)", "Protein (g)", "Karbohidrat (g)", "Lemak (g)"];

interface Props {
  estimate: PhotoEstimate;
  initialCategory: JournalCategory;
  dateLabel: string;
  busy: boolean;
  onDiscard: () => void;
  onSave: (title: string, category: JournalCategory, totals: NonNullable<ReturnType<typeof summarizePhoto>>) => void;
}

export function PhotoMealReview({ estimate, initialCategory, dateLabel, busy, onDiscard, onSave }: Props) {
  const [items, setItems] = useState(() => photoItems(estimate));
  const [expanded, setExpanded] = useState<number | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [category, setCategory] = useState(initialCategory);
  const [servings, setServings] = useState("1");
  const total = summarizePhoto(items, servings);
  const matches = query?.trim()
    ? INGREDIENTS_DATABASE.filter(i => i.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6)
    : [];
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const names = items.map(i => i.title.trim()).join(", ");
  const title = customTitle ?? (names.length > 150 ? estimate.title : names);
  const update = (index: number, key: keyof typeof items[number], text: string) =>
    setItems(prev => prev.map((item, i) => i === index ? { ...item, [key]: text } : item));

  return (
    <View className="p-4 rounded-[22px] bg-card gap-4">
      <View className="items-start gap-2">
        <StatusPill label="Perkiraan dari foto" tone="warn" dot={false} />
        <AppText weight="bold" className="text-xl text-ink">Periksa hasil estimasi</AppText>
        <AppText className="text-sm text-muted">
          {estimate.portion} · Perkiraan awal {estimate.calorieMin}–{estimate.calorieMax} kkal
        </AppText>
        {!!estimate.notes && <AppText className="text-sm text-muted">{estimate.notes}</AppText>}
        <AppText className="text-sm text-muted">Periksa porsi dan bahan. Foto tidak menjamin keamanan alergi.</AppText>
      </View>
      {items.map((item, i) => (
        <View key={i} className="rounded-2xl bg-card-2 p-3 gap-2">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`Ubah ${item.title || "makanan"}`}
            accessibilityState={{ expanded: expanded === i }}
            disabled={busy}
            onPress={() => setExpanded(expanded === i ? null : i)}
            className="min-h-[48px] flex-row items-center gap-2"
          >
            <View className="flex-1 min-w-0">
              <AppText weight="semibold" className="text-ink">{item.title || "Nama makanan"}</AppText>
              <AppText className="text-xs text-muted mt-1">{item.quantity} × {item.portion} · {item.calories} kkal per porsi</AppText>
            </View>
            <AppText weight="semibold" className="text-primary-text">{expanded === i ? "Tutup" : "Ubah"}</AppText>
          </PressableScale>
          {expanded === i && (
            <>
              <Input label="Nama makanan" value={item.title} maxLength={150} editable={!busy}
                onChangeText={text => update(i, "title", text)} />
              <Input label="Jumlah dalam satu hidangan" value={item.quantity} keyboardType="decimal-pad"
                editable={!busy} onChangeText={text => update(i, "quantity", text)} />
              <AppText weight="medium">Gizi per porsi bahan</AppText>
              {nutrientKeys.map((key, k) => (
                <Input key={key} label={nutrients[k]} keyboardType="decimal-pad" value={item[key]}
                  editable={!busy} onChangeText={text => update(i, key, text)} />
              ))}
              <AppButton title="Hapus makanan" variant="outline" disabled={busy} onPress={() => {
                setItems(prev => prev.filter((_, index) => index !== i));
                setExpanded(null);
                if (items.length === 1) setQuery("");
              }} />
            </>
          )}
        </View>
      ))}
      {query !== null && (
        <View className="gap-2">
          <Input label="Cari bahan atau lauk" placeholder="Misal tempe" value={query}
            editable={!busy} onChangeText={setQuery} />
          {!!query.trim() && !matches.length && <AppText>Pencarian tidak menemukan bahan.</AppText>}
          {matches.map(food => (
            <PressableScale key={food.id} accessibilityRole="button" accessibilityLabel={`Tambahkan ${food.name}`}
              className="min-h-[48px] px-3 py-2 bg-card-2 rounded-xl" disabled={busy}
              onPress={() => {
                const nutrition = calculateIngredientNutrition(food, food.defaultServingGrams);
                setItems(prev => [...prev, draftItem({
                  ...nutrition, title: food.name, portion: food.servingLabel,
                })]);
                setQuery(null);
                setExpanded(null);
              }}>
              <AppText weight="semibold">{food.name}</AppText>
              <AppText className="text-xs text-muted">{food.servingLabel}</AppText>
            </PressableScale>
          ))}
        </View>
      )}
      {items.length < 12 && (
        <AppButton title={query === null ? "Tambah bahan atau lauk" : "Tutup pencarian"}
          variant="outline" disabled={busy} onPress={() => setQuery(query === null ? "" : null)} />
      )}
      {(items.length > 1 || customTitle !== null) && (
        <Input label="Nama di jurnal" value={title} maxLength={150} editable={!busy} onChangeText={setCustomTitle} />
      )}
      <Input label="Jumlah porsi dari foto" value={servings} onChangeText={setServings}
        keyboardType="decimal-pad" editable={!busy} />
      {total ? (
        <View className="rounded-2xl bg-primary-light p-3 gap-1" accessibilityLiveRegion="polite">
          <AppText weight="bold" className="text-xl text-primary-text">Total {total.calories} kkal</AppText>
          <AppText className="text-sm text-ink">Protein {total.proteinGrams} g · Karbo {total.carbsGrams} g · Lemak {total.fatGrams} g</AppText>
        </View>
      ) : (
        <AppText accessibilityRole="alert" className="text-bad">
          {items.length ? "Periksa nama makanan, nilai gizi, dan jumlah porsi (lebih dari 0 hingga 20)." : "Tambahkan makanan untuk melanjutkan."}
        </AppText>
      )}
      <AppText weight="bold">Waktu makan · {dateLabel}</AppText>
      <View className="flex-row flex-wrap gap-2">
        {times.map(value => (
          <AppButton key={value} style={{ flexGrow: 1, flexBasis: "45%", minWidth: 113 }} accessibilityState={{ selected: category === value }}
            title={mealLabel(value)} variant={category === value ? "primary" : "outline"}
            disabled={busy} onPress={() => setCategory(value)} />
        ))}
      </View>
      <AppButton title="Catat makanan" disabled={!total || busy || !title.trim()} loading={busy}
        onPress={() => total && onSave(title.length <= 150 ? title : title.slice(0, 149) + "…", category, total)} />
      <AppButton title="Hapus hasil" variant="outline" disabled={busy} onPress={onDiscard} />
    </View>
  );
}
