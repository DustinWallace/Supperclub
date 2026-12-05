import type { AppState, Recipe } from "../types";
import { dateKey } from "./dates";
import { measureIngredient } from "./nutrition";
import { recipeYield } from "./portions";

export type GroceryEntry = {
  name: string;
  amount: number;
  unit?: string;
  raw?: boolean;
  legacyKey?: string;
};

const volumeOrWeight: Record<string, number> = {
  cup: 48,
  tbsp: 3,
  tsp: 1,
  lb: 453.59237,
  oz: 28.349523125,
  g: 1,
};

export function quantityLabel(amount: number, unit: string): string {
  const number = Number(amount.toFixed(3));
  const units: Record<string, string> = {
    cup: number === 1 ? "cup" : "cups",
    can: number === 1 ? "can" : "cans",
    bunch: number === 1 ? "bunch" : "bunches",
    serving: number === 1 ? "serving" : "servings",
  };
  return [number, units[unit] || unit].filter((value) => value !== "").join(" ");
}

export function groceryQuantity(entry: GroceryEntry): string {
  if (entry.raw) {
    return entry.amount !== 1 ? `${Number(entry.amount.toFixed(3))}× the listed amount` : "";
  }
  return quantityLabel(entry.amount, entry.unit ?? "");
}

export function scaledIngredient(ingredient: string, scale: number): string {
  if (scale === 1) return ingredient;
  const { amount, unit, name } = measureIngredient(ingredient);
  return `${quantityLabel(amount * scale, unit)} ${name}`;
}

export function groceryTotals(meals: { recipe: Recipe; servings: number }[]): Map<string, GroceryEntry> {
  const quantities = new Map<string, GroceryEntry>();
  for (const { recipe, servings } of meals) {
    const scale = servings / recipeYield(recipe);
    for (const ingredient of recipe.ingredients) {
      if (recipe.imported && !recipe.fromLink) {
        const key = `pestle|${ingredient.toLowerCase()}`;
        const existing = quantities.get(key);
        quantities.set(key, { name: ingredient, amount: (existing?.amount || 0) + scale, raw: true });
        continue;
      }
      const { amount, unit, name } = measureIngredient(ingredient);
      const meatByPound = name === "boneless chicken thighs" || name === "ground beef";
      const [normalized, multiplier] = meatByPound && unit === "oz" ? ["lb", 1 / 16] : [unit, 1];
      const family = ["cup", "tbsp", "tsp"].includes(normalized)
        ? "volume"
        : ["lb", "oz", "g"].includes(normalized)
          ? "weight"
          : normalized;
      const key = `${name}|${family}`;
      const existing = quantities.get(key);
      const displayUnit = existing?.unit ?? normalized;
      const factor = (volumeOrWeight[normalized] || 1) / (volumeOrWeight[displayUnit] || 1);
      quantities.set(key, {
        name,
        unit: displayUnit,
        amount: (existing?.amount || 0) + amount * scale * multiplier * factor,
        legacyKey: `${name}|${displayUnit}`,
      });
    }
  }
  return quantities;
}

export type GroceryRow = {
  key: string;
  name: string;
  quantity: string;
  checked: boolean;
  extraId?: string;
};

export function groceryView(state: AppState, weekStart: Date, meals: { recipe: Recipe; servings: number }[]) {
  const weekKey = dateKey(weekStart);
  const hidden = state.groceryHidden[weekKey] ?? {};
  const checked = state.checked[weekKey] ?? {};
  const extras = state.groceryExtras[weekKey] ?? {};
  const quantities = groceryTotals(meals);
  const hiddenItems = [...quantities]
    .filter(([key]) => hidden[key])
    .map(([key, item]) => ({ key, name: item.name }));
  const rows: GroceryRow[] = [...quantities]
    .filter(([key]) => !hidden[key])
    .map(([key, item]) => ({
      key,
      name: item.name,
      quantity: groceryQuantity(item),
      checked: Boolean(checked[key] ?? (item.legacyKey ? checked[item.legacyKey] : false)),
    }))
    .concat(
      Object.entries(extras).map(([id, item]) => ({
        key: `extra|${id}`,
        name: item.name,
        quantity: item.quantity,
        extraId: id,
        checked: Boolean(checked[`extra|${id}`]),
      })),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  return { weekKey, rows, hiddenItems };
}

export function walmartSearchUrl(name: string): string {
  return `https://www.walmart.com/search?${new URLSearchParams({ q: name })}`;
}

export function setGroceryChecked(state: AppState, weekKey: string, key: string, value: boolean): AppState {
  return {
    ...state,
    checked: {
      ...state.checked,
      [weekKey]: { ...(state.checked[weekKey] ?? {}), [key]: value },
    },
  };
}

export function hideGroceryItem(state: AppState, weekKey: string, key: string): AppState {
  return {
    ...state,
    groceryHidden: {
      ...state.groceryHidden,
      [weekKey]: { ...(state.groceryHidden[weekKey] ?? {}), [key]: true },
    },
  };
}

export function restoreGroceryItem(state: AppState, weekKey: string, key: string): AppState {
  const hidden = { ...(state.groceryHidden[weekKey] ?? {}) };
  delete hidden[key];
  return { ...state, groceryHidden: { ...state.groceryHidden, [weekKey]: hidden } };
}

export function saveGroceryExtra(
  state: AppState,
  weekKey: string,
  id: string,
  name: string,
  quantity: string,
): AppState {
  return {
    ...state,
    groceryExtras: {
      ...state.groceryExtras,
      [weekKey]: { ...(state.groceryExtras[weekKey] ?? {}), [id]: { name, quantity } },
    },
  };
}

export function removeGroceryExtra(state: AppState, weekKey: string, id: string): AppState {
  const extras = { ...(state.groceryExtras[weekKey] ?? {}) };
  delete extras[id];
  const checked = { ...(state.checked[weekKey] ?? {}) };
  delete checked[`extra|${id}`];
  return {
    ...state,
    groceryExtras: { ...state.groceryExtras, [weekKey]: extras },
    checked: { ...state.checked, [weekKey]: checked },
  };
}
