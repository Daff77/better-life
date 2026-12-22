import React, { useState, useEffect } from "react";
import {
  View,
  ScrollView,
  TextInput,
  TextInputProps,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AppText } from "./AppText";
import { PressableScale } from "./PressableScale";
import { FadeInView } from "./FadeInView";
import { LineIcon, LineIconName } from "./LineIcon";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";
import {
  AnimationEasings,
  MotionCurves,
  MotionDurations,
} from "@/constants/AnimationTokens";

/*
 * Flow kit: the shared shell for authentication and personalization screens.
 * One column, a quiet top bar (back + progress), a scrolling body and a pinned
 * action area that stays above the keyboard and the home indicator.
 */

const easeOut = Easing.bezier(...MotionCurves.out);

/* ---------------------------------------------------------- StepProgress */

const StepProgressSegment: React.FC<{ active: boolean }> = ({ active }) => {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const trackWidthSV = useSharedValue(0);
  const fill = useSharedValue(active ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(fill);
      fill.value = active ? 1 : 0;
      return;
    }

    fill.value = withTiming(active ? 1 : 0, {
      duration: MotionDurations.enter,
      easing: easeOut,
    });
    return () => {
      cancelAnimation(fill);
    };
  }, [active, reduceMotion, fill]);

  const fillStyle = useAnimatedStyle(() => {
    const ratio = Math.max(0, Math.min(1, fill.value));
    const measuredWidth = trackWidthSV.value;
    if (measuredWidth <= 0) {
      return {
        width: `${Math.round(ratio * 100)}%`,
        opacity: 0.35 + ratio * 0.65,
        transform: [{ translateX: 0 }],
      };
    }
    return {
      width: measuredWidth,
      opacity: 0.35 + ratio * 0.65,
      transform: [{ translateX: -measuredWidth * (1 - ratio) }],
    };
  });

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && w !== trackWidthSV.value) {
          trackWidthSV.value = w;
        }
      }}
      className="flex-1 h-1.5 rounded-full overflow-hidden"
      style={{ backgroundColor: colors.line2 }}
    >
      <Animated.View
        style={[
          {
            height: "100%",
            backgroundColor: colors.primary,
            borderRadius: 999,
          },
          fillStyle,
        ]}
      />
    </View>
  );
};

export const StepProgress: React.FC<{ current: number; total: number }> = ({ current, total }) => {
  const { t } = useTranslation();
  return (
  <View
    className="flex-row gap-1.5 flex-1"
    accessibilityRole="progressbar"
    accessibilityValue={{ min: 1, max: total, now: current }}
    accessibilityLabel={t("flow.stepProgressA11y", { current, total })}
  >
    {Array.from({ length: total }).map((_, i) => (
      <StepProgressSegment key={i} active={i < current} />
    ))}
  </View>
  );
};

/* ------------------------------------------------------------ FlowScreen */

export interface FlowScreenProps {
  onBack?: () => void;
  /** Shows a segmented bar and "n/total" next to the back button. */
  step?: { current: number; total: number };
  /** Optional right-side element in the top bar (e.g. a "Masuk" link). */
  topRight?: React.ReactNode;
  /** Pinned bottom area, normally the primary action. */
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** Vertically centre short content (login, welcome). */
  centered?: boolean;
}

export const FlowScreen: React.FC<FlowScreenProps> = ({ onBack, step, topRight, footer, children, centered }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
  <SafeAreaView className="flex-1 bg-canvas" edges={["top", "bottom", "left", "right"]}>
    <StatusBar style={colors.statusBarStyle} />
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1">
      <View className="flex-1 w-full max-w-[520px] self-center">
        {(onBack || step || topRight) && (
          <View className="flex-row items-center gap-3 px-5 pt-2 pb-1 min-h-[52px]">
            {onBack ? (
              <PressableScale
                onPress={onBack}
                pressedScale={0.92}
                hitSlop={4}
                className="w-11 h-11 -ml-2 rounded-full items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={t("common.back")}
              >
                <LineIcon name="arrowLeft" size={22} color={colors.ink} />
              </PressableScale>
            ) : null}
            {step ? (
              <>
                <StepProgress current={step.current} total={step.total} />
                <AppText weight="semibold" className="text-[12.5px] text-muted" style={{ fontVariant: ["tabular-nums"] }}>
                  {step.current}/{step.total}
                </AppText>
              </>
            ) : (
              <View className="flex-1" />
            )}
            {topRight}
          </View>
        )}

        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 24,
            justifyContent: centered ? "center" : "flex-start",
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>

        {footer ? <View className="px-5 pt-3 pb-3 border-t border-line bg-canvas">{footer}</View> : null}
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>
  );
};

/* -------------------------------------------------------------- FlowTitle */

export const FlowTitle: React.FC<{ title: string; caption?: string; eyebrow?: string }> = ({ title, caption, eyebrow }) => (
  <View className="mb-6">
    {eyebrow ? (
      <AppText weight="semibold" className="text-[13px] text-primary-text mb-2">
        {eyebrow}
      </AppText>
    ) : null}
    <AppText
      weight="semibold"
      className="text-[28px] text-ink"
      style={{ letterSpacing: -0.7, lineHeight: 34 }}
      accessibilityRole="header"
    >
      {title}
    </AppText>
    {caption ? (
      <AppText weight="medium" className="text-[15px] text-muted mt-2" style={{ lineHeight: 21 }}>
        {caption}
      </AppText>
    ) : null}
  </View>
);

/* -------------------------------------------------------------- TextField */

export interface TextFieldProps extends Omit<TextInputProps, "style"> {
  label: string;
  error?: string;
  hint?: string;
  icon?: LineIconName;
  /** Adds a show/hide toggle and masks the value. */
  password?: boolean;
  suffix?: string;
  big?: boolean;
}

export const TextField = React.forwardRef<any, TextFieldProps>(
  ({ label, error, hint, icon, password, suffix, big, editable = true, ...props }, ref) => {
    const { t } = useTranslation();
    const { colors } = useTheme();
    const [focused, setFocused] = useState(false);
    const [visible, setVisible] = useState(false);
    const borderColor = error ? colors.bad : focused ? colors.primary : colors.line2;

    return (
      <View>
        {label ? (
          <AppText weight="semibold" className="text-[13.5px] text-ink-2 mb-2">
            {label}
          </AppText>
        ) : null}
        <View
          className={`flex-row items-center bg-card rounded-[16px] px-4 ${big ? "h-[68px]" : "h-[54px]"} ${
            editable ? "" : "opacity-60"
          }`}
          style={{ borderWidth: focused || error ? 1.5 : 1, borderColor } as ViewStyle}
        >
          {icon ? (
            <View className="mr-3">
              <LineIcon name={icon} size={19} color={focused ? colors.primaryText : colors.iconMuted} />
            </View>
          ) : null}
          <TextInput
            ref={ref}
            {...props}
            editable={editable}
            secureTextEntry={password ? !visible : props.secureTextEntry}
            onFocus={(e) => {
              setFocused(true);
              props.onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              props.onBlur?.(e);
            }}
            placeholderTextColor={colors.placeholder}
            keyboardAppearance={colors.keyboardAppearance}
            accessibilityLabel={props.accessibilityLabel ?? label}
            className="flex-1 text-ink h-full"
            style={{
              fontFamily: big ? "Urbanist-SemiBold" : "Urbanist-Medium",
              fontSize: big ? 30 : 16,
              letterSpacing: big ? -0.6 : 0,
              paddingVertical: 0,
            }}
          />
          {suffix ? (
            <AppText weight="semibold" className="text-[16px] text-muted ml-2">
              {suffix}
            </AppText>
          ) : null}
          {password ? (
            <Pressable
              onPress={() => setVisible((v) => !v)}
              hitSlop={4}
              className="ml-2 w-11 h-11 items-center justify-center rounded-full"
              accessibilityRole="button"
              accessibilityLabel={visible ? t("ui.hidePassword") : t("ui.showPassword")}
            >
              <LineIcon name={visible ? "eyeOff" : "eye"} size={20} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
        {error ? (
          <View className="flex-row items-center gap-1.5 mt-1.5" accessibilityLiveRegion="polite">
            <LineIcon name="alert" size={14} color={colors.bad} />
            <AppText weight="medium" className="text-[13px] text-bad flex-1">
              {error}
            </AppText>
          </View>
        ) : hint ? (
          <AppText weight="medium" className="text-[13px] text-muted mt-1.5">
            {hint}
          </AppText>
        ) : null}
      </View>
    );
  }
);
TextField.displayName = "TextField";

/* ------------------------------------------------------------- ChoiceTile */

export interface ChoiceTileProps {
  title: string;
  caption?: string;
  leading?: React.ReactNode;
  selected: boolean;
  multi?: boolean;
  onPress: () => void;
}

/** Single- or multi-select row. Selection reads from border, fill and the indicator. */
export const ChoiceTile: React.FC<ChoiceTileProps> = ({ title, caption, leading, selected, multi, onPress }) => {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const checkScale = useSharedValue(reduceMotion ? 1 : selected ? 1 : 0.9);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(checkScale);
      checkScale.value = 1;
      return;
    }

    checkScale.value = withSpring(selected ? 1 : 0.9, AnimationEasings.pressSpringConfig);
    return () => {
      cancelAnimation(checkScale);
    };
  }, [selected, reduceMotion, checkScale]);

  const indicatorAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : checkScale.value }],
  }));

  return (
    <PressableScale
      onPress={onPress}
      pressedScale={0.985}
      className="flex-row items-center gap-3.5 rounded-[18px] px-4 py-3.5 min-h-[64px]"
      style={{
        backgroundColor: selected ? colors.selected : colors.card,
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? colors.primary : colors.line,
      }}
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityState={multi ? { checked: selected } : { selected }}
      accessibilityLabel={caption ? `${title}. ${caption}` : title}
    >
      {leading ? <View className="flex-shrink-0">{leading}</View> : null}
      <View className="flex-1 min-w-0">
        <AppText weight="semibold" className="text-[16px] text-ink">
          {title}
        </AppText>
        {caption ? (
          <AppText weight="medium" className="text-[13.5px] text-muted mt-0.5" style={{ lineHeight: 18 }}>
            {caption}
          </AppText>
        ) : null}
      </View>
      <Animated.View
        style={[
          {
            width: 24,
            height: 24,
            borderRadius: multi ? 7 : 12,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            backgroundColor: selected ? colors.primary : "transparent",
            borderWidth: selected ? 0 : 1.5,
            borderColor: colors.line2,
          },
          indicatorAnimatedStyle,
        ]}
      >
        {selected ? <LineIcon name="check" size={14} color={colors.onPrimary} strokeWidth={2.6} /> : null}
      </Animated.View>
    </PressableScale>
  );
};

/* --------------------------------------------------------------- FormAlert */

export const FormAlert: React.FC<{ message?: string | null }> = ({ message }) => {
  const { colors } = useTheme();
  return message ? (
    <FadeInView index={0} distance={6} duration={220}>
      <View
        className="flex-row items-start gap-2.5 p-3.5 mb-5 rounded-[14px] bg-bad-soft"
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
      >
        <View className="mt-px">
          <LineIcon name="alert" size={17} color={colors.bad} />
        </View>
        <AppText weight="semibold" className="text-[14px] text-bad flex-1" style={{ lineHeight: 19 }}>
          {message}
        </AppText>
      </View>
    </FadeInView>
  ) : null;
};

/* -------------------------------------------------------------- TextLink */

export const TextLink: React.FC<{ label: string; onPress: () => void; muted?: boolean }> = ({ label, onPress, muted }) => (
  <PressableScale
    onPress={onPress}
    pressedScale={0.96}
    pressedOpacity={0.65}
    hitSlop={4}
    accessibilityRole="link"
    className="min-h-[44px] justify-center py-2"
  >
    <AppText
      weight="bold"
      className={`text-[14.5px] ${muted ? "text-ink-2" : "text-primary-text"}`}
    >
      {label}
    </AppText>
  </PressableScale>
);
