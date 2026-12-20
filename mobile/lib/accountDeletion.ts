import { accountStorageKeyFor, setAccountScope } from "@/lib/accountScope";
import { activateAccount } from "@/lib/accountLifecycle";
import { API_BASE_URL } from "@/lib/api/config";
import { activityApi } from "@/lib/api/activityApi";
import { fetchApiWithTimeout } from "@/lib/api/transport";
import { abortActiveJournalSync } from "@/lib/journalSync";
import { deleteStorageItem } from "@/lib/journalStorage";
import { journalRepository } from "@/lib/journalRepository";
import { notificationScheduler } from "@/lib/notificationScheduler";
import { sessionStorage } from "@/lib/sessionStorage";

export interface AccountDeletionPolicyInfo {
  confirmationPhrase: string;
  timeframe: string;
  deletedData: string[];
  retainedData: string[];
  subscriptionNotice: string;
}

export const ACCOUNT_DELETION_POLICY_FALLBACK: AccountDeletionPolicyInfo = {
  confirmationPhrase: "HAPUS AKUN",
  timeframe: "Segera (real-time) di server Better Life dan perangkat aktif setelah konfirmasi disetujui.",
  deletedData: [
    "Data akun dan identitas (nama, email, nomor telepon, foto profil, kredensial sandi, dan tautan Google)",
    "Sesi login aktif dan token autentikasi di server",
    "Profil kesehatan, tanggal lahir, tinggi, berat, target berat, preferensi pola makan, dan alergi",
    "Jurnal makan harian, log aktivitas dan langkah, favorit, rencana makan, pengingat, serta riwayat obrolan asisten",
    "Postingan komunitas makanan, komentar, penilaian, laporan, dan preferensi komunitas milik akun",
  ],
  retainedData: [
    "Catatan audit transaksi pembayaran dan webhook yang telah dianonimkan (user_id dihapus dan email/nama/telepon dibersihkan) untuk keperluan akuntansi, pajak, dan pencegahan penipuan.",
    "Riwayat transaksi pada penyedia pembayaran eksternal (Google Play, Apple App Store, atau Stripe) disimpan oleh penyedia masing-masing sesuai kebijakan privasi mereka.",
  ],
  subscriptionNotice:
    "Menghapus akun Better Life tidak otomatis membatalkan langganan berbayar di Google Play Store atau Apple App Store. Batalkan langganan aktif langsung di toko aplikasi agar tidak tertagih otomatis.",
};

export async function fetchAccountDeletionInfo(): Promise<AccountDeletionPolicyInfo> {
  try {
    const res = await fetchApiWithTimeout(
      `${API_BASE_URL}/auth/account/deletion-info`,
      { method: "GET" },
      8000
    );
    if (!res.ok) return ACCOUNT_DELETION_POLICY_FALLBACK;
    const data: any = await res.json();
    if (
      typeof data?.confirmationPhrase === "string" &&
      typeof data?.timeframe === "string" &&
      Array.isArray(data?.deletedData) &&
      Array.isArray(data?.retainedData)
    ) {
      return {
        confirmationPhrase: data.confirmationPhrase,
        timeframe: data.timeframe,
        deletedData: data.deletedData.map(String),
        retainedData: data.retainedData.map(String),
        subscriptionNotice:
          typeof data.subscriptionNotice === "string"
            ? data.subscriptionNotice
            : ACCOUNT_DELETION_POLICY_FALLBACK.subscriptionNotice,
      };
    }
  } catch {
    // Offline fallback stays consistent with server policy
  }
  return ACCOUNT_DELETION_POLICY_FALLBACK;
}

const SCOPED_KEY_BASES = [
  "betterlife_journals_v1",
  "betterlife_personalization_v1",
  "betterlife_personalization_pending_sync_v1",
  "betterlife_reminders_v1",
  "betterlife_reminders_pending_sync_v1",
  "betterlife_favorites_v1",
  "betterlife_favorites_pending_sync_v1",
  "betterlife_custom_recipes_v1",
  "assistant_chats_v1",
  "betterlife_journal_sync_queue_v2",
  "betterlife_journal_sync_pending_v1",
  "account_backup_restore_v1",
  "betterlife_cooking_timers_v1",
] as const;

export async function wipeLocalAccountData(
  email?: string,
  userId?: string
): Promise<void> {
  abortActiveJournalSync();
  setAccountScope(undefined);

  const normalized = email?.trim().toLowerCase();
  const normalizedUserId = userId?.trim().toLowerCase();

  try {
    const { useCookingTimerStore } = require("@/stores/useCookingTimerStore");
    useCookingTimerStore.getState().resetForAccountChange();
  } catch {
    // Store may not be loaded in isolated script tests
  }

  await notificationScheduler.cancelAllNotifications().catch(() => undefined);

  if (normalized) {
    await journalRepository.deleteAccountDataForCurrentScope(normalized).catch(() => undefined);
    await activityApi.clearLocalAccountData(normalized).catch(() => undefined);

    const chatBaseKey = accountStorageKeyFor(normalized, "assistant_chats_v1");
    const keysToDelete = [
      ...SCOPED_KEY_BASES.map((base) => accountStorageKeyFor(normalized, base)),
      `${chatBaseKey}_deleted_ids_v1`,
      `${chatBaseKey}_cloud_migrated`,
      accountStorageKeyFor(normalized, "journal_sync_queue_v2"),
      accountStorageKeyFor(normalized, "journal_pending_v1"),
    ];

    for (const key of keysToDelete) {
      await deleteStorageItem(key).catch(() => undefined);
    }

    await sessionStorage.removeAccountMeta(normalized).catch(() => undefined);
  }

  if (normalizedUserId && normalizedUserId !== normalized) {
    await activityApi.clearLocalAccountData(normalizedUserId).catch(() => undefined);
  }

  try {
    const ss =
      typeof window !== "undefined" ? window.sessionStorage : undefined;
    if (ss && typeof ss.removeItem === "function") {
      ss.removeItem("betterlife_google_state");
      ss.removeItem("betterlife_google_nonce");
      ss.removeItem("betterlife_google_flow_mode");
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  await sessionStorage.clearSession();
  await activateAccount();
}
