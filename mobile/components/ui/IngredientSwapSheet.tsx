import React, { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, ScrollView, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { checkRecipeAllergies } from "@better-life/shared";
import {
  INGREDIENT_CATEGORIES,
  INGREDIENTS_DATABASE,
  calculateIngredientNutrition,
  type IngredientCategory,
  type IngredientItem,
} from "@/data/ingredientsDatabase";
import { formatCurrencyIdr, useTranslation, type TranslationKey } from "@/lib/i18n";
import type { CookingIngredientDraft } from "@/lib/recipeIngredients";
import { AppText } from "./AppText";
import { FilterChip } from "./FilterChip";
import { IngredientThumb } from "./IngredientThumb";
import { LineIcon } from "./LineIcon";
import { ModalSheet } from "./ModalSheet";
import { PressableScale } from "./PressableScale";
import { SearchField } from "./SearchField";
import { PillButton, RingButton, StatusPill } from "./Surface";
import { useTheme } from "@/components/ThemeProvider";

export interface IngredientSwapSheetProps {
  visible: boolean;
  mode: "replace" | "add";
  targetRow?: CookingIngredientDraft | null;
  userAllergies?: string[];
  onClose: () => void;
  onConfirm: (item: IngredientItem, grams: number) => void;
}

type CategoryFilter = "Semua" | IngredientCategory;

const ALL_CATEGORIES: ReadonlyArray<CategoryFilter> = [
  "Semua",
  ...INGREDIENT_CATEGORIES,
];
const MIN_GRAMS = 1;
const MAX_GRAMS = 2000;
const tnum = { fontVariant: ["tabular-nums" as const] };

function findCatalogById(id?: string | null): IngredientItem | null {
  if (!id) return null;
  return INGREDIENTS_DATABASE.find((item) => item.id === id) ?? null;
}

function parseGramsInput(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(MAX_GRAMS, Math.max(MIN_GRAMS, Math.round(num * 10) / 10));
}

function formatGramsField(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function getAllergenConflict(
  item: IngredientItem,
  allergies: string[],
  fallbackLabel: string
): string | null {
  if (allergies.length === 0) return null;
  const res = checkRecipeAllergies(
    {
      id: item.id,
      title: item.name,
      category: item.category,
      calories: item.per100g.calories,
      ingredients: [{ name: item.name }],
      allergens: item.allergens ?? [],
    },
    allergies
  );
  return res.safe ? null : res.violatedAllergen ?? fallbackLabel;
}

function translateCategory(
  category: CategoryFilter,
  t: (key: TranslationKey) => string
): string {
  if (category === "Semua") return t("cooking.swap.allCategories");
  return t(`cooking.category.${category}` as TranslationKey);
}

export const IngredientSwapSheet: React.FC<IngredientSwapSheetProps> = React.memo(
  ({ visible, mode, targetRow, userAllergies = [], onClose, onConfirm }) => {
    const { language, t } = useTranslation();
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const { height: windowHeight } = useWindowDimensions();
    const bodyRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
    const pinFooter = windowHeight >= 620;
    const [query, setQuery] = useState("");
    const [selectedCategory, setSelectedCategory] =
      useState<CategoryFilter>("Semua");
    const [selectedItem, setSelectedItem] = useState<IngredientItem | null>(
      null
    );
    const [gramsInput, setGramsInput] = useState("100");

    useEffect(() => {
      if (!visible) return;
      setQuery("");
      setSelectedCategory("Semua");

      if (mode === "replace" && targetRow?.catalogId) {
        const matched = findCatalogById(targetRow.catalogId);
        if (matched) {
          setSelectedItem(matched);
          const initialGrams =
            targetRow.grams && targetRow.grams > 0
              ? Math.min(MAX_GRAMS, Math.max(MIN_GRAMS, Math.round(targetRow.grams)))
              : matched.defaultServingGrams;
          setGramsInput(String(initialGrams));
          return;
        }
      }

      setSelectedItem(null);
      setGramsInput("100");
    }, [visible, mode, targetRow?.rowId, targetRow?.catalogId, targetRow?.grams]);

    const currentTargetCatalog = useMemo(
      () =>
        mode === "replace" ? findCatalogById(targetRow?.catalogId) : null,
      [mode, targetRow?.catalogId]
    );

    const currentTargetPreview = useMemo(() => {
      if (!currentTargetCatalog || !targetRow?.grams || targetRow.grams <= 0) {
        return null;
      }
      return calculateIngredientNutrition(currentTargetCatalog, targetRow.grams);
    }, [currentTargetCatalog, targetRow?.grams]);

    const filteredItems = useMemo(() => {
      const q = query.trim().toLowerCase();
      return INGREDIENTS_DATABASE.filter((item) => {
        if (selectedCategory !== "Semua" && item.category !== selectedCategory) {
          return false;
        }
        if (!q) return true;
        const localizedCat = translateCategory(item.category, t).toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          localizedCat.includes(q)
        );
      });
    }, [query, selectedCategory, t]);

    const parsedGrams = parseGramsInput(gramsInput);
    const livePreview = useMemo(() => {
      if (!selectedItem || parsedGrams === null) return null;
      return calculateIngredientNutrition(selectedItem, parsedGrams);
    }, [selectedItem, parsedGrams]);

    const allergenFallback = t("cooking.swap.allergenFallback");
    const selectedAllergenConflict = useMemo(
      () =>
        selectedItem
          ? getAllergenConflict(selectedItem, userAllergies, allergenFallback)
          : null,
      [selectedItem, userAllergies, allergenFallback]
    );

    const handlePickItem = (item: IngredientItem) => {
      Keyboard.dismiss();
      bodyRef.current?.scrollTo({ y: 0, animated: false });
      setSelectedItem(item);
      if (
        mode === "replace" &&
        targetRow?.catalogId === item.id &&
        targetRow.grams &&
        targetRow.grams > 0
      ) {
        setGramsInput(
          formatGramsField(
            Math.min(MAX_GRAMS, Math.max(MIN_GRAMS, targetRow.grams))
          )
        );
      } else {
        setGramsInput(String(item.defaultServingGrams));
      }
    };

    const handleStepGrams = (delta: number) => {
      const base =
        parsedGrams ?? selectedItem?.defaultServingGrams ?? 100;
      const next = Math.min(
        MAX_GRAMS,
        Math.max(MIN_GRAMS, Math.round(base + delta))
      );
      setGramsInput(String(next));
    };

    const handleGramsChange = (text: string) => {
      const sanitized = text.replace(/[^0-9.,]/g, "");
      setGramsInput(sanitized);
    };

    const handleConfirm = () => {
      if (!selectedItem || parsedGrams === null) return;
      onConfirm(selectedItem, parsedGrams);
    };

    const isConfirmDisabled = !selectedItem || parsedGrams === null;
    const headerTitle =
      mode === "replace"
        ? t("cooking.swap.replaceTitle")
        : t("cooking.swap.addTitle");
    const confirmLabel =
      mode === "replace"
        ? t("cooking.swap.apply")
        : t("cooking.swap.add");
    const bottomPadding =
      Platform.OS === "web" ? 16 : Math.max(insets.bottom, 16);

    const footerActions = (
      <View className="flex-row items-center gap-2.5">
        <PillButton
          label={t("cooking.swap.cancel")}
          variant="plain"
          onPress={onClose}
          className="px-4"
        />
        <PillButton
          label={confirmLabel}
          variant="primary"
          disabled={isConfirmDisabled}
          onPress={handleConfirm}
          className="flex-1"
        />
      </View>
    );

    return (
      <ModalSheet
        visible={visible}
        onClose={onClose}
        variant="sheet"
        accessibilityLabel={headerTitle}
        contentClassName="w-full sm:max-w-[540px] bg-card rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
      >
        <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
        {/* Header */}
        <View className="flex-row items-center justify-between gap-3 px-4 pt-2 pb-3 border-b border-line flex-shrink-0">
          <View className="flex-1 min-w-0">
            <AppText
              weight="bold"
              className="text-[19px] text-ink leading-6"
              accessibilityRole="header"
            >
              {headerTitle}
            </AppText>
            <AppText weight="medium" className="text-[13px] text-muted mt-0.5">
              {mode === "replace"
                ? t("cooking.swap.replaceSubtitle")
                : t("cooking.swap.addSubtitle")}
            </AppText>
          </View>
          <RingButton
            icon="close"
            onPress={onClose}
            accessibilityLabel={t("cooking.swap.closeA11y")}
          />
        </View>

        {/* Scrollable body */}
        <ScrollView
          ref={bodyRef}
          style={{ flexShrink: 1, minHeight: 0 }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 14,
            paddingBottom: pinFooter ? 16 : bottomPadding,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Current target summary in replace mode */}
          {mode === "replace" && targetRow ? (
            <View className="bg-card-2 rounded-[18px] px-3.5 py-3 mb-3.5 flex-row items-center gap-3">
              <IngredientThumb
                catalogId={targetRow.catalogId}
                category={currentTargetCatalog?.category}
                name={targetRow.name}
                size={38}
              />
              <View className="flex-1 min-w-0">
                <AppText weight="medium" className="text-[11.5px] text-muted">
                  {t("cooking.swap.currentIngredient")}
                </AppText>
                <AppText
                  weight="semibold"
                  numberOfLines={2}
                  className="text-[14px] text-ink leading-5"
                >
                  {targetRow.name}
                </AppText>
                <View className="flex-row items-center flex-wrap gap-1.5 mt-1">
                  {targetRow.amount ? (
                    <AppText
                      weight="medium"
                      className="text-[12px] text-muted"
                      style={tnum}
                    >
                      {targetRow.amount}
                    </AppText>
                  ) : null}
                  {currentTargetPreview ? (
                    <StatusPill
                      label={`${currentTargetPreview.calories} kcal`}
                      tone="plain"
                    />
                  ) : (
                    <StatusPill
                      label={
                        targetRow.catalogId
                          ? t("cooking.swap.needsGrams")
                          : t("cooking.swap.notInCatalog")
                      }
                      tone="warn"
                    />
                  )}
                </View>
              </View>
            </View>
          ) : null}

          {/* Selected ingredient editor */}
          {selectedItem ? (
            <View className="bg-primary-light/65 rounded-[20px] p-3.5 mb-4">
              <View className="flex-row items-center gap-3">
                <IngredientThumb
                  catalogId={selectedItem.id}
                  category={selectedItem.category}
                  name={selectedItem.name}
                  size={44}
                />
                <View className="flex-1 min-w-0">
                  <AppText
                    weight="bold"
                    numberOfLines={2}
                    className="text-[15px] text-ink leading-5"
                  >
                    {selectedItem.name}
                  </AppText>
                  <AppText
                    weight="medium"
                    className="text-[12.5px] text-muted mt-0.5"
                    style={tnum}
                  >
                    {`${selectedItem.servingLabel}, ${selectedItem.per100g.calories} kcal / 100 g`}
                  </AppText>
                </View>
              </View>

              {selectedAllergenConflict ? (
                <View className="mt-2.5">
                  <StatusPill
                    label={t("cooking.swap.allergenAlert", {
                      allergen: selectedAllergenConflict,
                    })}
                    tone="bad"
                    dot
                  />
                </View>
              ) : null}

              {/* Gram stepper + direct numeric input */}
              <View className="flex-row items-center gap-2 mt-3">
                <PressableScale
                  onPress={() => handleStepGrams(-10)}
                  accessibilityRole="button"
                  accessibilityLabel={t("cooking.swap.minus10gA11y")}
                  className="min-w-[52px] min-h-[44px] h-11 px-2.5 rounded-full bg-card items-center justify-center"
                >
                  <AppText
                    weight="semibold"
                    className="text-[13px] text-ink"
                    style={tnum}
                  >
                    -10 g
                  </AppText>
                </PressableScale>

                <View className="flex-1 min-w-0 flex-row items-center justify-center bg-card rounded-full min-h-[44px] h-11 px-3">
                  <TextInput
                    value={gramsInput}
                    onChangeText={handleGramsChange}
                    keyboardType="numeric"
                    returnKeyType="done"
                    accessibilityLabel={t("cooking.swap.gramsA11y")}
                    placeholder="100"
                    placeholderTextColor={colors.placeholder}
                    keyboardAppearance={colors.keyboardAppearance}
                    className="flex-1 min-w-[40px] min-h-[44px] text-center text-ink"
                    style={{
                      fontFamily: "Urbanist-Bold",
                      fontSize: 16,
                      includeFontPadding: false,
                      ...tnum,
                      ...(Platform.OS === "web"
                        ? ({ outlineStyle: "none" } as any)
                        : {}),
                    }}
                  />
                  <AppText
                    weight="semibold"
                    className="text-[13.5px] text-muted ml-1"
                  >
                    g
                  </AppText>
                </View>

                <PressableScale
                  onPress={() => handleStepGrams(10)}
                  accessibilityRole="button"
                  accessibilityLabel={t("cooking.swap.plus10gA11y")}
                  className="min-w-[52px] min-h-[44px] h-11 px-2.5 rounded-full bg-card items-center justify-center"
                >
                  <AppText
                    weight="semibold"
                    className="text-[13px] text-ink"
                    style={tnum}
                  >
                    +10 g
                  </AppText>
                </PressableScale>
              </View>

              {/* Live nutrition preview */}
              {livePreview ? (
                <View className="mt-3 pt-2.5 border-t border-selected-line/55 flex-row flex-wrap items-center gap-x-3 gap-y-1">
                  <AppText
                    weight="bold"
                    className="text-[15px] text-primary-text"
                    style={tnum}
                  >
                    {`${livePreview.calories} kcal`}
                  </AppText>
                  <AppText
                    weight="semibold"
                    className="text-[12.5px] text-ink-2"
                    style={tnum}
                  >
                    {`${t("macro.protein")} ${livePreview.proteinGrams}g`}
                  </AppText>
                  <AppText
                    weight="semibold"
                    className="text-[12.5px] text-ink-2"
                    style={tnum}
                  >
                    {`${t("macro.carbs")} ${livePreview.carbsGrams}g`}
                  </AppText>
                  <AppText
                    weight="semibold"
                    className="text-[12.5px] text-ink-2"
                    style={tnum}
                  >
                    {`${t("macro.fat")} ${livePreview.fatGrams}g`}
                  </AppText>
                  <AppText
                    weight="semibold"
                    className="text-[12.5px] text-ink-2"
                    style={tnum}
                  >
                    {`${t("macro.fiber")} ${livePreview.fiberGrams}g`}
                  </AppText>
                  {livePreview.estimatedCostIdr > 0 ? (
                    <AppText
                      weight="medium"
                      className="text-[12.5px] text-muted"
                      style={tnum}
                    >
                      {formatCurrencyIdr(livePreview.estimatedCostIdr, language)}
                    </AppText>
                  ) : null}
                </View>
              ) : (
                <AppText
                  weight="medium"
                  className="text-[12.5px] text-bad mt-2.5"
                >
                  {t("cooking.swap.gramsRangeError")}
                </AppText>
              )}
            </View>
          ) : null}

          {!pinFooter && selectedItem ? <View className="mb-4">{footerActions}</View> : null}

          {/* Search */}
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={t("cooking.swap.searchPlaceholder")}
            accessibilityLabel={t("cooking.swap.searchA11y")}
          />

          {/* Category filter chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8, paddingTop: 12, paddingBottom: 8 }}
          >
            {ALL_CATEGORIES.map((category) => (
              <FilterChip
                key={category}
                label={translateCategory(category, t)}
                selected={selectedCategory === category}
                onPress={() => setSelectedCategory(category)}
              />
            ))}
          </ScrollView>

          {/* Results list */}
          <View className="mt-1">
            {filteredItems.length === 0 ? (
              <View className="py-8 items-center">
                <AppText
                  weight="medium"
                  className="text-[14px] text-muted text-center"
                >
                  {t("cooking.swap.emptyResults")}
                </AppText>
              </View>
            ) : (
              filteredItems.map((item, idx) => {
                const isSelected = selectedItem?.id === item.id;
                const conflict = getAllergenConflict(
                  item,
                  userAllergies,
                  allergenFallback
                );
                const isLast = idx === filteredItems.length - 1;
                return (
                  <PressableScale
                    key={item.id}
                    onPress={() => handlePickItem(item)}
                    pressedScale={0.985}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={
                      conflict
                        ? t("cooking.swap.itemAllergyA11y", {
                            name: item.name,
                            calories: item.per100g.calories,
                            allergen: conflict,
                          })
                        : t("cooking.swap.itemA11y", {
                            name: item.name,
                            calories: item.per100g.calories,
                          })
                    }
                    className={`flex-row items-center gap-3 py-3 min-h-[56px] ${
                      isLast ? "" : "border-b border-line"
                    }`}
                  >
                    <IngredientThumb
                      catalogId={item.id}
                      category={item.category}
                      name={item.name}
                      size={40}
                    />
                    <View className="flex-1 min-w-0">
                      <AppText
                        weight={isSelected ? "bold" : "semibold"}
                        numberOfLines={2}
                        className={`text-[14.5px] leading-5 ${
                          isSelected ? "text-primary-text" : "text-ink"
                        }`}
                      >
                        {item.name}
                      </AppText>
                      <View className="flex-row items-center flex-wrap gap-1.5 mt-0.5">
                        <AppText
                          weight="medium"
                          className="text-[12px] text-muted"
                          style={tnum}
                        >
                          {`${translateCategory(item.category, t)}, ${item.defaultServingGrams} g`}
                        </AppText>
                        {conflict ? (
                          <StatusPill
                            label={t("cooking.swap.allergenShort", {
                              allergen: conflict,
                            })}
                            tone="bad"
                          />
                        ) : null}
                      </View>
                    </View>
                    <View className="flex-row items-center gap-2 flex-shrink-0">
                      <View className="items-end">
                        <AppText
                          weight="semibold"
                          className="text-[13px] text-ink"
                          style={tnum}
                        >
                          {`${item.per100g.calories} kcal`}
                        </AppText>
                        <AppText
                          weight="medium"
                          className="text-[11px] text-muted"
                        >
                          / 100 g
                        </AppText>
                      </View>
                      <View
                        className={`w-6 h-6 rounded-full items-center justify-center ${
                          isSelected
                            ? "bg-primary"
                            : "border border-line-2 bg-card"
                        }`}
                      >
                        {isSelected ? (
                          <LineIcon
                            name="check"
                            size={13}
                            color={colors.onPrimary}
                            strokeWidth={2.5}
                          />
                        ) : null}
                      </View>
                    </View>
                  </PressableScale>
                );
              })
            )}
          </View>
        </ScrollView>

        {/* Sticky footer */}
        {pinFooter ? (
          <View
            className="px-4 pt-3 border-t border-line bg-card flex-shrink-0"
            style={{ paddingBottom: bottomPadding }}
          >
            {footerActions}
          </View>
        ) : null}
        </View>
      </ModalSheet>
    );
  }
);

IngredientSwapSheet.displayName = "IngredientSwapSheet";
