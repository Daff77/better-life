export const COOKIE_SESSION_MARKER = "cookie-session";

export function isBrowserSession() {
  return typeof window !== "undefined" && Boolean(window.location?.origin);
}

export function fetchApi(url: string, init?: RequestInit): Promise<Response> {
  if (!isBrowserSession()) return fetch(url, init);
  const headers = new Headers(init?.headers);
  headers.set("X-Better-Life-Session", "cookie");
  if (headers.get("Authorization") === `Bearer ${COOKIE_SESSION_MARKER}`) headers.delete("Authorization");
  return fetch(url, { ...init, headers, credentials: "include" });
}

export async function fetchApiWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (init.signal?.aborted) controller.abort();
  else init.signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(onAbort, timeoutMs);
  try {
    return await fetchApi(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", onAbort);
  }
}
