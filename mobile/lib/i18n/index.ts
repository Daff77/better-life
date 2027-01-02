import { useCallback } from "react";
import { getCurrentLanguage, usePreferencesStore } from "@/stores/usePreferencesStore";
import { coreId, coreEn } from "./slices/core";
import { cookingId, cookingEn } from "./slices/cooking";
import { communityId, communityEn } from "./slices/community";
import { mainScreensId, mainScreensEn } from "./slices/mainScreens";
import { secondaryScreensId, secondaryScreensEn } from "./slices/secondaryScreens";
import { streakId, streakEn } from "./slices/streak";
import type { AppLanguage, TranslationParams } from "./types";

const idDict = {
  ...coreId,
  ...cookingId,
  ...communityId,
  ...mainScreensId,
  ...secondaryScreensId,
  ...streakId,
} as const;

export type TranslationKey = keyof typeof idDict;

const enDict: Record<TranslationKey, string> = {
  ...coreEn,
  ...cookingEn,
  ...communityEn,
  ...mainScreensEn,
  ...secondaryScreensEn,
  ...streakEn,
};

export const TRANSLATIONS: Record<AppLanguage, Record<TranslationKey, string>> = {
  id: idDict,
  en: enDict,
};

export { getCurrentLanguage };
export type { AppLanguage, TranslationParams };

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      return String(params[key]);
    }
    return match;
  });
}

export function translate(
  lang: AppLanguage,
  key: TranslationKey,
  params?: TranslationParams
): string {
  const dict = TRANSLATIONS[lang] ?? TRANSLATIONS.id;
  const raw = dict[key] ?? TRANSLATIONS.id[key] ?? key;
  return interpolate(raw, params);
}

export function t(key: TranslationKey, params?: TranslationParams): string {
  return translate(getCurrentLanguage(), key, params);
}

export function getLocaleTag(lang: AppLanguage = getCurrentLanguage()): "id-ID" | "en-US" {
  return lang === "en" ? "en-US" : "id-ID";
}

export function formatNumber(value: number, lang: AppLanguage = getCurrentLanguage()): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toLocaleString(getLocaleTag(lang));
}

export function formatDecimal(
  value: number,
  digits = 1,
  lang: AppLanguage = getCurrentLanguage()
): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString(getLocaleTag(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function formatCurrencyIdr(
  amount: number,
  lang: AppLanguage = getCurrentLanguage()
): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString(getLocaleTag(lang))}`;
}

export function useTranslation() {
  const language = usePreferencesStore((state) => state.preferences.language);
  const setLanguage = usePreferencesStore((state) => state.setLanguage);

  const tr = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      translate(language, key, params),
    [language]
  );

  return {
    language,
    localeTag: getLocaleTag(language),
    setLanguage,
    t: tr,
  };
}
