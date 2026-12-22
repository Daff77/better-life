import type { AppLanguage } from "@/lib/schemas";

export type { AppLanguage };

export type TranslationParams = Record<string, string | number>;

export type LocaleBundle<K extends string> = {
  id: Record<K, string>;
  en: Record<K, string>;
};
