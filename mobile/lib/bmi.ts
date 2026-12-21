export function calculateBmi(weightKg: number, heightCm: number): number | null {
  if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300 ||
      !Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
    return null;
  }
  return weightKg * 10_000 / (heightCm * heightCm);
}

// https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html
export function bmiCategory(bmi: number | null, age: number | null): string | null {
  if (bmi === null || age === null || age < 20 || age > 100) return null;
  if (bmi < 18.5) return "Berat badan kurang";
  if (bmi < 25) return "Berat badan sehat";
  if (bmi < 30) return "Berat badan berlebih";
  return "Obesitas";
}
