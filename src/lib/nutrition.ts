import table from "../data/ingredientNutrition.json";
import { MEAL_TYPES, type AppState, type MealType, type Recipe } from "../types";
import { dateKey, slotKey, weekDates } from "./dates";
import { plannedServings, recipeYield } from "./portions";

export const NUTRIENTS = ["Calories", "Protein", "Carbs", "Fat", "Fiber", "Sodium"] as const;
export const NUTRIENT_UNITS = ["kcal", "g", "g", "g", "g", "mg"];
export const NUTRITION_NOTE =
  "Estimates use typical ingredients and recipe amounts. Brands, substitutions, and portion sizes can change the values.";

const ingredientNutrition = table as Record<string, Record<string, number[]>>;
const pastaShapes = new Set(["fettuccine", "penne", "ziti", "spaghetti", "rigatoni"]);

const ingredientPattern = /^(\d+(?:\.\d+)?) (?:(cup|tbsp|tsp|lb|oz|g|serving|bunch|can|slices) )?(.+)$/;

export function measureIngredient(ingredient: string): { amount: number; unit: string; name: string } {
  const match = ingredient.match(ingredientPattern);
  if (!match) throw new Error(`Could not read ingredient: ${ingredient}`);
  const name = match[3].replace(/^(limes|tortillas|eggs)$/, (word) => word.slice(0, -1));
  return { amount: Number(match[1]), unit: match[2] ?? "", name };
}

export function blankNutrition(): number[] {
  return NUTRIENTS.map(() => 0);
}

export function nutritionForIngredient(ingredient: string): number[] {
  const { amount, unit, name } = measureIngredient(ingredient);
  const estimates = ingredientNutrition[pastaShapes.has(name) ? "pasta" : name];
  const equivalent: [number, string] = unit === "lb" && estimates?.oz ? [16, "oz"] : [1, unit];
  const perUnit = estimates?.[equivalent[1]];
  if (!perUnit) throw new Error(`Missing nutrition estimate for ${ingredient}`);
  return perUnit.map((value) => value * amount * equivalent[0]);
}

export function nutritionForRecipe(recipe: Recipe): number[] {
  return recipe.ingredients
    .map(nutritionForIngredient)
    .reduce((totals, row) => totals.map((value, index) => value + row[index]), blankNutrition());
}

export function recipeNutritionAt(recipe: Recipe, servings: number): (number | null)[] {
  const base = recipe.imported ? (recipe.nutrition ?? blankNutrition().map(() => null)) : nutritionForRecipe(recipe);
  const scale = recipe.imported ? servings : servings / recipeYield(recipe);
  return base.map((value) => (value === null ? null : value * scale));
}

export function nutritionTotals(rows: (number | null)[][]): (number | null)[] {
  if (!rows.length) return blankNutrition();
  return NUTRIENTS.map((_, index) => {
    const known = rows.map((row) => row[index]).filter((value): value is number => value !== null);
    return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
  });
}

export function displayNutrition(value: number, index: number): string {
  const digits = index === 0 || index === 5 ? 0 : 1;
  return `${Number(value.toFixed(digits)).toLocaleString("en-US")} ${NUTRIENT_UNITS[index]}`;
}

export type PlannedMeal = {
  key: string;
  type: MealType;
  recipe: Recipe;
  servings: number;
  eaten: number;
};

export type DayNutrition = {
  date: Date;
  planned: PlannedMeal[];
  manual: { id: string; name: string; values: (number | null)[] }[];
  plannedTotals: (number | null)[];
  loggedTotals: (number | null)[];
};

export function weekNutrition(state: AppState, weekStart: Date, recipes: Record<string, Recipe>) {
  const plannedRows: (number | null)[][] = [];
  const loggedRows: (number | null)[][] = [];
  const days: DayNutrition[] = weekDates(weekStart).map((date) => {
    const planned = MEAL_TYPES.flatMap((type) => {
      const key = slotKey(date, type);
      const recipe = recipes[state.meals[key] ?? ""];
      if (!recipe) return [];
      const servings = plannedServings(state, key, recipe);
      const eaten = state.eaten[key] === recipe.id ? state.eatenPortions[key] || servings : 0;
      return [{ key, type, recipe, servings, eaten }];
    });
    const manual = Object.entries(state.foodLog[dateKey(date)] ?? {}).map(([id, item]) => ({
      id,
      name: item.name,
      values: item.values,
    }));
    const plannedAmounts = planned.map((meal) => recipeNutritionAt(meal.recipe, meal.servings));
    const loggedAmounts = [
      ...planned.filter((meal) => meal.eaten).map((meal) => recipeNutritionAt(meal.recipe, meal.eaten)),
      ...manual.map((item) => item.values),
    ];
    plannedRows.push(...plannedAmounts);
    loggedRows.push(...loggedAmounts);
    return {
      date,
      planned,
      manual,
      plannedTotals: nutritionTotals(plannedAmounts),
      loggedTotals: nutritionTotals(loggedAmounts),
    };
  });
  return {
    days,
    planned: nutritionTotals(plannedRows),
    logged: nutritionTotals(loggedRows),
    logCount: loggedRows.length,
    incomplete: [...plannedRows, ...loggedRows].some((row) => row.includes(null)),
  };
}

export function cardCalories(recipe: Recipe): string {
  if (recipe.fromLink) return "Nutrition not calculated yet";
  if (recipe.imported) {
    const calories = recipe.nutrition?.[0];
    return calories == null ? "Nutrition incomplete" : displayNutrition(calories, 0);
  }
  const servings = recipe.servings || 1;
  return displayNutrition(nutritionForRecipe(recipe)[0] / servings, 0);
}

export function recipeTime(recipe: Recipe): string {
  if (!recipe.minutes) return "Time unavailable";
  if (recipe.chillOvernight || recipe.id === "apple-oats") return `${recipe.minutes} min prep · chill overnight`;
  if (recipe.minutes < 60) return `${recipe.minutes} min`;
  const minutes = recipe.minutes % 60;
  return `${Math.floor(recipe.minutes / 60)} hr${minutes ? ` ${minutes} min` : ""}`;
}
