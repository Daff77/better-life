import React, { useMemo, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, TextInput, View } from "react-native";
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FoodPost, FoodPostComment, FoodPostCommentPage, FoodPostPage, FoodPostRatingSummary } from "@better-life/shared";
import { accountRevision } from "@/lib/accountScope";
import { foodPostsApi } from "@/lib/api/foodPostsApi";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { useTranslation } from "@/lib/i18n";
import { AppText, LineIcon, ModalSheet, PillButton, PressableScale } from "./ui";
import { useTheme } from "@/components/ThemeProvider";

const STARS = [1, 2, 3, 4, 5] as const;
const numberStyle = { fontVariant: ["tabular-nums" as const] };

function formatCommentDate(iso: string, localeTag: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleDateString(localeTag, { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

interface Props {
  post: FoodPost;
  onClose: () => void;
}

export function FoodPostCommentsSheet({ post, onClose }: Props) {
  const { t, localeTag } = useTranslation();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const revision = accountRevision();
  const [draft, setDraft] = useState("");
  const [submitError, setSubmitError] = useState("");
  const ratingSummary: FoodPostRatingSummary = {
    ratingAverage: post.ratingAverage,
    ratingCount: post.ratingCount,
    myRating: post.myRating,
  };

  const commentsQueryKey = ["food-post-comments", revision, post.id] as const;
  const postsQueryKey = ["food-posts", revision] as const;

  const commentsQuery = useInfiniteQuery({
    queryKey: commentsQueryKey,
    queryFn: ({ pageParam, signal }) => foodPostsApi.comments(post.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: page => page.next,
    retry: 1,
    staleTime: 15_000,
  });

  const comments = useMemo(
    () => commentsQuery.data?.pages.flatMap(page => page.comments) ?? [],
    [commentsQuery.data]
  );

  const patchPostInFeed = (updater: (item: FoodPost) => FoodPost) => {
    client.setQueriesData<InfiniteData<FoodPostPage>>({ queryKey: postsQueryKey }, old => old && ({
      ...old,
      pages: old.pages.map(page => ({
        ...page,
        posts: page.posts.map(item => (item.id === post.id ? updater(item) : item)),
      })),
    }));
  };

  const rateMutation = useMutation({
    mutationFn: (value: number | null) => {
      if (revision !== accountRevision()) throw new Error(t("community.err.accountChanged"));
      return value === null ? foodPostsApi.removeRating(post.id) : foodPostsApi.rate(post.id, value);
    },
    onSuccess: summary => {
      patchPostInFeed(item => ({ ...item, ...summary }));
    },
    onError: error =>
      showAlert(t("community.comments.ratingSaveError"), error.message, {
        tone: "danger",
        icon: "alert",
      }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: postsQueryKey });
      void client.invalidateQueries({ queryKey: ["recipes"] });
      void client.invalidateQueries({ queryKey: ["recipe-comments", revision, `post-${post.id}`] });
    },
  });

  const addComment = useMutation({
    mutationFn: (body: string) => {
      if (revision !== accountRevision()) throw new Error(t("community.err.accountChanged"));
      return foodPostsApi.addComment(post.id, body);
    },
    onSuccess: created => {
      setDraft("");
      setSubmitError("");
      client.setQueryData<InfiniteData<FoodPostCommentPage>>(commentsQueryKey, old => {
        if (!old) {
          return { pageParams: [null], pages: [{ comments: [created], next: null }] };
        }
        return {
          ...old,
          pages: old.pages.map((page, index) =>
            index === 0 ? { ...page, comments: [created, ...page.comments] } : page
          ),
        };
      });
      patchPostInFeed(item => ({ ...item, commentCount: item.commentCount + 1 }));
    },
    onError: error => setSubmitError(error.message),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: commentsQueryKey });
      void client.invalidateQueries({ queryKey: postsQueryKey });
      void client.invalidateQueries({ queryKey: ["recipes"] });
      void client.invalidateQueries({ queryKey: ["recipe-comments", revision, `post-${post.id}`] });
    },
  });

  const deleteComment = useMutation({
    mutationFn: (commentId: string) => {
      if (revision !== accountRevision()) throw new Error(t("community.err.accountChanged"));
      return foodPostsApi.deleteComment(post.id, commentId);
    },
    onSuccess: (_, commentId) => {
      client.setQueryData<InfiniteData<FoodPostCommentPage>>(commentsQueryKey, old => old && ({
        ...old,
        pages: old.pages.map(page => ({
          ...page,
          comments: page.comments.filter(item => item.id !== commentId),
        })),
      }));
      patchPostInFeed(item => ({ ...item, commentCount: Math.max(0, item.commentCount - 1) }));
    },
    onError: error =>
      showAlert(t("community.comments.deleteError"), error.message, {
        tone: "danger",
        icon: "alert",
      }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: commentsQueryKey });
      void client.invalidateQueries({ queryKey: postsQueryKey });
      void client.invalidateQueries({ queryKey: ["recipes"] });
      void client.invalidateQueries({ queryKey: ["recipe-comments", revision, `post-${post.id}`] });
    },
  });

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed || addComment.isPending) return;
    setSubmitError("");
    addComment.mutate(trimmed);
  };

  const handleDelete = (comment: FoodPostComment) => {
    confirmDestructive(
      t("community.comments.deleteConfirmTitle"),
      t("community.comments.deleteConfirmBody"),
      t("common.delete"),
      () => deleteComment.mutate(comment.id)
    );
  };

  const busy = addComment.isPending || deleteComment.isPending;

  return (
    <ModalSheet
      visible
      onClose={onClose}
      accessibilityLabel={t("community.comments.sheetA11y", { title: post.title })}
      contentClassName="w-full max-w-[520px] bg-card rounded-t-[24px] overflow-hidden"
    >
      <View className="flex-row items-center justify-between gap-2 px-5 pt-2 pb-3 border-b border-line">
        <View className="flex-1 min-w-0">
          <AppText weight="bold" className="text-[18px] text-ink" numberOfLines={1}>
            {post.title}
          </AppText>
          <AppText className="text-[12.5px] text-muted" numberOfLines={1}>
            {t("community.comments.subtitle")}
          </AppText>
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={onClose}
          className="min-w-[44px] min-h-[44px] rounded-full items-center justify-center"
        >
          <LineIcon name="close" size={20} color={colors.ink} />
        </PressableScale>
      </View>

      <ScrollView
        style={{ flexShrink: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 14,
          paddingBottom: post.hidden ? Math.max(insets.bottom, 16) : 16,
          gap: 14,
        }}
      >
        {!post.hidden && (
          <View className="rounded-2xl bg-card-2 border border-line px-4 py-3 gap-2">
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <AppText weight="bold" className="text-[14px] text-ink">
                {t("community.comments.ratingTitle")}
              </AppText>
              <AppText weight="semibold" className="text-[13px] text-muted" style={numberStyle}>
                {ratingSummary.ratingAverage !== null
                  ? t("community.comments.ratingSummary", {
                      avg: ratingSummary.ratingAverage.toLocaleString(localeTag, {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      }),
                      count: ratingSummary.ratingCount,
                    })
                  : t("community.comments.noRating")}
              </AppText>
            </View>
            <View className="flex-row flex-wrap items-center justify-between">
              <View className="flex-row flex-wrap items-center" accessibilityRole="radiogroup" accessibilityLabel={t("community.comments.ratingGroupA11y")}>
                {STARS.map(value => {
                  const selected = ratingSummary.myRating !== null && value <= ratingSummary.myRating;
                  return (
                    <PressableScale
                      key={value}
                      accessibilityRole="radio"
                      accessibilityLabel={t("community.comments.starA11y", { value })}
                      accessibilityState={{ selected: ratingSummary.myRating === value, disabled: rateMutation.isPending }}
                      disabled={rateMutation.isPending}
                      onPress={() => rateMutation.mutate(value)}
                      className="min-w-[44px] min-h-[44px] items-center justify-center"
                    >
                      <LineIcon
                        name={selected ? "starFilled" : "star"}
                        size={26}
                        color={selected ? (isDark ? colors.warn : "#c47a08") : colors.iconMuted}
                      />
                    </PressableScale>
                  );
                })}
              </View>
              {ratingSummary.myRating !== null && (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={t("community.comments.removeRatingA11y")}
                  disabled={rateMutation.isPending}
                  onPress={() => rateMutation.mutate(null)}
                  className="min-h-[44px] px-2 justify-center"
                >
                  <AppText weight="semibold" className="text-[12.5px] text-muted">
                    {t("common.delete")}
                  </AppText>
                </PressableScale>
              )}
            </View>
          </View>
        )}

        <View className="gap-2">
          <AppText weight="bold" className="text-[14px] text-ink" style={numberStyle}>
            {t("community.comments.headingCount", { count: Math.max(post.commentCount, comments.length) })}
          </AppText>

          {commentsQuery.isPending ? (
            <View className="py-6 items-center">
              <ActivityIndicator color={colors.primary} accessibilityLabel={t("community.comments.loading")} />
            </View>
          ) : commentsQuery.isError ? (
            <View className="py-4 items-center gap-2">
              <AppText className="text-sm text-muted text-center">{t("community.comments.loadError")}</AppText>
              <PillButton label={t("common.retry")} size="sm" onPress={() => void commentsQuery.refetch()} />
            </View>
          ) : comments.length === 0 ? (
            <AppText className="text-sm text-muted py-4 text-center">
              {t("community.comments.empty")}
            </AppText>
          ) : (
            <View className="gap-1">
              {comments.map((comment, idx) => (
                <View
                  key={comment.id}
                  className={`flex-row items-start gap-2 py-2.5 ${idx === comments.length - 1 ? "" : "border-b border-line"}`}
                >
                  <View className="flex-1 min-w-0 gap-0.5">
                    <View className="flex-row items-center gap-2 flex-wrap">
                      <AppText weight="bold" className="text-[13.5px] text-ink">
                        {comment.author}
                      </AppText>
                      <AppText className="text-[11.5px] text-muted">
                        {formatCommentDate(comment.createdAt, localeTag)}
                      </AppText>
                    </View>
                    <AppText className="text-[14px] leading-5 text-ink-2">
                      {comment.body}
                    </AppText>
                  </View>
                  {comment.canDelete && (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={t("community.comments.deleteA11y", { author: comment.author })}
                      disabled={busy}
                      onPress={() => handleDelete(comment)}
                      className="min-w-[44px] min-h-[44px] items-center justify-center rounded-full"
                    >
                      <LineIcon name="trash" size={17} color={colors.bad} />
                    </PressableScale>
                  )}
                </View>
              ))}
              {commentsQuery.hasNextPage && (
                <View className="pt-2 items-center">
                  <PillButton
                    label={commentsQuery.isFetchingNextPage ? t("common.loading") : t("community.comments.loadMore")}
                    size="sm"
                    disabled={commentsQuery.isFetchingNextPage}
                    onPress={() => void commentsQuery.fetchNextPage()}
                  />
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {!post.hidden && (
        <View
          className="border-t border-line px-4 pt-2.5 bg-card"
          style={{ paddingBottom: Math.max(insets.bottom, 12) }}
        >
          {!!submitError && (
            <AppText accessibilityRole="alert" className="text-xs text-bad mb-1.5 px-1">
              {submitError}
            </AppText>
          )}
          <View className="flex-row items-end gap-2">
            <View className="flex-1 min-h-[44px] rounded-2xl border border-line bg-card-2 px-3.5 justify-center">
              <TextInput
                value={draft}
                onChangeText={text => {
                  setDraft(text.slice(0, 500));
                  if (submitError) setSubmitError("");
                }}
                placeholder={t("community.comments.inputPlaceholder")}
                placeholderTextColor={colors.placeholder}
                keyboardAppearance={colors.keyboardAppearance}
                multiline
                maxLength={500}
                editable={!addComment.isPending}
                accessibilityLabel={t("community.comments.inputPlaceholder")}
                style={{
                  fontFamily: "Urbanist-Medium",
                  fontSize: 14,
                  color: colors.ink,
                  minHeight: 44,
                  maxHeight: 96,
                  paddingVertical: 10,
                  ...(Platform.OS === "web"
                    ? ({ outlineStyle: "none", outlineWidth: 0, boxShadow: "none" } as any)
                    : {}),
                }}
              />
            </View>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("community.comments.sendA11y")}
              disabled={!draft.trim() || addComment.isPending}
              onPress={handleSend}
              className={`min-w-[44px] min-h-[44px] rounded-full items-center justify-center ${
                draft.trim() && !addComment.isPending ? "bg-primary" : "bg-card-2 border border-line"
              }`}
            >
              {addComment.isPending ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <LineIcon
                  name="send"
                  size={18}
                  color={draft.trim() ? colors.onPrimary : colors.muted}
                />
              )}
            </PressableScale>
          </View>
        </View>
      )}
    </ModalSheet>
  );
}
