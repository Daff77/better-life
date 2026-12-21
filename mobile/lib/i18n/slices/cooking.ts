export const cookingId = {
  "cooking.timerDefaultLabel": "Timer memasak",
  "cooking.stepLabel": "Langkah {{step}}",
} as const;

export const cookingEn: Record<keyof typeof cookingId, string> = {
  "cooking.timerDefaultLabel": "Cooking timer",
  "cooking.stepLabel": "Step {{step}}",
};
