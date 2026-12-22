import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { FoodPost } from "@better-life/shared";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { FoodPostComposer } from "@/components/FoodPostComposer";
import { FoodPostFeed } from "@/components/FoodPostFeed";
import { MealLogModal } from "@/components/ui/MealLogModal";
import { AppText, Header } from "@/components/ui";
import { accountRevision } from "@/lib/accountScope";
import { type PostView } from "@/lib/api/foodPostsApi";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";
import { postedMeal } from "@/lib/postedMeal";
import { JournalCategorySchema } from "@/lib/schemas";
import { useCustomRecipesStore } from "@/stores/useCustomRecipesStore";
import type { FoodItem } from "@/data/mockRecipes";

function resolveView(view: string | undefined): PostView {
  return view === "recipes" || view === "chef" || view === "mine" ? view : "meals";
}

export default function FoodPostsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { view, mealTime, shareRecipeId } = useLocalSearchParams<{
    view?: string;
    mealTime?: string;
    shareRecipeId?: string;
  }>();
  const sourceRecipe = useCustomRecipesStore(state => state.customRecipes.find(recipe => recipe.id === shareRecipeId));
  const isHydrated = useCustomRecipesStore(state => state.isHydrated);
  const hydrate = useCustomRecipesStore(state => state.hydrate);
  const [tab, setTab] = useState(() => resolveView(view));

  useEffect(() => {
    setTab(resolveView(view));
  }, [view]);
  useEffect(() => {
    if (shareRecipeId && !isHydrated) void hydrate();
  }, [shareRecipeId, isHydrated, hydrate]);
  const [composer, setComposer] = useState<{
    initialKind: "meal" | "recipe"; canPublishTemplate: boolean;
  } | null>(null);
  const [meal, setMeal] = useState<FoodItem | null>(null);
  const log = useCallback((post: FoodPost) => {
    const category = JournalCategorySchema.safeParse(mealTime).data ?? "Lunch";
    setMeal(postedMeal(post, category));
  }, [mealTime]);
  const create = useCallback((initialKind: "meal" | "recipe", canPublishTemplate: boolean) =>
    setComposer({ initialKind, canPublishTemplate }), []);
  const closeShare = () => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)/recipes");
  const published = (kind: "meal" | "recipe") => {
    void queryClient.invalidateQueries({ queryKey: ["food-posts", accountRevision()] });
    const destination = kind === "recipe" ? "recipes" : "meals";
    if (shareRecipeId) {
      router.replace({ pathname: "/(app)/food-posts", params: { view: destination } });
    } else {
      setTab(destination);
      setComposer(null);
    }
  };

  return (
    <ScreenWrapper maxWidth="narrow" edges={["top", "left", "right", "bottom"]} className="bg-canvas">
      {shareRecipeId ? (
        sourceRecipe ? (
          <FoodPostComposer key={sourceRecipe.id} initialKind="recipe" sourceRecipe={sourceRecipe}
            canPublishTemplate={false} onCancel={closeShare} onPublished={published} />
        ) : (
          <>
            <Header title={t("community.shareRecipe")} onBack={closeShare} />
            <View className="items-center px-3 py-8">
              {isHydrated ? (
                <AppText className="text-center text-muted">{t("community.composer.err.privateRecipeMissing")}</AppText>
              ) : <ActivityIndicator color={colors.primary} accessibilityLabel={t("common.loading")} />}
            </View>
          </>
        )
      ) : composer ? (
        <FoodPostComposer {...composer} onCancel={() => setComposer(null)} onPublished={published} />
      ) : (
        <FoodPostFeed initialView={tab} onCreate={create} onLog={log}
          onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)")} />
      )}
      {meal && <MealLogModal visible meal={meal} onClose={() => setMeal(null)} />}
    </ScreenWrapper>
  );
}
