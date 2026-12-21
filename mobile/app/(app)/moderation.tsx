import React from "react";
import { Redirect, useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { FoodPostFeed } from "@/components/FoodPostFeed";
import { useAuthStore } from "@/stores/useAuthStore";

export default function ModerationScreen() {
  const router = useRouter();
  const allowed = useAuthStore(state => state.user?.isModerator);
  if (!allowed) return <Redirect href="/(app)/settings" />;

  return (
    <ScreenWrapper maxWidth="narrow" edges={["top", "left", "right", "bottom"]} className="bg-canvas">
      <FoodPostFeed
        initialView="reports"
        onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/settings")}
      />
    </ScreenWrapper>
  );
}
