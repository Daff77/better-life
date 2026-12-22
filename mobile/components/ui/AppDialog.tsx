import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { View, type ViewStyle, useWindowDimensions } from "react-native";
import {
  type DialogButton,
  type DialogRequest,
  type DialogTone,
  dismissDialog,
  getCurrentDialog,
  subscribeDialog,
} from "@/lib/confirm";
import { AppText } from "./AppText";
import { LineIcon, type LineIconName } from "./LineIcon";
import { ModalSheet } from "./ModalSheet";
import { PressableScale } from "./PressableScale";
import { useTheme } from "@/components/ThemeProvider";
import { Shadows } from "@/constants/DesignTokens";
import type { ThemePalette } from "@/constants/Theme";

function getToneMeta(
  tone: DialogTone,
  colors: ThemePalette
): { badgeBg: string; iconColor: string; defaultIcon: LineIconName } {
  switch (tone) {
    case "danger":
      return { badgeBg: "bg-bad-soft", iconColor: colors.bad, defaultIcon: "alert" };
    case "warning":
      return { badgeBg: "bg-warn-soft", iconColor: colors.warn, defaultIcon: "alert" };
    case "info":
      return { badgeBg: "bg-info-soft", iconColor: colors.info, defaultIcon: "info" };
    case "success":
      return { badgeBg: "bg-primary-light", iconColor: colors.primaryText, defaultIcon: "checkCircle" };
    case "premium":
      return { badgeBg: "bg-warn-soft", iconColor: colors.warn, defaultIcon: "crown" };
  }
}

const DANGER_BUTTON_SHADOW: ViewStyle = {
  boxShadow: "0px 4px 10px rgba(179, 48, 27, 0.2)",
} as ViewStyle;

function DialogActionButton({
  button,
  stacked,
  onPress,
}: {
  button: DialogButton;
  stacked: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const style = button.style ?? "primary";
  const isCancel = style === "cancel";
  const isDestructive = style === "destructive";

  const containerClass = isCancel
    ? "bg-card-2 border border-line-2"
    : isDestructive
    ? "bg-bad-solid"
    : "bg-primary";
  const textClass = isCancel
    ? "text-ink"
    : isDestructive
    ? "text-on-bad-solid"
    : "text-on-primary";
  const shadow: ViewStyle | undefined = isCancel
    ? undefined
    : isDestructive
    ? DANGER_BUTTON_SHADOW
    : ({ boxShadow: `0px 4px 10px ${colors.primaryGlow}` } as ViewStyle);

  return (
    <PressableScale
      onPress={onPress}
      pressedScale={0.97}
      pressedOpacity={0.92}
      accessibilityRole="button"
      accessibilityLabel={button.label}
      className={`min-h-[48px] px-4 py-3 rounded-full items-center justify-center ${
        stacked ? "w-full" : "flex-1"
      } ${containerClass}`}
      style={shadow}
    >
      <AppText
        weight={isCancel ? "semibold" : "bold"}
        numberOfLines={2}
        className={`text-[14.5px] leading-5 text-center ${textClass}`}
      >
        {button.label}
      </AppText>
    </PressableScale>
  );
}

/**
 * Root-level host rendering Better Life's themed confirmation and alert dialogs.
 * Driven by the queue in `lib/confirm.ts` so every platform shares identical UI.
 */
export const AppDialogHost: React.FC = () => {
  const { colors } = useTheme();
  const current = useSyncExternalStore(
    subscribeDialog,
    getCurrentDialog,
    () => null
  );
  const { width } = useWindowDimensions();
  const [displayed, setDisplayed] = useState<DialogRequest | null>(current);
  const handledIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (current) {
      setDisplayed(current);
      if (handledIdRef.current !== null && handledIdRef.current !== current.id) {
        handledIdRef.current = null;
      }
    }
  }, [current]);

  if (!displayed) {
    return null;
  }

  const visible = current !== null;
  const dialog = current ?? displayed;
  const tone = getToneMeta(dialog.tone, colors);
  const dialogShadow: ViewStyle = {
    ...Shadows.elevated,
    shadowColor: colors.shadowColor,
    boxShadow: colors.elevatedShadow,
  } as ViewStyle;
  const iconName = dialog.icon ?? tone.defaultIcon;
  const maxLabelLength = dialog.buttons.reduce(
    (max, btn) => Math.max(max, btn.label.length),
    0
  );
  const shouldStack =
    dialog.buttons.length > 2 ||
    (dialog.buttons.length === 2 && (width < 360 || maxLabelLength > 13));
  const isAlertTone = dialog.tone === "danger" || dialog.tone === "warning";

  const handleClose = () => {
    if (!dialog.dismissible || handledIdRef.current === dialog.id) return;
    handledIdRef.current = dialog.id;
    dismissDialog(dialog.id);
    dialog.onCancel?.();
  };

  const handleButtonPress = (button: DialogButton) => {
    if (handledIdRef.current === dialog.id) return;
    handledIdRef.current = dialog.id;
    dismissDialog(dialog.id);
    button.onPress?.();
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={handleClose}
      variant="dialog"
      showHandle={false}
      dismissible={dialog.dismissible}
      accessibilityLabel={dialog.title}
      contentClassName="w-full max-w-[360px] bg-card rounded-[28px] border border-line-2 px-5 pt-6 pb-5 sm:px-6"
      contentStyle={dialogShadow}
    >
      <View className="items-center">
        <View
          accessible={false}
          className={`w-12 h-12 rounded-full items-center justify-center mb-3.5 ${tone.badgeBg}`}
        >
          <LineIcon name={iconName} size={22} color={tone.iconColor} strokeWidth={1.9} />
        </View>
        <AppText
          weight="bold"
          accessibilityRole="header"
          className="text-[19px] leading-6 text-ink text-center"
        >
          {dialog.title}
        </AppText>
        {dialog.message ? (
          <AppText
            weight="medium"
            selectable
            accessibilityRole={isAlertTone ? "alert" : undefined}
            className="text-[14px] leading-5 text-muted text-center mt-2"
          >
            {dialog.message}
          </AppText>
        ) : null}
      </View>

      <View
        className={`mt-6 gap-2.5 ${
          dialog.buttons.length === 1
            ? "flex-col"
            : shouldStack
            ? "flex-col-reverse"
            : "flex-row"
        }`}
      >
        {dialog.buttons.map((button, index) => (
          <DialogActionButton
            key={`${dialog.id}-${index}-${button.label}`}
            button={button}
            stacked={dialog.buttons.length === 1 || shouldStack}
            onPress={() => handleButtonPress(button)}
          />
        ))}
      </View>
    </ModalSheet>
  );
};

AppDialogHost.displayName = "AppDialogHost";
