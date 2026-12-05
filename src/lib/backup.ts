import { BUILTIN_IDS } from "../data/catalog";
import { MEAL_TYPES, type AppState, type Recipe } from "../types";
import { isGroceryStore } from "./groceryStores";
import { validPortion } from "./portions";
import { normalizeState } from "./state";

export const BACKUP_FORMAT = "supperclub-backup-v1";
export const BACKUP_LIMIT = 4 * 1024 * 1024;

const validDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const validSlot = (value: string) => /^\d{4}-\d{2}-\d{2} (Breakfast|Lunch|Dinner)$/.test(value);
const validRecipeId = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9-]{1,90}$/.test(value);
const validRecordId = (value: string) => /^[a-z0-9-]{1,80}$/.test(value);
const validText = (value: unknown, length: number): value is string => typeof value === "string" && value.length <= length;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validNumbers(values: unknown): values is (number | null)[] {
  return (
    Array.isArray(values) &&
    values.length === 6 &&
    values.every((value) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e9))
  );
}

function textList(value: unknown, max: number): value is string[] {
  return Array.isArray(value) && value.every((item) => validText(item, max));
}

function entries(value: unknown): [string, unknown][] {
  return isRecord(value) ? Object.entries(value) : [];
}

function keepImported(value: unknown): Record<string, Recipe> {
  const imported: Record<string, Recipe> = {};
  for (const [id, recipe] of entries(value)) {
    if (!validRecipeId(id) || !isRecord(recipe)) continue;
    const fromLink = id.startsWith("link-");
    if (!id.startsWith("pestle-") && !fromLink) continue;
    if (recipe.id !== id || recipe.imported !== true) continue;
    if (fromLink && recipe.fromLink !== true) continue;
    if (!validText(recipe.name, 500) || !textList(recipe.ingredients, 1500) || !textList(recipe.steps, 20000)) continue;
    if (!textList(recipe.categories, 2000) || !MEAL_TYPES.includes(recipe.type as (typeof MEAL_TYPES)[number])) continue;
    const servings = recipe.servings;
    if (!(servings === null || (typeof servings === "number" && Number.isFinite(servings) && servings > 0))) continue;
    if (typeof recipe.minutes !== "number" || !Number.isFinite(recipe.minutes) || recipe.minutes < 0) continue;
    if (!validNumbers(recipe.nutrition)) continue;
    if (!["photo", "source", "description", "servingSize"].every((key) => validText(recipe[key], 25000))) continue;
    imported[id] = recipe as unknown as Recipe;
  }
  return imported;
}

export function backupPayload(state: AppState) {
  return { format: BACKUP_FORMAT, data: state };
}

export function restoreBackup(payload: unknown, builtinIds: Set<string> = BUILTIN_IDS): AppState {
  if (!isRecord(payload) || payload.format !== BACKUP_FORMAT || !isRecord(payload.data)) {
    throw new Error("Choose a Supperclub backup file.");
  }
  const input = payload.data;
  if (!isRecord(input.meals) || !isRecord(input.checked)) throw new Error("Choose a Supperclub backup file.");
  const importedRecipes = keepImported(input.importedRecipes);
  const known = (id: unknown) => validRecipeId(id) && (builtinIds.has(id) || Object.hasOwn(importedRecipes, id));

  const meals: AppState["meals"] = {};
  for (const [key, id] of entries(input.meals)) if (validSlot(key) && known(id)) meals[key] = id as string;

  const eaten: AppState["eaten"] = {};
  for (const [key, id] of entries(input.eaten)) if (validSlot(key) && known(id)) eaten[key] = id as string;

  const portions: AppState["portions"] = {};
  for (const [key, value] of entries(input.portions)) {
    if (validSlot(key) && typeof value === "number" && validPortion(value)) portions[key] = value;
  }
  const eatenPortions: AppState["eatenPortions"] = {};
  for (const [key, value] of entries(input.eatenPortions)) {
    if (validSlot(key) && typeof value === "number" && validPortion(value)) eatenPortions[key] = value;
  }

  const favorites: AppState["favorites"] = {};
  for (const [id, value] of entries(input.favorites)) if (known(id) && value === true) favorites[id] = true;

  const checked: AppState["checked"] = {};
  for (const [day, rows] of entries(input.checked)) {
    if (!validDateKey(day)) continue;
    const kept: Record<string, boolean> = {};
    for (const [key, value] of entries(rows)) if (typeof value === "boolean") kept[key] = value;
    checked[day] = kept;
  }

  const groceryHidden: AppState["groceryHidden"] = {};
  for (const [day, rows] of entries(input.groceryHidden)) {
    if (!validDateKey(day)) continue;
    const kept: Record<string, true> = {};
    for (const [key, value] of entries(rows)) if (value === true) kept[key] = true;
    groceryHidden[day] = kept;
  }

  const groceryExtras: AppState["groceryExtras"] = {};
  for (const [day, rows] of entries(input.groceryExtras)) {
    if (!validDateKey(day)) continue;
    const kept: AppState["groceryExtras"][string] = {};
    for (const [id, item] of entries(rows)) {
      if (!validRecordId(id) || !isRecord(item) || !validText(item.name, 100) || !validText(item.quantity, 50)) continue;
      kept[id] = { name: item.name, quantity: item.quantity };
    }
    groceryExtras[day] = kept;
  }

  const foodLog: AppState["foodLog"] = {};
  for (const [day, rows] of entries(input.foodLog)) {
    if (!validDateKey(day)) continue;
    const kept: AppState["foodLog"][string] = {};
    for (const [id, item] of entries(rows)) {
      if (!validRecordId(id) || !isRecord(item) || !validText(item.name, 500) || !validNumbers(item.values)) continue;
      kept[id] = { name: item.name, values: item.values };
    }
    foodLog[day] = kept;
  }

  const templates: AppState["templates"] = {};
  for (const [id, item] of entries(input.templates)) {
    if (!validRecordId(id) || !isRecord(item) || !validText(item.name, 64) || !Array.isArray(item.meals)) continue;
    if (item.meals.length > 21) continue;
    const meals = item.meals.filter((meal): meal is { index: number; id: string; servings: number } => {
      if (!isRecord(meal) || !Number.isInteger(meal.index) || Number(meal.index) < 0 || Number(meal.index) >= 21) return false;
      return known(meal.id) && typeof meal.servings === "number" && validPortion(meal.servings);
    });
    if (meals.length !== item.meals.length) continue;
    templates[id] = { name: item.name, meals };
  }

  return normalizeState({
    personalized: true,
    importedRecipes,
    meals,
    eaten,
    portions,
    eatenPortions,
    checked,
    groceryHidden,
    groceryExtras,
    foodLog,
    favorites,
    templates,
    ...(isGroceryStore(input.groceryStore) ? { groceryStore: input.groceryStore } : {}),
  });
}
