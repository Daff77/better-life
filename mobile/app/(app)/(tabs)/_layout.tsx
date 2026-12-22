import React, { useMemo, useRef, useCallback, useEffect, useLayoutEffect } from "react";
import { View, useWindowDimensions } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  ResponsiveTabBar,
  NAV_DESKTOP_BREAKPOINT,
  NAV_TOPBAR_HEIGHT,
  NAV_DOCK_GUTTER,
} from "@/components/layout/ResponsiveTabBar";
import {
  TabSwipeSceneContext,
  isHorizontalScrollActive,
  subscribeHorizontalScroll,
} from "@/lib/tabSwipeGuard";
import { useTranslation } from "@/lib/i18n";
import { useTheme } from "@/components/ThemeProvider";

const TAB_ROUTES = ["index", "meals", "recipes", "profile"] as const;

// Snappy exponential ease-out: fast initial acceleration, silky zero-bounce settle
const FAST_GLIDE_EASE = Easing.bezier(0.2, 0.9, 0.2, 1);

const TabBarBridge: React.FC<{
  tabBarProps: any;
  onSyncNav: (props: any) => void;
  onIndexChange: (prevIdx: number, nextIdx: number) => void;
}> = React.memo(({ tabBarProps, onSyncNav, onIndexChange }) => {
  const prevIdxRef = useRef<number>(tabBarProps.state.index);
  const currentIdx = tabBarProps.state.index;
  const routes = tabBarProps.state.routes;
  const navigation = tabBarProps.navigation;
  const navigateToTab = tabBarProps.navigateToTab;
  const latestPropsRef = useRef(tabBarProps);
  latestPropsRef.current = tabBarProps;

  useEffect(() => {
    onSyncNav(latestPropsRef.current);
  }, [onSyncNav, currentIdx, routes, navigation, navigateToTab]);

  useLayoutEffect(() => {
    const prevIdx = prevIdxRef.current;
    prevIdxRef.current = currentIdx;
    if (prevIdx !== currentIdx) {
      onIndexChange(prevIdx, currentIdx);
    }
  }, [currentIdx, onIndexChange]);

  return <ResponsiveTabBar {...tabBarProps} />;
});

TabBarBridge.displayName = "TabBarBridge";

export default function TabsLayout() {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reduceMotion = Boolean(useReducedMotion());
  const { width } = useWindowDimensions();
  const isDesktop = width >= NAV_DESKTOP_BREAKPOINT;

  const navStateRef = useRef<{
    index: number;
    routes: Array<{ key: string; name: string }>;
    navigation?: any;
    navigateToTab?: (routeKey: string) => void;
  }>({
    index: 0,
    routes: TAB_ROUTES.map((name) => ({ key: name, name })),
  });

  const pendingSwipeDirectionRef = useRef<"next" | "prev" | null>(null);

  const translateX = useSharedValue(0);
  const sceneOpacity = useSharedValue(1);
  const activeIndex = useSharedValue(0);
  const tabCount = useSharedValue(TAB_ROUTES.length);
  const horizontalScrollLocked = useSharedValue(false);

  useEffect(() => {
    const unsub = subscribeHorizontalScroll((active) => {
      horizontalScrollLocked.value = active;
    });
    return () => {
      unsub();
      cancelAnimation(translateX);
      cancelAnimation(sceneOpacity);
    };
  }, [horizontalScrollLocked, translateX, sceneOpacity]);

  const navigateToIndex = useCallback(
    (targetIdx: number, direction: "next" | "prev") => {
      if (isHorizontalScrollActive()) {
        translateX.value = withTiming(0, { duration: 100, easing: FAST_GLIDE_EASE });
        sceneOpacity.value = withTiming(1, { duration: 90 });
        return;
      }
      const { routes, navigation, navigateToTab } = navStateRef.current;
      const targetRoute = routes[targetIdx];
      if (!targetRoute) return;

      pendingSwipeDirectionRef.current = direction;
      activeIndex.value = targetIdx;

      if (navigateToTab) {
        navigateToTab(targetRoute.key);
      } else if (navigation?.navigate) {
        navigation.navigate(targetRoute.name);
      } else {
        router.push(
          targetRoute.name === "index"
            ? "/(app)/(tabs)"
            : (`/(app)/(tabs)/${targetRoute.name}` as any)
        );
      }
    },
    [router, activeIndex, translateX, sceneOpacity]
  );

  const handleSyncNav = useCallback(
    (props: any) => {
      navStateRef.current = {
        index: props.state.index,
        routes: props.state.routes,
        navigation: props.navigation,
        navigateToTab: props.navigateToTab,
      };
      activeIndex.value = props.state.index;
      tabCount.value = props.state.routes.length;
    },
    [activeIndex, tabCount]
  );

  const handleTabBarIndexChange = useCallback(
    (prevIdx: number, nextIdx: number) => {
      const swipeDir = pendingSwipeDirectionRef.current;
      pendingSwipeDirectionRef.current = null;

      cancelAnimation(translateX);
      cancelAnimation(sceneOpacity);

      if (reduceMotion) {
        translateX.value = 0;
        sceneOpacity.value = 1;
        return;
      }

      const direction = swipeDir ?? (nextIdx > prevIdx ? "next" : "prev");
      const startOffset = swipeDir ? 26 : 16;

      translateX.value = direction === "next" ? startOffset : -startOffset;
      sceneOpacity.value = 0.94;

      translateX.value = withTiming(0, { duration: 120, easing: FAST_GLIDE_EASE });
      sceneOpacity.value = withTiming(1, { duration: 100, easing: FAST_GLIDE_EASE });
    },
    [reduceMotion, translateX, sceneOpacity]
  );

  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!isDesktop)
        .activeOffsetX([-12, 12])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          "worklet";
          if (reduceMotion || horizontalScrollLocked.value) {
            translateX.value = 0;
            sceneOpacity.value = 1;
            return;
          }
          const idx = activeIndex.value;
          const maxIdx = tabCount.value - 1;
          const isEdge =
            (idx === 0 && e.translationX > 0) ||
            (idx === maxIdx && e.translationX < 0);

          if (isEdge) {
            translateX.value = Math.max(-20, Math.min(20, e.translationX * 0.18));
            sceneOpacity.value = 1;
          } else {
            const clamped = Math.max(-84, Math.min(84, e.translationX * 0.45));
            translateX.value = clamped;
            sceneOpacity.value = Math.max(0.93, 1 - Math.abs(clamped) / 1000);
          }
        })
        .onEnd((e) => {
          "worklet";
          if (horizontalScrollLocked.value) {
            translateX.value = withTiming(0, { duration: 100, easing: FAST_GLIDE_EASE });
            sceneOpacity.value = withTiming(1, { duration: 90 });
            return;
          }

          const idx = activeIndex.value;
          const maxIdx = tabCount.value - 1;
          const swipeLeftNext =
            e.translationX < -32 || (e.translationX < -12 && e.velocityX < -240);
          const swipeRightPrev =
            e.translationX > 32 || (e.translationX > 12 && e.velocityX > 240);

          if (swipeLeftNext && idx < maxIdx) {
            if (!reduceMotion) {
              translateX.value = withTiming(translateX.value - 18, {
                duration: 45,
                easing: FAST_GLIDE_EASE,
              });
              sceneOpacity.value = withTiming(0.92, { duration: 45 });
            }
            runOnJS(navigateToIndex)(idx + 1, "next");
          } else if (swipeRightPrev && idx > 0) {
            if (!reduceMotion) {
              translateX.value = withTiming(translateX.value + 18, {
                duration: 45,
                easing: FAST_GLIDE_EASE,
              });
              sceneOpacity.value = withTiming(0.92, { duration: 45 });
            }
            runOnJS(navigateToIndex)(idx - 1, "prev");
          } else {
            translateX.value = withTiming(0, { duration: 110, easing: FAST_GLIDE_EASE });
            sceneOpacity.value = withTiming(1, { duration: 95 });
          }
        })
        .onFinalize((_e, success) => {
          "worklet";
          if (!success) {
            translateX.value = withTiming(0, { duration: 100, easing: FAST_GLIDE_EASE });
            sceneOpacity.value = withTiming(1, { duration: 90 });
          }
        }),
    [
      isDesktop,
      reduceMotion,
      horizontalScrollLocked,
      activeIndex,
      tabCount,
      translateX,
      sceneOpacity,
      navigateToIndex,
    ]
  );

  const animatedSceneStyle = useAnimatedStyle(() => ({
    opacity: sceneOpacity.value,
    transform: [{ translateX: translateX.value }],
  }));

  const renderTabBar = useCallback(
    (props: any) => (
      <TabBarBridge
        tabBarProps={props}
        onSyncNav={handleSyncNav}
        onIndexChange={handleTabBarIndexChange}
      />
    ),
    [handleSyncNav, handleTabBarIndexChange]
  );

  const screenOptions = useMemo(
    () => ({
      headerShown: false,
      lazy: true,
      freezeOnBlur: true,
      animation: "none" as const,
      sceneStyle: {
        paddingTop: isDesktop ? NAV_TOPBAR_HEIGHT : 0,
        paddingLeft: isDesktop ? NAV_DOCK_GUTTER : 0,
        backgroundColor: colors.canvas,
      },
    }),
    [isDesktop, colors.canvas]
  );

  return (
    <TabSwipeSceneContext.Provider value={isDesktop ? null : animatedSceneStyle}>
      <GestureDetector gesture={swipeGesture}>
        <View style={{ flex: 1, backgroundColor: colors.canvas }}>
          <Tabs
            detachInactiveScreens={false}
            tabBar={renderTabBar}
            screenOptions={screenOptions}
          >
            <Tabs.Screen name="index" options={{ title: t("tabs.home") }} />
            <Tabs.Screen name="meals" options={{ title: t("tabs.meals") }} />
            <Tabs.Screen name="recipes" options={{ title: t("tabs.recipes") }} />
            <Tabs.Screen name="profile" options={{ title: t("tabs.profile") }} />
          </Tabs>
        </View>
      </GestureDetector>
    </TabSwipeSceneContext.Provider>
  );
}
