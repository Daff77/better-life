/**
 * Centralized Better Life light and dark theme tokens.
 *
 * Pure TypeScript (no React Native imports) so both runtime UI and Node tests
 * share a single source of truth. Light tokens preserve Better Life's exact
 * original palette; dark tokens use the charcoal palette (#121615 canvas,
 * #1D2421 cards, #F0F5F2 ink, #A3B3AA muted, #48C995 accent, #303C36 border).
 */

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export interface RevealOrigin {
  x: number;
  y: number;
}

export interface ThemePalette {
  scheme: ResolvedTheme;
  canvas: string;
  card: string;
  card2: string;
  ink: string;
  ink2: string;
  muted: string;
  subtleText: string;
  placeholder: string;
  iconMuted: string;
  iconDefault: string;
  line: string;
  line2: string;
  selected: string;
  selectedLine: string;
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primaryText: string;
  primarySubtle: string;
  primaryGlow: string;
  onPrimary: string;
  good: string;
  goodSoft: string;
  bad: string;
  badSoft: string;
  badSolid: string;
  onBadSolid: string;
  warn: string;
  warnSoft: string;
  info: string;
  infoSoft: string;
  blockMistBg: string;
  blockMistFg: string;
  blockMistSub: string;
  blockAmberSolid: string;
  blockAmberBg: string;
  blockAmberFg: string;
  blockAmberSub: string;
  blockOnAmber: string;
  blockMintBg: string;
  blockMintFg: string;
  blockMintSub: string;
  blockGreenBg: string;
  blockGreenFg: string;
  blockGreenSub: string;
  macroProtein: string;
  macroCarbs: string;
  macroFat: string;
  macroFiber: string;
  macroTrack: string;
  toggleInactive: string;
  toggleThumb: string;
  skeleton: string;
  sheetHandle: string;
  scrim: string;
  blurTint: "light" | "dark";
  blurIntensity: number;
  statusBarStyle: "light" | "dark";
  keyboardAppearance: "light" | "dark";
  shadowColor: string;
  surfaceShadow: string;
  cardShadow: string;
  elevatedShadow: string;
  floatShadow: string;
  thumbShadow: string;
  categories: {
    breakfast: { text: string; bg: string; border: string; dot: string };
    lunch: { text: string; bg: string; border: string; dot: string };
    dinner: { text: string; bg: string; border: string; dot: string };
    snack: { text: string; bg: string; border: string; dot: string };
    drink: { text: string; bg: string; border: string; dot: string };
  };
  analytics: {
    overTarget: string;
    overTargetSoft: string;
    underTarget: string;
    underTargetSoft: string;
    onTarget: string;
    onTargetSoft: string;
    noData: string;
    gridLine: string;
    targetLine: string;
  };
}

export const LIGHT_PALETTE: ThemePalette = {
  scheme: "light",
  canvas: "#edf1ee",
  card: "#fbfdfc",
  card2: "#f0f4f1",
  ink: "#20382e",
  ink2: "#354e42",
  muted: "#56605a",
  subtleText: "#3f4a44",
  placeholder: "#7b837c",
  iconMuted: "#7d8781",
  iconDefault: "#2e3a33",
  line: "#e6eae7",
  line2: "#d5dbd7",
  selected: "#d9f2e6",
  selectedLine: "#99d4b8",
  primary: "#0e7a52",
  primaryDark: "#0a6544",
  primaryLight: "#e0ede6",
  primaryText: "#0b6b47",
  primarySubtle: "rgba(14, 122, 82, 0.08)",
  primaryGlow: "rgba(14, 122, 82, 0.2)",
  onPrimary: "#ffffff",
  good: "#12714f",
  goodSoft: "#dcece4",
  bad: "#b3301b",
  badSoft: "#f6e0db",
  badSolid: "#b3301b",
  onBadSolid: "#ffffff",
  warn: "#8f4e00",
  warnSoft: "#fbebd0",
  info: "#285c9c",
  infoSoft: "#e0e8f3",
  blockMistBg: "#dfe6e1",
  blockMistFg: "#121a16",
  blockMistSub: "#3f4a44",
  blockAmberSolid: "#f3b23c",
  blockAmberBg: "#fff0cf",
  blockAmberFg: "#523717",
  blockAmberSub: "#755325",
  blockOnAmber: "#1b1406",
  blockMintBg: "#d9f2e6",
  blockMintFg: "#0a6544",
  blockMintSub: "#366650",
  blockGreenBg: "#0e7a52",
  blockGreenFg: "#ffffff",
  blockGreenSub: "#d2eadf",
  macroProtein: "#0e7a52",
  macroCarbs: "#f3b23c",
  macroFat: "#9575bb",
  macroFiber: "#285c9c",
  macroTrack: "#dfe6e1",
  toggleInactive: "#c6d0ca",
  toggleThumb: "#ffffff",
  skeleton: "#dfe6e1",
  sheetHandle: "#cbd5e1",
  scrim: "rgba(20, 20, 24, 0.16)",
  blurTint: "light",
  blurIntensity: 14,
  statusBarStyle: "dark",
  keyboardAppearance: "light",
  shadowColor: "#101628",
  surfaceShadow: "0px 2px 8px rgba(16, 22, 40, 0.05)",
  cardShadow: "0px 4px 12px rgba(16, 22, 40, 0.06)",
  elevatedShadow: "0px 16px 36px rgba(16, 22, 40, 0.16)",
  floatShadow: "0px 8px 20px rgba(8, 60, 38, 0.16)",
  thumbShadow: "0px 1px 2px rgba(15, 75, 51, 0.09)",
  categories: {
    breakfast: { text: "#7a4a00", bg: "#fbebd0", border: "#f3d48a", dot: "#f3b23c" },
    lunch: { text: "#0b6b47", bg: "#e0ede6", border: "#c9ddd2", dot: "#0e7a52" },
    dinner: { text: "#5d457c", bg: "#f1edf7", border: "#e0d5ee", dot: "#9575bb" },
    snack: { text: "#2e3a33", bg: "#eef1ef", border: "#d5dbd7", dot: "#8a948e" },
    drink: { text: "#285c9c", bg: "#e0e8f3", border: "#c6d4e8", dot: "#285c9c" },
  },
  analytics: {
    overTarget: "#b3301b",
    overTargetSoft: "#f6e0db",
    underTarget: "#8f4e00",
    underTargetSoft: "#fbebd0",
    onTarget: "#0e7a52",
    onTargetSoft: "#dcece4",
    noData: "#d5dbd7",
    gridLine: "#e6eae7",
    targetLine: "#0e7a52",
  },
};

export const DARK_PALETTE: ThemePalette = {
  scheme: "dark",
  canvas: "#121615",
  card: "#1D2421",
  card2: "#242D29",
  ink: "#F0F5F2",
  ink2: "#D4E0D9",
  muted: "#A3B3AA",
  subtleText: "#B7C6BE",
  placeholder: "#7D8E85",
  iconMuted: "#8F9F96",
  iconDefault: "#CBD7D0",
  line: "#303C36",
  line2: "#3C4B44",
  selected: "#1B3329",
  selectedLine: "#2E6A52",
  primary: "#48C995",
  primaryDark: "#38B281",
  primaryLight: "#1B3329",
  primaryText: "#5CD8A5",
  primarySubtle: "rgba(72, 201, 149, 0.14)",
  primaryGlow: "rgba(72, 201, 149, 0.26)",
  onPrimary: "#0B1914",
  good: "#52D19C",
  goodSoft: "#172E24",
  bad: "#F28B7D",
  badSoft: "#361D1A",
  badSolid: "#B83A28",
  onBadSolid: "#FFFFFF",
  warn: "#F4B956",
  warnSoft: "#332613",
  info: "#7DB4F5",
  infoSoft: "#19293D",
  blockMistBg: "#27312C",
  blockMistFg: "#E2EAE5",
  blockMistSub: "#A3B3AA",
  blockAmberSolid: "#F3B23C",
  blockAmberBg: "#332814",
  blockAmberFg: "#F6C86E",
  blockAmberSub: "#D4B47A",
  blockOnAmber: "#1B1406",
  blockMintBg: "#1B3329",
  blockMintFg: "#6CE0B0",
  blockMintSub: "#93CCB3",
  blockGreenBg: "#48C995",
  blockGreenFg: "#0B1914",
  blockGreenSub: "#153A2B",
  macroProtein: "#48C995",
  macroCarbs: "#F3B23C",
  macroFat: "#B599DA",
  macroFiber: "#7DB4F5",
  macroTrack: "#27312C",
  toggleInactive: "#3B4A42",
  toggleThumb: "#F0F5F2",
  skeleton: "#27312C",
  sheetHandle: "#46554E",
  scrim: "rgba(0, 0, 0, 0.52)",
  blurTint: "dark",
  blurIntensity: 18,
  statusBarStyle: "light",
  keyboardAppearance: "dark",
  shadowColor: "#000000",
  surfaceShadow: "0px 2px 10px rgba(0, 0, 0, 0.28)",
  cardShadow: "0px 4px 16px rgba(0, 0, 0, 0.34)",
  elevatedShadow: "0px 16px 38px rgba(0, 0, 0, 0.52)",
  floatShadow: "0px 10px 24px rgba(0, 0, 0, 0.48)",
  thumbShadow: "0px 1px 3px rgba(0, 0, 0, 0.38)",
  categories: {
    breakfast: { text: "#F6C86E", bg: "#332814", border: "#57431F", dot: "#F3B23C" },
    lunch: { text: "#6CE0B0", bg: "#1B3329", border: "#2B5644", dot: "#48C995" },
    dinner: { text: "#CEB7EA", bg: "#2B2436", border: "#493C5E", dot: "#B599DA" },
    snack: { text: "#CBD7D0", bg: "#242D29", border: "#3A4741", dot: "#9AA9A1" },
    drink: { text: "#8EC1FA", bg: "#19293D", border: "#2B4666", dot: "#7DB4F5" },
  },
  analytics: {
    overTarget: "#F28B7D",
    overTargetSoft: "#361D1A",
    underTarget: "#F4B956",
    underTargetSoft: "#332613",
    onTarget: "#48C995",
    onTargetSoft: "#172E24",
    noData: "#303C36",
    gridLine: "#2A3430",
    targetLine: "#48C995",
  },
};

export const THEME_PALETTES: Record<ResolvedTheme, ThemePalette> = {
  light: LIGHT_PALETTE,
  dark: DARK_PALETTE,
};

export function getThemePalette(scheme: ResolvedTheme): ThemePalette {
  return scheme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
}

export function resolveThemeScheme(
  preference: ThemePreference,
  systemScheme: "light" | "dark" | "unspecified" | null | undefined
): ResolvedTheme {
  if (preference === "dark") return "dark";
  if (preference === "light") return "light";
  return systemScheme === "dark" ? "dark" : "light";
}

/**
 * Returns the exact radius needed for a circle centered at (originX, originY)
 * to cover the farthest corner of a viewport sized (width, height).
 */
export function computeCircularRevealRadius(
  originX: number,
  originY: number,
  width: number,
  height: number
): number {
  const safeW = Math.max(1, Number.isFinite(width) ? width : 1);
  const safeH = Math.max(1, Number.isFinite(height) ? height : 1);
  const safeX = Number.isFinite(originX) ? Math.max(0, Math.min(safeW, originX)) : safeW / 2;
  const safeY = Number.isFinite(originY) ? Math.max(0, Math.min(safeH, originY)) : safeH / 2;
  const dx = Math.max(safeX, safeW - safeX);
  const dy = Math.max(safeY, safeH - safeY);
  return Math.ceil(Math.hypot(dx, dy));
}

export const THEME_REVEAL_DURATION_MS = 250;

/**
 * Converts a 6-digit hex color to an "R G B" string for Tailwind/NativeWind CSS variables.
 */
export function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return "0 0 0";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

export function buildCssVarMap(palette: ThemePalette): Record<string, string> {
  return {
    "--bl-canvas": hexToRgbTriplet(palette.canvas),
    "--bl-card": hexToRgbTriplet(palette.card),
    "--bl-card-2": hexToRgbTriplet(palette.card2),
    "--bl-ink": hexToRgbTriplet(palette.ink),
    "--bl-ink-2": hexToRgbTriplet(palette.ink2),
    "--bl-muted": hexToRgbTriplet(palette.muted),
    "--bl-line": hexToRgbTriplet(palette.line),
    "--bl-line-2": hexToRgbTriplet(palette.line2),
    "--bl-selected": hexToRgbTriplet(palette.selected),
    "--bl-selected-line": hexToRgbTriplet(palette.selectedLine),
    "--bl-primary": hexToRgbTriplet(palette.primary),
    "--bl-primary-dark": hexToRgbTriplet(palette.primaryDark),
    "--bl-primary-light": hexToRgbTriplet(palette.primaryLight),
    "--bl-primary-text": hexToRgbTriplet(palette.primaryText),
    "--bl-on-primary": hexToRgbTriplet(palette.onPrimary),
    "--bl-good": hexToRgbTriplet(palette.good),
    "--bl-good-soft": hexToRgbTriplet(palette.goodSoft),
    "--bl-bad": hexToRgbTriplet(palette.bad),
    "--bl-bad-soft": hexToRgbTriplet(palette.badSoft),
    "--bl-bad-solid": hexToRgbTriplet(palette.badSolid),
    "--bl-on-bad-solid": hexToRgbTriplet(palette.onBadSolid),
    "--bl-warn": hexToRgbTriplet(palette.warn),
    "--bl-warn-soft": hexToRgbTriplet(palette.warnSoft),
    "--bl-info": hexToRgbTriplet(palette.info),
    "--bl-info-soft": hexToRgbTriplet(palette.infoSoft),
    "--bl-block-mist": hexToRgbTriplet(palette.blockMistBg),
    "--bl-block-amber": hexToRgbTriplet(palette.blockAmberSolid),
    "--bl-block-amber-bg": hexToRgbTriplet(palette.blockAmberBg),
    "--bl-block-amber-fg": hexToRgbTriplet(palette.blockAmberFg),
    "--bl-block-on-amber": hexToRgbTriplet(palette.blockOnAmber),
    "--bl-block-mint": hexToRgbTriplet(palette.blockMintBg),
    "--bl-block-on-mint": hexToRgbTriplet(palette.blockMintFg),
    "--bl-accent-sage": hexToRgbTriplet(palette.scheme === "dark" ? "#CBD7D0" : "#3d4a43"),
    "--bl-accent-sage-dark": hexToRgbTriplet(palette.scheme === "dark" ? "#F0F5F2" : "#2e3a33"),
    "--bl-accent-amber": hexToRgbTriplet(palette.warn),
    "--bl-neutral-dark": hexToRgbTriplet(palette.ink),
  };
}

/**
 * Legacy static light-theme Colors export preserved for existing static callers.
 * Prefer `useTheme().colors` in rendered components so dark mode stays reactive.
 */
export const Colors = {
  primary: {
    DEFAULT: LIGHT_PALETTE.primary,
    dark: LIGHT_PALETTE.primaryDark,
    light: LIGHT_PALETTE.primaryLight,
    subtle: LIGHT_PALETTE.primarySubtle,
    glow: LIGHT_PALETTE.primaryGlow,
  },
  secondary: {
    DEFAULT: LIGHT_PALETTE.card2,
    soft: LIGHT_PALETTE.card2,
  },
  accent: {
    teal: LIGHT_PALETTE.info,
    tealDark: "#1f4a80",
  },
  neutral: {
    dark: "#121a16",
    darkSubtle: "#2e3a33",
    muted: LIGHT_PALETTE.muted,
    border: LIGHT_PALETTE.line2,
    borderLight: LIGHT_PALETTE.line,
    bgPage: LIGHT_PALETTE.canvas,
    bgCard: LIGHT_PALETTE.card,
  },
} as const;

/**
 * Weight keys are typographic roles. Urbanist reads heavy at large sizes, so
 * `black` (used for display figures and page titles) maps to Bold rather than
 * a literal 900: the reference language is confident, not shouty.
 */
export const Fonts = {
  regular: "Urbanist-Regular",
  medium: "Urbanist-Medium",
  semibold: "Urbanist-SemiBold",
  bold: "Urbanist-Bold",
  extrabold: "Urbanist-ExtraBold",
  black: "Urbanist-Bold",
} as const;
