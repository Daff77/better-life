import { useEffect, useRef } from "react";
import { Image, Platform, Pressable } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { MascotImages } from "@/constants/Assets";
import {
  AnimationScales,
  MotionCurves,
  MotionDurations,
} from "@/constants/AnimationTokens";
import { useLiveReducedMotion } from "@/hooks/useLiveReducedMotion";

type MascotProps = {
  pose: keyof typeof MascotImages;
  size: number;
  marginBottom?: number;
  motion?: "welcome" | "change" | "celebrate" | "goal";
  reactionKey?: string | boolean;
  touchFeedback?: boolean;
};

/** Decorative artwork. The surrounding text conveys the full message. */
export function Mascot(props: MascotProps) {
  const { pose, size, marginBottom = 0, motion } = props;
  const image = (
    <Image
      source={MascotImages[pose]}
      resizeMode="contain"
      fadeDuration={Platform.OS === "android" ? 0 : undefined}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        marginBottom: motion ? 0 : marginBottom,
      }}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      aria-hidden
    />
  );
  if (!motion) return image;
  return <MovingMascot {...props}>{image}</MovingMascot>;
}

const easeOut = Easing.bezier(...MotionCurves.out);

function MovingMascot({
  pose,
  size,
  marginBottom,
  motion,
  reactionKey,
  touchFeedback,
  children,
}: MascotProps & { children: React.ReactNode }) {
  const reduced = useLiveReducedMotion();
  const progress = useSharedValue(1);
  const press = useSharedValue(1);
  const previous = useRef<Pick<MascotProps, "pose" | "reactionKey"> | null>(null);
  const celebrated = useRef(false);
  const success = motion === "celebrate" || motion === "goal";

  useEffect(() => {
    if (reduced === null) return;
    const last = previous.current;
    previous.current = { pose, reactionKey };
    if (reduced) {
      cancelAnimation(progress);
      cancelAnimation(press);
      progress.set(1);
      press.set(1);
      return;
    }
    if (motion === "goal") {
      if (last?.pose !== "runner" || pose !== "reach" || celebrated.current) return;
      celebrated.current = true;
    } else if (!last && motion === "change") return;
    else if (last?.pose === pose && last.reactionKey === reactionKey) return;

    const micro = last !== null && !success;
    progress.set(0);
    progress.set(
      withTiming(1, {
        duration: micro ? MotionDurations.micro : MotionDurations.enter,
        easing: micro ? easeOut : Easing.linear,
        // The live system preference above supersedes Reanimated's startup snapshot.
        reduceMotion: ReduceMotion.Never,
      })
    );
  }, [motion, pose, reactionKey, reduced, press, progress, success]);

  const style = useAnimatedStyle(() => {
    const t = progress.get();
    const beat = t === 1 ? 0 : Math.sin(Math.PI * t);
    const change = motion === "change";
    return {
      opacity: change ? 0.65 + 0.35 * t : 1,
      transform: [
        { translateY: success ? -size * 0.055 * beat : 0 },
        { rotate: motion === "welcome" ? `${-4 * beat}deg` : "0deg" },
        {
          scale:
            press.get() *
            (change ? 0.96 + 0.04 * t : 1 + (success ? 0.055 : 0.025) * beat),
        },
      ],
    };
  });

  function setPressed(down: boolean) {
    if (reduced !== false) return;
    press.set(
      withTiming(down ? AnimationScales.pressButton : 1, {
        duration: MotionDurations.press,
        easing: easeOut,
        reduceMotion: ReduceMotion.Never,
      })
    );
  }

  return (
    <Animated.View
      style={[
        { width: size, height: size, flexShrink: 0, marginBottom },
        reduced === false && style,
      ]}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {touchFeedback && reduced === false ? (
        <Pressable
          accessible={false}
          focusable={false}
          tabIndex={-1}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
        >
          {children}
        </Pressable>
      ) : (
        children
      )}
    </Animated.View>
  );
}
