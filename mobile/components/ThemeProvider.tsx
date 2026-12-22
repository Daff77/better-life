import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Appearance,
  AppState,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Image as SvgImage, Mask, Rect } from "react-native-svg";
import { StatusBar } from "expo-status-bar";
import {
  LIGHT_PALETTE,
  THEME_REVEAL_DURATION_MS,
  computeCircularRevealRadius,
  getThemePalette,
  resolveThemeScheme,
  type ResolvedTheme,
  type RevealOrigin,
  type ThemePalette,
  type ThemePreference,
} from "@/constants/Theme";
import { usePreferencesStore } from "@/stores/usePreferencesStore";

export interface ThemeContextValue {
  preference: ThemePreference;
  scheme: ResolvedTheme;
  isDark: boolean;
  colors: ThemePalette;
  setTheme: (next: ThemePreference, origin?: RevealOrigin) => void;
}

const DEFAULT_THEME_CONTEXT: ThemeContextValue = {
  preference: "system",
  scheme: "light",
  isDark: false,
  colors: LIGHT_PALETTE,
  setTheme: (next) => {
    usePreferencesStore.getState().setTheme(next);
  },
};

const ThemeContext = createContext<ThemeContextValue>(DEFAULT_THEME_CONTEXT);

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Snapshot {
  uri: string;
  origin: RevealOrigin;
  radius: number;
  next: ThemePreference;
}

function readSystemScheme(): "light" | "dark" {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.matchMedia) {
    try {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch {
      // Fall through to Appearance API
    }
  }
  return Appearance.getColorScheme() === "dark" ? "dark" : "light";
}

function setNativeWindColorScheme(value: ThemePreference): void {
  try {
    const nw = require("nativewind") as {
      colorScheme?: { set?: (next: ThemePreference) => void };
    };
    nw?.colorScheme?.set?.(value);
  } catch {
    // Non-fatal in headless tests or environments where NativeWind dark mode flag isn't active
  }
}

function applyNativeWindScheme(preference: ThemePreference, resolved: ResolvedTheme): void {
  if (Platform.OS === "web" && typeof document !== "undefined") {
    const root = document.documentElement;
    if (preference === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else if (preference === "light") {
      root.classList.add("light");
      root.classList.remove("dark");
    } else {
      root.classList.remove("dark", "light");
    }
    root.style.colorScheme = resolved;
  }

  setNativeWindColorScheme(preference);
}

function syncSystemUiBackground(canvasColor: string): void {
  if (Platform.OS !== "web") {
    void import("expo-system-ui")
      .then((ui) => ui.setBackgroundColorAsync(canvasColor))
      .catch(() => {});
  }
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

export const ThemeProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const preference = usePreferencesStore((state) => state.preferences.theme);
  const storeSetTheme = usePreferencesStore((state) => state.setTheme);
  const reduceMotion = Boolean(useReducedMotion());
  const { width, height } = useWindowDimensions();

  const [systemScheme, setSystemScheme] = useState<"light" | "dark">(readSystemScheme);
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const radiusValue = useSharedValue(0);
  const transitionId = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeUri = useRef<string | null>(null);
  const revealing = useRef(false);

  // Track real OS color scheme (only trusting Appearance when preference is "system",
  // since native Appearance.setColorScheme overrides Appearance.getColorScheme()).
  useEffect(() => {
    const syncFromSystem = () => {
      if (usePreferencesStore.getState().preferences.theme !== "system") return;
      const next = readSystemScheme();
      setSystemScheme((prev) => (prev === next ? prev : next));
    };

    if (Platform.OS === "web" && typeof window !== "undefined" && window.matchMedia) {
      const mql = window.matchMedia("(prefers-color-scheme: dark)");
      const onMediaChange = (e: MediaQueryListEvent) => {
        setSystemScheme(e.matches ? "dark" : "light");
      };
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", onMediaChange);
      } else if (typeof (mql as any).addListener === "function") {
        (mql as any).addListener(onMediaChange);
      }
      return () => {
        if (typeof mql.removeEventListener === "function") {
          mql.removeEventListener("change", onMediaChange);
        } else if (typeof (mql as any).removeListener === "function") {
          (mql as any).removeListener(onMediaChange);
        }
      };
    }

    const appearanceSub = Appearance.addChangeListener(({ colorScheme }) => {
      if (usePreferencesStore.getState().preferences.theme !== "system") return;
      setSystemScheme(colorScheme === "dark" ? "dark" : "light");
    });

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        syncFromSystem();
      }
    });

    return () => {
      appearanceSub.remove();
      appStateSub.remove();
    };
  }, []);

  const scheme = useMemo(
    () => resolveThemeScheme(preference, systemScheme),
    [preference, systemScheme]
  );

  const colors = useMemo(() => getThemePalette(scheme), [scheme]);

  // Apply theme to NativeWind, web document classes, and native root window background.
  useEffect(() => {
    applyNativeWindScheme(preference, scheme);
    syncSystemUiBackground(colors.canvas);
  }, [preference, scheme, colors.canvas]);

  const finishReveal = useCallback(() => {
    transitionId.current++;
    revealing.current = false;
    clearTimeout(timeout.current);
    cancelAnimation(radiusValue);
    if (activeUri.current) {
      const { releaseCapture } = require("react-native-view-shot") as typeof import("react-native-view-shot");
      releaseCapture(activeUri.current);
      activeUri.current = null;
    }
    setSnapshot(null);
  }, [radiusValue]);

  useEffect(() => finishReveal, [finishReveal]);

  const commitPreference = useCallback(
    (next: ThemePreference) => {
      storeSetTheme(next);
      if (next === "system") {
        // Restore OS preference first so readSystemScheme reflects the real system setting.
        setNativeWindColorScheme("system");
        const nextSys = readSystemScheme();
        setSystemScheme(nextSys);
        applyNativeWindScheme("system", nextSys);
      } else {
        applyNativeWindScheme(next, next);
      }
    },
    [storeSetTheme]
  );

  const setTheme = useCallback(
    (next: ThemePreference, origin?: RevealOrigin) => {
      const targetScheme = resolveThemeScheme(next, systemScheme);

      if (activeUri.current || next === preference) return;
      const id = ++transitionId.current;
      clearTimeout(timeout.current);
      if (reduceMotion || (next !== "system" && targetScheme === scheme)) {
        commitPreference(next);
        return;
      }

      const cx = origin && Number.isFinite(origin.x) ? origin.x : width / 2;
      const cy = origin && Number.isFinite(origin.y) ? origin.y : height / 2;
      const radius = computeCircularRevealRadius(cx, cy, width, height);

      // Web primary path: real View Transitions API pixel cross-reveal (zero duplicate mounts).
      if (Platform.OS === "web" && typeof document !== "undefined") {
        const vtDoc = document as ViewTransitionDocument;
        if (typeof vtDoc.startViewTransition === "function") {
          try {
            const transition = vtDoc.startViewTransition(() => {
              try {
                const reactDom = require("react-dom") as { flushSync?: (fn: () => void) => void };
                if (typeof reactDom?.flushSync === "function") {
                  reactDom.flushSync(() => {
                    commitPreference(next);
                  });
                  return;
                }
              } catch {
                // Fall through to normal synchronous DOM class commit
              }
              commitPreference(next);
            });
            transition.ready
              .then(() => {
                document.documentElement.animate(
                  {
                    clipPath: [
                      `circle(0px at ${cx}px ${cy}px)`,
                      `circle(${radius}px at ${cx}px ${cy}px)`,
                    ],
                  },
                  {
                    duration: THEME_REVEAL_DURATION_MS,
                    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                    pseudoElement: "::view-transition-new(root)",
                  } as KeyframeAnimationOptions
                );
              })
              .catch(() => {});
            return;
          } catch {
            // Unsupported browsers apply the preference immediately.
          }
        }
      }

      if (Platform.OS === "web" || !rootRef.current) {
        commitPreference(next);
        return;
      }

      // Keep the previous frame above the live tree until its circular cutout reaches all corners.
      const fallback = () => {
        if (id !== transitionId.current) return;
        finishReveal();
        commitPreference(next);
      };
      timeout.current = setTimeout(fallback, 550);
      const { captureRef, releaseCapture } = require("react-native-view-shot") as typeof import("react-native-view-shot");
      Promise.resolve()
        .then(() => captureRef(rootRef, { format: "jpg", quality: 0.96, result: "tmpfile" }))
        .then((uri) => {
          if (id !== transitionId.current) {
            releaseCapture(uri);
            return;
          }
          activeUri.current = uri;
          radiusValue.value = 0;
          setSnapshot({ uri, origin: { x: cx, y: cy }, radius, next });
        })
        .catch(fallback);
    },
    [systemScheme, preference, scheme, reduceMotion, width, height, finishReveal, commitPreference, radiusValue]
  );

  const showNewTheme = () => {
    if (revealing.current || !snapshot || snapshot.uri !== activeUri.current) return;
    revealing.current = true;
    clearTimeout(timeout.current);
    commitPreference(snapshot.next);
    timeout.current = setTimeout(finishReveal, THEME_REVEAL_DURATION_MS + 250);
    radiusValue.value = withTiming(
      snapshot.radius + 1,
      { duration: THEME_REVEAL_DURATION_MS, easing: Easing.out(Easing.cubic) },
      (done) => {
        if (done) runOnJS(finishReveal)();
      }
    );
  };

  const cutout = useAnimatedProps(() => ({ r: radiusValue.value }));

  const contextValue = useMemo<ThemeContextValue>(
    () => ({
      preference,
      scheme,
      isDark: scheme === "dark",
      colors,
      setTheme,
    }),
    [preference, scheme, colors, setTheme]
  );


  return (
    <ThemeContext.Provider value={contextValue}>
      <StatusBar style={colors.statusBarStyle} />
      <View ref={rootRef} collapsable={false} style={[styles.root, { backgroundColor: colors.canvas }]}>
        {children}
        {snapshot ? (
          <View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={styles.overlayRoot}
          >
            <Svg width={width} height={height}>
              <Defs>
                <Mask id="themeCutout" maskType="luminance">
                  <Rect width={width} height={height} fill="white" />
                  <AnimatedCircle
                    cx={snapshot.origin.x}
                    cy={snapshot.origin.y}
                    animatedProps={cutout}
                    fill="black"
                  />
                </Mask>
              </Defs>
              <SvgImage
                href={{ uri: snapshot.uri }}
                width={width}
                height={height}
                preserveAspectRatio="none"
                mask="url(#themeCutout)"
                onLoad={showNewTheme}
              />
            </Svg>
          </View>
        ) : null}
      </View>
    </ThemeContext.Provider>
  );
};

ThemeProvider.displayName = "ThemeProvider";

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
    zIndex: 9999,
    elevation: 9999,
  },
});
