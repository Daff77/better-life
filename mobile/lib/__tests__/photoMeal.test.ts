import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { photoItems, summarizePhoto, type PhotoEstimate } from "../photoMeal";

const rice = { title: "Nasi", portion: "1 mangkuk", calories: 223, proteinGrams: 5, carbsGrams: 52, fatGrams: 1 };
const chicken = { title: "Ayam", portion: "1 potong", calories: 300, proteinGrams: 24, carbsGrams: 10, fatGrams: 16 };
const plate: PhotoEstimate = {
  title: "Nasi ayam", portion: "1 piring", notes: "", calories: 523, calorieMin: 430, calorieMax: 560,
  proteinGrams: 29, carbsGrams: 62, fatGrams: 17,
};

describe("Photo meal review", () => {
  it("supports existing responses without a breakdown", () => {
    const items = photoItems(plate);
    assert.equal(items.length, 1);
    assert.equal(summarizePhoto(items, "1")?.calories, 523);
  });

  it("counts the breakdown once and preserves serving values when multiplying", () => {
    const items = photoItems({ ...plate, items: [rice, chicken] });
    assert.deepEqual(summarizePhoto(items, "1,5"), {
      quantity: 1.5, baseCalories: 523, calories: 785,
      proteinGrams: 43.5, carbsGrams: 93, fatGrams: 25.5,
    });
    assert.equal(summarizePhoto([{ ...items[1], quantity: "0,5" }], "2")?.calories, 300);
  });

  it("never silently substitutes a serving for an empty or invalid edit", () => {
    const items = photoItems(plate);
    for (const quantity of ["", "-1", "0", "21", "1e2", "abc"]) {
      assert.equal(summarizePhoto(items, quantity), null);
      assert.equal(summarizePhoto([{ ...items[0], quantity }], "1"), null);
    }
    assert.equal(summarizePhoto([], "1"), null);
    assert.equal(summarizePhoto([{ ...items[0], title: "  " }], "1"), null);
    assert.equal(summarizePhoto([{ ...items[0], proteinGrams: "" }], "1"), null);
  });
});
