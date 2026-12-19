import React, { useState, useEffect } from "react";
import {
  View,
  ScrollView,
  Alert,
  Platform,
  Linking,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import {
  AppText,
  FadeInView,
  Header,
  ModalSheet,
  PressableScale,
  Surface,
  CardHead,
  StatusPill,
  ColorBlock,
  ListRow,
  RowIcon,
  PillButton,
  RingButton,
  LineIcon,
  SURFACE_SHADOW,
} from "@/components/ui";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import {
  PlanId,
  SUBSCRIPTION_PLANS,
  getStatusDisplayLabel,
} from "@/lib/subscriptionDomain";

export default function UpgradeScreen() {
  const router = useRouter();
  const { checkout, session_id } = useLocalSearchParams<{ checkout?: string; session_id?: string }>();

  const {
    status,
    isPremium,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    paymentReadiness,
    pendingSessionId,
    checkoutUrl,
    planId,
    isLoading,
    isUpgrading,
    fetchStatus,
    upgradePlan,
    verifyCheckoutSession,
    cancelSubscription,
    restorePurchases,
  } = useSubscriptionStore();

  const [selectedPlan, setSelectedPlan] = useState<PlanId>("annual");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const returnedSessionId = checkout === "success" && typeof session_id === "string" &&
    /^cs_[A-Za-z0-9_]{1,240}$/.test(session_id) ? session_id : null;
  const sessionToVerify = returnedSessionId ?? (checkout === "cancelled" ? null : pendingSessionId);
  const statusInfo = getStatusDisplayLabel(status, cancelAtPeriodEnd);
  const canChoosePlan = !isPremium && paymentReadiness.canCheckout;

  const openCheckout = async (url: string) => {
    setErrorMessage(null);
    try {
      await Linking.openURL(url);
      setSuccessMessage("Selesaikan pembayaran di Stripe, lalu ketuk Verifikasi Pembayaran.");
    } catch {
      setSuccessMessage(null);
      setErrorMessage("Halaman Stripe gagal dibuka. Ketuk Buka kembali untuk mencoba lagi.");
    }
  };

  const handleUpgrade = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!paymentReadiness.canCheckout) {
      setErrorMessage(
        "Gateway pembayaran terverifikasi belum dikonfigurasi pada server. Aktivasi tanpa verifikasi pembayaran dinonaktifkan demi keamanan akun."
      );
      return;
    }

    const provider = paymentReadiness.stripeConfigured ? "stripe" : "mock_sandbox";
    const result = await upgradePlan(selectedPlan, provider);

    if (!result.success) {
      setErrorMessage(
        result.error || "Tidak dapat memulai proses pembayaran. Silakan coba lagi."
      );
      return;
    }

    if (result.checkoutUrl) {
      await openCheckout(result.checkoutUrl);
      return;
    }

    if (result.sandboxMode) {
      setSuccessMessage(
        `Mode Sandbox Pengujian aktif: paket ${SUBSCRIPTION_PLANS[selectedPlan].name} diaktifkan khusus untuk pengujian lokal (bukan transaksi uang nyata).`
      );
      return;
    }

    setSuccessMessage(result.message || "Permintaan langganan dicatat dan menunggu verifikasi.");
  };

  const handleVerifyPending = async () => {
    if (!sessionToVerify) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    const res = await verifyCheckoutSession(sessionToVerify, planId ?? selectedPlan);
    if (res.success) {
      setSuccessMessage(res.message || "Pembayaran berhasil diverifikasi dan akses Premium aktif.");
    } else {
      setErrorMessage(res.error || "Pembayaran belum selesai atau belum terverifikasi.");
    }
  };

  const handleCancelAutoRenew = async () => {
    setCancelModalVisible(false);
    setErrorMessage(null);
    const result = await cancelSubscription("User requested cancellation via settings");
    if (result.success) {
      setSuccessMessage(
        "Perpanjangan otomatis telah dibatalkan. Akses Premium Anda tetap aktif hingga akhir periode berjalan."
      );
    } else {
      setErrorMessage(result.error || "Tidak dapat membatalkan langganan.");
    }
  };

  const handleRestore = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    const result = await restorePurchases();
    if (result.restored) {
      setSuccessMessage(result.message);
    } else {
      if (Platform.OS === "web") {
        setErrorMessage(result.message);
      } else {
        Alert.alert("Pulihkan Pembelian", result.message);
      }
    }
  };

  const COMPARISON_ROWS = [
    {
      feature: "Catat makan & kalori",
      free: "Termasuk",
      premium: "Termasuk",
    },
    {
      feature: "Target makronutrisi",
      free: "Dasar",
      premium: "Lengkap + Serat",
    },
    {
      feature: "Resep sehat kurasi",
      free: "Standar",
      premium: "Penuh + Chef",
    },
    {
      feature: "Analitik 7 & 30 hari",
      free: false,
      premium: true,
    },
    {
      feature: "Rencana menu 7 hari",
      free: false,
      premium: true,
    },
    {
      feature: "Menu sesuai anggaran",
      free: false,
      premium: true,
    },
    {
      feature: "Ekspor laporan (CSV/JSON)",
      free: false,
      premium: true,
    },
  ];

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-[#edf1ee]">
      <Header
        onBack={() => router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)/profile")}
        title="Better Life Premium"
        rightComponent={
          <PillButton
            label="Pulihkan"
            size="sm"
            variant="ghost"
            onPress={handleRestore}
            disabled={isLoading || isUpgrading}
            accessibilityLabel="Pulihkan pembelian"
          />
        }
      />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 64 : 112 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="max-w-3xl mx-auto w-full gap-4">
          {/* Current Membership Status Card */}
          <FadeInView index={0}>
            <Surface>
              <View className="flex-row items-center justify-between flex-wrap gap-3">
                <View className="flex-row items-center gap-3 flex-1 min-w-[200px]">
                  <RowIcon tone={isPremium ? "amber" : "green"}>
                    <LineIcon
                      name="crown"
                      size={18}
                      color={isPremium ? "#946000" : "#0e7a52"}
                    />
                  </RowIcon>
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-2 flex-wrap">
                      <AppText weight="semibold" className="text-[15px] text-[#121a16]">
                        Status Keanggotaan
                      </AppText>
                      <StatusPill
                        tone={
                          statusInfo.badgeVariant === "success"
                            ? "ok"
                            : statusInfo.badgeVariant === "warning"
                            ? "warn"
                            : "neutral"
                        }
                        label={statusInfo.label}
                      />
                    </View>
                    <AppText weight="regular" className="text-xs text-[#56605a] mt-0.5">
                      {statusInfo.description}
                    </AppText>
                  </View>
                </View>

                {currentPeriodEnd && (
                  <View className="items-end">
                    <AppText weight="medium" className="text-[11px] text-[#56605a]">
                      {cancelAtPeriodEnd ? "Akses berakhir" : "Perpanjangan berikutnya"}
                    </AppText>
                    <AppText
                      weight="semibold"
                      className="text-xs text-[#121a16] mt-0.5"
                      style={{ fontVariant: ["tabular-nums"] }}
                    >
                      {new Date(currentPeriodEnd).toLocaleDateString("id-ID", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </AppText>
                  </View>
                )}
              </View>

              {isPremium && planId !== "lifetime" && !cancelAtPeriodEnd && (
                <View className="mt-3.5 pt-3.5 border-t border-[#e6eae7] flex-row items-center justify-between flex-wrap gap-2">
                  <AppText weight="regular" className="text-xs text-[#56605a] flex-1">
                    Perpanjangan otomatis aktif. Anda dapat membatalkan kapan saja tanpa kehilangan sisa hari berbayar.
                  </AppText>
                  <PillButton
                    label="Kelola Langganan"
                    size="sm"
                    variant="soft"
                    onPress={() => setCancelModalVisible(true)}
                    accessibilityLabel="Batalkan perpanjangan otomatis"
                  />
                </View>
              )}
            </Surface>
          </FadeInView>

          {!isPremium && !isLoading && !paymentReadiness.canCheckout && (
            <FadeInView duration={220} translateY={4}>
              <Surface className="py-3 px-4 bg-card-2 border-line">
                <AppText weight="medium" className="text-xs text-muted">
                  Pembayaran online belum tersedia saat ini.
                </AppText>
              </Surface>
            </FadeInView>
          )}

          {/* Feedback Banners */}
          {successMessage && (
            <FadeInView duration={220} translateY={4}>
              <Surface className="py-3.5 px-4 bg-[#e2f2ec] border-[#bfe0d2]">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1">
                    <LineIcon name="check" size={16} color="#0e7a52" />
                    <AppText weight="semibold" className="text-xs text-[#0e7a52] flex-1">
                      {successMessage}
                    </AppText>
                  </View>
                  <RingButton onPress={() => setSuccessMessage(null)} accessibilityLabel="Tutup pesan">
                    <LineIcon name="close" size={14} color="#0e7a52" />
                  </RingButton>
                </View>
              </Surface>
            </FadeInView>
          )}

          {errorMessage && (
            <FadeInView duration={220} translateY={4}>
              <Surface className="py-3.5 px-4 bg-[#fde9e7] border-[#f5c2be]">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1">
                    <LineIcon name="alert" size={16} color="#b92d26" />
                    <AppText weight="semibold" className="text-xs text-[#b92d26] flex-1">
                      {errorMessage}
                    </AppText>
                  </View>
                  <RingButton onPress={() => setErrorMessage(null)} accessibilityLabel="Tutup pesan">
                    <LineIcon name="close" size={14} color="#b92d26" />
                  </RingButton>
                </View>
              </Surface>
            </FadeInView>
          )}

          {/* Pending Stripe Verification Card */}
          {sessionToVerify && !isPremium && (
            <Surface className="py-3.5 px-4">
              <View className="flex-row items-center justify-between flex-wrap gap-3">
                <View className="flex-1 min-w-[200px]">
                  <AppText weight="semibold" className="text-[13.5px] text-ink">
                    Menunggu konfirmasi pembayaran Stripe
                  </AppText>
                  <AppText weight="regular" className="text-xs text-muted mt-0.5">
                    Setelah menyelesaikan pembayaran di jendela checkout, ketuk tombol verifikasi untuk memperbarui status keanggotaan.
                  </AppText>
                </View>
                {checkoutUrl && sessionToVerify === pendingSessionId && (
                  <PillButton
                    label="Buka kembali"
                    variant="soft"
                    size="sm"
                    onPress={() => void openCheckout(checkoutUrl)}
                    disabled={isUpgrading}
                  />
                )}
                <PillButton
                  label={isUpgrading ? "Memverifikasi..." : "Verifikasi Pembayaran"}
                  variant="primary"
                  size="sm"
                  onPress={handleVerifyPending}
                  disabled={isUpgrading}
                />
              </View>
            </Surface>
          )}

          {canChoosePlan && (
          <>
          <FadeInView index={1}>
            <View className="flex-col sm:flex-row gap-3.5">
              {/* Annual Plan */}
              <View className="flex-1">
                <ColorBlock
                  tone={selectedPlan === "annual" ? "green" : "mist"}
                  onPress={() => setSelectedPlan("annual")}
                  accessibilityLabel="Pilih paket tahunan"
                >
                  <View className="flex-row items-center justify-between mb-2">
                    <AppText
                      weight="semibold"
                      className={`text-xs uppercase tracking-wider ${
                        selectedPlan === "annual" ? "text-white/80" : "text-[#56605a]"
                      }`}
                    >
                      Tahunan · Hemat 32%
                    </AppText>
                    <View
                      className={`w-5 h-5 rounded-full items-center justify-center ${
                        selectedPlan === "annual"
                          ? "bg-white"
                          : "border border-[#56605a]"
                      }`}
                    >
                      {selectedPlan === "annual" && (
                        <LineIcon name="check" size={12} color="#0e7a52" />
                      )}
                    </View>
                  </View>

                  <AppText
                    weight="semibold"
                    className={`text-3xl ${
                      selectedPlan === "annual" ? "text-white" : "text-[#121a16]"
                    }`}
                    style={{ fontVariant: ["tabular-nums"], letterSpacing: -0.9 }}
                  >
                    Rp 399.000
                    <AppText
                      weight="regular"
                      className={`text-xs ${
                        selectedPlan === "annual" ? "text-white/75" : "text-[#56605a]"
                      }`}
                    >
                      {" "}/ tahun
                    </AppText>
                  </AppText>

                  <AppText
                    weight="regular"
                    className={`text-xs mt-1 ${
                      selectedPlan === "annual" ? "text-white/85" : "text-[#56605a]"
                    }`}
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    Setara Rp 33.250 / bulan · Ditagih sekali setahun
                  </AppText>

                  <View
                    className={`mt-4 pt-3 border-t gap-1.5 ${
                      selectedPlan === "annual" ? "border-white/20" : "border-[#121a16]/10"
                    }`}
                  >
                    <AppText
                      weight="medium"
                      className={`text-xs ${
                        selectedPlan === "annual" ? "text-white" : "text-[#121a16]"
                      }`}
                    >
                      • Akses penuh seluruh fitur Premium & Koleksi Chef
                    </AppText>
                    <AppText
                      weight="medium"
                      className={`text-xs ${
                        selectedPlan === "annual" ? "text-white" : "text-[#121a16]"
                      }`}
                    >
                      • Nilai terbaik untuk konsistensi nutrisi jangka panjang
                    </AppText>
                  </View>
                </ColorBlock>
              </View>

              {/* Monthly Plan */}
              <View className="flex-1">
                <ColorBlock
                  tone={selectedPlan === "monthly" ? "green" : "mist"}
                  onPress={() => setSelectedPlan("monthly")}
                  accessibilityLabel="Pilih paket bulanan"
                >
                  <View className="flex-row items-center justify-between mb-2">
                    <AppText
                      weight="semibold"
                      className={`text-xs uppercase tracking-wider ${
                        selectedPlan === "monthly" ? "text-white/80" : "text-[#56605a]"
                      }`}
                    >
                      Bulanan · Fleksibel
                    </AppText>
                    <View
                      className={`w-5 h-5 rounded-full items-center justify-center ${
                        selectedPlan === "monthly"
                          ? "bg-white"
                          : "border border-[#56605a]"
                      }`}
                    >
                      {selectedPlan === "monthly" && (
                        <LineIcon name="check" size={12} color="#0e7a52" />
                      )}
                    </View>
                  </View>

                  <AppText
                    weight="semibold"
                    className={`text-3xl ${
                      selectedPlan === "monthly" ? "text-white" : "text-[#121a16]"
                    }`}
                    style={{ fontVariant: ["tabular-nums"], letterSpacing: -0.9 }}
                  >
                    Rp 49.000
                    <AppText
                      weight="regular"
                      className={`text-xs ${
                        selectedPlan === "monthly" ? "text-white/75" : "text-[#56605a]"
                      }`}
                    >
                      {" "}/ bulan
                    </AppText>
                  </AppText>

                  <AppText
                    weight="regular"
                    className={`text-xs mt-1 ${
                      selectedPlan === "monthly" ? "text-white/85" : "text-[#56605a]"
                    }`}
                  >
                    Fleksibilitas bulanan · Batalkan kapan saja
                  </AppText>

                  <View
                    className={`mt-4 pt-3 border-t gap-1.5 ${
                      selectedPlan === "monthly" ? "border-white/20" : "border-[#121a16]/10"
                    }`}
                  >
                    <AppText
                      weight="medium"
                      className={`text-xs ${
                        selectedPlan === "monthly" ? "text-white" : "text-[#121a16]"
                      }`}
                    >
                      • Akses penuh seluruh fitur Premium & Koleksi Chef
                    </AppText>
                    <AppText
                      weight="medium"
                      className={`text-xs ${
                        selectedPlan === "monthly" ? "text-white" : "text-[#121a16]"
                      }`}
                    >
                      • Tanpa komitmen tahunan di awal
                    </AppText>
                  </View>
                </ColorBlock>
              </View>
            </View>
          </FadeInView>

          {/* Primary Action Button */}
          <FadeInView index={2}>
            <Surface className="py-4 px-5 flex-col sm:flex-row sm:items-center justify-between gap-3">
              <View className="flex-1">
                <AppText weight="semibold" className="text-sm text-[#121a16]">
                  {SUBSCRIPTION_PLANS[selectedPlan].name}
                </AppText>
                  <AppText weight="regular" className="text-xs text-[#56605a] mt-0.5">
                  {paymentReadiness.stripeConfigured
                    ? "Pembayaran diproses melalui Stripe Checkout."
                    : "Mode uji coba lokal aktif."}
                </AppText>
              </View>
              <PillButton
                label={
                  isUpgrading
                    ? "Memproses..."
                    : paymentReadiness.stripeConfigured
                    ? `Lanjut ke Checkout`
                    : `Uji di Sandbox`
                }
                variant="primary"
                icon={<LineIcon name="crown" size={15} color="#ffffff" />}
                onPress={handleUpgrade}
                disabled={isUpgrading || isLoading}
                accessibilityLabel={`Checkout ${SUBSCRIPTION_PLANS[selectedPlan].name}`}
              />
            </Surface>
          </FadeInView>

          </>
          )}

          {/* Feature Comparison Matrix */}
          <FadeInView index={3}>
            <Surface>
              <CardHead
                title="Perbandingan fitur"
                subtitle="Fitur dasar gratis selamanya"
                right={
                  <View className="flex-row items-center gap-1.5 sm:gap-5">
                    <AppText weight="semibold" className="text-[11px] sm:text-xs text-[#56605a] w-12 sm:w-16 text-center">
                      Gratis
                    </AppText>
                    <AppText weight="bold" className="text-[11px] sm:text-xs text-[#0e7a52] w-16 sm:w-20 text-center">
                      Premium
                    </AppText>
                  </View>
                }
              />

              {COMPARISON_ROWS.map((row, index) => (
                <ListRow
                  key={index}
                  first={index === 0}
                  last={index === COMPARISON_ROWS.length - 1}
                  title={row.feature}
                  right={
                    <View className="flex-row items-center gap-1.5 sm:gap-5 flex-shrink-0">
                      <View className="w-12 sm:w-16 items-center justify-center">
                        {typeof row.free === "string" ? (
                          <AppText weight="regular" className="text-[11px] sm:text-xs text-[#56605a] text-center">
                            {row.free}
                          </AppText>
                        ) : row.free ? (
                          <LineIcon name="check" size={15} color="#0e7a52" />
                        ) : (
                          <LineIcon name="close" size={14} color="#8a938d" />
                        )}
                      </View>

                      <View className="w-16 sm:w-20 items-center justify-center">
                        {typeof row.premium === "string" ? (
                          <AppText weight="semibold" className="text-[11px] sm:text-xs text-[#0e7a52] text-center">
                            {row.premium}
                          </AppText>
                        ) : row.premium ? (
                          <LineIcon name="check" size={16} color="#0e7a52" />
                        ) : (
                          <LineIcon name="close" size={14} color="#8a938d" />
                        )}
                      </View>
                    </View>
                  }
                />
              ))}
            </Surface>
          </FadeInView>

          {/* Transparent Subscription Policy */}
          <FadeInView index={4}>
            <Surface className="bg-[#f0f4f1]">
              <AppText weight="medium" className="text-[12px] text-[#56605a] leading-relaxed">
                Pembatalan dapat dilakukan kapan saja; akses Premium tetap aktif hingga akhir periode berjalan.
              </AppText>
            </Surface>
          </FadeInView>
        </View>
      </ScrollView>

      {/* Cancellation Confirmation Dialog */}
      <ModalSheet
        visible={cancelModalVisible}
        onClose={() => setCancelModalVisible(false)}
        variant="dialog"
        showHandle={false}
        accessibilityLabel="Batalkan perpanjangan otomatis"
        contentClassName="w-full max-w-[380px] bg-[#fbfdfc] rounded-[24px] border border-[#e6eae7] p-5"
        contentStyle={{ boxShadow: SURFACE_SHADOW } as any}
      >
        <AppText weight="semibold" className="text-lg text-[#121a16] mb-1.5">
          Batalkan perpanjangan otomatis?
        </AppText>
        <AppText weight="regular" className="text-xs text-[#56605a] leading-relaxed mb-5">
          Anda tetap memiliki akses penuh ke fitur Premium hingga akhir periode penagihan saat ini. Riwayat makanan dan data profil Anda tidak akan pernah dihapus.
        </AppText>

        <View className="flex-row justify-end gap-2.5">
          <PillButton
            label="Pertahankan"
            variant="soft"
            onPress={() => setCancelModalVisible(false)}
          />
          <PressableScale
            onPress={handleCancelAutoRenew}
            className="px-4 min-h-[44px] rounded-full bg-[#b3301b] items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel="Konfirmasi batalkan perpanjangan otomatis"
          >
            <AppText weight="semibold" className="text-xs text-white">
              Ya, batalkan
            </AppText>
          </PressableScale>
        </View>
      </ModalSheet>
    </ScreenWrapper>
  );
}
