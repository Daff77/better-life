import React, { useState } from "react";
import { View } from "react-native";
import { AppText, Input, StatusPill } from "@/components/ui";
import { AppButton } from "@/components/ui/AppButton";
import { PressableScale } from "@/components/ui/PressableScale";
import { INGREDIENTS_DATABASE, calculateIngredientNutrition } from "@/data/ingredientsDatabase";
import { draftItem, nutrientKeys, photoItems, summarizePhoto, type PhotoEstimate } from "@/lib/photoMeal";
import { type JournalCategory } from "@/lib/schemas";
import { mealLabel } from "@/constants/MealLabels";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

const times: JournalCategory[] = ["Breakfast", "Lunch", "Dinner", "Snack"];

interface Props {
  estimate: PhotoEstimate;
  initialCategory: JournalCategory;
  dateLabel: string;
  busy: boolean;
  onDiscard: () => void;
  onSave: (title: string, category: JournalCategory, totals: NonNullable<ReturnType<typeof summarizePhoto>>) => void;
}

export function PhotoMealReview({ estimate, initialCategory, dateLabel, busy, onDiscard, onSave }: Props) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const nutrients = [
    t("photoReview.calLabel"),
    t("photoReview.proteinLabel"),
    t("photoReview.carbsLabel"),
    t("photoReview.fatLabel"),
  ];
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
        <StatusPill label={t("photoReview.pill")} tone="warn" dot={false} />
        <AppText weight="bold" className="text-xl text-ink">{t("photoReview.title")}</AppText>
        <AppText className="text-sm text-muted">
          {t("photoReview.initialEst", { portion: estimate.portion, min: estimate.calorieMin, max: estimate.calorieMax })}
        </AppText>
        {!!estimate.notes && <AppText className="text-sm text-muted">{estimate.notes}</AppText>}
        <AppText className="text-sm text-muted">{t("photoReview.safetyNote")}</AppText>
      </View>
      {items.map((item, i) => (
        <View key={i} className="rounded-2xl bg-card-2 p-3 gap-2">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("photoReview.editItemA11y", { name: item.title || t("photoReview.foodFallback") })}
            accessibilityState={{ expanded: expanded === i }}
            disabled={busy}
            onPress={() => setExpanded(expanded === i ? null : i)}
            className="min-h-[48px] flex-row items-center gap-2"
          >
            <View className="flex-1 min-w-0">
              <AppText weight="semibold" className="text-ink">{item.title || t("photoReview.foodTitleFallback")}</AppText>
              <AppText className="text-xs text-muted mt-1">{t("photoReview.itemQtyPerServing", { qty: item.quantity, portion: item.portion, cal: item.calories })}</AppText>
            </View>
            <AppText weight="semibold" className="text-primary-text">{expanded === i ? t("photoReview.close") : t("photoReview.edit")}</AppText>
          </PressableScale>
          {expanded === i && (
            <>
              <Input label={t("photoReview.foodNameLabel")} value={item.title} maxLength={150} editable={!busy}
                onChangeText={text => update(i, "title", text)} keyboardAppearance={colors.keyboardAppearance} />
              <Input label={t("photoReview.dishQtyLabel")} value={item.quantity} keyboardType="decimal-pad"
                editable={!busy} onChangeText={text => update(i, "quantity", text)} keyboardAppearance={colors.keyboardAppearance} />
              <AppText weight="medium" className="text-ink">{t("photoReview.nutritionPerItem")}</AppText>
              {nutrientKeys.map((key, k) => (
                <Input key={key} label={nutrients[k]} keyboardType="decimal-pad" value={item[key]}
                  editable={!busy} onChangeText={text => update(i, key, text)} keyboardAppearance={colors.keyboardAppearance} />
              ))}
              <AppButton title={t("photoReview.removeFoodBtn")} variant="outline" disabled={busy} onPress={() => {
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
          <Input label={t("photoReview.searchLabel")} placeholder={t("photoReview.searchPlaceholder")} value={query}
            editable={!busy} onChangeText={setQuery} keyboardAppearance={colors.keyboardAppearance} />
          {!!query.trim() && !matches.length && <AppText className="text-muted">{t("photoReview.searchEmpty")}</AppText>}
          {matches.map(food => (
            <PressableScale key={food.id} accessibilityRole="button" accessibilityLabel={t("photoReview.addItemA11y", { name: food.name })}
              className="min-h-[48px] px-3 py-2 bg-card-2 rounded-xl" disabled={busy}
              onPress={() => {
                const nutrition = calculateIngredientNutrition(food, food.defaultServingGrams);
                setItems(prev => [...prev, draftItem({
                  ...nutrition, title: food.name, portion: food.servingLabel,
                })]);
                setQuery(null);
                setExpanded(null);
              }}>
              <AppText weight="semibold" className="text-ink">{food.name}</AppText>
              <AppText className="text-xs text-muted">{food.servingLabel}</AppText>
            </PressableScale>
          ))}
        </View>
      )}
      {items.length < 12 && (
        <AppButton title={query === null ? t("photoReview.addIngredientBtn") : t("photoReview.closeSearchBtn")}
          variant="outline" disabled={busy} onPress={() => setQuery(query === null ? "" : null)} />
      )}
      {(items.length > 1 || customTitle !== null) && (
        <Input label={t("photoReview.journalNameLabel")} value={title} maxLength={150} editable={!busy} onChangeText={setCustomTitle} keyboardAppearance={colors.keyboardAppearance} />
      )}
      <Input label={t("photoReview.servingsLabel")} value={servings} onChangeText={setServings}
        keyboardType="decimal-pad" editable={!busy} keyboardAppearance={colors.keyboardAppearance} />
      {total ? (
        <View className="rounded-2xl bg-primary-light p-3 gap-1" accessibilityLiveRegion="polite">
          <AppText weight="bold" className="text-xl text-primary-text">{t("photoReview.totalCalories", { calories: total.calories })}</AppText>
          <AppText className="text-sm text-ink">{t("photoReview.totalMacros", { p: total.proteinGrams, c: total.carbsGrams, f: total.fatGrams })}</AppText>
        </View>
      ) : (
        <AppText accessibilityRole="alert" className="text-bad">
          {items.length ? t("photoReview.errInvalid") : t("photoReview.errNoItems")}
        </AppText>
      )}
      <AppText weight="bold" className="text-ink">{t("photoReview.mealTimeHeading", { date: dateLabel })}</AppText>
      <View className="flex-row flex-wrap gap-2">
        {times.map(value => (
          <AppButton key={value} style={{ flexGrow: 1, flexBasis: "45%", minWidth: 113 }} accessibilityState={{ selected: category === value }}
            title={mealLabel(value, language)} variant={category === value ? "primary" : "outline"}
            disabled={busy} onPress={() => setCategory(value)} />
        ))}
      </View>
      <AppButton title={t("photoReview.saveBtn")} disabled={!total || busy || !title.trim()} loading={busy}
        onPress={() => total && onSave(title.length <= 150 ? title : title.slice(0, 149) + "…", category, total)} />
      <AppButton title={t("photoReview.discardBtn")} variant="outline" disabled={busy} onPress={onDiscard} />
    </View>
  );
}
