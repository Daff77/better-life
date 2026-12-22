import type { LineIconName } from "@/components/ui/LineIcon";
import { t } from "@/lib/i18n";

export type DialogTone = "danger" | "warning" | "info" | "success" | "premium";

export type DialogButtonStyle = "cancel" | "primary" | "destructive";

export interface DialogButton {
  label: string;
  style?: DialogButtonStyle;
  onPress?: () => void;
}

export interface DialogRequest {
  id: number;
  title: string;
  message: string;
  tone: DialogTone;
  icon?: LineIconName;
  buttons: DialogButton[];
  dismissible: boolean;
  onCancel?: () => void;
}

export interface DialogOptions {
  title: string;
  message: string;
  tone?: DialogTone;
  icon?: LineIconName;
  buttons: DialogButton[];
  dismissible?: boolean;
  onCancel?: () => void;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: DialogTone;
  icon?: LineIconName;
  confirmStyle?: "primary" | "destructive";
  dismissible?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

export interface AlertOptions {
  tone?: DialogTone;
  icon?: LineIconName;
  okLabel?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
}

let nextDialogId = 1;
let queue: DialogRequest[] = [];
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function getCurrentDialog(): DialogRequest | null {
  return queue[0] ?? null;
}

export function subscribeDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openDialog(options: DialogOptions): number {
  const id = nextDialogId++;
  const request: DialogRequest = {
    id,
    title: options.title,
    message: options.message,
    tone: options.tone ?? "info",
    icon: options.icon,
    buttons: options.buttons,
    dismissible: options.dismissible ?? true,
    onCancel: options.onCancel,
  };
  queue = [...queue, request];
  notify();
  return id;
}

export function dismissDialog(id?: number): DialogRequest | null {
  if (queue.length === 0) return null;
  if (id === undefined) {
    const [removed, ...rest] = queue;
    queue = rest;
    notify();
    return removed;
  }
  const index = queue.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const removed = queue[index];
  queue = [...queue.slice(0, index), ...queue.slice(index + 1)];
  notify();
  return removed;
}

export function resetDialogQueue(): void {
  if (queue.length === 0) return;
  queue = [];
  notify();
}

/**
 * Cross-platform themed confirmation dialog rendered by <AppDialogHost />.
 */
export function showConfirm(options: ConfirmOptions): number {
  const tone = options.tone ?? "info";
  const confirmStyle = options.confirmStyle ?? (tone === "danger" ? "destructive" : "primary");
  return openDialog({
    title: options.title,
    message: options.message,
    tone,
    icon: options.icon,
    dismissible: options.dismissible ?? true,
    onCancel: options.onCancel,
    buttons: [
      {
        label: options.cancelLabel ?? t("common.cancel"),
        style: "cancel",
        onPress: options.onCancel,
      },
      {
        label: options.confirmLabel,
        style: confirmStyle,
        onPress: options.onConfirm,
      },
    ],
  });
}

/**
 * Destructive confirmation dialog that uses the app's themed modal UI on every platform.
 */
export function confirmDestructive(
  title: string,
  message: string,
  confirmLabel: string,
  onConfirm: () => void,
  options?: {
    cancelLabel?: string;
    tone?: DialogTone;
    icon?: LineIconName;
    confirmStyle?: "primary" | "destructive";
  }
): number {
  const tone = options?.tone ?? "danger";
  return showConfirm({
    title,
    message,
    confirmLabel,
    cancelLabel: options?.cancelLabel,
    tone,
    icon: options?.icon ?? (tone === "danger" ? "trash" : undefined),
    confirmStyle: options?.confirmStyle ?? (tone === "danger" ? "destructive" : "primary"),
    onConfirm,
  });
}

/**
 * Cross-platform informational/status alert dialog rendered by <AppDialogHost />.
 */
export function showAlert(
  title: string,
  message: string,
  options?: AlertOptions
): number {
  return openDialog({
    title,
    message,
    tone: options?.tone ?? "info",
    icon: options?.icon,
    dismissible: options?.dismissible ?? true,
    onCancel: options?.onDismiss,
    buttons: [
      {
        label: options?.okLabel ?? t("common.ok"),
        style: options?.tone === "danger" ? "destructive" : "primary",
        onPress: options?.onDismiss,
      },
    ],
  });
}
