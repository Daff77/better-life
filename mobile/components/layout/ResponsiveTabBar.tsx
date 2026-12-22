import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, View, useWindowDimensions, Platform, ViewStyle } from "react-native";
import { useRouter } from "expo-router";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AppText } from "@/components/ui/AppText";
import { FadeInView } from "@/components/ui/FadeInView";
import { LineIcon, LineIconName } from "@/components/ui/LineIcon";
import { PressableScale } from "@/components/ui/PressableScale";
import { useTheme } from "@/components/ThemeProvider";
import { AnimationEasings, MotionDurations } from "@/constants/AnimationTokens";
import { BrandImages } from "@/constants/Assets";
import { useSubscriptionStore } from "@/stores/useSubscriptionStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { useTranslation } from "@/lib/i18n";

export interface ResponsiveTabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string; params?: any }>;
  };
  descriptors: Record<string, { options: any }>;
  navigation?: any;
  navigateToTab?: (routeKey: string) => void;
  emitter?: any;
  insets: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}

/** Route name to icon and i18n label key. */
const TAB_META: Record<string, { icon: LineIconName; labelKey: "tabs.home" | "tabs.meals" | "tabs.recipes" | "tabs.profile" }> = {
  index: { icon: "home", labelKey: "tabs.home" },
  meals: { icon: "utensils", labelKey: "tabs.meals" },
  recipes: { icon: "book", labelKey: "tabs.recipes" },
  profile: { icon: "user", labelKey: "tabs.profile" },
};

/** Layout constants shared with the tabs layout so scenes clear the chrome. */
export const NAV_DESKTOP_BREAKPOINT = 768;
export const NAV_TOPBAR_HEIGHT = 76;
export const NAV_DOCK_GUTTER = 92;

const QUICK_ACTIONS: Array<{
  icon: LineIconName;
  labelKey: "nav.quick.planner" | "nav.quick.analytics" | "nav.quick.articles";
  href: string;
}> = [
  { icon: "calendar", labelKey: "nav.quick.planner", href: "/(app)/meal-planner" },
  { icon: "chart", labelKey: "nav.quick.analytics", href: "/(app)/analytics" },
  { icon: "book", labelKey: "nav.quick.articles", href: "/(app)/community" },
];

const web = Platform.OS === "web";
const fixed = web ? ("fixed" as any) : "absolute";
const DESKTOP_THUMB_BASE_STYLE: ViewStyle = {
  position: "absolute",
  top: 4,
  bottom: 4,
  left: 0,
  borderRadius: 999,
};

export const ResponsiveTabBar: React.FC<ResponsiveTabBarProps> = React.memo(
  ({ state, navigation, navigateToTab, insets }) => {
    const router = useRouter();
    const { t } = useTranslation();
    const { colors } = useTheme();
    const reduceMotion = Boolean(useReducedMotion());
    const { width } = useWindowDimensions();
    const isDesktop = width >= NAV_DESKTOP_BREAKPOINT;
    const isCompactDesktop = width >= NAV_DESKTOP_BREAKPOINT && width < 960;
    const isPremium = useSubscriptionStore((s) => s.isPremium);
    const userName = useAuthStore((s) => s.user?.name);

    const tabLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});
    const hasMeasuredTabRef = useRef(false);
    const [hasMeasuredTab, setHasMeasuredTab] = useState(false);
    const thumbX = useSharedValue(0);
    const thumbW = useSharedValue(0);

    const activeRouteKey = state.routes[state.index]?.key;
    const prevSyncKeyRef = useRef<string | undefined>(activeRouteKey);
    const prevIsDesktopRef = useRef(isDesktop);
    const prevReduceMotionRef = useRef(reduceMotion);

    useEffect(() => {
      if (!isDesktop || !activeRouteKey) {
        prevIsDesktopRef.current = isDesktop;
        prevReduceMotionRef.current = reduceMotion;
        return;
      }
      const rect = tabLayoutsRef.current[activeRouteKey];
      if (!rect || rect.width <= 0) {
        prevSyncKeyRef.current = activeRouteKey;
        prevIsDesktopRef.current = isDesktop;
        prevReduceMotionRef.current = reduceMotion;
        return;
      }

      const routeChanged = prevSyncKeyRef.current !== activeRouteKey;
      const layoutModeChanged = prevIsDesktopRef.current !== isDesktop;
      const motionChanged = prevReduceMotionRef.current !== reduceMotion;
      prevSyncKeyRef.current = activeRouteKey;
      prevIsDesktopRef.current = isDesktop;
      prevReduceMotionRef.current = reduceMotion;

      if (hasMeasuredTabRef.current && !routeChanged && !layoutModeChanged && !motionChanged) {
        return;
      }

      if (reduceMotion || !hasMeasuredTabRef.current) {
        cancelAnimation(thumbX);
        cancelAnimation(thumbW);
        thumbX.value = rect.x;
        thumbW.value = rect.width;
        hasMeasuredTabRef.current = true;
      } else {
        thumbX.value = withSpring(rect.x, AnimationEasings.tabSpringConfig);
        thumbW.value = withSpring(rect.width, AnimationEasings.tabSpringConfig);
      }
    }, [activeRouteKey, isDesktop, reduceMotion, thumbX, thumbW]);

    useEffect(() => {
      return () => {
        cancelAnimation(thumbX);
        cancelAnimation(thumbW);
      };
    }, [thumbX, thumbW]);

    const handleTabLayout = useCallback(
      (routeKey: string, rect: { x: number; width: number }) => {
        if (rect.width <= 0) return;
        const prevRect = tabLayoutsRef.current[routeKey];
        if (prevRect && prevRect.x === rect.x && prevRect.width === rect.width) {
          return;
        }
        tabLayoutsRef.current[routeKey] = rect;
        if (routeKey === activeRouteKey) {
          if (!hasMeasuredTabRef.current) {
            thumbX.value = rect.x;
            thumbW.value = rect.width;
            hasMeasuredTabRef.current = true;
            setHasMeasuredTab(true);
          } else if (reduceMotion) {
            thumbX.value = rect.x;
            thumbW.value = rect.width;
          } else {
            thumbX.value = withSpring(rect.x, AnimationEasings.tabSpringConfig);
            thumbW.value = withSpring(rect.width, AnimationEasings.tabSpringConfig);
          }
        }
      },
      [activeRouteKey, reduceMotion, thumbX, thumbW]
    );

    const desktopThumbStyle = useAnimatedStyle(() => ({
      width: thumbW.value,
      transform: [{ translateX: thumbX.value }],
      opacity: thumbW.value > 0 ? 1 : 0,
    }));

    const initials = useMemo(() => {
      const name = userName?.trim();
      if (!name) return "BL";
      const parts = name.split(/\s+/);
      return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
    }, [userName]);

    const handleTabPress = useCallback(
      (routeKey: string, routeName: string, isFocused: boolean) => {
        let defaultPrevented = false;
        if (navigation?.emit) {
          const event = navigation.emit({ type: "tabPress", target: routeKey, canPreventDefault: true });
          defaultPrevented = !!event?.defaultPrevented;
        }
        if (!isFocused && !defaultPrevented) {
          if (navigateToTab) navigateToTab(routeKey);
          else if (navigation?.navigate) navigation.navigate(routeName);
          else router.push(routeName === "index" ? "/(app)/(tabs)" : (`/(app)/(tabs)/${routeName}` as any));
        }
      },
      [navigation, navigateToTab, router]
    );

    const handleNavigateRoute = useCallback(
      (href: string) => {
        router.push(href as any);
      },
      [router]
    );

    const meta = (name: string) => {
      const entry = TAB_META[name];
      return entry
        ? { icon: entry.icon, label: t(entry.labelKey) }
        : { icon: "home" as LineIconName, label: name };
    };

    /* Tablet and desktop: top bar with a pill tab track, plus a vertical quick-action dock. */
    if (isDesktop) {
      const profileIndex = state.routes.findIndex((r) => r.name === "profile");
      return (
        <>
          <View
            style={{ position: fixed, top: 0, left: 0, right: 0, height: NAV_TOPBAR_HEIGHT, zIndex: 50 }}
            className="bg-canvas flex-row items-center px-4 lg:px-6 gap-3 lg:gap-5"
            accessibilityRole="navigation"
            accessibilityLabel={t("nav.main")}
          >
            <PressableScale
              onPress={() => handleTabPress(state.routes[0].key, state.routes[0].name, state.index === 0)}
              pressedScale={0.97}
              className="flex-row items-center gap-2 min-h-[44px] flex-shrink-0"
              accessibilityRole="link"
              accessibilityLabel={t("nav.homeLabel")}
            >
              <Image
                source={BrandImages.logoPng}
                style={{ width: 40, height: 40 }}
                resizeMode="contain"
                fadeDuration={Platform.OS === "android" ? 0 : undefined}
                accessible={false}
                accessibilityElementsHidden
                aria-hidden
              />
              {!isCompactDesktop ? (
                <AppText weight="bold" className="text-[20px] text-ink" style={{ letterSpacing: -0.4 }}>
                  Better Life
                </AppText>
              ) : null}
            </PressableScale>

            <View className="flex-1 min-w-0 items-center">
              <View
                className="relative flex-row bg-card border border-line rounded-full p-1 gap-0.5"
                style={{ boxShadow: colors.surfaceShadow } as ViewStyle}
                accessibilityRole="tablist"
              >
                {hasMeasuredTab ? (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      DESKTOP_THUMB_BASE_STYLE,
                      { backgroundColor: colors.selected },
                      desktopThumbStyle,
                    ]}
                  />
                ) : null}
                {state.routes.map((route, index) => {
                  const isFocused = state.index === index;
                  const m = meta(route.name);
                  return (
                    <PressableScale
                      key={route.key}
                      onPress={() => handleTabPress(route.key, route.name, isFocused)}
                      onLayout={(e) => handleTabLayout(route.key, e.nativeEvent.layout)}
                      pressedScale={0.96}
                      className={`min-h-[44px] h-11 px-3 lg:px-4 rounded-full flex-row items-center gap-1.5 lg:gap-2 ${
                        !hasMeasuredTab && isFocused
                          ? "bg-selected"
                          : !isFocused && web
                          ? "hover:bg-card-2"
                          : ""
                      }`}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: isFocused }}
                      accessibilityLabel={m.label}
                    >
                      <LineIcon name={m.icon} size={17} color={isFocused ? colors.primaryText : colors.iconDefault} />
                      <AppText weight="semibold" className={`text-[13.5px] lg:text-[14px] ${isFocused ? "text-primary-text" : "text-ink-2"}`}>
                        {m.label}
                      </AppText>
                    </PressableScale>
                  );
                })}
              </View>
            </View>

            <View className="flex-row items-center gap-2 flex-shrink-0">
              <PressableScale
                onPress={() => handleNavigateRoute("/(app)/upgrade")}
                pressedScale={0.97}
                className={`h-11 px-3 lg:pl-3 lg:pr-4 rounded-full bg-card border border-line flex-row items-center gap-2 ${
                  web ? "hover:bg-card-2" : ""
                }`}
                style={{ boxShadow: colors.surfaceShadow } as ViewStyle}
                accessibilityRole="button"
                accessibilityLabel={isPremium ? t("nav.managePremium") : t("nav.viewPremium")}
              >
                <View
                  className="w-2.5 h-2.5 rounded-full"
                  style={{
                    backgroundColor: isPremium ? colors.primary : colors.blockAmberSolid,
                    boxShadow: `0px 0px 0px 3px ${isPremium ? colors.primaryGlow : "rgba(243,178,60,0.3)"}`,
                  } as ViewStyle}
                />
                <AppText weight="semibold" className="text-[13px] lg:text-[13.5px] text-ink">
                  {isCompactDesktop ? t("common.premium") : isPremium ? t("nav.premiumActive") : t("nav.viewPremiumShort")}
                </AppText>
              </PressableScale>
              <PressableScale
                onPress={() =>
                  profileIndex >= 0 &&
                  handleTabPress(state.routes[profileIndex].key, "profile", state.index === profileIndex)
                }
                pressedScale={0.95}
                className="w-11 h-11 rounded-full bg-card border border-line items-center justify-center"
                style={{ boxShadow: colors.surfaceShadow } as ViewStyle}
                accessibilityRole="button"
                accessibilityLabel={t("nav.openProfile")}
              >
                <View className="w-[38px] h-[38px] rounded-full bg-primary-light items-center justify-center">
                  <AppText weight="bold" className="text-[12px] text-primary-text">
                    {initials}
                  </AppText>
                </View>
              </PressableScale>
            </View>
          </View>

          <DesktopQuickActionDock
            isCompactDesktop={isCompactDesktop}
            isPremium={isPremium}
            reduceMotion={reduceMotion}
            onNavigate={handleNavigateRoute}
          />
        </>
      );
    }

    /* Phone: floating emerald dock. Active tab expands into a labelled pill. */
    return (
      <View
        style={{
          position: fixed,
          left: 0,
          right: 0,
          bottom: Math.max(insets.bottom, 8) + 8,
          alignItems: "center",
          zIndex: 50,
          pointerEvents: "box-none",
        } as ViewStyle}
      >
        <View
          className="flex-row items-center bg-primary rounded-full p-1.5 gap-1"
          style={{ boxShadow: colors.floatShadow } as ViewStyle}
          accessibilityRole="tablist"
          accessibilityLabel={t("nav.main")}
        >
          {state.routes.map((route, index) => {
            const isFocused = state.index === index;
            const m = meta(route.name);
            return (
              <PhoneTabItem
                key={route.key}
                isFocused={isFocused}
                icon={m.icon}
                label={m.label}
                onPress={() => handleTabPress(route.key, route.name, isFocused)}
              />
            );
          })}
        </View>
      </View>
    );
  }
);

ResponsiveTabBar.displayName = "ResponsiveTabBar";

/* Isolated so hover / tooltip updates never re-render the top bar or tab pills. */
const DesktopQuickActionDock: React.FC<{
  isCompactDesktop: boolean;
  isPremium: boolean;
  reduceMotion: boolean;
  onNavigate: (href: string) => void;
}> = React.memo(({ isCompactDesktop, isPremium, reduceMotion, onNavigate }) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const [hovered, setHovered] = useState<string | null>(null);
  const [instantTip, setInstantTip] = useState(false);
  const dockActiveRef = useRef(false);
  const warmHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (warmHoverTimerRef.current) {
        clearTimeout(warmHoverTimerRef.current);
        warmHoverTimerRef.current = null;
      }
    };
  }, []);

  const handleDockHoverIn = useCallback((key: string) => {
    if (warmHoverTimerRef.current) {
      clearTimeout(warmHoverTimerRef.current);
      warmHoverTimerRef.current = null;
    }
    setInstantTip(dockActiveRef.current);
    dockActiveRef.current = true;
    setHovered(key);
  }, []);

  const handleDockHoverOut = useCallback((key: string) => {
    setHovered((prev) => (prev === key ? null : prev));
    if (warmHoverTimerRef.current) clearTimeout(warmHoverTimerRef.current);
    warmHoverTimerRef.current = setTimeout(() => {
      dockActiveRef.current = false;
      setInstantTip(false);
      warmHoverTimerRef.current = null;
    }, 180);
  }, []);

  return (
    <View
      style={{
        position: fixed,
        left: isCompactDesktop ? 12 : 20,
        top: 0,
        bottom: 0,
        zIndex: 40,
        justifyContent: "center",
        pointerEvents: "box-none",
      } as ViewStyle}
    >
      <View className="bg-primary rounded-full p-2 gap-1" style={{ boxShadow: colors.floatShadow } as ViewStyle}>
        {QUICK_ACTIONS.map((a) => {
          const actionLabel = t(a.labelKey);
          return (
          <View key={a.href}>
            <PressableScale
              onPress={() => onNavigate(a.href)}
              onHoverIn={() => handleDockHoverIn(a.href)}
              onHoverOut={() => handleDockHoverOut(a.href)}
              pressedScale={0.93}
              className={`w-11 h-11 rounded-full items-center justify-center ${
                web ? (isDark ? "hover:bg-black/15" : "hover:bg-white/15") : ""
              }`}
              accessibilityRole="link"
              accessibilityLabel={actionLabel}
            >
              <LineIcon name={a.icon} size={20} color={colors.onPrimary} />
            </PressableScale>
            {hovered === a.href ? (
              <DockTip label={actionLabel} instant={instantTip || reduceMotion} />
            ) : null}
          </View>
          );
        })}
        <View
          className="h-px mx-2.5 my-1"
          style={{ backgroundColor: isDark ? "rgba(11,25,20,0.22)" : "rgba(255,255,255,0.2)" }}
        />
        <View>
          <PressableScale
            onPress={() => onNavigate("/(app)/upgrade")}
            onHoverIn={() => handleDockHoverIn("premium")}
            onHoverOut={() => handleDockHoverOut("premium")}
            pressedScale={0.93}
            className={`w-11 h-11 rounded-full items-center justify-center ${
              web ? (isDark ? "hover:bg-black/15" : "hover:bg-white/15") : ""
            }`}
            accessibilityRole="link"
            accessibilityLabel={t("nav.betterLifePremium")}
          >
            <LineIcon name="crown" size={20} color={colors.onPrimary} />
            {!isPremium ? (
              <View
                className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-block-amber"
                style={{ boxShadow: `0px 0px 0px 2px ${colors.primary}` } as ViewStyle}
              />
            ) : null}
          </PressableScale>
          {hovered === "premium" ? (
            <DockTip
              label={isPremium ? t("nav.premiumActive") : t("nav.betterLifePremium")}
              instant={instantTip || reduceMotion}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
});

DesktopQuickActionDock.displayName = "DesktopQuickActionDock";

const PhoneTabItem: React.FC<{
  isFocused: boolean;
  icon: LineIconName;
  label: string;
  onPress: () => void;
}> = React.memo(({ isFocused, icon, label, onPress }) => {
  const { colors } = useTheme();
  const reduceMotion = Boolean(useReducedMotion());
  const focusProgress = useSharedValue(isFocused ? 1 : 0);
  const prevFocusedRef = useRef(isFocused);
  const prevReduceMotionRef = useRef(reduceMotion);

  useEffect(() => {
    if (
      prevFocusedRef.current === isFocused &&
      prevReduceMotionRef.current === reduceMotion
    ) {
      return;
    }
    prevFocusedRef.current = isFocused;
    prevReduceMotionRef.current = reduceMotion;

    if (reduceMotion) {
      cancelAnimation(focusProgress);
      focusProgress.value = isFocused ? 1 : 0;
      return;
    }

    focusProgress.value = withTiming(isFocused ? 1 : 0, { duration: 110 });
  }, [isFocused, reduceMotion, focusProgress]);

  useEffect(() => {
    return () => {
      cancelAnimation(focusProgress);
    };
  }, [focusProgress]);

  const iconAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : 0.95 + focusProgress.value * 0.06 }],
  }));

  const labelAnimatedStyle = useAnimatedStyle(() => ({
    opacity: focusProgress.value,
    transform: reduceMotion
      ? []
      : [{ translateX: (1 - focusProgress.value) * -4 }],
  }));

  return (
    <PressableScale
      onPress={onPress}
      pressedScale={0.94}
      className={`h-12 rounded-full flex-row items-center justify-center ${
        isFocused ? "bg-card pl-3.5 pr-4 gap-2" : "w-12"
      }`}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
    >
      <Animated.View style={[iconAnimatedStyle, !isFocused ? { opacity: 0.82 } : undefined]}>
        <LineIcon
          name={icon}
          size={20}
          color={isFocused ? colors.primaryText : colors.onPrimary}
          strokeWidth={isFocused ? 2 : 1.7}
        />
      </Animated.View>
      {isFocused ? (
        <Animated.View style={labelAnimatedStyle}>
          <AppText weight="semibold" className="text-[14px] text-ink">
            {label}
          </AppText>
        </Animated.View>
      ) : null}
    </PressableScale>
  );
});

PhoneTabItem.displayName = "PhoneTabItem";

const DockTip: React.FC<{ label: string; instant?: boolean }> = React.memo(({ label, instant }) => {
  const { colors } = useTheme();
  const tipStyle: ViewStyle = {
    pointerEvents: "none",
    boxShadow: colors.elevatedShadow,
  } as ViewStyle;

  if (instant) {
    return (
      <View
        className="absolute left-[58px] top-[7px] bg-card border border-line rounded-[10px] px-2.5 py-1.5"
        style={tipStyle}
      >
        <AppText weight="semibold" className="text-[12.5px] text-ink" numberOfLines={1} style={{ width: 170 } as any}>
          {label}
        </AppText>
      </View>
    );
  }

  return (
    <FadeInView
      duration={MotionDurations.micro}
      translateY={2}
      className="absolute left-[58px] top-[7px] bg-card border border-line rounded-[10px] px-2.5 py-1.5"
      style={tipStyle}
    >
      <AppText weight="semibold" className="text-[12.5px] text-ink" numberOfLines={1} style={{ width: 170 } as any}>
        {label}
      </AppText>
    </FadeInView>
  );
});

DockTip.displayName = "DockTip";
