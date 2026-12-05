import { PERSONAL_PLAN } from "../data/catalog";
import type { AppState } from "../types";
import { addDays, slotKey, startOfWeek } from "./dates";
import { DEFAULT_GROCERY_STORE, isGroceryStore } from "./groceryStores";

export function emptyState(): AppState {
  return {
    personalized: true,
    meals: {},
    checked: {},
    eaten: {},
    importedRecipes: {},
    portions: {},
    eatenPortions: {},
    templates: {},
    groceryExtras: {},
    groceryHidden: {},
    foodLog: {},
    favorites: {},
    groceryStore: DEFAULT_GROCERY_STORE,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function normalizeState(input: Partial<AppState> | null | undefined): AppState {
  const data = input ?? {};
  const blank = emptyState();
  return {
    personalized: true,
    meals: isRecord(data.meals) ? (data.meals as AppState["meals"]) : blank.meals,
    checked: isRecord(data.checked) ? (data.checked as AppState["checked"]) : blank.checked,
    eaten: isRecord(data.eaten) ? (data.eaten as AppState["eaten"]) : blank.eaten,
    importedRecipes: isRecord(data.importedRecipes)
      ? (data.importedRecipes as AppState["importedRecipes"])
      : blank.importedRecipes,
    portions: isRecord(data.portions) ? (data.portions as AppState["portions"]) : blank.portions,
    eatenPortions: isRecord(data.eatenPortions)
      ? (data.eatenPortions as AppState["eatenPortions"])
      : blank.eatenPortions,
    templates: isRecord(data.templates) ? (data.templates as AppState["templates"]) : blank.templates,
    groceryExtras: isRecord(data.groceryExtras)
      ? (data.groceryExtras as AppState["groceryExtras"])
      : blank.groceryExtras,
    groceryHidden: isRecord(data.groceryHidden)
      ? (data.groceryHidden as AppState["groceryHidden"])
      : blank.groceryHidden,
    foodLog: isRecord(data.foodLog) ? (data.foodLog as AppState["foodLog"]) : blank.foodLog,
    favorites: isRecord(data.favorites) ? (data.favorites as AppState["favorites"]) : blank.favorites,
    groceryStore: isGroceryStore(data.groceryStore) ? data.groceryStore : blank.groceryStore,
  };
}

export function seedState(today = new Date()): AppState {
  const start = startOfWeek(today);
  const meals: Record<string, string> = {};
  for (const [day, type, id] of PERSONAL_PLAN) {
    meals[slotKey(addDays(start, day), type)] = id;
  }
  return { ...emptyState(), meals };
}
