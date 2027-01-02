import React from "react";
import { Image, PixelRatio, StyleSheet, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { MascotImages } from "@/constants/Assets";
import type { MascotPose } from "@/components/ui/Mascot";

type Props = {
  progress: SharedValue<number>;
  size: number;
  pose: MascotPose;
  days: number;
};

// The accessories follow the body's transform, never the surrounding UI.
function Rewards({ days, size }: Pick<Props, "days" | "size">) {
  if (days < 7) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" style={StyleSheet.absoluteFill}>
      {days >= 100 ? (
        <Path
          d="M191 177L167 115L210 134L227 91L262 127L296 94L282 161Q231 158 191 177Z"
          fill="#FFCE56"
          stroke="#AB6414"
          strokeWidth={6}
          strokeLinejoin="round"
        />
      ) : (
        <Path
          d="M160 221Q174 196 190 186Q245 166 314 177Q328 187 337 203Q256 187 160 221Z"
          fill="#F79432"
          stroke="#BC561C"
          strokeWidth={4}
          strokeLinejoin="round"
        />
      )}
      {days >= 30 && (
        <>
          <Path
            d="M213 296L271 348L332 279"
            stroke="#258966"
            strokeWidth={16}
            fill="none"
          />
          <Circle
            cx={272}
            cy={349}
            r={36}
            fill="#FFD965"
            stroke="#BA721E"
            strokeWidth={6}
          />
          <Path
            d="M272 325L279 340L296 342L283 354L286 371L272 363L257 371L260 354L248 342L265 340Z"
            fill="#C57916"
          />
        </>
      )}
      {days >= 365 && (
        <>
          <Path
            d="M197 236L125 207L95 297L47 388L152 360L214 297Z M327 211L396 171L458 327L378 313Z"
            fill="#FFC44F"
            opacity={0.24}
          />
          <Circle cx={232} cy={138} r={12} fill="#117D5C" />
        </>
      )}
    </Svg>
  );
}

// 34 frames authored in Rive from the original Tunas PNG, packed by
// scripts/render-streak.mjs. Snap tile edges to device pixels to avoid seams.
export function StreakTunas({ progress, size, pose, days }: Props) {
  const tile = PixelRatio.roundToNearestPixel(size);
  const finalPose =
    days < 3 ? "wave" : days >= 14 && days < 30 ? "waterSprout" : "celebrate";
  const [failed, setFailed] = React.useState(false);
  const frames = useAnimatedStyle(() => {
    const frame = Math.round(progress.value * 33);
    return {
      transform: [
        { translateX: -(frame % 6) * tile },
        { translateY: -Math.floor(frame / 6) * tile },
      ],
    };
  });
  const dance = useAnimatedStyle(() => {
    const p = progress.value;
    const lift = Math.max(0, 1 - ((p - 0.25) / 0.14) ** 2);
    const hop = Math.max(0, 1 - ((p - 0.595) / 0.135) ** 2);
    const beats = [0, 0.11, 0.25, 0.39, 0.46, 0.595, 0.73, 0.86, 1];
    const bend = interpolate(p, beats, [0, 0.1, -0.035, 0.08, 0.05, -0.02, 0.06, 0, 0]);
    return {
      opacity: interpolate(p, [0, 0.03, 0.13], [0, 0.12, 1], "clamp"),
      transform: [
        { translateX: tile * (hop * 0.09 - lift * 0.055) },
        { translateY: tile * (bend * 0.4 - lift * 0.19 - hop * 0.12) },
        { rotate: interpolate(p, beats, [0, -7, -11, 1, 4, 10, -3, 2, 0]) + "deg" },
        { scale: interpolate(p, [0, 0.11, 0.25, 0.39], [0.45, 0.72, 1.06, 1], "clamp") },
        { scaleX: 1 + bend * 0.48 },
        { scaleY: 1 - bend },
      ],
    };
  });
  const poseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.83, 1], [0, 1], "clamp"),
  }));
  const spriteStyle = useAnimatedStyle(() => ({
    opacity:
      finalPose === "celebrate"
        ? 1
        : interpolate(progress.value, [0.83, 1], [1, 0], "clamp"),
  }));
  return (
    <Animated.View style={[{ width: tile, height: tile }, dance]}>
      {days >= 60 && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: "#FFC655",
              opacity: days >= 365 ? 0.42 : 0.23,
              borderRadius: tile / 2,
            },
          ]}
        />
      )}
      {failed ? (
        <Image
          source={MascotImages[pose]}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
        />
      ) : (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, spriteStyle]}>
            <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
              <Animated.Image
                source={require("../assets/images/mascot/streak-cheer.png")}
                style={[
                  {
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: tile * 6,
                    height: tile * 6,
                  },
                  frames,
                ]}
                resizeMode="stretch"
                fadeDuration={0}
                onError={() => setFailed(true)}
              />
            </View>
            <Rewards days={days} size={tile} />
          </Animated.View>
          {finalPose !== "celebrate" && (
            <Animated.Image
              source={MascotImages[finalPose]}
              style={[{ width: tile, height: tile }, poseStyle]}
              resizeMode="contain"
              fadeDuration={0}
            />
          )}
        </>
      )}
    </Animated.View>
  );
}
