import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DARK_PALETTE,
  LIGHT_PALETTE,
  THEME_REVEAL_DURATION_MS,
  buildCssVarMap,
  computeCircularRevealRadius,
  getThemePalette,
  hexToRgbTriplet,
  resolveThemeScheme,
} from "../../constants/Theme";
import { UserPreferencesSchema } from "../schemas";
import { translate } from "../i18n";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function readMobile(relPath: string): string {
  return fs.readFileSync(path.join(MOBILE_ROOT, relPath), "utf8");
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((idx) => {
    const channel = parseInt(clean.slice(idx, idx + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const [l1, l2] = [relativeLuminance(fg), relativeLuminance(bg)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

describe("Theme tokens, contrast, CSS parity, persistence, and circular reveal", () => {
  it("preserves exact Better Life light colors and implements requested charcoal dark colors", () => {
    assert.equal(LIGHT_PALETTE.canvas.toLowerCase(), "#edf1ee");
    assert.equal(LIGHT_PALETTE.card.toLowerCase(), "#fbfdfc");
    assert.equal(LIGHT_PALETTE.ink.toLowerCase(), "#20382e");
    assert.equal(LIGHT_PALETTE.muted.toLowerCase(), "#56605a");
    assert.equal(LIGHT_PALETTE.primary.toLowerCase(), "#0e7a52");
    assert.equal(LIGHT_PALETTE.line.toLowerCase(), "#e6eae7");

    assert.equal(DARK_PALETTE.canvas.toUpperCase(), "#121615");
    assert.equal(DARK_PALETTE.card.toUpperCase(), "#1D2421");
    assert.equal(DARK_PALETTE.ink.toUpperCase(), "#F0F5F2");
    assert.equal(DARK_PALETTE.muted.toUpperCase(), "#A3B3AA");
    assert.equal(DARK_PALETTE.primary.toUpperCase(), "#48C995");
    assert.equal(DARK_PALETTE.line.toUpperCase(), "#303C36");

    assert.equal(getThemePalette("light"), LIGHT_PALETTE);
    assert.equal(getThemePalette("dark"), DARK_PALETTE);
  });

  it("clears WCAG AA (>= 4.5:1) contrast on core dark-mode text, accent, status, and button pairs", () => {
    const pairs: Array<[string, string, string]> = [
      ["ink on canvas", DARK_PALETTE.ink, DARK_PALETTE.canvas],
      ["ink on card", DARK_PALETTE.ink, DARK_PALETTE.card],
      ["ink2 on card", DARK_PALETTE.ink2, DARK_PALETTE.card],
      ["muted on canvas", DARK_PALETTE.muted, DARK_PALETTE.canvas],
      ["muted on card", DARK_PALETTE.muted, DARK_PALETTE.card],
      ["muted on card2", DARK_PALETTE.muted, DARK_PALETTE.card2],
      ["primary on canvas", DARK_PALETTE.primary, DARK_PALETTE.canvas],
      ["primary on card", DARK_PALETTE.primary, DARK_PALETTE.card],
      ["onPrimary on primary", DARK_PALETTE.onPrimary, DARK_PALETTE.primary],
      ["primaryText on selected", DARK_PALETTE.primaryText, DARK_PALETTE.selected],
      ["good on goodSoft", DARK_PALETTE.good, DARK_PALETTE.goodSoft],
      ["bad on badSoft", DARK_PALETTE.bad, DARK_PALETTE.badSoft],
      ["onBadSolid on badSolid", DARK_PALETTE.onBadSolid, DARK_PALETTE.badSolid],
      ["warn on warnSoft", DARK_PALETTE.warn, DARK_PALETTE.warnSoft],
      ["info on infoSoft", DARK_PALETTE.info, DARK_PALETTE.infoSoft],
      ["blockMistFg on blockMistBg", DARK_PALETTE.blockMistFg, DARK_PALETTE.blockMistBg],
      ["blockAmberFg on blockAmberBg", DARK_PALETTE.blockAmberFg, DARK_PALETTE.blockAmberBg],
      ["blockMintFg on blockMintBg", DARK_PALETTE.blockMintFg, DARK_PALETTE.blockMintBg],
      ["blockGreenFg on blockGreenBg", DARK_PALETTE.blockGreenFg, DARK_PALETTE.blockGreenBg],
      ["breakfast text on bg", DARK_PALETTE.categories.breakfast.text, DARK_PALETTE.categories.breakfast.bg],
      ["lunch text on bg", DARK_PALETTE.categories.lunch.text, DARK_PALETTE.categories.lunch.bg],
      ["dinner text on bg", DARK_PALETTE.categories.dinner.text, DARK_PALETTE.categories.dinner.bg],
      ["snack text on bg", DARK_PALETTE.categories.snack.text, DARK_PALETTE.categories.snack.bg],
      ["drink text on bg", DARK_PALETTE.categories.drink.text, DARK_PALETTE.categories.drink.bg],
    ];

    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg);
      assert.ok(ratio >= 4.5, `Expected ${label} (${fg} on ${bg}) >= 4.5:1, got ${ratio.toFixed(2)}:1`);
    }
  });

  it("keeps global.css variables in exact parity with Theme.ts light and dark palettes", () => {
    const css = readMobile("styles/global.css");
    const lightVars = buildCssVarMap(LIGHT_PALETTE);
    const darkVars = buildCssVarMap(DARK_PALETTE);

    assert.equal(hexToRgbTriplet("#121615"), "18 22 21");
    assert.equal(hexToRgbTriplet("#48C995"), "72 201 149");

    const mediaBlockMatch = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}\s*\}/);
    assert.ok(mediaBlockMatch, "global.css must define @media (prefers-color-scheme: dark) { :root { ... } } for NativeWind");
    const darkClassMatch = css.match(/\.dark\s*\{([\s\S]*?)\}/);
    assert.ok(darkClassMatch, "global.css must define .dark override for web");
    const lightClassMatch = css.match(/\.light\s*\{([\s\S]*?)\}/);
    assert.ok(lightClassMatch, "global.css must define .light override for web");

    for (const [key, value] of Object.entries(lightVars)) {
      assert.ok(lightClassMatch[1].includes(`${key}: ${value};`), `Missing ${key}: ${value} in .light`);
      assert.ok(css.includes(`${key}: ${value};`), `Missing ${key}: ${value} in :root`);
    }
    for (const [key, value] of Object.entries(darkVars)) {
      assert.ok(mediaBlockMatch[1].includes(`${key}: ${value};`), `Missing ${key}: ${value} in @media dark`);
      assert.ok(darkClassMatch[1].includes(`${key}: ${value};`), `Missing ${key}: ${value} in .dark`);
    }
  });

  it("defaults theme preference to follow system and resolves all combinations immediately", () => {
    const parsed = UserPreferencesSchema.parse({});
    assert.equal(parsed.theme, "system");

    assert.equal(resolveThemeScheme("light", "dark"), "light");
    assert.equal(resolveThemeScheme("light", "light"), "light");
    assert.equal(resolveThemeScheme("dark", "light"), "dark");
    assert.equal(resolveThemeScheme("dark", "dark"), "dark");
    assert.equal(resolveThemeScheme("system", "dark"), "dark");
    assert.equal(resolveThemeScheme("system", "light"), "light");
    assert.equal(resolveThemeScheme("system", null), "light");
    assert.equal(resolveThemeScheme("system", "unspecified"), "light");
  });

  it("persists theme preference across reloads via usePreferencesStore", async () => {
    const memory = new Map<string, string>();
    const prevWindow = (globalThis as any).window;
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => memory.get(k) ?? null,
        setItem: (k: string, v: string) => {
          memory.set(k, v);
        },
        removeItem: (k: string) => {
          memory.delete(k);
        },
      },
    };

    try {
      const { usePreferencesStore } = await import("../../stores/usePreferencesStore");
      assert.equal(UserPreferencesSchema.parse({}).theme, "system");

      usePreferencesStore.getState().setTheme("dark");
      assert.equal(usePreferencesStore.getState().preferences.theme, "dark");

      // Simulate cold start hydration
      usePreferencesStore.setState({
        preferences: { ...usePreferencesStore.getState().preferences, theme: "light" },
        isHydrated: false,
      });
      await usePreferencesStore.getState().hydratePreferences();
      assert.equal(usePreferencesStore.getState().preferences.theme, "dark");

      usePreferencesStore.getState().setTheme("system");
      assert.equal(usePreferencesStore.getState().preferences.theme, "system");
    } finally {
      (globalThis as any).window = prevWindow;
    }
  });

  it("computes circular reveal radius reaching the farthest viewport corner", () => {
    assert.equal(THEME_REVEAL_DURATION_MS, 250);

    // Origin at top-left reaches bottom-right corner
    const fromTopLeft = computeCircularRevealRadius(0, 0, 400, 800);
    assert.ok(fromTopLeft >= Math.hypot(400, 800));

    // Origin at center is strictly smaller than from a corner
    const fromCenter = computeCircularRevealRadius(200, 400, 400, 800);
    assert.equal(fromCenter, Math.ceil(Math.hypot(200, 400)));
    assert.ok(fromCenter < fromTopLeft);

    // Origin near top-right reaches bottom-left
    const fromTopRight = computeCircularRevealRadius(360, 120, 400, 800);
    assert.equal(fromTopRight, Math.ceil(Math.hypot(360, 680)));

    // Out-of-bounds or invalid inputs clamp safely
    const safeClamped = computeCircularRevealRadius(-50, 9999, 390, 844);
    assert.ok(Number.isFinite(safeClamped) && safeClamped >= Math.hypot(390, 844));
  });

  it("provides bilingual Appearance/Tampilan labels in Indonesian and English", () => {
    assert.equal(translate("id", "settings.appearance"), "Tampilan");
    assert.equal(translate("id", "settings.appearanceLight"), "Terang");
    assert.equal(translate("id", "settings.appearanceDark"), "Gelap");
    assert.equal(translate("id", "settings.appearanceSystem"), "Sistem");

    assert.equal(translate("en", "settings.appearance"), "Appearance");
    assert.equal(translate("en", "settings.appearanceLight"), "Light");
    assert.equal(translate("en", "settings.appearanceDark"), "Dark");
    assert.equal(translate("en", "settings.appearanceSystem"), "System");
  });

  it("wires ThemeProvider with single-tree rendering, reduced motion, View Transitions, and Settings", () => {
    const providerSrc = readMobile("components/ThemeProvider.tsx");
    const settingsSrc = readMobile("app/(app)/settings.tsx");
    const rootLayoutSrc = readMobile("app/_layout.tsx");

    assert.ok(rootLayoutSrc.includes("<ThemeProvider>"), "RootLayout must wrap app in ThemeProvider");
    assert.ok(providerSrc.includes("useReducedMotion"), "ThemeProvider must honor reduced motion");
    assert.ok(providerSrc.includes("startViewTransition"), "ThemeProvider must use Web View Transitions API when available");
    assert.ok(providerSrc.includes("computeCircularRevealRadius"), "ThemeProvider must compute radius to farthest corner");
    assert.ok(providerSrc.includes("matchMedia"), "ThemeProvider must respond immediately to web system theme changes");
    assert.ok(providerSrc.includes("Appearance.addChangeListener"), "ThemeProvider must respond immediately to native system theme changes");
    assert.equal(
      (providerSrc.match(/\{children\}/g) ?? []).length,
      1,
      "ThemeProvider must mount {children} exactly once (no duplicate screen mounts)"
    );

    assert.ok(settingsSrc.includes("useTheme()"), "SettingsScreen must consume useTheme()");
    assert.ok(settingsSrc.includes('t("settings.appearance")'));
    assert.ok(settingsSrc.includes('t("settings.appearanceLight")'));
    assert.ok(settingsSrc.includes('t("settings.appearanceDark")'));
    assert.ok(settingsSrc.includes('t("settings.appearanceSystem")'));
    assert.ok(settingsSrc.includes("setTheme(next, origin)"), "SettingsScreen must pass tapped origin to setTheme");
  });
});
