import React, { useState } from "react";
import { View, ScrollView, TextInput, Platform, Share } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  CardHead,
  ModalSheet,
  PillButton,
  RingButton,
} from "@/components/ui";
import {
  exportAccountBackupJson,
  restoreAccountBackupJson,
} from "@/lib/accountBackup";

interface AccountBackupSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function AccountBackupSheet({ visible, onClose }: AccountBackupSheetProps) {
  const insets = useSafeAreaInsets();
  const modalBottomPadding = Platform.OS === "web" ? 20 : Math.max(insets.bottom, 16);

  const [backupJsonText, setBackupJsonText] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );

  const handleClose = () => {
    if (backupBusy) return;
    setBackupNotice(null);
    onClose();
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const res = await exportAccountBackupJson();
      setBackupJsonText(res.json);
      setBackupNotice({
        tone: "ok",
        text: res.downloadedOnWeb
          ? `Cadangan berhasil diunduh (${res.filename}) dan siap disalin di bawah.`
          : "Data cadangan akun berhasil dibuat. Salin teks JSON di bawah untuk menyimpannya.",
      });
    } catch (err: any) {
      setBackupNotice({
        tone: "err",
        text: err?.message || "Gagal mengekspor data akun.",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      const summary = await restoreAccountBackupJson(backupJsonText);
      const serverNotice = {
        synced: "Cadangan dipulihkan di perangkat dan server.",
        pending: "Data dipulihkan di perangkat. Server akan menerima sisa data saat koneksi pulih.",
        rejected: "Data lokal dipulihkan. Server belum menerima cadangan.",
        local_only: "Data dipulihkan di perangkat ini.",
      }[summary.serverStatus];
      setBackupNotice({
        tone: summary.serverStatus === "rejected" ? "err" : "ok",
        text: `${serverNotice} +${summary.addedMeals} catatan baru, ${summary.updatedMeals} diperbarui, ${summary.skippedDuplicateMeals} duplikat dilewati, +${summary.addedFavorites} favorit.`,
      });
    } catch (err: any) {
      setBackupNotice({
        tone: "err",
        text: err?.message || "Gagal memulihkan cadangan.",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleShareBackup = async () => {
    if (backupBusy || !backupJsonText.trim()) return;
    setBackupBusy(true);
    try {
      await Share.share({ title: "Cadangan Better Life", message: backupJsonText });
    } catch {
      setBackupNotice({ tone: "err", text: "Gagal membagikan cadangan. Salin teks JSON di bawah." });
    } finally {
      setBackupBusy(false);
    }
  };

  const handlePickBackupFileWeb = () => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setBackupJsonText(reader.result);
          setBackupNotice({
            tone: "ok",
            text: `File "${file.name}" dimuat. Ketuk Pulihkan untuk memvalidasi dan mengimpor.`,
          });
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={handleClose}
      dismissible={!backupBusy}
      variant="sheet"
      accessibilityLabel="Ekspor & pulihkan data"
      contentClassName="w-full max-w-lg bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
    >
      <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
        <View className="px-5 sm:px-6 pt-2 flex-shrink-0">
          <CardHead
            title="Ekspor & pulihkan data"
            caption="Simpan atau pulihkan data akun dalam format JSON."
            right={
              <RingButton
                icon="close"
                onPress={handleClose}
                accessibilityLabel="Tutup"
              />
            }
          />
        </View>

        <ScrollView
          style={{ flexShrink: 1, minHeight: 0 }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: modalBottomPadding }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View className="gap-3">
            {backupNotice && (
              <View
                className={`p-3 rounded-2xl border ${
                  backupNotice.tone === "ok"
                    ? "bg-primary-light border-[#bfe0d2]"
                    : "bg-bad-soft border-[#f5c2be]"
                }`}
              >
                <AppText
                  weight="semibold"
                  className={`text-xs leading-relaxed ${
                    backupNotice.tone === "ok" ? "text-primary-text" : "text-bad"
                  }`}
                >
                  {backupNotice.text}
                </AppText>
              </View>
            )}

            <View className="flex-row flex-wrap gap-2">
              <PillButton
                label={backupBusy ? "Memproses..." : "Ekspor JSON"}
                variant="primary"
                icon="download"
                onPress={() => void handleExportBackup()}
                disabled={backupBusy}
                className="flex-1"
              />
              {Platform.OS === "web" && (
                <PillButton
                  label="Pilih File JSON"
                  variant="ghost"
                  onPress={handlePickBackupFileWeb}
                  disabled={backupBusy}
                />
              )}
              {Platform.OS !== "web" && backupJsonText.trim().length > 0 && (
                <PillButton
                  label="Bagikan teks JSON"
                  variant="ghost"
                  onPress={handleShareBackup}
                  disabled={backupBusy}
                />
              )}
            </View>

            <View>
              <AppText weight="semibold" className="text-xs text-muted mb-1.5">
                Dokumen JSON cadangan
              </AppText>
              <TextInput
                value={backupJsonText}
                onChangeText={setBackupJsonText}
                multiline
                numberOfLines={7}
                placeholder='{"schemaVersion": 1, "account": {"email": "..."}, ...}'
                placeholderTextColor="#8c9690"
                textAlignVertical="top"
                className="w-full min-h-[140px] max-h-[220px] p-3 rounded-[16px] bg-card-2 border border-line text-ink text-xs"
                style={{ fontFamily: "Urbanist-Medium" }}
              />
            </View>

            <View className="flex-row gap-2.5 pt-1">
              <PillButton
                label="Tutup"
                onPress={handleClose}
                disabled={backupBusy}
                className="flex-1"
              />
              <PillButton
                label={backupBusy ? "Memvalidasi..." : "Pulihkan"}
                variant="primary"
                icon="refresh"
                onPress={() => void handleRestoreBackup()}
                disabled={backupBusy || !backupJsonText.trim()}
                className="flex-1"
                accessibilityLabel="Pulihkan data cadangan"
              />
            </View>
          </View>
        </ScrollView>
      </View>
    </ModalSheet>
  );
}
