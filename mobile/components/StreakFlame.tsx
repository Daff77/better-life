import React from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";

interface FlameProps {
  size: number;
  small?: boolean;
}

// A two-leaf core ties the streak mark to Tunas even when mascot motion is off.
function Flame({ size, small }: FlameProps) {
  const id = small ? "ember" : "bonfire";
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id={id} x1="0%" y1="0%" x2="20%" y2="100%">
          <Stop offset="0" stopColor="#FFCB4C" />
          <Stop offset="0.6" stopColor="#FF8738" />
          <Stop offset="1" stopColor="#ED5125" />
        </LinearGradient>
      </Defs>
      <Path
        fill={`url(#${id})`}
        d="M48 3C50 19 27 33 35 49Q23 46 22 34C-1 63 18 97 50 97C81 97 98 65 74 29Q74 42 65 44C74 24 56 9 48 3Z"
      />
      <Path
        fill="#FFD477"
        d="M51 93C29 90 23 75 33 58Q35 64 42 66Q39 54 54 39Q51 51 64 61C79 77 64 92 51 93Z"
      />
      <Path
        fill="#FFF8D5"
        d="M50 83Q33 84 34 68Q47 67 50 80Q49 61 68 61Q68 79 53 81L53 89H50Z"
      />
    </Svg>
  );
}

type Progress = SharedValue<number>;
interface Props {
  size: number;
  ignition: Progress;
  dance: Progress;
  burst: Progress;
  revealTunas: boolean;
  milestone: boolean;
}

const sparks = [-164, -137, -109, -80, -53, -22, 15, 48, 132, 164];

function Leaf({
  angle,
  index,
  size,
  burst,
}: {
  angle: number;
  index: number;
  size: number;
  burst: Progress;
}) {
  const rad = (angle * Math.PI) / 180;
  const style = useAnimatedStyle(() => {
    const p = Math.max(
      0,
      (burst.value - (index % 3) * 0.045) / (1 - (index % 3) * 0.045)
    );
    const distance = size * (0.16 + (1 - (1 - p) ** 2) * (index % 2 ? 0.43 : 0.54));
    return {
      opacity: interpolate(p, [0, 0.12, 0.55, 1], [0, 1, 0.9, 0]),
      transform: [
        { translateX: Math.cos(rad) * distance },
        { translateY: Math.sin(rad) * distance + size * (0.22 * p * p - 0.11 * p) },
        { rotate: angle + p * 148 + "deg" },
        { scale: 0.6 + 0.6 * Math.sin(p * Math.PI) },
      ],
    };
  });
  const radius = size * 0.029;
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: radius * 2.5,
          height: radius * 1.6,
          borderTopLeftRadius: radius * 2,
          borderBottomRightRadius: radius * 2,
          backgroundColor: ["#F5A734", "#60BD89", "#FFC854"][index % 3],
        },
        style,
      ]}
    />
  );
}

export function StreakFlame({
  size,
  ignition,
  dance,
  burst,
  revealTunas,
  milestone,
}: Props) {
  const fireStyle = useAnimatedStyle(() => {
    const p = ignition.value;
    const release = revealTunas ? Math.min(1, dance.value * 5) : 0;
    const flare = interpolate(p, [0, 0.28, 0.58, 0.8, 1], [0.58, 0.84, 1.12, 0.95, 1]);
    return {
      opacity: Math.min(1, p * 4) * (1 - release),
      transform: [
        { translateY: size * 0.12 * (1 - p) },
        { rotate: interpolate(p, [0, 0.33, 0.7, 1], [-14, 10, -5, 0]) + "deg" },
        { scaleX: flare + release * 0.45 },
        { scaleY: flare * (1 + 0.15 * Math.sin(p * 2 * Math.PI)) - release * 0.32 },
      ],
    };
  });
  const shadow = useAnimatedStyle(() => {
    const p = dance.value;
    const lift =
      Math.max(0, 1 - ((p - 0.25) / 0.14) ** 2) +
      0.6 * Math.max(0, 1 - ((p - 0.595) / 0.135) ** 2);
    return {
      opacity: ignition.value * (0.15 - 0.09 * lift),
      transform: [{ scaleX: 1 - 0.43 * lift }],
    };
  });
  return (
    <View style={[StyleSheet.absoluteFill, styles.center]}>
      <Animated.View
        style={[
          {
            position: "absolute",
            bottom: size * 0.035,
            width: size * 0.45,
            height: size * 0.056,
            borderRadius: size,
            backgroundColor: "#508366",
          },
          shadow,
        ]}
      />
      <Animated.View style={fireStyle}>
        <Flame size={size * 0.77} />
      </Animated.View>
      {sparks.map((angle, index) =>
        milestone || index % 2 === 0 ? (
          <Leaf key={angle} {...{ angle, index, size, burst }} />
        ) : null
      )}
    </View>
  );
}

// The stage and calendar share one scrolling parent. Both ends of this arc
// stay attached when larger text or an orientation change moves the calendar.
export function StreakEmber({
  size,
  flight,
  target,
}: {
  size: number;
  flight: Progress;
  target: SharedValue<{ x: number; y: number }>;
}) {
  const style = useAnimatedStyle(() => {
    const p = flight.value;
    const { x, y } = target.value;
    return {
      opacity: y > 0 ? interpolate(p, [0, 0.12, 0.88, 1], [0, 1, 1, 0]) : 0,
      transform: [
        { translateX: x * (1 - (1 - p) ** 3) },
        { translateY: (y - size / 2) * p * p - size * 0.24 * Math.sin(Math.PI * p) },
        { rotate: 30 - 45 * p + "deg" },
        { scale: interpolate(p, [0, 0.25, 0.8, 1], [0.68, 1.15, 0.78, 0.45]) },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[
        { position: "absolute", left: "50%", marginLeft: -18, top: size / 2 - 18 },
        style,
      ]}
    >
      <Flame size={36} small />
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
});
