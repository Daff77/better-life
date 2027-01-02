import React, { useEffect, useRef, useState } from "react";
import { Image, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useIsFocused } from "expo-router";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { MascotImages } from "@/constants/Assets";
import {
  AnimationScales,
  MotionCurves,
  MotionDurations,
} from "@/constants/AnimationTokens";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";
import { useAppActive } from "@/hooks/useAppActive";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";
import { canAnimateTunas, shouldShowTunasBubble } from "@/lib/tunasState";
import type { TunasMode } from "@/lib/schemas";
import { AppText } from "./AppText";

export type MascotPose = keyof typeof MascotImages;
export type MascotMotion = "welcome" | "change" | "celebrate" | "goal" | "empty";

export type MascotProps = {
  pose: MascotPose;
  size: number;
  marginBottom?: number;
  motion?: MascotMotion;
  reactionKey?: string | boolean;
  touchFeedback?: boolean;
  /** Optional short contextual note shown in a dismissable auto-closing bubble on tap (Active mode only). */
  bubbleText?: string;
  bubbleA11yLabel?: string;
  bubbleDurationMs?: number;
  bubbleAlign?: "left" | "center" | "right";
  bubblePlacement?: "top" | "bottom";
  /** Override breathing for explicit empty-state surfaces. Defaults to true only when motion === "empty". */
  breathing?: boolean;
  /** Set true when rendered outside an Expo Router route tree (e.g., global overlay banner). */
  globalOverlay?: boolean;
  /** When false, suppresses entrance/welcome replay (e.g., once-per-session wave already played). */
  playEntrance?: boolean;
};

const easeOut = Easing.bezier(...MotionCurves.out);
const easeBreath = Easing.inOut(Easing.sin);
const DEFAULT_BUBBLE_MS = 4500;
const BREATH_HALF_CYCLE_MS = 1800;

export function useTunasMode(): TunasMode {
  return usePreferencesStore((state) => state.preferences.tunasMode ?? "active");
}

function DecorativeMascotImage({
  pose,
  size,
  marginBottom = 0,
}: {
  pose: MascotPose;
  size: number;
  marginBottom?: number;
}) {
  return (
    <Image
      source={MascotImages[pose]}
      resizeMode="contain"
      fadeDuration={Platform.OS === "android" ? 0 : undefined}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        marginBottom,
      }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      aria-hidden
    />
  );
}

/** Decorative artwork with optional Active-mode motion and accessible tap bubble. */
export function Mascot(props: MascotProps) {
  const tunasMode = useTunasMode();
  if (tunasMode === "off") return null;

  if (props.globalOverlay) {
    return <MascotContent {...props} tunasMode={tunasMode} screenFocused />;
  }
  return <ScreenFocusedMascot {...props} tunasMode={tunasMode} />;
}

function ScreenFocusedMascot(props: MascotProps & { tunasMode: TunasMode }) {
  const screenFocused = useIsFocused();
  return <MascotContent {...props} screenFocused={screenFocused} />;
}

function MascotContent({
  pose,
  size,
  marginBottom = 0,
  motion,
  reactionKey,
  touchFeedback,
  bubbleText,
  bubbleA11yLabel,
  bubbleDurationMs = DEFAULT_BUBBLE_MS,
  bubbleAlign = "center",
  bubblePlacement = "top",
  breathing,
  playEntrance = true,
  tunasMode,
  screenFocused,
}: MascotProps & { tunasMode: TunasMode; screenFocused: boolean }) {
  const reduced = useLiveReducedMotion();
  const appActive = useAppActive();
  const { t } = useTranslation();

  const isQuiet = tunasMode === "quiet";
  const canAnimate = canAnimateTunas({
    tunasMode,
    reducedMotion: reduced,
    appActive,
    screenFocused,
  });
  const canShowBubble = Boolean(bubbleText) && shouldShowTunasBubble(tunasMode);
  const canSubtlePress = canShowBubble && touchFeedback !== false && canAnimate;
  const shouldBreathe = motion === "empty" && breathing !== false && canAnimate;

  const progress = useSharedValue(1);
  const press = useSharedValue(1);
  const breath = useSharedValue(0);
  const bubbleOpacity = useSharedValue(0);
  const previous = useRef<Pick<MascotProps, "pose" | "reactionKey"> | null>(null);
  const celebrated = useRef(false);
  const trigger = useRef<React.ComponentRef<typeof Pressable>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const bubbleOpen = anchor !== null;

  const success = motion === "celebrate" || motion === "goal";
  const hasMotion = Boolean(motion) || shouldBreathe || canSubtlePress;

  // Cancel all animations immediately when reduced motion, background, blur, or Quiet mode activates.
  useEffect(() => {
    if (!canAnimate) {
      cancelAnimation(progress);
      cancelAnimation(breath);
      progress.set(1);
      breath.set(0);
      if (reduced !== false || !appActive || !screenFocused || isQuiet) {
        cancelAnimation(press);
        press.set(1);
      }
    }
  }, [canAnimate, isQuiet, reduced, appActive, screenFocused, progress, breath, press]);

  // Dismiss bubble on blur, background, or mode change.
  useEffect(() => {
    if (!canShowBubble || !appActive || !screenFocused) {
      setAnchor(null);
    }
  }, [canShowBubble, appActive, screenFocused]);

  // Animate bubble opacity cleanly and auto-close after bubbleDurationMs.
  useEffect(() => {
    if (!bubbleOpen) {
      cancelAnimation(bubbleOpacity);
      bubbleOpacity.set(0);
      return;
    }
    if (reduced === false && appActive && screenFocused) {
      bubbleOpacity.set(0);
      bubbleOpacity.set(
        withTiming(1, {
          duration: MotionDurations.micro,
          easing: easeOut,
          reduceMotion: ReduceMotion.Never,
        })
      );
    } else {
      bubbleOpacity.set(1);
    }

    const timer = setTimeout(() => {
      setAnchor(null);
    }, bubbleDurationMs);

    return () => {
      clearTimeout(timer);
      cancelAnimation(bubbleOpacity);
    };
  }, [bubbleOpen, bubbleDurationMs, reduced, appActive, screenFocused, bubbleOpacity]);

  // Entrance / pose change / success hop (Active mode only).
  useEffect(() => {
    if (!motion || isQuiet) {
      previous.current = { pose, reactionKey };
      return;
    }
    if (!canAnimate) return;

    const last = previous.current;
    previous.current = { pose, reactionKey };

    if (!last && !playEntrance) return;

    if (motion === "goal") {
      if (last?.pose !== "runner" || pose !== "reach" || celebrated.current) return;
      celebrated.current = true;
    } else if (!last && motion === "change") {
      return;
    } else if (last?.pose === pose && last.reactionKey === reactionKey) {
      return;
    }

    const micro = last !== null && !success;
    progress.set(0);
    progress.set(
      withTiming(1, {
        duration: micro ? MotionDurations.micro : MotionDurations.enter,
        easing: micro ? easeOut : Easing.linear,
        // Live system listener above supersedes Reanimated's startup snapshot.
        reduceMotion: ReduceMotion.Never,
      })
    );

    return () => {
      cancelAnimation(progress);
    };
  }, [motion, pose, reactionKey, canAnimate, isQuiet, playEntrance, success, progress]);

  // Gentle breathing ONLY on empty states when Active, foreground, focused, and reduced motion off.
  useEffect(() => {
    if (!shouldBreathe) {
      cancelAnimation(breath);
      breath.set(0);
      return;
    }

    breath.set(
      withRepeat(
        withSequence(
          withTiming(1, {
            duration: BREATH_HALF_CYCLE_MS,
            easing: easeBreath,
            reduceMotion: ReduceMotion.Never,
          }),
          withTiming(0, {
            duration: BREATH_HALF_CYCLE_MS,
            easing: easeBreath,
            reduceMotion: ReduceMotion.Never,
          })
        ),
        -1,
        false
      )
    );

    return () => {
      cancelAnimation(breath);
      breath.set(0);
    };
  }, [shouldBreathe, breath]);

  const animatedStyle = useAnimatedStyle(() => {
    const tVal = progress.get();
    const beat = tVal === 1 ? 0 : Math.sin(Math.PI * tVal);
    const bVal = breath.get();
    const change = motion === "change";
    const hopY = success ? -size * 0.055 * beat : 0;
    const breathY = -size * 0.022 * bVal;
    const breathScale = 1 + 0.028 * bVal;
    const enterScale = change
      ? 0.96 + 0.04 * tVal
      : 1 + (success ? 0.055 : 0.025) * beat;

    return {
      opacity: change ? 0.65 + 0.35 * tVal : 1,
      transform: [
        { translateY: hopY + breathY },
        { rotate: motion === "welcome" ? `${-4 * beat}deg` : "0deg" },
        { scale: press.get() * enterScale * breathScale },
      ],
    };
  });

  const bubbleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: bubbleOpacity.get(),
  }));

  function setPressed(down: boolean) {
    if (!canSubtlePress) return;
    press.set(
      withTiming(down ? AnimationScales.pressButton : 1, {
        duration: MotionDurations.press,
        easing: easeOut,
        reduceMotion: ReduceMotion.Never,
      })
    );
  }

  const image = <DecorativeMascotImage pose={pose} size={size} />;

  // Pure static image (no touch, no motion, no bubble)
  if (!hasMotion && !canShowBubble) {
    return <DecorativeMascotImage pose={pose} size={size} marginBottom={marginBottom} />;
  }

  const boxWidth = canShowBubble ? Math.max(44, size) : size;
  const boxHeight = canShowBubble ? Math.max(44, size) : size;

  const animatedInner = (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
        },
        animatedStyle,
      ]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {image}
    </Animated.View>
  );

  // Interactive labeled button (>=44x44) OUTSIDE hidden decorative image, no nested controls.
  if (canShowBubble) {
    return (
      <View
        style={{
          position: "relative",
          width: boxWidth,
          height: boxHeight,
          flexShrink: 0,
          marginBottom,
          alignItems: "center",
          justifyContent: "center",
          zIndex: bubbleOpen ? 50 : undefined,
        }}
      >
        <Pressable
          ref={trigger}
          accessibilityRole="button"
          accessibilityLabel={bubbleA11yLabel ?? t("tunas.talkA11y")}
          accessibilityState={{ expanded: bubbleOpen }}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          onPress={() => trigger.current?.measureInWindow((x, y) => setAnchor({ x, y }))}
          style={{
            minWidth: 44,
            minHeight: 44,
            width: boxWidth,
            height: boxHeight,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {animatedInner}
        </Pressable>

        {anchor && bubbleText && appActive && screenFocused && (
          <TunasNote
            anchor={anchor}
            size={boxWidth}
            align={bubbleAlign}
            placement={bubblePlacement}
            text={bubbleText}
            dismissLabel={t("tunas.dismissBubbleA11y")}
            onClose={() => setAnchor(null)}
            opacityStyle={reduced === false ? bubbleAnimatedStyle : undefined}
          />
        )}
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        marginBottom,
      }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {animatedInner}
    </View>
  );
}


// A transparent native layer escapes clipped cards and scrolling list cells.
// Keep the note within the viewport even with large text or a low anchor.
function TunasNote({ anchor, size, align, placement, text, dismissLabel, onClose, opacityStyle }: {
  anchor: { x: number; y: number };
  size: number;
  align: MascotProps["bubbleAlign"];
  placement: MascotProps["bubblePlacement"];
  text: string;
  dismissLabel: string;
  onClose: () => void;
  opacityStyle?: ReturnType<typeof useAnimatedStyle<{ opacity: number }>>;
}) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const noteWidth = Math.min(236, width - 32);
  const offset = align === "left" ? 0 : align === "right" ? 1 : 0.5;
  const left = Math.max(16, Math.min(width - noteWidth - 16, anchor.x + (size - noteWidth) * offset));
  const above = anchor.y - 8;
  const below = anchor.y + size + 8;
  const showAbove = placement === "top" ? above >= 144 || above > height - below
    : height - below < 144 && above > height - below;
  const available = Math.max(60, (showAbove ? above : height - below) - 32);

  return (
    <Modal transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessible={false} focusable={false} onPress={onClose} style={{ flex: 1 }} />
      <Animated.View
        style={[{
          position: "absolute", left, width: noteWidth,
          ...(showAbove ? { bottom: height - above } : { top: below }),
          borderRadius: 16, borderWidth: 1, borderColor: colors.line2,
          backgroundColor: colors.card, boxShadow: colors.floatShadow,
        }, opacityStyle]}
      >
        <ScrollView style={{ maxHeight: available }} bounces={false}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text}
            accessibilityHint={dismissLabel}
            accessibilityLiveRegion="polite"
            onPress={onClose}
            style={{ minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center" }}
          >
            <AppText weight="medium" className="text-[12.5px] text-ink leading-[17px]">
              {text}
            </AppText>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}
