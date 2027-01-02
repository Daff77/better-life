import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Easing,
  type SharedValue,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AnimatedView } from "@/lib/nativewindInterop";
import { useTheme } from "@/components/ThemeProvider";
import { SheetBackdrop } from "./SheetBackdrop";
import {
  AnimationEasings,
  MotionCurves,
  MotionDurations,
  rubberband,
} from "@/constants/AnimationTokens";

export interface ModalSheetProps {
  /** Optional first-mount dialog entrance, synchronized with its content. */
  dialogEntrance?: SharedValue<number>;
  visible: boolean;
  onClose: () => void;
  variant?: "sheet" | "dialog" | "fullscreen";
  dismissible?: boolean;
  showHandle?: boolean;
  accessibilityLabel?: string;
  contentClassName?: string;
  contentStyle?: StyleProp<ViewStyle>;
  backdropClassName?: string;
  statusBarTranslucent?: boolean;
  children: React.ReactNode;
}

const SHEET_SPRING = {
  damping: 26,
  stiffness: 280,
  mass: 0.72,
  overshootClamping: true,
};

const drawerEase = Easing.bezier(...MotionCurves.drawer);
const outEase = Easing.bezier(...MotionCurves.out);

const SHEET_HANDLE_STYLE = {
  width: 38,
  height: 4,
  borderRadius: 999,
} as const;

/**
 * Shared animated modal/sheet wrapper with smooth enter & exit transitions,
 * NativeWind-safe `AnimatedView`, Web Escape + backdrop dismissal, mobile swipe-to-dismiss
 * (`PanResponder` with rubber-band overshoot resistance), and full reduced-motion support.
 */
export const ModalSheet: React.FC<ModalSheetProps> = React.memo(({
  dialogEntrance,
  visible,
  onClose,
  variant = "sheet",
  dismissible = true,
  showHandle,
  accessibilityLabel,
  contentClassName = "",
  contentStyle,
  backdropClassName = "",
  statusBarTranslucent = true,
  children,
}) => {
  const { colors } = useTheme();
  const reduceMotion = Boolean(useReducedMotion());
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  const [layoutHeight, setLayoutHeight] = useState(0);
  const mountedRef = useRef(visible);

  const backdropProgress = useSharedValue(visible ? 1 : 0);
  const panelProgress = useSharedValue(visible ? 1 : 0);
  const dragY = useSharedValue(0);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const isDismissingByDragRef = useRef(false);

  const handleCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (handleCloseTimerRef.current) {
      clearTimeout(handleCloseTimerRef.current);
      handleCloseTimerRef.current = null;
    }

    if (visible) {
      isDismissingByDragRef.current = false;
      mountedRef.current = true;
      setMounted(true);
      dragY.value = 0;

      if (reduceMotion) {
        backdropProgress.value = withTiming(1, { duration: 120, easing: outEase });
        panelProgress.value = withTiming(1, { duration: 120, easing: outEase });
      } else {
        backdropProgress.value = withTiming(1, {
          duration: MotionDurations.enter,
          easing: drawerEase,
        });
        panelProgress.value =
          variant === "sheet"
            ? withSpring(1, SHEET_SPRING)
            : withSpring(1, AnimationEasings.entranceSpringConfig);
      }
    } else if (mountedRef.current) {
      if (isDismissingByDragRef.current) {
        cancelAnimation(backdropProgress);
        cancelAnimation(panelProgress);
        cancelAnimation(dragY);
        mountedRef.current = false;
        setMounted(false);
        dragY.value = 0;
        isDismissingByDragRef.current = false;
        return;
      }

      const exitDuration = reduceMotion ? 110 : MotionDurations.exit;
      backdropProgress.value = withTiming(0, {
        duration: exitDuration,
        easing: outEase,
      });
      panelProgress.value = withTiming(0, {
        duration: exitDuration,
        easing: outEase,
      });

      handleCloseTimerRef.current = setTimeout(() => {
        mountedRef.current = false;
        setMounted(false);
        dragY.value = 0;
        isDismissingByDragRef.current = false;
        handleCloseTimerRef.current = null;
      }, exitDuration + 16);
    }

    return () => {
      if (handleCloseTimerRef.current) {
        clearTimeout(handleCloseTimerRef.current);
        handleCloseTimerRef.current = null;
      }
    };
  }, [visible, reduceMotion, variant, backdropProgress, panelProgress, dragY]);

  useEffect(() => {
    return () => {
      cancelAnimation(backdropProgress);
      cancelAnimation(panelProgress);
      cancelAnimation(dragY);
    };
  }, [backdropProgress, panelProgress, dragY]);

  useEffect(() => {
    if (!visible || !dismissible || Platform.OS !== "web") return;
    if (typeof window === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [visible, dismissible]);

  useEffect(() => {
    if (!visible || Platform.OS === "web") {
      setKeyboardTop(null);
      return;
    }

    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardTop(e.endCoordinates.screenY);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardTop(null);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  const finishDragDismiss = () => {
    onCloseRef.current();
  };

  const panResponder = useMemo(() => {
    if (!mounted || variant !== "sheet" || !dismissible || reduceMotion) {
      return null;
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () =>
        visibleRef.current && variant === "sheet" && dismissibleRef.current && !reduceMotion,
      onMoveShouldSetPanResponder: (_, gesture) =>
        visibleRef.current &&
        variant === "sheet" &&
        dismissibleRef.current &&
        !reduceMotion &&
        Math.abs(gesture.dy) > 4 &&
        Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderMove: (_, gesture) => {
        if (gesture.dy >= 0) {
          dragY.value = gesture.dy;
        } else {
          dragY.value = rubberband(gesture.dy, 56, 0.35);
        }
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy > 90 || gesture.vy > 0.65) {
          isDismissingByDragRef.current = true;
          backdropProgress.value = withTiming(0, {
            duration: MotionDurations.exit,
            easing: outEase,
          });
          dragY.value = withTiming(
            380,
            { duration: MotionDurations.exit, easing: drawerEase },
            (finished) => {
              if (finished) {
                runOnJS(finishDragDismiss)();
              }
            }
          );
        } else {
          dragY.value = withSpring(0, {
            ...SHEET_SPRING,
            velocity: gesture.vy,
          });
        }
      },
      onPanResponderTerminate: () => {
        if (!isDismissingByDragRef.current) {
          dragY.value = withSpring(0, SHEET_SPRING);
        }
      },
    });
  }, [mounted, variant, dismissible, reduceMotion, dragY, backdropProgress]);

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    const dragFade = Math.max(0, Math.min(1, dragY.value / 240));
    return {
      opacity: backdropProgress.value * (1 - dragFade * 0.55),
    };
  });

  const panelAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotion) {
      return {
        opacity: panelProgress.value,
      };
    }

    if (variant === "fullscreen") {
      if (dialogEntrance) {
        const p = dialogEntrance.value;
        return {
          opacity: Math.min(1, p * 1.4),
        };
      }
      return {
        opacity: panelProgress.value,
      };
    }

    if (variant === "dialog") {
      if (dialogEntrance) {
        const p = dialogEntrance.value;
        return {
          opacity: Math.min(1, p * 2),
          transform: [{ translateY: (1 - p) * 44 }, { scale: 0.9 + p * 0.1 }],
        };
      }
      return {
        opacity: panelProgress.value,
        transform: [
          { scale: 0.94 + panelProgress.value * 0.06 },
          { translateY: (1 - panelProgress.value) * 10 },
        ],
      };
    }

    return {
      opacity: Math.min(1, panelProgress.value * 1.15),
      transform: [{ translateY: (1 - panelProgress.value) * 36 + dragY.value }],
    };
  });

  if (!mounted) {
    return null;
  }

  const resolvedShowHandle = showHandle ?? (variant === "sheet" && dismissible);
  const alignmentClasses =
    variant === "fullscreen"
      ? "flex-1 items-stretch justify-stretch"
      : variant === "dialog"
      ? "justify-center items-center p-5"
      : "justify-end sm:justify-center sm:items-center sm:p-6";

  // Explicit pixel maxHeight ensures nested ScrollViews receive a firm constraint
  // across Web, Android, and iOS while reserving space for safe areas and the keyboard.
  // Android can already resize the modal for the IME. Reserve only the part
  // overlapping its measured bounds to avoid subtracting the keyboard twice.
  const panelHeight = layoutHeight || windowHeight;
  const keyboardHeight = keyboardTop == null ? 0 : Math.max(0, panelHeight - keyboardTop);
  const topReserve = variant === "dialog" ? Math.max(insets.top, 20) : Math.max(insets.top, 16);
  const bottomReserve =
    keyboardHeight > 0
      ? keyboardHeight
      : variant === "dialog"
      ? Math.max(insets.bottom, 20)
      : 0;
  const maxPanelHeight =
    variant === "fullscreen"
      ? Math.max(0, Math.floor(panelHeight - keyboardHeight))
      : Math.max(
          0,
          Math.floor(
            Math.min(
              panelHeight - topReserve - bottomReserve - (variant === "dialog" ? 16 : 8),
              panelHeight * (variant === "dialog" ? 0.9 : 0.92)
            )
          )
        );

  const resolvedPanelStyle: StyleProp<ViewStyle> = [
    variant === "fullscreen"
      ? {
          display: "flex",
          flex: 1,
          flexDirection: "column",
          width: "100%",
          minHeight: 0,
          maxHeight: maxPanelHeight,
        }
      : {
          display: "flex",
          flexDirection: "column",
          flexShrink: 1,
          minHeight: 0,
          maxHeight: maxPanelHeight,
        },
    contentStyle,
  ];

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent={statusBarTranslucent}
      onRequestClose={() => {
        if (dismissible) onClose();
      }}
    >
      <AnimatedView
        onLayout={event => setLayoutHeight(event.nativeEvent.layout.height)}
        animatedStyle={backdropAnimatedStyle}
        className={`flex-1 ${alignmentClasses} ${backdropClassName}`.trim()}
        style={keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : undefined}
      >
        <SheetBackdrop />
        <Pressable
          style={StyleSheet.absoluteFill}
          accessible={false}
          importantForAccessibility="no"
          onPress={() => {
            if (dismissible) onClose();
          }}
        />
        <AnimatedView
          animatedStyle={panelAnimatedStyle}
          className={contentClassName}
          style={resolvedPanelStyle}
          accessibilityViewIsModal
          accessibilityLabel={accessibilityLabel}
        >
          {resolvedShowHandle ? (
            <View
              {...(panResponder ? panResponder.panHandlers : undefined)}
              className="items-center pt-3 pb-2.5 sm:hidden flex-shrink-0"
            >
              <View style={[SHEET_HANDLE_STYLE, { backgroundColor: colors.sheetHandle }]} />
            </View>
          ) : null}
          {children}
        </AnimatedView>
      </AnimatedView>
    </Modal>
  );
});

ModalSheet.displayName = "ModalSheet";
