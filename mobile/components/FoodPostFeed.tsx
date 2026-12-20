import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, useWindowDimensions, View } from "react-native";
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import type { FoodPost, FoodPostPage } from "@better-life/shared";
import { FoodPostCommentsSheet } from "./FoodPostCommentsSheet";
import { PostModeration } from "./PostModeration";
import { VerifiedBadge } from "./VerifiedBadge";
import { FoodPostPhoto } from "@/components/FoodPostPhoto";
import {
  AppText, Header, LineIcon, PillButton, PressableScale, RingButton, SearchField, Surface,
} from "@/components/ui";
import { accountRevision } from "@/lib/accountScope";
import { foodPostsApi, type PostView } from "@/lib/api/foodPostsApi";
import { confirmDestructive, showAlert } from "@/lib/confirm";

const filters = [
  { id: "all", label: "Postingan" },
  { id: "recipes", label: "Resep" },
  { id: "chef", label: "Terverifikasi" },
  { id: "mine", label: "Saya" },
] as const;

interface Props {
  initialView: PostView;
  onBack: () => void;
  onCreate: (kind: "meal" | "recipe", canPublishTemplate: boolean) => void;
  onLog: (post: FoodPost) => void;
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
  const [expanded, setExpanded] = useState(false);
  const recipe = post.kind === "recipe";
  const toggle = recipe ? "Lihat resep" : "Selengkapnya";
  const compact = useWindowDimensions().height < 640 && post.review && !expanded;
  const { proteinGrams, carbsGrams, fatGrams, fiberGrams } = post.nutrition;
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
              {recipe ? "Resep" : "Menu"} dari {post.author}
            </AppText>
          </View>
          {!post.mine && !post.review && <PostModeration post={post} />}
          {post.mine && (
            <RingButton icon="trash" color="#b92d26" disabled={deleting}
              accessibilityLabel={`Hapus ${post.title}`} onPress={() => onDelete(post)} />
          )}
        </View>
        <View className="gap-1">
          <AppText weight="bold" className="text-[20px] text-ink">{post.title}</AppText>
          <AppText weight="semibold" className="text-[15px] text-primary-dark" style={numberStyle}>
            {post.calories} kkal · {post.serving}
          </AppText>
        </View>
        <View className="flex-row items-center gap-3 flex-wrap">
          {!post.review && !post.hidden && (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={
                hasRating
                  ? `Rating ${post.ratingAverage!.toFixed(1)} dari ${post.ratingCount} ulasan untuk ${post.title}`
                  : `Beri rating untuk ${post.title}`
              }
              onPress={() => onOpenComments(post)}
              className="min-h-[44px] flex-row items-center gap-1.5 pr-1"
            >
              <LineIcon
                name={hasRating || post.myRating !== null ? "starFilled" : "star"}
                size={16}
                color={hasRating || post.myRating !== null ? "#c47a08" : "#607468"}
              />
              <AppText
                weight="semibold"
                className={`text-[13px] ${post.myRating !== null ? "text-primary-dark" : "text-ink-2"}`}
                style={numberStyle}
              >
                {hasRating
                  ? `${post.ratingAverage!.toFixed(1)} (${post.ratingCount})`
                  : "Beri rating"}
              </AppText>
            </PressableScale>
          )}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`${post.commentCount} komentar pada ${post.title}`}
            onPress={() => onOpenComments(post)}
            className="min-h-[44px] flex-row items-center gap-1.5 pr-1"
          >
            <LineIcon name="comment" size={16} color="#607468" />
            <AppText weight="semibold" className="text-[13px] text-ink-2" style={numberStyle}>
              {post.commentCount > 0 ? `${post.commentCount} komentar` : "Komentar"}
            </AppText>
          </PressableScale>
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-1">
          <PressableScale className="min-h-[44px] flex-row items-center gap-1 pr-2"
            accessibilityRole="button" accessibilityState={{ expanded }}
            accessibilityLabel={`${expanded ? "Tutup" : toggle} ${post.title}`}
            onPress={() => setExpanded(previous => !previous)}>
            <AppText weight="semibold" className="text-sm text-primary-dark">
              {expanded ? "Tutup" : toggle}
            </AppText>
            <LineIcon name={expanded ? "minus" : "chevronDown"} size={16} color="#0a6544" />
          </PressableScale>
          {!post.review && !post.hidden && <PillButton variant="primary" label="Catat" icon="plus" className="ml-auto"
            accessibilityLabel={`Catat ${post.title}`} disabled={deleting} onPress={() => onLog(post)} />}
        </View>
        {expanded && (
          <View className="border-t border-line pt-3 gap-2">
            {!!post.caption && <AppText className="text-[14px] leading-5 text-ink-2">{post.caption}</AppText>}
            <AppText className="text-[13px] leading-5 text-muted" style={numberStyle}>
              Protein {proteinGrams} g · Karbo {carbsGrams} g · Lemak {fatGrams} g · Serat {fiberGrams} g
            </AppText>
          </View>
        )}
        {recipe && expanded && (
          <View className="border-t border-line pt-3 pb-1 gap-1.5">
            <AppText weight="bold" className="text-ink">Bahan</AppText>
            <AppText className="text-ink-2 leading-6">{post.ingredients}</AppText>
            <AppText weight="bold" className="text-ink mt-2">Cara membuat</AppText>
            <AppText className="text-ink-2 leading-6">{post.steps}</AppText>
          </View>
        )}
        {canVerify && !post.review && !post.hidden && (
          <View className="border-t border-line pt-2.5 flex-row items-center justify-between gap-2">
            <AppText className="text-[12px] text-muted flex-1">
              {post.verified ? "Status: Terverifikasi" : "Belum terverifikasi"}
            </AppText>
            <PillButton
              size="sm"
              variant={post.verified ? "plain" : "soft"}
              icon={post.verified ? undefined : "checkCircle"}
              label={post.verified ? "Cabut verifikasi" : "Verifikasi"}
              disabled={verifying || deleting}
              accessibilityLabel={post.verified ? `Cabut verifikasi ${post.title}` : `Verifikasi ${post.title}`}
              onPress={() => onToggleVerify(post)}
            />
          </View>
        )}
        {(post.review || post.hidden) && <PostModeration post={post} />}
      </View>
    </Surface>
  );
});

const emptyCopy: Record<PostView, string> = {
  all: "Belum ada postingan. Bagikan makanan atau resep pertama Anda.",
  recipes: "Belum ada resep yang dibagikan.",
  chef: "Belum ada postingan terverifikasi.",
  reports: "Tidak ada laporan yang menunggu peninjauan.",
  hidden: "Tidak ada postingan yang disembunyikan.",
  mine: "Anda belum membagikan makanan atau resep.",
};

export function FoodPostFeed({ initialView, onBack, onCreate, onLog }: Props) {
  const { width } = useWindowDimensions();
  const [view, setView] = useState(initialView);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [activePostId, setActivePostId] = useState<string | null>(null);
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
    staleTime: 20_000,
  });
  const posts = useMemo(() => feed.data?.pages.flatMap(page => page.posts) ?? [], [feed.data]);
  const activePost = useMemo(
    () => (activePostId ? posts.find(item => item.id === activePostId) ?? null : null),
    [activePostId, posts]
  );
  const reviewing = view === "reports" || view === "hidden";
  const canModerate = feed.data?.pages[0]?.canModerate;
  const canVerify = feed.data?.pages[0]?.canVerify ?? false;
  const switchView = (next: PostView) => {
    setSearch("");
    setTerm("");
    setView(next);
  };
  const canPublishTemplate = feed.data?.pages[0]?.canPublishTemplate ?? false;
  const create = () => onCreate(view === "recipes" || view === "chef" ? "recipe" : "meal", canPublishTemplate);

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
    },
    onError: () => showAlert("Postingan belum dihapus", "Periksa koneksi lalu coba lagi."),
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
    },
    onError: error => showAlert("Verifikasi belum berubah", error.message),
  });

  const confirmDelete = useCallback((post: FoodPost) => {
    confirmDestructive("Hapus postingan?", `“${post.title}” akan dihapus dari komunitas. Catatan jurnal tetap tersimpan.`,
      "Hapus", () => remove(post.id));
  }, [remove]);

  const handleOpenComments = useCallback((post: FoodPost) => {
    setActivePostId(post.id);
  }, []);

  const handleToggleVerify = useCallback((post: FoodPost) => {
    if (post.verified) {
      confirmDestructive(
        "Cabut verifikasi?",
        `Tanda Terverifikasi pada “${post.title}” akan dicabut.`,
        "Cabut",
        () => setVerification({ id: post.id, verified: false })
      );
      return;
    }
    setVerification({ id: post.id, verified: true });
  }, [setVerification]);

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
      <Header title={reviewing ? "Moderasi" : "Komunitas"} onBack={reviewing ? () => switchView("all") : onBack} rightElement={
        !reviewing && (
          <View className="flex-row items-center gap-1">
            {canModerate && <RingButton icon="shield" accessibilityLabel="Tinjau laporan" onPress={() => switchView("reports")} />}
            {(view !== "chef" || canPublishTemplate) && (
              <PillButton label="Buat" accessibilityLabel="Buat postingan" size="sm" icon={canModerate && width < 350 ? undefined : "plus"}
                variant="primary" disabled={!feed.data} onPress={create} />
            )}
          </View>
        )
      } />
      <View className="mb-4">
        <SearchField value={search} onChangeText={value => setSearch(value.slice(0, 100))}
          placeholder="Cari makanan atau penulis" accessibilityLabel="Cari makanan atau penulis" />
        <View className="flex-row items-stretch mt-1 border-b border-line">
          {(reviewing ? [
            { id: "reports", label: "Laporan" }, { id: "hidden", label: "Disembunyikan" },
          ] as const : filters).map(({ id, label }) => (
            <PressableScale key={id} accessibilityRole="button" accessibilityState={{ selected: view === id }}
              accessibilityLabel={`Filter ${label}`}
              onPress={() => setView(id)}
              className={`min-h-[46px] grow items-center justify-center px-1 border-b-2 ${view === id ? "border-primary" : "border-transparent"}`}>
              <AppText weight={view === id ? "bold" : "medium"} numberOfLines={1}
                className={`text-[13px] ${view === id ? "text-primary-dark" : "text-muted"}`}>{label}</AppText>
            </PressableScale>
          ))}
        </View>
      </View>
      <FlatList
        key={view + ":" + term}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        data={posts}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={5}
        refreshing={feed.isRefetching}
        onRefresh={() => void feed.refetch()}
        ListEmptyComponent={
          <View className="items-center px-3 py-8 gap-4" accessibilityLiveRegion="polite">
            {feed.isPending ? (
              <ActivityIndicator color="#0e7a52" accessibilityLabel="Memuat postingan" />
            ) : feed.isError ? (
              <AppText className="text-center text-muted">Postingan belum bisa dimuat.</AppText>
            ) : (
              <>
                <AppText className="text-center text-muted text-[15px]">
                  {term ? "Tidak ada hasil yang cocok." : emptyCopy[view]}
                </AppText>
                {term ? (
                  <PillButton label="Hapus filter pencarian" onPress={() => setSearch("")} />
                ) : reviewing ? null : view === "chef" && !canPublishTemplate ? (
                  <PillButton label="Lihat resep komunitas" onPress={() => setView("recipes")} />
                ) : (
                  <PillButton label={view === "all" || view === "mine" ? "Bagikan makanan" : "Bagikan resep"}
                    onPress={create} />
                )}
              </>
            )}
          </View>
        }
        ListFooterComponent={
          feed.isFetchingNextPage ? <ActivityIndicator color="#0e7a52" /> :
          feed.isError ? <PillButton label="Coba lagi" onPress={() => {
            if (feed.isFetchNextPageError) void feed.fetchNextPage();
            else void feed.refetch();
          }} /> :
          feed.hasNextPage ? <PillButton label="Muat lebih banyak" onPress={() => void feed.fetchNextPage()} /> : undefined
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
