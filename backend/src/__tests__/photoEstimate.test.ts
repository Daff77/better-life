import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateSchema } from "../routes/assistant.js";

const food = {
  title: "Tempe", portion: "1 potong", calories: 90,
  proteinGrams: 7, carbsGrams: 4, fatGrams: 4,
};
const meal = {
  ...food, portion: "2 potong", calories: 180, proteinGrams: 14, carbsGrams: 8, fatGrams: 8,
  calorieMin: 160, calorieMax: 210, notes: "",
};

test("photo response keeps a consistent breakdown and supports aggregate-only results", () => {
  assert.deepEqual(estimateSchema.parse(meal), meal);
  const result = { ...meal, items: [food, food] };
  assert.deepEqual(estimateSchema.parse(result), result);
});

test("unusable breakdowns never replace a valid aggregate or rescue an invalid one", () => {
  for (const items of [[food], [food, { ...food, calories: 900 }], [food, { ...food, title: "" }]]) {
    assert.deepEqual(estimateSchema.parse({ ...meal, items }), meal);
  }
  assert.equal(estimateSchema.safeParse({ ...meal, calorieMax: 100, items: [food, food] }).success, false);
});
