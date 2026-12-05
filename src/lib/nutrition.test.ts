import { describe, expect, it } from "vitest";
import { CATEGORY_FILTERS, LEGACY_RECIPES, RECIPES } from "../data/catalog";
import { emptyState } from "./state";
import { setMeal, logMeal } from "./plan";
import { cardCalories, displayNutrition, nutritionForIngredient, nutritionForRecipe, weekNutrition } from "./nutrition";
import { slotKey } from "./dates";
import { MEAL_TYPES, type Recipe } from "../types";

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

const CAJUN_RECIPES: Record<string, { type: Recipe["type"]; categories: string[]; nutrition: number[] }> = {
  "red-beans-rice": { type: "Dinner", categories: ["Meal Prep"], nutrition: [626.35, 23.515, 82.07, 22.705, 9.96, 1582.7] },
  "crock-cajun-gumbo": {
    type: "Dinner",
    categories: ["Crock-Pot", "Meal Prep"],
    nutrition: [662.85, 36.9, 64.525, 28.535, 5.055, 1594.7],
  },
  "cajun-jambalaya": { type: "Dinner", categories: ["Meal Prep"], nutrition: [601.4, 30.425, 59.905, 26.835, 5.675, 1490.2] },
  "shrimp-etouffee": { type: "Dinner", categories: ["Gourmet"], nutrition: [504.15, 37.01, 59.21, 13.14, 2.855, 1077.2] },
  "blackened-catfish": {
    type: "Dinner",
    categories: ["Quick & Easy", "Blackstone & Air Fryer"],
    nutrition: [488, 26.3, 40.5, 24.8, 4.65, 945],
  },
  "cajun-shrimp-pasta": {
    type: "Dinner",
    categories: ["Quick & Easy", "Pasta Night"],
    nutrition: [799.3, 46.8, 73.2125, 35.925, 5.465, 1424.55],
  },
  "andouille-dirty-rice": {
    type: "Lunch",
    categories: ["Quick & Easy", "Meal Prep"],
    nutrition: [556.45, 24.05, 52.34, 26.91, 2.495, 1310.7],
  },
  "cajun-shrimp-grits": { type: "Dinner", categories: ["Quick & Easy"], nutrition: [613.75, 39.6075, 42.925, 31.6575, 2.895, 1543.3] },
  "smothered-cajun-chicken": { type: "Dinner", categories: ["Meal Prep"], nutrition: [613.15, 34.785, 61.01, 25.64, 3.405, 1239.2] },
  "andouille-potato-hash": {
    type: "Breakfast",
    categories: ["Blackstone & Air Fryer"],
    nutrition: [628.7, 25.15, 48.34, 37.75, 6.675, 1090.75],
  },
};

describe("cajun recipes", () => {
  it("keeps the existing category chips and loads each new recipe", () => {
    expect(CATEGORY_FILTERS.map((category) => category.label)).toEqual([
      "Crock-Pot",
      "Quick & Easy",
      "Gourmet",
      "Meal Prep",
      "Overnight Oats",
      "Pasta Night",
      "Taco & Burrito Night",
      "Blackstone & Air Fryer",
    ]);
    expect(RECIPES).toHaveLength(106);

    for (const [id, spec] of Object.entries(CAJUN_RECIPES)) {
      const recipe = RECIPES.find((item) => item.id === id);
      expect(recipe, id).toBeTruthy();
      expect(MEAL_TYPES).toContain(recipe?.type);
      expect(recipe?.type).toBe(spec.type);
      expect(recipe?.servings).toBe(1);
      const labels = CATEGORY_FILTERS.filter((category) => category.ids.has(id)).map((category) => category.label);
      expect(labels).toEqual(spec.categories);

      const perServing = nutritionForRecipe(recipe!).map((value) => value / (recipe?.servings || 1));
      spec.nutrition.forEach((value, index) => {
        expect(perServing[index], `${id} nutrient ${index}`).toBeCloseTo(value, 2);
      });
      expect(perServing[0]).toBeGreaterThan(400);
      expect(perServing[1]).toBeGreaterThan(15);
    }
  });
});
