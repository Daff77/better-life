import { Alert, Platform } from "react-native";
import { t } from "@/lib/i18n";

/**
 * Destructive confirmation that works on every platform.
 * react-native-web's Alert.alert ignores buttons, so web falls back to window.confirm.
 */
export function confirmDestructive(
  title: string,
  message: string,
  confirmLabel: string,
  onConfirm: () => void
) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: t("common.cancel"), style: "cancel" },
    { text: confirmLabel, style: "destructive", onPress: onConfirm },
  ]);
}

/**
 * Cross-platform informational alert.
 * react-native-web's Alert.alert is a no-op on browsers, so web falls back to window.alert.
 */
export function showAlert(title: string, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    }
    return;
  }
  Alert.alert(title, message);
}

