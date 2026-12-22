import React, { useState } from "react";
import { View, ViewProps } from "react-native";
import { useRouter } from "expo-router";
import { AppText } from "./AppText";
import { ModalSheet } from "./ModalSheet";
import { Surface, CardHead, MixBar, ListRow, RingButton, PillButton, StatusPill } from "./Surface";
import { useTheme } from "@/components/ThemeProvider";
import { formatNumber, useTranslation } from "@/lib/i18n";
import { useOnboardingStore } from "@/stores/useOnboardingStore";

export interface NutritionCardProps extends ViewProps {
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams?: number;
  totalCalories?: number;
  targetProteinGrams?: number;
  targetCarbsGrams?: number;
  targetFatGrams?: number;
  className?: string;
}

const tnum = { fontVariant: ["tabular-nums" as const] };

/**
 * Nutrition breakdown surface used on recipe detail and onboarding summary.
 * Shows the calorie figure, a proportional MixBar of macro calories, and ruled rows per macro.
 */
export const NutritionCard: React.FC<NutritionCardProps> = ({
  proteinGrams = 0,
  carbsGrams = 0,
  fatGrams = 0,
  fiberGrams,
  totalCalories,
  targetProteinGrams,
  targetCarbsGrams,
  targetFatGrams,
  className,
  style,
  ...props
}) => {
  const router = useRouter();
  const { language, t } = useTranslation();
  const { colors } = useTheme();
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);

  const profile = useOnboardingStore((state) => state.personalization);
  const activeTargetProtein = targetProteinGrams ?? profile?.targetProteinGrams ?? 161;
  const activeTargetCarbs = targetCarbsGrams ?? profile?.targetCarbGrams ?? 323;
  const activeTargetFat = targetFatGrams ?? profile?.targetFatGrams ?? 72;

  const proteinCalories = Math.round(proteinGrams * 4);
  const carbsCalories = Math.round(carbsGrams * 4);
  const fatCalories = Math.round(fatGrams * 9);
  const totalCalculatedKcal = proteinCalories + carbsCalories + fatCalories;
  const displayCalories = totalCalories || totalCalculatedKcal;

  const proteinPct = Math.round(((proteinCalories) / (totalCalculatedKcal || 1)) * 100);
  const carbsPct = Math.round(((carbsCalories) / (totalCalculatedKcal || 1)) * 100);
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  const rows = [
    {
      key: "protein",
      label: t("macro.protein"),
      caption: t("ui.macroEnergyCaption", { kcal: proteinCalories, pct: proteinPct }),
      grams: proteinGrams,
      target: activeTargetProtein,
      color: colors.macroProtein,
    },
    {
      key: "carbs",
      label: t("macro.carbsFull"),
      caption: t("ui.macroEnergyCaption", { kcal: carbsCalories, pct: carbsPct }),
      grams: carbsGrams,
      target: activeTargetCarbs,
      color: colors.macroCarbs,
    },
    {
      key: "fat",
      label: t("macro.fatHealthy"),
      caption: t("ui.macroEnergyCaption", { kcal: fatCalories, pct: fatPct }),
      grams: fatGrams,
      target: activeTargetFat,
      color: colors.macroFat,
    },
    ...(fiberGrams !== undefined
      ? [
          {
            key: "fiber",
            label: t("macro.fiberFull"),
            caption: t("ui.fiberCaption"),
            grams: fiberGrams,
            target: 25,
            color: colors.macroFiber,
          },
        ]
      : []),
  ];

  return (
    <Surface className={className} style={style} {...props}>
      <CardHead
        title={t("ui.nutritionTitle")}
        caption={t("ui.nutritionCaption")}
        right={
          <RingButton
            icon="arrowUpRight"
            accessibilityLabel={t("ui.viewNutritionA11y")}
            onPress={() => setIsDetailsModalOpen(true)}
          />
        }
      />

      <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-1 mb-3">
        <AppText
          weight="semibold"
          className="text-[32px] text-ink"
          style={[tnum, { letterSpacing: -0.8, lineHeight: 36 }]}
        >
          {formatNumber(displayCalories, language)}
        </AppText>
        <AppText weight="medium" className="text-[13px] text-muted" style={tnum}>
          {t("ui.kcalPerServingMacro", { p: proteinPct, c: carbsPct, f: fatPct })}
        </AppText>
      </View>

      <MixBar
        height={38}
        accessibilityLabel={t("ui.macroMixA11y", {
          p: proteinCalories,
          c: carbsCalories,
          f: fatCalories,
        })}
        segments={[
          { key: "p", value: Math.max(1, proteinCalories), color: colors.macroProtein },
          { key: "c", value: Math.max(1, carbsCalories), color: colors.macroCarbs },
          { key: "f", value: Math.max(1, fatCalories), color: colors.macroFat },
        ]}
      />

      <View className="mt-2">
        {rows.map((r, i) => (
          <ListRow
            key={r.key}
            last={i === rows.length - 1}
            leading={<View className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color }} />}
            title={r.label}
            caption={r.caption}
            trailing={
              <AppText weight="bold" className="text-[15px] text-ink" style={tnum}>
                {r.grams} g
              </AppText>
            }
          />
        ))}
      </View>

      <ModalSheet
        visible={isDetailsModalOpen}
        onClose={() => setIsDetailsModalOpen(false)}
        variant="dialog"
        showHandle={false}
        accessibilityLabel={t("ui.nutritionDetailTitle")}
        contentClassName="w-full max-w-md"
      >
        <Surface className="w-full">
          <CardHead
            title={t("ui.nutritionDetailTitle")}
            caption={t("ui.nutritionDetailCaption")}
            right={
              <RingButton
                icon="close"
                accessibilityLabel={t("ui.closeNutritionA11y")}
                onPress={() => setIsDetailsModalOpen(false)}
              />
            }
          />

          <View className="flex-row items-center justify-between py-2.5 px-3.5 rounded-2xl bg-card-2 mb-3">
            <View>
              <AppText weight="medium" className="text-[12px] text-muted">
                {t("ui.energyPerServing")}
              </AppText>
              <AppText weight="bold" className="text-[22px] text-ink" style={tnum}>
                {displayCalories} kcal
              </AppText>
            </View>
            {fiberGrams !== undefined && (
              <StatusPill label={t("ui.fiberPill", { grams: fiberGrams })} tone="accent" />
            )}
          </View>

          <View>
            {rows.map((r, idx) => {
              const goalPct = r.target > 0 ? Math.round((r.grams / r.target) * 100) : 0;
              return (
                <ListRow
                  key={r.key}
                  last={idx === rows.length - 1}
                  leading={<View className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color }} />}
                  title={r.label}
                  caption={t("ui.dailyTargetPct", { pct: goalPct, target: r.target })}
                  trailing={
                    <AppText weight="bold" className="text-[14px] text-ink" style={tnum}>
                      {r.grams} g
                    </AppText>
                  }
                />
              );
            })}
          </View>

          <View className="mt-4">
            <PillButton
              label={t("ui.openMealCatalog")}
              variant="primary"
              onPress={() => {
                setIsDetailsModalOpen(false);
                router.push("/(app)/(tabs)/meals");
              }}
            />
          </View>
        </Surface>
      </ModalSheet>
    </Surface>
  );
};
