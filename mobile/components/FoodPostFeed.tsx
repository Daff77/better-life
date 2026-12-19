import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import type { FoodPost, FoodPostPage } from "@better-life/shared";
import { PostModeration } from "./PostModeration";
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
  { id: "chef", label: "Chef" },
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

const PostCard = memo(function PostCard({ post, onLog, onDelete, deleting }: {
  post: FoodPost;
  onLog: Props["onLog"];
  onDelete: (post: FoodPost) => void;
  deleting: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const recipe = post.kind === "recipe";
  const toggle = recipe ? "Lihat resep" : "Selengkapnya";
  const longCaption = post.caption.length > 100 || post.caption.split("\n").length > 3;
  const { proteinGrams, carbsGrams, fatGrams, fiberGrams } = post.nutrition;
  return (
    <Surface noPadding className="mb-4 overflow-hidden">
      <View style={photoStyle} className="bg-card-2 overflow-hidden">
        <FoodPostPhoto id={post.id} title={post.title} />
      </View>
      <View className="px-4 pb-3 pt-3 gap-2">
        <View className="flex-row items-center gap-2">
          <View className="flex-1 min-w-0">
            {post.chefTemplate && (
              <View className="flex-row items-center gap-1 mb-1">
                <LineIcon name="shield" size={15} color="#0a6544" />
                <AppText weight="bold" className="text-xs text-primary-dark">Chef Better Life</AppText>
              </View>
            )}
            <AppText className="text-[13px] text-muted" numberOfLines={2}>
              {recipe ? "Resep" : "Menu"} dari {post.author}
            </AppText>
            <AppText weight="bold" className="text-[20px] text-ink mt-0.5">{post.title}</AppText>
          </View>
          {post.mine && (
            <RingButton icon="trash" color="#b92d26" disabled={deleting}
              accessibilityLabel={`Hapus ${post.title}`} onPress={() => onDelete(post)} />
          )}
        </View>
        <AppText weight="semibold" className="text-[15px] text-primary-dark" style={numberStyle}>
          {post.calories} kkal · {post.serving}
        </AppText>
        <AppText className="text-[13px] leading-5 text-muted" style={numberStyle}>
          Protein {proteinGrams} g · Karbo {carbsGrams} g · Lemak {fatGrams} g · Serat {fiberGrams} g
        </AppText>
        {!!post.caption && (
          <AppText className="text-[14px] leading-5 text-ink-2" numberOfLines={!expanded && longCaption ? 3 : undefined}>
            {!expanded && post.caption.length > 100 ? post.caption.slice(0, 100) + "…" : post.caption}
          </AppText>
        )}
        <View className="flex-row flex-wrap items-center justify-between gap-1 pt-1">
          {(recipe || longCaption) && (
            <PressableScale className="min-h-[44px] flex-row items-center gap-1 pr-2"
              accessibilityRole="button" accessibilityState={{ expanded }}
              accessibilityLabel={`${expanded ? "Tutup" : toggle} ${post.title}`}
              onPress={() => setExpanded(previous => !previous)}>
              <AppText weight="semibold" className="text-sm text-primary-dark">
                {expanded ? "Tutup" : toggle}
              </AppText>
              <LineIcon name={expanded ? "minus" : "chevronDown"} size={16} color="#0a6544" />
            </PressableScale>
          )}
          {!post.review && !post.hidden && <PillButton variant="primary" label="Catat" icon="plus" className="ml-auto"
            accessibilityLabel={`Catat ${post.title}`} disabled={deleting} onPress={() => onLog(post)} />}
        </View>
        {recipe && expanded && (
          <View className="border-t border-line pt-3 pb-1 gap-1.5">
            <AppText weight="bold" className="text-ink">Bahan</AppText>
            <AppText className="text-ink-2 leading-6">{post.ingredients}</AppText>
            <AppText weight="bold" className="text-ink mt-2">Cara membuat</AppText>
            <AppText className="text-ink-2 leading-6">{post.steps}</AppText>
          </View>
        )}
        <PostModeration post={post} />
      </View>
    </Surface>
  );
});

const emptyCopy: Record<PostView, string> = {
  all: "Belum ada postingan. Bagikan makanan atau resep pertama Anda.",
  recipes: "Belum ada resep yang dibagikan.",
  chef: "Belum ada template dari chef Better Life.",
  reports: "Tidak ada laporan yang menunggu peninjauan.",
  hidden: "Tidak ada postingan yang disembunyikan.",
  mine: "Anda belum membagikan makanan atau resep.",
};

export function FoodPostFeed({ initialView, onBack, onCreate, onLog }: Props) {
  const [view, setView] = useState(initialView);
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const revision = accountRevision();
  const client = useQueryClient();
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
  const reviewing = view === "reports" || view === "hidden";
  const canModerate = feed.data?.pages[0]?.canModerate;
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
      await client.invalidateQueries({ queryKey });
    },
    onError: () => showAlert("Postingan belum dihapus", "Periksa koneksi lalu coba lagi."),
  });
  const confirmDelete = useCallback((post: FoodPost) => {
    confirmDestructive("Hapus postingan?", `“${post.title}” akan dihapus dari komunitas. Catatan jurnal tetap tersimpan.`,
      "Hapus", () => remove(post.id));
  }, [remove]);
  const renderItem = useCallback(({ item }: { item: FoodPost }) => (
    <PostCard post={item} onLog={onLog} onDelete={confirmDelete} deleting={removing && removingId === item.id} />
  ), [onLog, confirmDelete, removing, removingId]);

  return (
    <>
      <Header title={reviewing ? "Moderasi" : "Komunitas"} onBack={reviewing ? () => switchView("all") : onBack} rightElement={
        reviewing || (view === "chef" && !canPublishTemplate) ? undefined : (
          <PillButton label="Buat" accessibilityLabel="Buat postingan" size="sm" icon="plus"
            variant="primary" disabled={!feed.data} onPress={create} />
        )
      } />
      <View className="mb-3">
        {canModerate && !reviewing && (
          <PillButton label="Tinjau laporan" icon="shield" className="mb-2" onPress={() => switchView("reports")} />
        )}
        <SearchField value={search} onChangeText={value => setSearch(value.slice(0, 100))}
          placeholder="Cari makanan atau chef" accessibilityLabel="Cari makanan atau chef" />
        <View className="flex-row items-stretch mt-1 border-b border-line">
          {(reviewing ? [
            { id: "reports", label: "Laporan" }, { id: "hidden", label: "Disembunyikan" },
          ] as const : filters).map(({ id, label }) => (
            <PressableScale key={id} accessibilityRole="button" accessibilityState={{ selected: view === id }}
              accessibilityLabel={`Filter ${id === "chef" ? "Chef Better Life" : label}`}
              onPress={() => setView(id)}
              className={`min-h-[46px] grow items-center justify-center border-b-2 ${view === id ? "border-primary" : "border-transparent"}`}>
              <AppText weight={view === id ? "bold" : "medium"}
                className={`text-[14px] ${view === id ? "text-primary-dark" : "text-muted"}`}>{label}</AppText>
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
    </>
  );
}
