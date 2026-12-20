import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FoodPost, PostDecision } from "@better-life/shared";
import { foodPostsApi } from "@/lib/api/foodPostsApi";
import { confirmDestructive, showAlert } from "@/lib/confirm";
import { accountRevision } from "@/lib/accountScope";
import { AppText, LineIcon, PillButton, PressableScale } from "./ui";
import { ModalSheet } from "./ui/ModalSheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const reasons: Record<string, string> = {
  nutrition: "Informasi gizi keliru",
  unsafe: "Konten berbahaya",
  spam: "Spam atau penipuan",
  abuse: "Pelecehan atau konten tidak pantas",
  copyright: "Foto atau resep tanpa izin",
  other: "Pelanggaran lainnya",
};

export function PostModeration({ post }: { post: FoodPost }) {
  const client = useQueryClient();
  const revision = accountRevision();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const insets = useSafeAreaInsets();
  const action = useMutation({
    mutationFn: (decision: PostDecision | "report") => {
      if (revision !== accountRevision()) throw new Error("Akun sudah berubah.");
      if (decision === "report") return foodPostsApi.report(post.id, reason);
      if (!post.review) throw new Error("Laporan tidak tersedia.");
      return foodPostsApi.review(post.id, decision, post.review.version);
    },
    onSuccess: (_, decision) => {
      setOpen(false);
      if (decision === "hide") {
        client.removeQueries({ queryKey: ["food-post-photo", revision, post.id] });
      }
    },
    onError: (error, decision) => {
      if (decision !== "report") showAlert("Tindakan belum disimpan", error.message);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["food-posts", revision] }),
  });
  if (post.mine) return post.hidden ? (
    <AppText className="text-sm text-bad">Disembunyikan oleh moderator. Hanya Anda dan moderator yang bisa melihat postingan ini.</AppText>
  ) : null;

  if (post.review) {
    const decide = (decision: PostDecision, label: string, message: string) => (
      <PillButton label={label} size="sm" disabled={action.isPending}
        onPress={() => confirmDestructive(label + "?", message, label, () => action.mutate(decision))} />
    );
    return (
      <View className="gap-2 pt-3 border-t border-line">
        <AppText weight="bold">{post.hidden ? "Alasan laporan sebelumnya" : "Alasan laporan"}</AppText>
        {post.review.reasons.map(item => (
          <AppText key={item.reason}>{reasons[item.reason] ?? item.reason} ({item.count})</AppText>
        ))}
        <View className="flex-row flex-wrap gap-2">
          {post.hidden ? decide("restore", "Pulihkan", "Postingan akan terlihat kembali di komunitas.") : (
            <>
              {decide("dismiss", "Tolak laporan", "Tutup laporan yang masuk dan biarkan postingan tetap terlihat.")}
              {decide("hide", "Sembunyikan", "Postingan dan foto akan disembunyikan dari komunitas. Catatan jurnal tetap tersimpan.")}
            </>
          )}
        </View>
      </View>
    );
  }

  if (post.reported || action.isSuccess) return (
    <AppText accessibilityLiveRegion="polite" className="text-xs text-muted">Laporan sudah dikirim.</AppText>
  );
  const close = () => { if (!action.isPending) setOpen(false); };
  return (
    <>
      <PressableScale accessibilityRole="button" accessibilityLabel={"Laporkan " + post.title}
        className="min-h-[44px] justify-center pl-2" onPress={() => setOpen(true)}>
        <AppText weight="medium" className="text-sm text-muted">Laporkan</AppText>
      </PressableScale>
      {open && (
        <ModalSheet visible onClose={close} accessibilityLabel="Laporkan postingan"
          contentClassName="w-full max-w-[500px] bg-card rounded-t-[24px] overflow-hidden">
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 20 }}>
            <AppText weight="bold" className="text-xl text-ink">Laporkan postingan</AppText>
            <AppText className="text-muted my-2">Pilih satu alasan. Pemilik postingan tidak akan melihat nama Anda.</AppText>
            {Object.entries(reasons).map(([key, label]) => (
              <PressableScale key={key} accessibilityRole="radio" accessibilityLabel={label}
                accessibilityState={{ checked: reason === key }} disabled={action.isPending}
                onPress={() => setReason(key)}
                className={`min-h-[48px] rounded-xl flex-row items-center gap-3 px-3 py-2 ${reason === key ? "bg-primary-light" : ""}`}>
                <AppText weight="semibold" className="text-ink flex-1">{label}</AppText>
                {reason === key && <LineIcon name="check" size={18} color="#0a6544" />}
              </PressableScale>
            ))}
            {action.error && <AppText accessibilityRole="alert" className="text-bad">{action.error.message}</AppText>}
            <View className="flex-row flex-wrap justify-between gap-2 mt-4">
              <PillButton label="Batal" disabled={action.isPending} onPress={close} />
              <PillButton label="Kirim laporan" variant="primary" disabled={!reason || action.isPending}
                onPress={() => action.mutate("report")} />
            </View>
          </ScrollView>
        </ModalSheet>
      )}
    </>
  );
}
