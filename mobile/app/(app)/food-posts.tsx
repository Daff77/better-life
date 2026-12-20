import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { FoodPost } from "@better-life/shared";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { FoodPostComposer } from "@/components/FoodPostComposer";
import { FoodPostFeed } from "@/components/FoodPostFeed";
import { MealLogModal } from "@/components/ui/MealLogModal";
import { type PostView } from "@/lib/api/foodPostsApi";
import { postedMeal } from "@/lib/postedMeal";
import { JournalCategorySchema } from "@/lib/schemas";
import type { FoodItem } from "@/data/mockRecipes";

export default function FoodPostsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { view, mealTime } = useLocalSearchParams<{ view?: string; mealTime?: string }>();
  const [tab, setTab] = useState<PostView>(
    view === "recipes" || view === "chef" || view === "mine" ? view : "all"
  );

  useEffect(() => {
    const resolved: PostView =
      view === "recipes" || view === "chef" || view === "mine" ? view : "all";
    setTab(resolved);
  }, [view]);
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

  return (
    <ScreenWrapper maxWidth="narrow" edges={["top", "left", "right", "bottom"]} className="bg-canvas">
      {composer ? (
        <FoodPostComposer {...composer} onCancel={() => setComposer(null)} onPublished={() => {
          void queryClient.invalidateQueries({ queryKey: ["food-posts"] });
          setTab("mine");
          setComposer(null);
        }} />
      ) : (
        <FoodPostFeed initialView={tab} onCreate={create} onLog={log}
          onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)")} />
      )}
      {meal && <MealLogModal visible meal={meal} onClose={() => setMeal(null)} />}
    </ScreenWrapper>
  );
}
