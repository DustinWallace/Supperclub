import type { AppState, Recipe } from "../types";

export function recipeYield(recipe: Recipe): number {
  return recipe.servings || (recipe.imported ? 1 : 2);
}

export function plannedServings(state: AppState, key: string, recipe: Recipe): number {
  return state.portions[key] || recipeYield(recipe);
}

export function validPortion(value: number): boolean {
  return Number.isFinite(value) && value >= 0.25 && value <= 100 && Number.isInteger(value * 4);
}

export function parsePortion(input: string): number | null {
  const amount = Number(input);
  return validPortion(amount) ? amount : null;
}

export function servingLabel(amount: number): string {
  const number = Number(amount.toFixed(2));
  return `${number} ${number === 1 ? "serving" : "servings"}`;
}
