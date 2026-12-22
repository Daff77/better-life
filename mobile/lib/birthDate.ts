import { ageOn, birthDateKey } from "@better-life/shared";
import { getCurrentLanguage, translate, type AppLanguage, type TranslationKey } from "@/lib/i18n";

export interface BirthDateValue {
  day: number;
  month: string;
  year: number;
}

export interface BirthMonthOption {
  value: string;
  label: string;
  shortLabel: string;
  number: number;
}

export const BIRTH_MONTH_OPTIONS: ReadonlyArray<BirthMonthOption> = [
  { value: "January", label: "Januari", shortLabel: "Jan", number: 1 },
  { value: "February", label: "Februari", shortLabel: "Feb", number: 2 },
  { value: "March", label: "Maret", shortLabel: "Mar", number: 3 },
  { value: "April", label: "April", shortLabel: "Apr", number: 4 },
  { value: "May", label: "Mei", shortLabel: "Mei", number: 5 },
  { value: "June", label: "Juni", shortLabel: "Jun", number: 6 },
  { value: "July", label: "Juli", shortLabel: "Jul", number: 7 },
  { value: "August", label: "Agustus", shortLabel: "Agt", number: 8 },
  { value: "September", label: "September", shortLabel: "Sep", number: 9 },
  { value: "October", label: "Oktober", shortLabel: "Okt", number: 10 },
  { value: "November", label: "November", shortLabel: "Nov", number: 11 },
  { value: "December", label: "Desember", shortLabel: "Des", number: 12 },
];

export function getBirthMonthOptions(
  lang: AppLanguage = getCurrentLanguage()
): ReadonlyArray<BirthMonthOption> {
  return BIRTH_MONTH_OPTIONS.map((item) => ({
    value: item.value,
    label: translate(lang, `month.${item.number}` as TranslationKey),
    shortLabel: translate(lang, `monthShort.${item.number}` as TranslationKey),
    number: item.number,
  }));
}

function findBirthMonth(month: string): BirthMonthOption | undefined {
  const clean = String(month || "").trim().toLowerCase();
  return BIRTH_MONTH_OPTIONS.find(
    (item) => item.value.toLowerCase() === clean || item.label.toLowerCase() === clean
  );
}

export function formatBirthMonth(
  month: string,
  lang: AppLanguage = getCurrentLanguage()
): string {
  const matched = findBirthMonth(month);
  if (matched) {
    return translate(lang, `month.${matched.number}` as TranslationKey);
  }
  return String(month || translate(lang, "month.6"));
}

export function formatBirthMonthId(month: string): string {
  return formatBirthMonth(month, "id");
}

export function formatBirthDate(
  birthDate?: Partial<BirthDateValue> | null,
  lang: AppLanguage = getCurrentLanguage()
): string {
  if (!birthDate || !birthDate.day || !birthDate.month || !birthDate.year) {
    return translate(lang, "common.notSet");
  }
  return `${birthDate.day} ${formatBirthMonth(birthDate.month, lang)} ${birthDate.year}`;
}

export function formatBirthDateId(birthDate?: Partial<BirthDateValue> | null): string {
  return formatBirthDate(birthDate, "id");
}

export function daysInBirthMonth(month: string, year: number): number {
  const matched = findBirthMonth(month);
  const monthNumber = matched?.number ?? 1;
  if (!Number.isInteger(year) || year < 1900 || year > 2500) {
    return 31;
  }
  return new Date(year, monthNumber, 0).getDate();
}

export type BirthDateValidationResult =
  | {
      valid: true;
      birthDate: BirthDateValue;
      dateKey: string;
      age: number;
    }
  | {
      valid: false;
      error: string;
    };

export function validateBirthDate(
  input: { day: number; month: string; year: number },
  referenceDate: Date = new Date(),
  lang: AppLanguage = getCurrentLanguage()
): BirthDateValidationResult {
  const matchedMonth = findBirthMonth(input.month);
  if (!matchedMonth) {
    return { valid: false, error: translate(lang, "birthDate.invalidMonth") };
  }
  const maxYear = referenceDate.getFullYear();
  if (!Number.isInteger(input.year) || input.year < 1920 || input.year > maxYear) {
    return {
      valid: false,
      error: translate(lang, "birthDate.invalidYear", { maxYear }),
    };
  }
  if (!Number.isInteger(input.day) || input.day < 1) {
    return { valid: false, error: translate(lang, "birthDate.invalidDay") };
  }

  const normalized: BirthDateValue = {
    day: input.day,
    month: matchedMonth.value,
    year: input.year,
  };

  const key = birthDateKey(normalized);
  if (!key) {
    const monthLabel = translate(lang, `month.${matchedMonth.number}` as TranslationKey);
    return {
      valid: false,
      error: translate(lang, "birthDate.nonexistent", {
        day: input.day,
        month: monthLabel,
        year: input.year,
      }),
    };
  }

  const age = ageOn(normalized, referenceDate);
  if (age === null || age < 14 || age > 100) {
    return {
      valid: false,
      error: translate(lang, "birthDate.ageRange"),
    };
  }

  return {
    valid: true,
    birthDate: normalized,
    dateKey: key,
    age,
  };
}
