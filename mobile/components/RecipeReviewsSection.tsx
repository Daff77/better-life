import React, { useMemo, useState } from "react";
import { ActivityIndicator, Image, Platform, TextInput, View } from "react-native";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import type {
  FoodPostPage,
  RecipeComment,
  RecipeCommentPage,
  RecipeRatingSummary,
} from "@better-life/shared";
import { accountRevision } from "@/lib/accountScope";
import { recipesApi } from "@/lib/api/recipesApi";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { formatRatingAverage } from "@/lib/recipeSort";
import { useTranslation } from "@/lib/i18n";
import { useAuthStore } from "@/stores/useAuthStore";
import type { FoodItem } from "@/lib/schemas";
import { RECIPES_QUERY_KEY } from "@/hooks/useRecipesQuery";
import {
  AppText,
  CardHead,
  LineIcon,
  PillButton,
  PressableScale,
  Surface,
} from "./ui";
import { useTheme } from "@/components/ThemeProvider";

const STARS = [1, 2, 3, 4, 5] as const;
const tnum = { fontVariant: ["tabular-nums" as const] };
const ANDROID_ZERO_FADE = Platform.OS === "android" ? 0 : undefined;

function formatCommentDate(iso: string, localeTag: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleDateString(localeTag, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function AuthorAvatar({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  if (photoUrl && !failed) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={{ width: 34, height: 34, borderRadius: 17 }}
        resizeMode="cover"
        fadeDuration={ANDROID_ZERO_FADE}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View className="w-[34px] h-[34px] rounded-full bg-primary-light items-center justify-center flex-shrink-0">
      <AppText weight="bold" className="text-[13px] text-primary-dark">
        {initial}
      </AppText>
    </View>
  );
}

interface RecipeReviewsSectionProps {
  recipe: FoodItem;
  isCustomRecipe: boolean;
}

export function RecipeReviewsSection({ recipe, isCustomRecipe }: RecipeReviewsSectionProps) {
  const { t, localeTag } = useTranslation();
  const { colors, isDark } = useTheme();
  const client = useQueryClient();
  const userId = useAuthStore((state) => state.isAuthenticated ? state.user?.id : undefined);
  const isAuthenticated = Boolean(userId);
  const revision = accountRevision();
  const [draft, setDraft] = useState("");
  const [submitError, setSubmitError] = useState("");

  const isCommunity = recipe.id.startsWith("post-");
  const communityPostId = isCommunity ? recipe.id.slice(5) : null;
  const commentsQueryKey = ["recipe-comments", revision, recipe.id] as const;

  const commentsQuery = useInfiniteQuery({
    queryKey: commentsQueryKey,
    queryFn: ({ pageParam, signal }) =>
      recipesApi.getRecipeComments(recipe.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next,
    enabled: !isCustomRecipe && (!isCommunity || isAuthenticated),
    retry: 1,
    staleTime: 15_000,
  });

  const comments = useMemo(
    () => commentsQuery.data?.pages.flatMap((page) => page.comments) ?? [],
    [commentsQuery.data]
  );

  const patchRecipeCaches = (updater: (item: FoodItem) => FoodItem) => {
    client.setQueriesData<FoodItem[]>(
      {
        predicate: (q) =>
          q.queryKey[0] === RECIPES_QUERY_KEY[0] && q.queryKey[1] === userId,
      },
      (old) => (Array.isArray(old) ? old.map((item) => (item.id === recipe.id ? updater(item) : item)) : old)
    );
    client.setQueriesData<FoodItem | null>(
      {
        predicate: (q) =>
          q.queryKey[0] === RECIPES_QUERY_KEY[0] &&
          q.queryKey[1] === "detail" &&
          q.queryKey[2] === recipe.id && q.queryKey[3] === userId,
      },
      (old) => (old ? updater(old) : old)
    );
    if (communityPostId) {
      client.setQueriesData<InfiniteData<FoodPostPage>>(
        { queryKey: ["food-posts", revision] },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              posts: page.posts.map((post) => {
                if (post.id !== communityPostId) return post;
                const patched = updater(recipe);
                return {
                  ...post,
                  ratingAverage: patched.ratingAverage ?? null,
                  ratingCount: patched.ratingCount ?? 0,
                  myRating: patched.myRating ?? null,
                  commentCount: patched.commentCount ?? post.commentCount,
                };
              }),
            })),
          };
        }
      );
    }
  };

  const invalidateCrossCaches = () => {
    void client.invalidateQueries({ queryKey: RECIPES_QUERY_KEY });
    if (communityPostId) {
      void client.invalidateQueries({ queryKey: ["food-posts", revision] });
      void client.invalidateQueries({ queryKey: ["food-post-comments", revision, communityPostId] });
    }
  };

  const applySummary = (summary: RecipeRatingSummary) => {
    patchRecipeCaches((item) => ({
      ...item,
      ratingAverage: summary.ratingAverage,
      ratingCount: summary.ratingCount,
      myRating: summary.myRating,
      commentCount: summary.commentCount,
    }));
  };

  const rateMutation = useMutation({
    mutationFn: (value: number | null) => {
      if (revision !== accountRevision()) throw new Error("ACCOUNT_CHANGED");
      return value === null
        ? recipesApi.removeRecipeRating(recipe.id)
        : recipesApi.rateRecipe(recipe.id, value);
    },
    onSuccess: (summary) => {
      if (revision !== accountRevision()) return;
      applySummary(summary);
      void client.invalidateQueries({ queryKey: commentsQueryKey });
    },
    onError: () => {
      showAlert(
        t("recipes.reviews.saveRatingError"),
        t("recipes.reviews.saveRatingErrorBody"),
        { tone: "danger", icon: "alert" }
      );
    },
    onSettled: invalidateCrossCaches,
  });

  const addCommentMutation = useMutation({
    mutationFn: (body: string) => {
      if (revision !== accountRevision()) throw new Error("ACCOUNT_CHANGED");
      return recipesApi.addRecipeComment(recipe.id, body);
    },
    onSuccess: (created) => {
      if (revision !== accountRevision()) return;
      setDraft("");
      setSubmitError("");
      client.setQueryData<InfiniteData<RecipeCommentPage>>(commentsQueryKey, (old) => {
        if (!old) {
          return { pageParams: [null], pages: [{ comments: [created], next: null }] };
        }
        return {
          ...old,
          pages: old.pages.map((page, idx) =>
            idx === 0 ? { ...page, comments: [created, ...page.comments] } : page
          ),
        };
      });
      patchRecipeCaches((item) => ({
        ...item,
        commentCount: (item.commentCount ?? 0) + 1,
      }));
    },
    onError: () => {
      setSubmitError(t("recipes.reviews.saveCommentError"));
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: commentsQueryKey });
      invalidateCrossCaches();
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: string) => {
      if (revision !== accountRevision()) throw new Error("ACCOUNT_CHANGED");
      return recipesApi.deleteRecipeComment(recipe.id, commentId);
    },
    onSuccess: (_, commentId) => {
      if (revision !== accountRevision()) return;
      client.setQueryData<InfiniteData<RecipeCommentPage>>(commentsQueryKey, (old) =>
        old
          ? {
              ...old,
              pages: old.pages.map((page) => ({
                ...page,
                comments: page.comments.filter((item) => item.id !== commentId),
              })),
            }
          : old
      );
      patchRecipeCaches((item) => ({
        ...item,
        commentCount: Math.max(0, (item.commentCount ?? 0) - 1),
      }));
    },
    onError: (err) => {
      showAlert(
        t("recipes.reviews.deleteCommentError"),
        err instanceof Error ? err.message : "",
        { tone: "danger", icon: "alert" }
      );
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: commentsQueryKey });
      invalidateCrossCaches();
    },
  });

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed || addCommentMutation.isPending || !isAuthenticated) return;
    setSubmitError("");
    addCommentMutation.mutate(trimmed);
  };

  const handleDelete = (comment: RecipeComment) => {
    confirmDestructive(
      t("recipes.reviews.deleteCommentTitle"),
      t("recipes.reviews.deleteCommentBody"),
      t("common.delete"),
      () => deleteCommentMutation.mutate(comment.id)
    );
  };

  if (isCustomRecipe) {
    return (
      <Surface>
        <CardHead title={t("recipes.reviews.title")} />
        <AppText weight="medium" className="text-[13px] text-muted leading-5">
          {t("recipes.reviews.customRecipeNote")}
        </AppText>
      </Surface>
    );
  }

  const ratingCount = recipe.ratingCount ?? 0;
  const ratingAverage = recipe.ratingAverage ?? null;
  const myRating = recipe.myRating ?? null;
  const commentCount = Math.max(recipe.commentCount ?? 0, comments.length);
  const hasRating = ratingAverage !== null && ratingCount > 0;
  const formattedAvg = hasRating ? formatRatingAverage(ratingAverage, localeTag) : null;
  const busy = addCommentMutation.isPending || deleteCommentMutation.isPending;

  return (
    <Surface>
      <CardHead
        title={t("recipes.reviews.title")}
        subtitle={
          hasRating
            ? `${t("recipes.reviews.count", { count: ratingCount })} · ${t("recipes.reviews.commentCount", { count: commentCount })}`
            : t("recipes.reviews.commentCount", { count: commentCount })
        }
      />

      <View className="gap-4">
        {/* Rating summary + interactive 1-5 picker */}
        <View className="rounded-[16px] bg-card-2 border border-line p-4 gap-3">
          <View className="flex-row items-center justify-between gap-3 flex-wrap">
            <View className="flex-row items-center gap-2.5">
              <AppText weight="semibold" className="text-[28px] text-ink leading-8" style={tnum}>
                {hasRating ? formattedAvg : "-"}
              </AppText>
              <View>
                <View className="flex-row items-center gap-0.5">
                  {STARS.map((star) => (
                    <LineIcon
                      key={star}
                      name={hasRating && star <= Math.round(ratingAverage!) ? "starFilled" : "star"}
                      size={14}
                      color={hasRating && star <= Math.round(ratingAverage!) ? (isDark ? colors.warn : "#c47a08") : colors.iconMuted}
                    />
                  ))}
                </View>
                <AppText weight="medium" className="text-[12px] text-muted mt-0.5" style={tnum}>
                  {hasRating
                    ? t("recipes.reviews.count", { count: ratingCount })
                    : t("recipes.unrated")}
                </AppText>
              </View>
            </View>

            {myRating !== null && isAuthenticated ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t("recipes.reviews.removeRatingA11y")}
                disabled={rateMutation.isPending}
                onPress={() => rateMutation.mutate(null)}
                className="min-h-[44px] px-3 justify-center rounded-full"
              >
                <AppText weight="semibold" className="text-[12.5px] text-muted">
                  {t("recipes.reviews.removeRating")}
                </AppText>
              </PressableScale>
            ) : null}
          </View>

          {isAuthenticated ? (
            <View className="gap-1.5">
              <AppText weight="semibold" className="text-[13px] text-ink-2">
                {myRating !== null
                  ? t("recipes.reviews.yourRating", { value: myRating })
                  : t("recipes.reviews.ratePrompt")}
              </AppText>
              <View
                className="flex-row items-center flex-wrap"
                accessibilityRole="radiogroup"
                accessibilityLabel={t("recipes.reviews.ratingGroupA11y")}
              >
                {STARS.map((value) => {
                  const selected = myRating !== null && value <= myRating;
                  return (
                    <PressableScale
                      key={value}
                      accessibilityRole="radio"
                      accessibilityLabel={t("recipes.reviews.starA11y", { value })}
                      accessibilityState={{
                        selected: myRating === value,
                        disabled: rateMutation.isPending,
                      }}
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
                {rateMutation.isPending ? (
                  <ActivityIndicator size="small" color={colors.primary} className="ml-2" />
                ) : null}
              </View>
            </View>
          ) : (
            <AppText weight="medium" className="text-[12.5px] text-muted">
              {t("recipes.reviews.loginRequired")}
            </AppText>
          )}
        </View>

        {/* Review / comment composer */}
        {isAuthenticated ? (
          <View className="gap-1.5">
            {submitError ? (
              <AppText accessibilityRole="alert" className="text-xs text-bad px-1">
                {submitError}
              </AppText>
            ) : null}
            <View className="flex-row items-end gap-2">
              <View className="flex-1 min-h-[44px] rounded-[16px] border border-line bg-card-2 px-3.5 justify-center">
                <TextInput
                  value={draft}
                  onChangeText={(text) => {
                    setDraft(text.slice(0, 500));
                    if (submitError) setSubmitError("");
                  }}
                  placeholder={t("recipes.reviews.inputPlaceholder")}
                  placeholderTextColor={colors.placeholder}
                  keyboardAppearance={colors.keyboardAppearance}
                  multiline
                  maxLength={500}
                  editable={!addCommentMutation.isPending}
                  accessibilityLabel={t("recipes.reviews.inputPlaceholder")}
                  style={{
                    fontFamily: "Urbanist-Medium",
                    fontSize: 15,
                    color: colors.ink,
                    minHeight: 44,
                    maxHeight: 104,
                    paddingVertical: 10,
                    ...(Platform.OS === "web"
                      ? ({ outlineStyle: "none", outlineWidth: 0, boxShadow: "none" } as any)
                      : {}),
                  }}
                />
              </View>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t("recipes.reviews.sendA11y")}
                disabled={!draft.trim() || addCommentMutation.isPending}
                onPress={handleSend}
                className={`w-11 h-11 rounded-full items-center justify-center flex-shrink-0 ${
                  draft.trim() && !addCommentMutation.isPending
                    ? "bg-primary"
                    : "bg-card-2 border border-line"
                }`}
              >
                {addCommentMutation.isPending ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <LineIcon
                    name="send"
                    size={17}
                    color={draft.trim() ? colors.onPrimary : colors.muted}
                  />
                )}
              </PressableScale>
            </View>
          </View>
        ) : null}

        {/* Comments / reviews list */}
        <View>
          {commentsQuery.isPending ? (
            <View className="py-6 items-center gap-2">
              <ActivityIndicator color={colors.primary} accessibilityLabel={t("recipes.reviews.loading")} />
            </View>
          ) : commentsQuery.isError ? (
            <View className="py-4 items-center gap-2.5">
              <AppText weight="medium" className="text-sm text-muted text-center">
                {t("recipes.reviews.loadError")}
              </AppText>
              <PillButton
                label={t("common.retry")}
                size="sm"
                onPress={() => void commentsQuery.refetch()}
              />
            </View>
          ) : comments.length === 0 ? (
            <AppText weight="medium" className="text-[13px] text-muted py-4 text-center">
              {t("recipes.reviews.empty")}
            </AppText>
          ) : (
            <View>
              {comments.map((comment, idx) => (
                <View
                  key={comment.id}
                  className={`flex-row items-start gap-3 py-3 ${
                    idx === comments.length - 1 ? "" : "border-b border-line"
                  }`}
                >
                  <AuthorAvatar name={comment.author} photoUrl={comment.authorPhotoUrl} />
                  <View className="flex-1 min-w-0 gap-1">
                    <View className="flex-row items-center gap-2 flex-wrap">
                      <AppText weight="semibold" className="text-[14px] text-ink">
                        {comment.author}
                      </AppText>
                      {comment.rating !== null ? (
                        <View
                          className="flex-row items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-warn-soft"
                          accessibilityLabel={t("recipes.reviews.ratingBadgeA11y", {
                            value: comment.rating,
                          })}
                        >
                          <LineIcon name="starFilled" size={11} color={isDark ? colors.warn : "#c47a08"} />
                          <AppText weight="bold" className="text-[11px] text-warn" style={tnum}>
                            {comment.rating}
                          </AppText>
                        </View>
                      ) : null}
                      <AppText weight="medium" className="text-[11.5px] text-muted">
                        {formatCommentDate(comment.createdAt, localeTag)}
                      </AppText>
                    </View>
                    <AppText weight="regular" className="text-[14px] leading-5 text-ink-2">
                      {comment.body}
                    </AppText>
                  </View>
                  {comment.canDelete ? (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={t("recipes.reviews.deleteA11y", {
                        author: comment.author,
                      })}
                      disabled={busy}
                      onPress={() => handleDelete(comment)}
                      className="w-11 h-11 rounded-full items-center justify-center flex-shrink-0"
                    >
                      <LineIcon name="trash" size={16} color={colors.bad} />
                    </PressableScale>
                  ) : null}
                </View>
              ))}
              {commentsQuery.hasNextPage ? (
                <View className="pt-3 items-center">
                  <PillButton
                    label={
                      commentsQuery.isFetchingNextPage
                        ? t("common.loading")
                        : t("recipes.reviews.loadMore")
                    }
                    size="sm"
                    disabled={commentsQuery.isFetchingNextPage}
                    onPress={() => void commentsQuery.fetchNextPage()}
                  />
                </View>
              ) : null}
            </View>
          )}
        </View>
      </View>
    </Surface>
  );
}
