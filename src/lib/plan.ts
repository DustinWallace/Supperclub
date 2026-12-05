import { PERSONAL_PLAN } from "../data/catalog";
import { MEAL_TYPES, type AppState, type MealType, type Recipe, type WeekTemplate } from "../types";
import { slotKey, weekDates, weekSlots } from "./dates";
import { recipeNutritionAt } from "./nutrition";
import { plannedServings, validPortion } from "./portions";

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

export function addFoodLog(
  state: AppState,
  day: string,
  name: string,
  values: (number | null)[],
  id: string,
): AppState {
  return {
    ...state,
    foodLog: {
      ...state.foodLog,
      [day]: { ...(state.foodLog[day] ?? {}), [id]: { name, values } },
    },
  };
}

export function saveFoodLog(
  state: AppState,
  day: string,
  id: string,
  name: string,
  values: (number | null)[],
): AppState {
  return addFoodLog(state, day, name, values, id);
}

export function deleteFoodLog(state: AppState, day: string, id: string): AppState {
  const entries = { ...(state.foodLog[day] ?? {}) };
  delete entries[id];
  return { ...state, foodLog: { ...state.foodLog, [day]: entries } };
}

function swapKey<T>(record: Record<string, T>, from: string, to: string): Record<string, T> {
  const next = { ...record };
  const hasFrom = from in record;
  const hasTo = to in record;
  if (hasFrom) next[to] = record[from];
  else delete next[to];
  if (hasTo) next[from] = record[to];
  else delete next[from];
  return next;
}

// Move a meal onto another day and slot. An empty slot receives it.
// A filled slot swaps. Servings and "already eaten" travel with the meal.
export function moveMeal(state: AppState, fromKey: string, toKey: string): AppState {
  if (fromKey === toKey || !(fromKey in state.meals)) return state;
  return {
    ...state,
    meals: swapKey(state.meals, fromKey, toKey),
    portions: swapKey(state.portions, fromKey, toKey),
    eaten: swapKey(state.eaten, fromKey, toKey),
    eatenPortions: swapKey(state.eatenPortions, fromKey, toKey),
  };
}

export function setMeal(
  state: AppState,
  key: string,
  id: string | null,
  servings: number | null,
  recipes: Record<string, Recipe>,
  newId: () => string = () => crypto.randomUUID(),
): AppState {
  let next = state;
  const eatenId = state.eaten[key];
  if (eatenId && (state.meals[key] !== id || !id)) {
    const recipe = recipes[eatenId];
    if (recipe) {
      const amount = state.eatenPortions[key] || plannedServings(state, key, recipe);
      next = addFoodLog(next, key.slice(0, 10), recipe.name, recipeNutritionAt(recipe, amount), newId());
    }
    next = {
      ...next,
      eaten: without(next.eaten, key),
      eatenPortions: without(next.eatenPortions, key),
    };
  }
  if (id && servings) {
    let eatenPortions = next.eatenPortions;
    if (next.eaten[key] === id && eatenPortions[key] === undefined) {
      const recipe = recipes[id];
      if (recipe) eatenPortions = { ...eatenPortions, [key]: plannedServings(state, key, recipe) };
    }
    return {
      ...next,
      meals: { ...next.meals, [key]: id },
      portions: { ...next.portions, [key]: servings },
      eatenPortions,
    };
  }
  return {
    ...next,
    meals: without(next.meals, key),
    portions: without(next.portions, key),
  };
}

export function logMeal(state: AppState, key: string, recipeId: string, servings: number): AppState {
  return {
    ...state,
    eaten: { ...state.eaten, [key]: recipeId },
    eatenPortions: { ...state.eatenPortions, [key]: servings },
  };
}

export function clearMealLog(state: AppState, key: string): AppState {
  return { ...state, eaten: without(state.eaten, key), eatenPortions: without(state.eatenPortions, key) };
}

export function toggleFavorite(state: AppState, id: string): AppState {
  const favorites = { ...state.favorites };
  if (favorites[id]) delete favorites[id];
  else favorites[id] = true;
  return { ...state, favorites };
}

export function weekMeals(state: AppState, weekStart: Date, recipes: Record<string, Recipe>) {
  return weekSlots(weekStart).flatMap((key) => {
    const recipe = recipes[state.meals[key] ?? ""];
    return recipe ? [{ key, recipe, servings: plannedServings(state, key, recipe) }] : [];
  });
}

export function usualTemplate(): WeekTemplate {
  return {
    name: "Five lunches, three dinners",
    meals: PERSONAL_PLAN.map(([day, type, id]) => ({
      index: day * 3 + MEAL_TYPES.indexOf(type),
      id,
      servings: 1,
    })),
  };
}

export function captureWeek(
  state: AppState,
  weekStart: Date,
  recipes: Record<string, Recipe>,
  name: string,
): WeekTemplate | null {
  const trimmed = name.trim();
  const meals = weekSlots(weekStart).flatMap((key, index) => {
    const recipe = recipes[state.meals[key] ?? ""];
    return recipe ? [{ index, id: recipe.id, servings: plannedServings(state, key, recipe) }] : [];
  });
  if (!trimmed || !meals.length) return null;
  return { name: trimmed, meals };
}

export function applyTemplate(
  state: AppState,
  weekStart: Date,
  template: WeekTemplate,
  replace: boolean,
  recipes: Record<string, Recipe>,
  newId: () => string = () => crypto.randomUUID(),
): AppState {
  const keys = weekSlots(weekStart);
  const mealByIndex = new Map(template.meals.map((meal) => [meal.index, meal]));
  let next = state;
  keys.forEach((key, index) => {
    if (!replace && state.meals[key]) return;
    const meal = mealByIndex.get(index);
    if (meal && recipes[meal.id]) next = setMeal(next, key, meal.id, meal.servings, recipes, newId);
    else if (replace && state.meals[key]) next = setMeal(next, key, null, null, recipes, newId);
  });
  return next;
}

export function planFiveLunches(
  state: AppState,
  weekStart: Date,
  recipeId: string,
  servings: number,
  replace: boolean,
  recipes: Record<string, Recipe>,
  newId: () => string = () => crypto.randomUUID(),
): { ok: true; state: AppState } | { ok: false; error: string } {
  if (!recipes[recipeId] || !validPortion(servings)) {
    return { ok: false, error: "Choose a lunch and a serving size." };
  }
  const keys = weekDates(weekStart)
    .slice(0, 5)
    .map((day) => slotKey(day, "Lunch" satisfies MealType));
  if (keys.some((key) => state.meals[key]) && !replace) {
    return { ok: false, error: "This week already has lunches. Select Replace to update all five." };
  }
  let next = state;
  for (const key of keys) next = setMeal(next, key, recipeId, servings, recipes, newId);
  return { ok: true, state: next };
}

export function saveTemplate(state: AppState, id: string, template: WeekTemplate): AppState {
  return { ...state, templates: { ...state.templates, [id]: template } };
}
