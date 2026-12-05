import seed from "./recipes.json";
import type { MealType, Recipe } from "../types";

type Seed = {
  recipes: Recipe[];
  legacy: Recipe[];
  categories: { label: string; ids: string[] }[];
  personalPlan: [number, MealType, string][];
};

const data = seed as Seed;

export const RECIPES: Recipe[] = data.recipes;
export const LEGACY_RECIPES: Recipe[] = data.legacy;
export const PERSONAL_PLAN = data.personalPlan;

export const CATEGORY_FILTERS = data.categories.map((category) => ({
  label: category.label,
  ids: new Set(category.ids),
}));

export const BUILTIN_BY_ID: Record<string, Recipe> = Object.fromEntries(
  [...LEGACY_RECIPES, ...RECIPES].map((recipe) => [recipe.id, recipe]),
);

export const BUILTIN_IDS = new Set(Object.keys(BUILTIN_BY_ID));
