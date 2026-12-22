import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FoodPost, PostDecision } from "@better-life/shared";
import { foodPostsApi } from "@/lib/api/foodPostsApi";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { useTranslation } from "@/lib/i18n";
import { accountRevision } from "@/lib/accountScope";
import { AppText, LineIcon, PillButton, PressableScale } from "./ui";
import { ModalSheet } from "./ui/ModalSheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/components/ThemeProvider";

export function PostModeration({ post }: { post: FoodPost }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reasons: Record<string, string> = {
    nutrition: t("moderation.reason.nutrition"),
    unsafe: t("moderation.reason.unsafe"),
    spam: t("moderation.reason.spam"),
    abuse: t("moderation.reason.abuse"),
    copyright: t("moderation.reason.copyright"),
    other: t("moderation.reason.other"),
  };
  const client = useQueryClient();
  const revision = accountRevision();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const insets = useSafeAreaInsets();
  const action = useMutation({
    mutationFn: (decision: PostDecision | "report") => {
      if (revision !== accountRevision()) throw new Error(t("community.err.accountChanged"));
      if (decision === "report") return foodPostsApi.report(post.id, reason);
      if (!post.review) throw new Error(t("community.err.reportUnavailable"));
      return foodPostsApi.review(post.id, decision, post.review.version);
    },
    onSuccess: (_, decision) => {
      setOpen(false);
      if (decision === "hide") {
        client.removeQueries({ queryKey: ["food-post-photo", revision, post.id] });
      }
    },
    onError: (error, decision) => {
      if (decision !== "report") {
        showAlert(t("moderation.actionNotSaved"), error.message, {
          tone: "danger",
          icon: "alert",
        });
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["food-posts", revision] }),
  });
  if (post.mine) return post.hidden ? (
    <AppText className="text-sm text-bad">{t("moderation.hiddenNotice")}</AppText>
  ) : null;

  if (post.review) {
    const decide = (decision: PostDecision, label: string, message: string) => {
      const dialogMeta =
        decision === "hide"
          ? { tone: "danger" as const, icon: "eyeOff" as const, confirmStyle: "destructive" as const }
          : decision === "restore"
          ? { tone: "success" as const, icon: "refresh" as const, confirmStyle: "primary" as const }
          : { tone: "warning" as const, icon: "shield" as const, confirmStyle: "primary" as const };
      return (
        <PillButton
          label={label}
          size="sm"
          disabled={action.isPending}
          onPress={() =>
            confirmDestructive(
              t("moderation.confirmTitle", { action: label }),
              message,
              label,
              () => action.mutate(decision),
              dialogMeta
            )
          }
        />
      );
    };
    return (
      <View className="gap-2 pt-3 border-t border-line">
        <AppText weight="bold" className="text-ink">{post.hidden ? t("moderation.reasonsPrev") : t("moderation.reasons")}</AppText>
        {post.review.reasons.map(item => (
          <AppText key={item.reason} className="text-ink-2">{reasons[item.reason] ?? item.reason} ({item.count})</AppText>
        ))}
        <View className="flex-row flex-wrap gap-2">
          {post.hidden ? decide("restore", t("moderation.restore"), t("moderation.restoreConfirm")) : (
            <>
              {decide("dismiss", t("moderation.dismiss"), t("moderation.dismissConfirm"))}
              {decide("hide", t("moderation.hide"), t("moderation.hideConfirm"))}
            </>
          )}
        </View>
      </View>
    );
  }

  if (post.reported || action.isSuccess) return (
    <AppText accessibilityLiveRegion="polite" className="text-xs text-muted">{t("moderation.reportedSent")}</AppText>
  );
  const close = () => { if (!action.isPending) setOpen(false); };
  return (
    <>
      <PressableScale accessibilityRole="button" accessibilityLabel={t("moderation.reportButtonA11y", { title: post.title })}
        className="min-h-[44px] justify-center pl-2" onPress={() => setOpen(true)}>
        <AppText weight="medium" className="text-sm text-muted">{t("moderation.reportButton")}</AppText>
      </PressableScale>
      {open && (
        <ModalSheet visible onClose={close} accessibilityLabel={t("moderation.reportModalTitle")}
          contentClassName="w-full max-w-[500px] bg-card rounded-t-[24px] overflow-hidden">
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 20 }}>
            <AppText weight="bold" className="text-xl text-ink">{t("moderation.reportModalTitle")}</AppText>
            <AppText className="text-muted my-2">{t("moderation.reportModalSubtitle")}</AppText>
            {Object.entries(reasons).map(([key, label]) => (
              <PressableScale key={key} accessibilityRole="radio" accessibilityLabel={label}
                accessibilityState={{ checked: reason === key }} disabled={action.isPending}
                onPress={() => setReason(key)}
                className={`min-h-[48px] rounded-xl flex-row items-center gap-3 px-3 py-2 ${reason === key ? "bg-primary-light" : ""}`}>
                <AppText weight="semibold" className="text-ink flex-1">{label}</AppText>
                {reason === key && <LineIcon name="check" size={18} color={colors.primaryDark} />}
              </PressableScale>
            ))}
            {action.error && <AppText accessibilityRole="alert" className="text-bad">{action.error.message}</AppText>}
            <View className="flex-row flex-wrap justify-between gap-2 mt-4">
              <PillButton label={t("common.cancel")} disabled={action.isPending} onPress={close} />
              <PillButton label={t("moderation.submitReport")} variant="primary" disabled={!reason || action.isPending}
                onPress={() => action.mutate("report")} />
            </View>
          </ScrollView>
        </ModalSheet>
      )}
    </>
  );
}
