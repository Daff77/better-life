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
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

interface AccountBackupSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function AccountBackupSheet({ visible, onClose }: AccountBackupSheetProps) {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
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
          ? t("backup.downloadedWeb", { filename: res.filename })
          : t("backup.created"),
      });
    } catch (err: any) {
      setBackupNotice({
        tone: "err",
        text: err?.message || t("backup.errExport"),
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
        synced: t("backup.statusSynced"),
        pending: t("backup.statusPending"),
        rejected: t("backup.statusRejected"),
        local_only: t("backup.statusLocalOnly"),
      }[summary.serverStatus];
      setBackupNotice({
        tone: summary.serverStatus === "rejected" ? "err" : "ok",
        text: t("backup.restoreSummary", {
          serverNotice,
          addedMeals: summary.addedMeals,
          updatedMeals: summary.updatedMeals,
          skippedDuplicates: summary.skippedDuplicateMeals,
          addedFavorites: summary.addedFavorites,
        }),
      });
    } catch (err: any) {
      setBackupNotice({
        tone: "err",
        text: err?.message || t("backup.errRestore"),
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleShareBackup = async () => {
    if (backupBusy || !backupJsonText.trim()) return;
    setBackupBusy(true);
    try {
      await Share.share({ title: t("backup.shareTitle"), message: backupJsonText });
    } catch {
      setBackupNotice({ tone: "err", text: t("backup.errShare") });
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
            text: t("backup.fileLoaded", { name: file.name }),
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
      accessibilityLabel={t("backup.title")}
      contentClassName="w-full max-w-lg bg-card rounded-t-[26px] sm:rounded-[26px] border border-line overflow-hidden"
    >
      <View style={{ flexShrink: 1, minHeight: 0, width: "100%" }}>
        <View className="px-5 sm:px-6 pt-2 flex-shrink-0">
          <CardHead
            title={t("backup.title")}
            caption={t("backup.caption")}
            right={
              <RingButton
                icon="close"
                onPress={handleClose}
                accessibilityLabel={t("backup.closeA11y")}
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
                  backupNotice.tone === "ok" ? "bg-primary-light" : "bg-bad-soft"
                }`}
                style={{
                  borderColor:
                    backupNotice.tone === "ok"
                      ? isDark
                        ? colors.selectedLine
                        : "#bfe0d2"
                      : isDark
                      ? "rgba(242, 139, 125, 0.35)"
                      : "#f5c2be",
                }}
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
                label={backupBusy ? t("backup.processing") : t("backup.exportBtn")}
                variant="primary"
                onPress={() => void handleExportBackup()}
                disabled={backupBusy}
                className="flex-1"
              />
              {Platform.OS === "web" && (
                <PillButton
                  label={t("backup.pickFileBtn")}
                  variant="ghost"
                  onPress={handlePickBackupFileWeb}
                  disabled={backupBusy}
                />
              )}
              {Platform.OS !== "web" && backupJsonText.trim().length > 0 && (
                <PillButton
                  label={t("backup.shareBtn")}
                  variant="ghost"
                  onPress={handleShareBackup}
                  disabled={backupBusy}
                />
              )}
            </View>

            <View>
              <AppText weight="semibold" className="text-xs text-muted mb-1.5">
                {t("backup.jsonLabel")}
              </AppText>
              <TextInput
                value={backupJsonText}
                onChangeText={setBackupJsonText}
                multiline
                numberOfLines={7}
                placeholder='{"schemaVersion": 1, "account": {"email": "..."}, ...}'
                placeholderTextColor={colors.placeholder}
                keyboardAppearance={colors.keyboardAppearance}
                textAlignVertical="top"
                className="w-full min-h-[140px] max-h-[220px] p-3 rounded-[16px] bg-card-2 border border-line text-ink text-xs"
                style={{ fontFamily: "Urbanist-Medium" }}
              />
            </View>

            <View className="flex-row gap-2.5 pt-1">
              <PillButton
                label={t("backup.close")}
                onPress={handleClose}
                disabled={backupBusy}
                className="flex-1"
              />
              <PillButton
                label={backupBusy ? t("backup.validating") : t("backup.restoreBtn")}
                variant="primary"
                onPress={() => void handleRestoreBackup()}
                disabled={backupBusy || !backupJsonText.trim()}
                className="flex-1"
                accessibilityLabel={t("backup.restoreA11y")}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    </ModalSheet>
  );
}
