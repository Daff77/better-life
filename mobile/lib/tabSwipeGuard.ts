import React from "react";

/**
 * Lightweight coordination flag so horizontal ScrollViews (recipe carousels,
 * filter strips) can scroll natively without triggering the parent tab-swipe
 * gesture in `app/(app)/(tabs)/_layout.tsx`.
 */

let lastHorizontalTouchTimestamp = 0;
let isHorizontalDragging = false;
const listeners = new Set<(active: boolean) => void>();

const notifyListeners = (active: boolean) => {
  listeners.forEach((cb) => cb(active));
};

export const subscribeHorizontalScroll = (cb: (active: boolean) => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const markHorizontalScrollTouchStart = () => {
  lastHorizontalTouchTimestamp = Date.now();
  isHorizontalDragging = true;
  notifyListeners(true);
};

export const markHorizontalScrollTouchEnd = () => {
  isHorizontalDragging = false;
  lastHorizontalTouchTimestamp = Date.now();
  notifyListeners(false);
};

export const isHorizontalScrollActive = (): boolean => {
  if (isHorizontalDragging) return true;
  // Brief 180ms cooldown after releasing a horizontal carousel drag
  return Date.now() - lastHorizontalTouchTimestamp < 180;
};

export const horizontalScrollTouchProps = {
  onTouchStart: markHorizontalScrollTouchStart,
  onTouchEnd: markHorizontalScrollTouchEnd,
  onTouchCancel: markHorizontalScrollTouchEnd,
  onScrollBeginDrag: markHorizontalScrollTouchStart,
  onScrollEndDrag: markHorizontalScrollTouchEnd,
};

/**
 * Context carrying the GPU-accelerated horizontal swipe transform for tab scenes
 * so page content glides smoothly while the floating bottom tab bar stays fixed.
 */
export const TabSwipeSceneContext = React.createContext<any>(null);
