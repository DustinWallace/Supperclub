import { describe, expect, it } from "vitest";
import { BUILTIN_BY_ID } from "../data/catalog";
import { addDays, slotKey } from "./dates";
import { nutritionForRecipe } from "./nutrition";
import { groceryView } from "./grocery";
import { applyTemplate, captureWeek, moveMeal, planFiveLunches, setMeal, usualTemplate, weekMeals } from "./plan";
import { emptyState } from "./state";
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

describe("week templates", () => {
  const monday = new Date(2026, 10, 30);

  it("fills empty slots with five lunches and three dinners", () => {
    const next = applyTemplate(emptyState(), monday, usualTemplate(), false, BUILTIN_BY_ID);
    expect(next.meals[slotKey(monday, "Lunch")]).toBe("chicken-bowl");
    expect(next.meals[slotKey(addDays(monday, 4), "Lunch")]).toBe("chicken-bowl");
    expect(next.meals[slotKey(monday, "Dinner")]).toBe("chicken-fries");
    expect(next.meals[slotKey(addDays(monday, 2), "Dinner")]).toBe("meat-pasta");
    expect(next.meals[slotKey(addDays(monday, 4), "Dinner")]).toBe("beef-bowl");
    expect(next.meals[slotKey(monday, "Breakfast")]).toBeUndefined();
    expect(Object.keys(next.meals)).toHaveLength(8);
  });

  it("keeps meals already on the week unless replace is checked", () => {
    let state = setMeal(emptyState(), slotKey(monday, "Breakfast"), "mocha-oats", 1, BUILTIN_BY_ID);
    state = setMeal(state, slotKey(monday, "Lunch"), "steak-bowl", 2, BUILTIN_BY_ID);

    const filled = applyTemplate(state, monday, usualTemplate(), false, BUILTIN_BY_ID);
    expect(filled.meals[slotKey(monday, "Breakfast")]).toBe("mocha-oats");
    expect(filled.meals[slotKey(monday, "Lunch")]).toBe("steak-bowl");
    expect(filled.portions[slotKey(monday, "Lunch")]).toBe(2);
    expect(filled.meals[slotKey(addDays(monday, 1), "Lunch")]).toBe("chicken-bowl");

    const replaced = applyTemplate(state, monday, usualTemplate(), true, BUILTIN_BY_ID);
    expect(replaced.meals[slotKey(monday, "Breakfast")]).toBeUndefined();
    expect(replaced.meals[slotKey(monday, "Lunch")]).toBe("chicken-bowl");
    expect(replaced.portions[slotKey(monday, "Lunch")]).toBe(1);
  });

  it("copies a saved week onto another week", () => {
    const state = setMeal(emptyState(), slotKey(monday, "Breakfast"), "mocha-oats", 2, BUILTIN_BY_ID);
    const saved = captureWeek(state, monday, BUILTIN_BY_ID, " My usual week ");
    expect(saved?.name).toBe("My usual week");
    const nextWeek = addDays(monday, 7);
    const applied = applyTemplate(emptyState(), nextWeek, saved!, false, BUILTIN_BY_ID);
    expect(applied.meals[slotKey(nextWeek, "Breakfast")]).toBe("mocha-oats");
    expect(applied.portions[slotKey(nextWeek, "Breakfast")]).toBe(2);
  });

  it("refuses to overwrite weekday lunches unless asked", () => {
    const state = setMeal(emptyState(), slotKey(monday, "Lunch"), "steak-bowl", 1, BUILTIN_BY_ID);
    const blocked = planFiveLunches(state, monday, "chicken-bowl", 1, false, BUILTIN_BY_ID);
    expect(blocked.ok).toBe(false);
    const replaced = planFiveLunches(state, monday, "chicken-bowl", 1, true, BUILTIN_BY_ID);
    expect(replaced.ok).toBe(true);
    if (replaced.ok) {
      expect(replaced.state.meals[slotKey(addDays(monday, 4), "Lunch")]).toBe("chicken-bowl");
    }
  });
});

describe("moving a meal", () => {
  const monday = new Date(2026, 10, 30);

  it("moves a meal and its servings into an empty slot", () => {
    const from = slotKey(monday, "Lunch");
    const to = slotKey(addDays(monday, 2), "Breakfast");
    let state = setMeal(emptyState(), from, "chicken-bowl", 3, BUILTIN_BY_ID);
    state = { ...state, eaten: { [from]: "chicken-bowl" }, eatenPortions: { [from]: 3 } };

    const next = moveMeal(state, from, to);

    expect(next.meals[to]).toBe("chicken-bowl");
    expect(next.portions[to]).toBe(3);
    expect(next.eaten[to]).toBe("chicken-bowl");
    expect(next.eatenPortions[to]).toBe(3);
    expect(next.meals[from]).toBeUndefined();
    expect(next.portions[from]).toBeUndefined();
    expect(next.eaten[from]).toBeUndefined();
    expect(next.eatenPortions[from]).toBeUndefined();
  });

  it("swaps meals when the other slot is already filled", () => {
    const lunch = slotKey(monday, "Lunch");
    const dinner = slotKey(monday, "Dinner");
    let state = setMeal(emptyState(), lunch, "chicken-bowl", 2, BUILTIN_BY_ID);
    state = setMeal(state, dinner, "chicken-fries", 1, BUILTIN_BY_ID);
    state = {
      ...state,
      eaten: { [lunch]: "chicken-bowl" },
      eatenPortions: { [lunch]: 2 },
      foodLog: { "2026-11-30": { log1: { name: "Snack", values: [1] } } },
    };

    const next = moveMeal(state, lunch, dinner);

    expect(next.meals[lunch]).toBe("chicken-fries");
    expect(next.portions[lunch]).toBe(1);
    expect(next.eaten[lunch]).toBeUndefined();
    expect(next.eatenPortions[lunch]).toBeUndefined();
    expect(next.meals[dinner]).toBe("chicken-bowl");
    expect(next.portions[dinner]).toBe(2);
    expect(next.eaten[dinner]).toBe("chicken-bowl");
    expect(next.eatenPortions[dinner]).toBe(2);
    expect(next.foodLog).toEqual(state.foodLog);
  });

  it("does nothing when a meal is dropped on itself or the slot is empty", () => {
    const lunch = slotKey(monday, "Lunch");
    const state = setMeal(emptyState(), lunch, "chicken-bowl", 1, BUILTIN_BY_ID);
    expect(moveMeal(state, lunch, lunch)).toBe(state);
    expect(moveMeal(state, slotKey(monday, "Breakfast"), lunch)).toBe(state);
  });

  it("keeps the grocery list in step with a moved meal", () => {
    const from = slotKey(monday, "Lunch");
    const to = slotKey(addDays(monday, 1), "Breakfast");
    const state = setMeal(emptyState(), from, "chicken-bowl", 3, BUILTIN_BY_ID);
    const before = groceryView(state, monday, weekMeals(state, monday, BUILTIN_BY_ID));

    const next = moveMeal(state, from, to);
    const after = groceryView(next, monday, weekMeals(next, monday, BUILTIN_BY_ID));

    expect(weekMeals(next, monday, BUILTIN_BY_ID).map((meal) => meal.key)).toEqual([to]);
    expect(after.rows.map((row) => [row.name, row.quantity])).toEqual(
      before.rows.map((row) => [row.name, row.quantity]),
    );
    expect(after.rows.length).toBeGreaterThan(0);
  });
});

describe("replacing a logged meal", () => {
  const monday = new Date(2026, 10, 30);

  it("keeps eaten macros when a logged meal is replaced", () => {
    const recipes = { [oats.id]: oats, "mocha-oats": BUILTIN_BY_ID["mocha-oats"] };
    const key = slotKey(monday, "Breakfast");
    let state = setMeal(emptyState(), key, oats.id, 1, recipes);
    state = { ...state, eaten: { [key]: oats.id }, eatenPortions: { [key]: 1 } };
    const next = setMeal(state, key, "mocha-oats", 1, recipes, () => "moved-log");
    expect(next.eaten[key]).toBeUndefined();
    expect(next.foodLog["2026-11-30"]["moved-log"]).toEqual({
      name: "Test Oats",
      values: nutritionForRecipe(oats),
    });
  });
});
