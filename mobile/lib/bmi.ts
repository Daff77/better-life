import { getCurrentLanguage, translate, type AppLanguage } from "@/lib/i18n";

export function calculateBmi(weightKg: number, heightCm: number): number | null {
  if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300 ||
      !Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
    return null;
  }
  return weightKg * 10_000 / (heightCm * heightCm);
}

// https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html
export function bmiCategory(
  bmi: number | null,
  age: number | null,
  lang: AppLanguage = getCurrentLanguage()
): string | null {
  if (bmi === null || age === null || age < 20 || age > 100) return null;
  if (bmi < 18.5) return translate(lang, "bmi.underweight");
  if (bmi < 25) return translate(lang, "bmi.healthy");
  if (bmi < 30) return translate(lang, "bmi.overweight");
  return translate(lang, "bmi.obese");
}
