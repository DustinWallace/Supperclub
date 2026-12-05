import { describe, expect, it } from "vitest";
import { LEGACY_RECIPES, RECIPES } from "../data/catalog";
import { emptyState } from "./state";
import { setMeal, logMeal } from "./plan";
import { cardCalories, displayNutrition, nutritionForIngredient, nutritionForRecipe, weekNutrition } from "./nutrition";
import { slotKey } from "./dates";
import type { Recipe } from "../types";

const oats: Recipe = {
  id: "oats-test",
  name: "Test Oats",
  type: "Breakfast",
  minutes: 10,
  servings: 1,
  ingredients: ["0.5 cup rolled oats", "0.75 cup milk", "0.5 cup mixed berries", "1 tbsp peanut butter"],
  steps: ["Stir."],
};

describe("nutrition", () => {
  it("sums a recipe from its ingredient estimates", () => {
    const totals = nutritionForRecipe(oats);
    expect(totals[0]).toBeCloseTo(371.5);
    expect(totals[1]).toBeCloseTo(15);
    expect(totals[2]).toBeCloseTo(48);
    expect(totals[3]).toBeCloseTo(15);
    expect(totals[4]).toBeCloseTo(7.5);
    expect(totals[5]).toBeCloseTo(162.25);
    expect(displayNutrition(totals[0], 0)).toBe("372 kcal");
    expect(displayNutrition(5756, 0)).toBe("5,756 kcal");
    expect(displayNutrition(377.24, 1)).toBe("377.2 g");
  });

  it("keeps planned and logged totals separate", () => {
    const monday = new Date(2026, 10, 30);
    const key = slotKey(monday, "Lunch");
    const recipes = { [oats.id]: oats };
    let state = setMeal(emptyState(), key, oats.id, 2, recipes);
    state = logMeal(state, key, oats.id, 1);
    state = {
      ...state,
      foodLog: {
        "2026-11-30": { out: { name: "Restaurant bowl", values: [500, 20, 40, 10, 2, 800] } },
      },
    };

    const report = weekNutrition(state, monday, recipes);
    expect(report.planned[0]).toBeCloseTo(743);
    expect(report.logged[0]).toBeCloseTo(871.5);
    expect(report.logCount).toBe(2);
    expect(report.days[0].planned[0].servings).toBe(2);
    expect(report.days[0].planned[0].eaten).toBe(1);
    expect(report.days[1].planned).toHaveLength(0);
  });

  it("leaves a planned meal out of the logged total until it is marked eaten", () => {
    const monday = new Date(2026, 10, 30);
    const key = slotKey(monday, "Dinner");
    const recipes = { [oats.id]: oats };
    const state = setMeal(emptyState(), key, oats.id, 1, recipes);
    const report = weekNutrition(state, monday, recipes);
    expect(report.planned[0]).toBeCloseTo(371.5);
    expect(report.logged[0]).toBe(0);
    expect(report.logCount).toBe(0);
  });

  it("leaves link imports unmarked until nutrition is calculated", () => {
    expect(
      cardCalories({
        ...oats,
        fromLink: true,
        imported: true,
        nutrition: [null, null, null, null, null, null],
      }),
    ).toBe("Nutrition not calculated yet");
  });

  it("has an estimate for every built-in ingredient", () => {
    for (const recipe of [...RECIPES, ...LEGACY_RECIPES]) {
      for (const ingredient of recipe.ingredients) {
        expect(() => nutritionForIngredient(ingredient), `${recipe.id}: ${ingredient}`).not.toThrow();
      }
    }
  });
});
