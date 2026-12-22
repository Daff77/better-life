import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import { resolveNotificationTarget } from "@/lib/notificationScheduler";

function loadNativeNotifications(): any | null {
  if (Platform.OS === "web") return null;
  try {
    return require("expo-notifications");
  } catch {
    return null;
  }
}

/**
 * Routes taps on native reminder and cooking timer notifications to their matching screen.
 */
export function NotificationResponseEffects(): null {
  const router = useRouter();
  const handledKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const Notifications = loadNativeNotifications();
    if (!Notifications) return;

    const handleResponse = (response: any) => {
      if (!response) return;
      const reqId = String(response?.notification?.request?.identifier ?? "");
      const actionId = String(response?.actionIdentifier ?? "default");
      const dateStamp = String(response?.notification?.date ?? "");
      const dedupeKey = `${reqId}:${actionId}:${dateStamp}`;
      if (reqId && handledKeysRef.current.has(dedupeKey)) return;
      if (reqId) handledKeysRef.current.add(dedupeKey);

      const data = response?.notification?.request?.content?.data;
      const target = resolveNotificationTarget(data);
      if (target.params) {
        router.push({ pathname: target.pathname as any, params: target.params });
      } else {
        router.push(target.pathname as any);
      }
    };

    let active = true;
    if (typeof Notifications.getLastNotificationResponseAsync === "function") {
      void Notifications.getLastNotificationResponseAsync()
        .then((lastResponse: any) => {
          if (!active || !lastResponse) return;
          handleResponse(lastResponse);
          Notifications.clearLastNotificationResponseAsync?.().catch(() => undefined);
        })
        .catch(() => undefined);
    }

    const sub =
      typeof Notifications.addNotificationResponseReceivedListener === "function"
        ? Notifications.addNotificationResponseReceivedListener(handleResponse)
        : null;

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, [router]);

  return null;
}
