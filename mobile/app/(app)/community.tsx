import { FoodPostLinks } from "@/components/FoodPostLinks";
import React, { useState, useMemo } from "react";
import { View, ScrollView, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { ScreenWrapper } from "@/components/layout/ScreenWrapper";
import { Mascot } from "@/components/ui/Mascot";
import { Illustration } from "@/components/ui/Illustration";
import { TunasCovers } from "@/constants/TunasCovers";
import type { MascotImages } from "@/constants/Assets";
import {
  AppText,
  FadeInView,
  Header,
  LineIcon,
  PillButton,
  PressableScale,
  SearchField,
  StatusPill,
  Surface,
} from "@/components/ui";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

interface ArticleItem {
  id: string;
  cover: keyof typeof TunasCovers;
  mascot: keyof typeof MascotImages;
  isTips: boolean;
  typeLabel: string;
  title: string;
  readTime: string;
  source: string;
  summary: string;
  points: string[];
}

export default function CommunityArticlesScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const showArticleMascot = width >= 360 && fontScale < 1.35;
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>("art-1");

  const articlesAndTips = useMemo<ArticleItem[]>(
    () => [
      {
        id: "art-1",
        cover: "balancedBowl",
        mascot: "carrot",
        isTips: true,
        typeLabel: t("articles.type.tips"),
        title: t("articles.art1.title"),
        readTime: t("articles.art1.readTime"),
        source: t("articles.art1.source"),
        summary: t("articles.art1.summary"),
        points: [
          t("articles.art1.p1"),
          t("articles.art1.p2"),
          t("articles.art1.p3"),
          t("articles.art1.p4"),
        ],
      },
      {
        id: "art-2",
        cover: "waterfallGlass",
        mascot: "waterSprout",
        isTips: false,
        typeLabel: t("articles.type.article"),
        title: t("articles.art2.title"),
        readTime: t("articles.art2.readTime"),
        source: t("articles.art2.source"),
        summary: t("articles.art2.summary"),
        points: [
          t("articles.art2.p1"),
          t("articles.art2.p2"),
          t("articles.art2.p3"),
        ],
      },
      {
        id: "art-3",
        cover: "marketBasket",
        mascot: "shop",
        isTips: true,
        typeLabel: t("articles.type.tips"),
        title: t("articles.art3.title"),
        readTime: t("articles.art3.readTime"),
        source: t("articles.art3.source"),
        summary: t("articles.art3.summary"),
        points: [
          t("articles.art3.p1"),
          t("articles.art3.p2"),
          t("articles.art3.p3"),
        ],
      },
      {
        id: "art-4",
        cover: "morningWalk",
        mascot: "heart",
        isTips: false,
        typeLabel: t("articles.type.article"),
        title: t("articles.art4.title"),
        readTime: t("articles.art4.readTime"),
        source: t("articles.art4.source"),
        summary: t("articles.art4.summary"),
        points: [
          t("articles.art4.p1"),
          t("articles.art4.p2"),
        ],
      },
    ],
    [t]
  );

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return articlesAndTips;
    return articlesAndTips.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.source.toLowerCase().includes(q) ||
        a.typeLabel.toLowerCase().includes(q)
    );
  }, [articlesAndTips, searchQuery]);

  return (
    <ScreenWrapper maxWidth="wide" className="flex-1 bg-canvas">
      <Header
        onBack={() =>
          router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)/profile")
        }
        title={t("articles.title")}
      />

      <ScrollView
        className="flex-1 pt-1"
        contentContainerStyle={{ paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View className="mb-3"><FoodPostLinks /></View>

        <FadeInView index={0} className="mb-3.5 max-w-[720px] mx-auto w-full gap-3">
          <Surface>
            <View className="flex-row items-center gap-3.5">
              <Mascot
                pose="map"
                size={62}
                bubbleText={t("tunas.bubble.articles")}
                bubbleAlign="left"
                touchFeedback
              />
              <View className="flex-1 min-w-0">
                <AppText weight="semibold" className="text-[15.5px] text-ink leading-5">
                  {t("articles.companionTitle")}
                </AppText>
                <AppText weight="medium" className="text-[12.5px] text-muted mt-0.5 leading-[18px]">
                  {t("articles.companionBody")}
                </AppText>
              </View>
            </View>
          </Surface>

          <SearchField
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t("articles.searchPlaceholder")}
            accessibilityLabel={t("articles.searchA11y")}
          />
        </FadeInView>

        <View className="gap-3.5 max-w-[720px] mx-auto w-full">
          {filteredArticles.length === 0 ? (
            <Surface className="items-center py-8 px-5">
              <Mascot
                pose="focus"
                size={84}
                marginBottom={12}
                motion="empty"
                bubbleText={t("tunas.bubble.articlesEmpty")}
                touchFeedback
              />
              <AppText weight="semibold" className="text-base text-ink text-center">
                {t("articles.notFoundTitle")}
              </AppText>
              <AppText weight="regular" className="text-[13px] text-muted text-center mt-1 mb-4">
                {t("articles.notFoundBody")}
              </AppText>
              <PillButton
                label={t("articles.resetSearch")}
                size="sm"
                onPress={() => setSearchQuery("")}
              />
            </Surface>
          ) : (
            filteredArticles.map((art, idx) => {
              const expanded = expandedArticleId === art.id;
              return (
                <FadeInView key={art.id} index={idx + 1}>
                  <Surface>
                    <PressableScale
                      onPress={() => setExpandedArticleId(expanded ? null : art.id)}
                      pressedScale={0.99}
                      className="min-h-[44px]"
                      accessibilityRole="button"
                      accessibilityState={{ expanded }}
                      accessibilityLabel={art.title}
                    >
                      {expanded && (
                        <View className="mb-3">
                          <Illustration source={TunasCovers[art.cover]} aspectRatio={16 / 9} />
                        </View>
                      )}
                      <View className="flex-row items-center justify-between gap-2 mb-2 flex-wrap">
                        <StatusPill
                          label={art.typeLabel}
                          tone={art.isTips ? "warn" : "accent"}
                          dot={false}
                        />
                        <AppText weight="medium" className="text-[11.5px] text-muted">
                          {art.readTime}
                        </AppText>
                      </View>

                      <View className="flex-row items-start gap-3">
                        <View className="flex-1 min-w-0">
                          <AppText weight="bold" className="text-[16px] text-ink leading-snug">
                            {art.title}
                          </AppText>
                          <AppText weight="regular" className="text-[13px] text-muted mt-1 leading-relaxed">
                            {art.summary}
                          </AppText>
                        </View>
                        {showArticleMascot && <Mascot pose={art.mascot} size={48} />}
                      </View>

                      <View className="mt-2.5 flex-row items-center gap-1.5">
                        <LineIcon name="book" size={13} color={colors.blockMintFg} />
                        <AppText weight="semibold" className="text-[11.5px] text-primary-text flex-1 min-w-0">
                          {art.source}
                        </AppText>
                      </View>

                      {expanded && (
                        <View className="mt-3 pt-3 border-t border-line gap-2">
                          <AppText weight="semibold" className="text-[12px] text-muted">
                            {t("articles.keyTakeaways")}
                          </AppText>
                          {art.points.map((pt, i) => (
                            <View key={i} className="flex-row items-start gap-2.5">
                              <View className="w-5 h-5 rounded-full bg-primary-light items-center justify-center mt-0.5 flex-shrink-0">
                                <LineIcon name="check" size={11} color={colors.primary} strokeWidth={2.5} />
                              </View>
                              <AppText weight="medium" className="text-[13px] text-ink flex-1 leading-relaxed">
                                {pt}
                              </AppText>
                            </View>
                          ))}
                        </View>
                      )}
                    </PressableScale>
                  </Surface>
                </FadeInView>
              );
            })
          )}
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}
