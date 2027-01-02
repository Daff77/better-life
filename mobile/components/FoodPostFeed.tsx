import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Platform, RefreshControl, useWindowDimensions, View } from "react-native";
import { useTranslation } from "@/lib/i18n";
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import type { FoodPost, FoodPostPage } from "@better-life/shared";
import { FoodPostCommentsSheet } from "./FoodPostCommentsSheet";
import { PostModeration } from "./PostModeration";
import { VerifiedBadge } from "./VerifiedBadge";
import { FoodPostPhoto } from "@/components/FoodPostPhoto";
import { Mascot } from "@/components/ui/Mascot";
import {
  AppText, Header, LineIcon, PillButton, PressableScale, RingButton, SearchField, Surface,
} from "@/components/ui";
import { accountRevision } from "@/lib/accountScope";
import { foodPostsApi, type PostView } from "@/lib/api/foodPostsApi";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { useTheme } from "@/components/ThemeProvider";

interface Props {
  initialView: PostView;
  onBack: () => void;
  onCreate?: (kind: "meal" | "recipe", canPublishTemplate: boolean) => void;
  onLog?: (post: FoodPost) => void;
}

const numberStyle = { fontVariant: ["tabular-nums" as const] };
const photoStyle = { aspectRatio: 1.8, width: "100%" as const };
const keyExtractor = (post: FoodPost) => post.id;

const PostCard = memo(function PostCard({
  post,
  onLog,
  onDelete,
  onOpenComments,
  onToggleVerify,
  deleting,
  verifying,
  canVerify,
}: {
  post: FoodPost;
  onLog: Props["onLog"];
  onDelete: (post: FoodPost) => void;
  onOpenComments: (post: FoodPost) => void;
  onToggleVerify: (post: FoodPost) => void;
  deleting: boolean;
  verifying: boolean;
  canVerify: boolean;
}) {
  const { t, localeTag } = useTranslation();
  const { colors, isDark } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const recipe = post.kind === "recipe";
  const toggle = t(recipe ? "community.viewRecipe" : "community.readMore");
  const compact = useWindowDimensions().height < 640 && post.review && !expanded;
  const { proteinGrams, carbsGrams, fatGrams, fiberGrams } = post.nutrition;
  const average = post.ratingAverage?.toLocaleString(localeTag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const hasRating = post.ratingAverage !== null && post.ratingCount > 0;
  return (
    <Surface noPadding className="mb-4 overflow-hidden">
      <View style={compact ? { height: 80 } : photoStyle} className="bg-card-2 overflow-hidden">
        <FoodPostPhoto id={post.id} title={post.title} />
      </View>
      <View className={compact ? "px-3 py-2 gap-1" : "px-4 pt-3 pb-4 gap-2"}>
        <View className="flex-row items-center gap-2">
          <View className="flex-1 min-w-0 gap-1">
            {post.verified && <VerifiedBadge />}
            <AppText className="text-[13px] text-muted" numberOfLines={2}>
              {t("community.byAuthor", { kind: t(recipe ? "community.kind.recipe" : "community.kind.meal"), author: post.author })}
            </AppText>
          </View>
          {!post.mine && !post.review && <PostModeration post={post} />}
          {post.mine && (
            <RingButton icon="trash" color={colors.bad} disabled={deleting}
              accessibilityLabel={t("community.deletePostA11y", { title: post.title })} onPress={() => onDelete(post)} />
          )}
        </View>
        <View className="gap-1">
          <AppText weight="bold" className="text-[20px] text-ink">{post.title}</AppText>
          <AppText weight="semibold" className="text-[15px] text-primary-dark" style={numberStyle}>
            {t("community.kcalServing", { calories: post.calories, serving: post.serving })}
          </AppText>
        </View>
        <View className="flex-row items-center gap-3 flex-wrap">
          {!post.review && !post.hidden && (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={
                hasRating
                  ? t("community.ratingA11y", { avg: average!, count: post.ratingCount, title: post.title })
                  : t("community.ratePromptA11y", { title: post.title })
              }
              onPress={() => onOpenComments(post)}
              className="min-h-[44px] flex-row items-center gap-1.5 pr-1"
            >
              <LineIcon
                name={hasRating || post.myRating !== null ? "starFilled" : "star"}
                size={16}
                color={hasRating || post.myRating !== null ? (isDark ? colors.warn : "#c47a08") : colors.muted}
              />
              <AppText
                weight="semibold"
                className={`text-[13px] ${post.myRating !== null ? "text-primary-dark" : "text-ink-2"}`}
                style={numberStyle}
              >
                {hasRating
                  ? t("community.ratingSummaryShort", { avg: average!, count: post.ratingCount })
                  : t("community.ratePrompt")}
              </AppText>
            </PressableScale>
          )}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("community.commentsA11y", { count: post.commentCount, title: post.title })}
            onPress={() => onOpenComments(post)}
            className="min-h-[44px] flex-row items-center gap-1.5 pr-1"
          >
            <LineIcon name="comment" size={16} color={colors.muted} />
            <AppText weight="semibold" className="text-[13px] text-ink-2" style={numberStyle}>
              {post.commentCount > 0 ? t("community.commentsCount", { count: post.commentCount }) : t("community.comment")}
            </AppText>
          </PressableScale>
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-1">
          <PressableScale className="min-h-[44px] flex-row items-center gap-1 pr-2"
            accessibilityRole="button" accessibilityState={{ expanded }}
            accessibilityLabel={t("community.toggleDetailsA11y", { action: expanded ? t("community.closeDetails") : toggle, title: post.title })}
            onPress={() => setExpanded(previous => !previous)}>
            <AppText weight="semibold" className="text-sm text-primary-dark">
              {expanded ? t("community.closeDetails") : toggle}
            </AppText>
            <LineIcon name={expanded ? "minus" : "chevronDown"} size={16} color={colors.primaryDark} />
          </PressableScale>
          {onLog && !post.review && !post.hidden && <PillButton variant="primary" label={t("community.logMeal")} className="ml-auto"
            accessibilityLabel={t("community.logMealA11y", { title: post.title })} disabled={deleting} onPress={() => onLog(post)} />}
        </View>
        {expanded && (
          <View className="border-t border-line pt-3 gap-2">
            {!!post.caption && <AppText className="text-[14px] leading-5 text-ink-2">{post.caption}</AppText>}
            <AppText className="text-[13px] leading-5 text-muted" style={numberStyle}>
              {t("community.macrosLine", { protein: proteinGrams, carbs: carbsGrams, fat: fatGrams, fiber: fiberGrams })}
            </AppText>
          </View>
        )}
        {recipe && expanded && (
          <View className="border-t border-line pt-3 pb-1 gap-1.5">
            <AppText weight="bold" className="text-ink">{t("community.ingredients")}</AppText>
            <AppText className="text-ink-2 leading-6">{post.ingredients}</AppText>
            <AppText weight="bold" className="text-ink mt-2">{t("community.steps")}</AppText>
            <AppText className="text-ink-2 leading-6">{post.steps}</AppText>
          </View>
        )}
        {canVerify && !post.review && !post.hidden && (
          <View className="border-t border-line pt-2.5 flex-row items-center justify-between gap-2">
            <AppText className="text-[12px] text-muted flex-1">
              {t(post.verified ? "community.statusVerified" : "community.statusUnverified")}
            </AppText>
            <PillButton
              size="sm"
              variant={post.verified ? "plain" : "soft"}
              label={t(post.verified ? "community.revokeVerify" : "community.verify")}
              disabled={verifying || deleting}
              accessibilityLabel={t(post.verified ? "community.revokeVerifyA11y" : "community.verifyA11y", { title: post.title })}
              onPress={() => onToggleVerify(post)}
            />
          </View>
        )}
        {(post.review || post.hidden) && <PostModeration post={post} />}
      </View>
    </Surface>
  );
});

export function FoodPostFeed({ initialView, onBack, onCreate, onLog }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const filters = [
    { id: "meals", label: t("community.filter.meals") },
    { id: "recipes", label: t("community.filter.recipes") },
    { id: "chef", label: t("community.filter.verified") },
    { id: "mine", label: t("community.filter.mine") },
  ] as const;
  const bottomPull = useRef<number | null>(null);
  const viewport = useRef({ height: 0, contentHeight: 0, offset: 0 });
  const [view, setView] = useState(initialView);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const reviewing = view === "reports" || view === "hidden";
  const revision = accountRevision();
  const client = useQueryClient();

  useEffect(() => {
    setView(initialView);
  }, [initialView]);
  useEffect(() => {
    const id = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  const feed = useInfiniteQuery({
    queryKey: ["food-posts", revision, view, term],
    queryFn: ({ pageParam, signal }) => foodPostsApi.list(view, term, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: page => page.next,
    retry: 1,
    staleTime: reviewing ? 0 : 20_000,
    gcTime: reviewing ? 0 : undefined,
  });
  const posts = useMemo(() => feed.data?.pages.flatMap(page => page.posts) ?? [], [feed.data]);
  const activePost = useMemo(
    () => (activePostId ? posts.find(item => item.id === activePostId) ?? null : null),
    [activePostId, posts]
  );
  const canVerify = feed.data?.pages[0]?.canVerify ?? false;
  const refresh = () => {
    if (!feed.isFetching) void feed.refetch({ cancelRefetch: false });
  };
  const canPublishTemplate = feed.data?.pages[0]?.canPublishTemplate ?? false;
  const creatingRecipe = view === "recipes" || view === "chef";
  const create = () => onCreate?.(creatingRecipe ? "recipe" : "meal", canPublishTemplate);

  const { mutate: remove, isPending: removing, variables: removingId } = useMutation({
    mutationFn: (id: string) => foodPostsApi.remove(id),
    onSuccess: async (_, id) => {
      const queryKey = ["food-posts", revision];
      await client.cancelQueries({ queryKey });
      client.setQueriesData<InfiniteData<FoodPostPage>>({ queryKey }, old => old && ({
        ...old,
        pages: old.pages.map(page => ({ ...page, posts: page.posts.filter(p => p.id !== id) })),
      }));
      client.removeQueries({ queryKey: ["food-post-photo", revision, id] });
      client.removeQueries({ queryKey: ["food-post-comments", revision, id] });
      await client.invalidateQueries({ queryKey });
      await client.invalidateQueries({ queryKey: ["recipes"] });
    },
    onError: () =>
      showAlert(t("community.deleteErrorTitle"), t("community.deleteErrorBody"), {
        tone: "danger",
        icon: "alert",
      }),
  });

  const { mutate: setVerification, isPending: verifying, variables: verifyingVars } = useMutation({
    mutationFn: ({ id, verified }: { id: string; verified: boolean }) =>
      foodPostsApi.verify(id, verified),
    onSuccess: async (res, { id }) => {
      const queryKey = ["food-posts", revision];
      client.setQueriesData<InfiniteData<FoodPostPage>>({ queryKey }, old => old && ({
        ...old,
        pages: old.pages.map(page => ({
          ...page,
          posts: page.posts.map(p =>
            p.id === id
              ? { ...p, verified: res.verified, verifiedAt: res.verifiedAt ?? undefined }
              : p
          ),
        })),
      }));
      await client.invalidateQueries({ queryKey });
      await client.invalidateQueries({ queryKey: ["recipes"] });
    },
    onError: error =>
      showAlert(t("community.verifyErrorTitle"), error.message, {
        tone: "danger",
        icon: "alert",
      }),
  });

  const confirmDelete = useCallback((post: FoodPost) => {
    confirmDestructive(t("community.deleteConfirmTitle"), t("community.deleteConfirmBody", { title: post.title }),
      t("common.delete"), () => remove(post.id));
  }, [remove, t]);

  const handleOpenComments = useCallback((post: FoodPost) => {
    setActivePostId(post.id);
  }, []);

  const handleToggleVerify = useCallback((post: FoodPost) => {
    if (post.verified) {
      confirmDestructive(
        t("community.revokeConfirmTitle"),
        t("community.revokeConfirmBody", { title: post.title }),
        t("community.revokeConfirmAction"),
        () => setVerification({ id: post.id, verified: false }),
        { tone: "warning", icon: "shield", confirmStyle: "primary" }
      );
      return;
    }
    setVerification({ id: post.id, verified: true });
  }, [setVerification, t]);

  const renderItem = useCallback(({ item }: { item: FoodPost }) => (
    <PostCard
      post={item}
      onLog={onLog}
      onDelete={confirmDelete}
      onOpenComments={handleOpenComments}
      onToggleVerify={handleToggleVerify}
      deleting={removing && removingId === item.id}
      verifying={verifying && verifyingVars?.id === item.id}
      canVerify={canVerify}
    />
  ), [onLog, confirmDelete, handleOpenComments, handleToggleVerify, removing, removingId, verifying, verifyingVars, canVerify]);

  return (
    <>
      <Header title={t(reviewing ? "moderation.title" : "community.title")} onBack={onBack}
        rightElement={!reviewing && onCreate && (view !== "chef" || canPublishTemplate) ? (
          <RingButton
            icon="plus"
            variant="solid"
            size="md"
            accessibilityLabel={t(creatingRecipe ? "community.shareRecipe" : "community.action.createA11y")}
            disabled={!feed.data}
            onPress={create}
          />
        ) : undefined} />
      <View className="mb-4">
        <SearchField value={search} onChangeText={value => setSearch(value.slice(0, 100))}
          placeholder={t("community.searchPlaceholder")} accessibilityLabel={t("community.searchPlaceholder")} />
        <View className="flex-row items-stretch mt-1 border-b border-line">
          {(reviewing ? [
            { id: "reports", label: t("moderation.tab.reports") }, { id: "hidden", label: t("moderation.tab.hidden") },
          ] as const : filters).map(({ id, label }) => (
            <PressableScale key={id} accessibilityRole="button" accessibilityState={{ selected: view === id }}
              accessibilityLabel={t("community.filterA11y", { label })}
              onPress={() => setView(id)}
              className={`min-h-[46px] grow items-center justify-center px-1 border-b-2 ${view === id ? "border-primary" : "border-transparent"}`}>
              <AppText weight={view === id ? "bold" : "medium"} numberOfLines={1}
                className={`text-[13px] ${view === id ? "text-primary-dark" : "text-muted"}`}>{label}</AppText>
            </PressableScale>
          ))}
        </View>
      </View>
      {Platform.OS === "web" && feed.isRefetching && posts.length > 0 && (
        <View className="flex-row items-center justify-center gap-2 pb-2" accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.primary} />
          <AppText weight="medium" className="text-xs text-muted">{t("common.loading")}</AppText>
        </View>
      )}
      <FlatList
        key={view + ":" + term}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        data={posts}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={5}
        refreshControl={<RefreshControl refreshing={feed.isRefetching} onRefresh={refresh}
          tintColor={colors.primary} colors={[colors.primary]} />}
        onLayout={event => { viewport.current.height = event.nativeEvent.layout.height; }}
        onContentSizeChange={(_, height) => { viewport.current.contentHeight = height; }}
        onScroll={event => { viewport.current.offset = event.nativeEvent.contentOffset.y; }}
        onTouchStart={event => {
          const { height, contentHeight, offset } = viewport.current;
          const touch = event.nativeEvent.changedTouches?.[0] ?? event.nativeEvent;
          const list = event.currentTarget;
          const remaining = typeof list !== "number" && typeof list.scrollHeight === "number"
            ? list.scrollHeight - list.clientHeight - list.scrollTop
            : contentHeight - height - offset;
          bottomPull.current = !posts.length || remaining <= 2 ? touch.pageY : null;
        }}
        onTouchEnd={event => {
          const touch = event.nativeEvent.changedTouches?.[0] ?? event.nativeEvent;
          if (bottomPull.current !== null && bottomPull.current - touch.pageY > 72) refresh();
          bottomPull.current = null;
        }}
        onTouchCancel={() => { bottomPull.current = null; }}
        ListEmptyComponent={
          <View className="items-center px-3 py-8 gap-4" accessibilityLiveRegion="polite">
            {feed.isPending || feed.isRefetching ? (
              <>
                <ActivityIndicator color={colors.primary} />
                <AppText className="text-muted text-[13px]">
                  {t(reviewing ? "moderation.loading" : "community.loadingPosts")}
                </AppText>
              </>
            ) : feed.isError ? (
              <>
                <AppText accessibilityRole="alert" className="text-center text-bad">
                  {t(reviewing ? "moderation.loadError" : "community.loadError")}
                </AppText>
                <PillButton
                  label={t("common.retry")}
                  variant="primary"
                  size="sm"
                  onPress={() => void feed.refetch()}
                />
              </>
            ) : (
              <>
                <Mascot
                  pose={
                    term
                      ? "focus"
                      : view === "recipes" || view === "chef"
                      ? "chef"
                      : view === "meals"
                      ? "bowl"
                      : view === "mine"
                      ? "wave"
                      : "breathe"
                  }
                  size={term || reviewing ? 72 : 84}
                  motion="empty"
                  bubbleText={
                    term ? t("tunas.bubble.search") : reviewing ? undefined : t(`community.empty.${view}`)
                  }
                />
                <AppText className="text-center text-muted text-[15px]">
                  {term ? t("community.noSearchMatch") : view === "reports" || view === "hidden"
                    ? t(`moderation.empty.${view}`) : t(`community.empty.${view}`)}
                </AppText>
                {term ? (
                  <PillButton label={t("community.clearSearchFilter")} onPress={() => setSearch("")} />
                ) : reviewing ? null : view === "chef" && !canPublishTemplate ? (
                  <PillButton label={t("community.viewCommunityRecipes")} onPress={() => setView("recipes")} />
                ) : (
                  <PillButton label={t(creatingRecipe ? "community.shareRecipe" : "community.shareMeal")}
                    onPress={create} />
                )}
              </>
            )}
          </View>
        }
        ListFooterComponent={
          feed.isFetchingNextPage || (feed.isRefetching && posts.length > 0) ? <ActivityIndicator color={colors.primary} accessibilityLabel={t("common.loading")} /> :
          feed.isError && posts.length > 0 ? <PillButton label={t("common.retry")} onPress={() => {
            if (feed.isFetchNextPageError) void feed.fetchNextPage();
            else void feed.refetch();
          }} /> :
          feed.hasNextPage ? <PillButton label={t("community.loadMore")} onPress={() => void feed.fetchNextPage()} /> : undefined
        }
      />
      {activePost && (
        <FoodPostCommentsSheet
          key={activePost.id}
          post={activePost}
          onClose={() => setActivePostId(null)}
        />
      )}
    </>
  );
}
