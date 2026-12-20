import { ageOn, birthDateKey } from "@better-life/shared";

export interface BirthDateValue {
  day: number;
  month: string;
  year: number;
}

export const BIRTH_MONTH_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  shortLabel: string;
  number: number;
}> = [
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

export function formatBirthMonthId(month: string): string {
  const clean = String(month || "").trim().toLowerCase();
  const matched = BIRTH_MONTH_OPTIONS.find(
    (item) => item.value.toLowerCase() === clean || item.label.toLowerCase() === clean
  );
  return matched ? matched.label : String(month || "Juni");
}

export function formatBirthDateId(birthDate?: Partial<BirthDateValue> | null): string {
  if (!birthDate || !birthDate.day || !birthDate.month || !birthDate.year) {
    return "Belum diatur";
  }
  return `${birthDate.day} ${formatBirthMonthId(birthDate.month)} ${birthDate.year}`;
}

export function daysInBirthMonth(month: string, year: number): number {
  const clean = String(month || "").trim().toLowerCase();
  const matched = BIRTH_MONTH_OPTIONS.find(
    (item) => item.value.toLowerCase() === clean || item.label.toLowerCase() === clean
  );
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
  referenceDate: Date = new Date()
): BirthDateValidationResult {
  const matchedMonth = BIRTH_MONTH_OPTIONS.find(
    (item) =>
      item.value.toLowerCase() === String(input.month || "").trim().toLowerCase() ||
      item.label.toLowerCase() === String(input.month || "").trim().toLowerCase()
  );
  if (!matchedMonth) {
    return { valid: false, error: "Pilih bulan lahir yang valid." };
  }
  if (!Number.isInteger(input.year) || input.year < 1920 || input.year > referenceDate.getFullYear()) {
    return {
      valid: false,
      error: `Tahun lahir harus antara 1920 dan ${referenceDate.getFullYear()}.`,
    };
  }
  if (!Number.isInteger(input.day) || input.day < 1) {
    return { valid: false, error: "Tanggal lahir tidak valid." };
  }

  const normalized: BirthDateValue = {
    day: input.day,
    month: matchedMonth.value,
    year: input.year,
  };

  const key = birthDateKey(normalized);
  if (!key) {
    return {
      valid: false,
      error: `Tanggal ${input.day} ${matchedMonth.label} ${input.year} tidak ada dalam kalender.`,
    };
  }

  const age = ageOn(normalized, referenceDate);
  if (age === null || age < 14 || age > 100) {
    return {
      valid: false,
      error: "Usia berdasarkan tanggal lahir harus antara 14 dan 100 tahun.",
    };
  }

  return {
    valid: true,
    birthDate: normalized,
    dateKey: key,
    age,
  };
}
