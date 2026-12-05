import type { AppState } from "../types";
import { normalizeState } from "./state";

// What a household shares. Nutrition logs, favorites, templates, and the
// preferred store stay on each person's own row.
export type SharedPlan = {
  meals: AppState["meals"];
  portions: AppState["portions"];
  checked: AppState["checked"];
  groceryHidden: AppState["groceryHidden"];
  groceryExtras: AppState["groceryExtras"];
  importedRecipes: AppState["importedRecipes"];
};

export function emptyShared(): SharedPlan {
  const blank = normalizeState(null);
  return pickShared(blank);
}

export function pickShared(state: AppState): SharedPlan {
  return {
    meals: state.meals,
    portions: state.portions,
    checked: state.checked,
    groceryHidden: state.groceryHidden,
    groceryExtras: state.groceryExtras,
    importedRecipes: state.importedRecipes,
  };
}

export function applyShared(state: AppState, shared: Partial<SharedPlan> | null | undefined): AppState {
  const next = coerceShared(shared);
  return {
    ...state,
    meals: next.meals,
    portions: next.portions,
    checked: next.checked,
    groceryHidden: next.groceryHidden,
    groceryExtras: next.groceryExtras,
    importedRecipes: next.importedRecipes,
  };
}

export function coerceShared(input: unknown): SharedPlan {
  const record = input && typeof input === "object" ? (input as Partial<AppState>) : {};
  return pickShared(normalizeState(record));
}

export function sameShared(a: SharedPlan, b: SharedPlan): boolean {
  return canonical(a) === canonical(b);
}

// Last write wins per meal slot, grocery item, and recipe.
// preferMine is true for the save that is landing now, and false when we are
// only watching someone else's save and have no local edit.
export function mergeShared(base: SharedPlan, mine: SharedPlan, theirs: SharedPlan, preferMine: boolean): SharedPlan {
  return {
    meals: mergeMap(base.meals, mine.meals, theirs.meals, preferMine, samePrimitive),
    portions: mergeMap(base.portions, mine.portions, theirs.portions, preferMine, samePrimitive),
    checked: mergeNested(base.checked, mine.checked, theirs.checked, preferMine, samePrimitive),
    groceryHidden: mergeNested(base.groceryHidden, mine.groceryHidden, theirs.groceryHidden, preferMine, samePrimitive),
    groceryExtras: mergeNested(base.groceryExtras, mine.groceryExtras, theirs.groceryExtras, preferMine, sameJson),
    importedRecipes: mergeMap(base.importedRecipes, mine.importedRecipes, theirs.importedRecipes, preferMine, sameJson),
  };
}

export function isMissingHouseholdSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  if (code === "42P01" || code === "PGRST202" || code === "PGRST205") return true;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("does not exist") || message.includes("schema cache") || message.includes("could not find the function");
}

function samePrimitive<T>(a: T | undefined, b: T | undefined): boolean {
  return a === b;
}

function sameJson(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function mergeMap<T>(
  base: Record<string, T> | undefined,
  mine: Record<string, T> | undefined,
  theirs: Record<string, T> | undefined,
  preferMine: boolean,
  same: (a: T | undefined, b: T | undefined) => boolean,
): Record<string, T> {
  const keys = new Set([...Object.keys(base ?? {}), ...Object.keys(mine ?? {}), ...Object.keys(theirs ?? {})]);
  const out: Record<string, T> = {};
  for (const key of keys) {
    const chosen = choose(base, mine, theirs, key, preferMine, same);
    if (chosen.keep) out[key] = chosen.value as T;
  }
  return out;
}

function mergeNested<T>(
  base: Record<string, Record<string, T>> | undefined,
  mine: Record<string, Record<string, T>> | undefined,
  theirs: Record<string, Record<string, T>> | undefined,
  preferMine: boolean,
  same: (a: T | undefined, b: T | undefined) => boolean,
): Record<string, Record<string, T>> {
  const days = new Set([...Object.keys(base ?? {}), ...Object.keys(mine ?? {}), ...Object.keys(theirs ?? {})]);
  const out: Record<string, Record<string, T>> = {};
  for (const day of days) {
    const merged = mergeMap(base?.[day], mine?.[day], theirs?.[day], preferMine, same);
    if (Object.keys(merged).length > 0) out[day] = merged;
  }
  return out;
}

function choose<T>(
  base: Record<string, T> | undefined,
  mine: Record<string, T> | undefined,
  theirs: Record<string, T> | undefined,
  key: string,
  preferMine: boolean,
  same: (a: T | undefined, b: T | undefined) => boolean,
): { keep: boolean; value: T | undefined } {
  const inBase = has(base, key);
  const inMine = has(mine, key);
  const inTheirs = has(theirs, key);
  const b = inBase ? base?.[key] : undefined;
  const m = inMine ? mine?.[key] : undefined;
  const t = inTheirs ? theirs?.[key] : undefined;
  const mineChanged = inBase !== inMine || (inBase && inMine && !same(b, m));
  const theirsChanged = inBase !== inTheirs || (inBase && inTheirs && !same(b, t));
  if (mineChanged && theirsChanged) return preferMine ? { keep: inMine, value: m } : { keep: inTheirs, value: t };
  if (mineChanged) return { keep: inMine, value: m };
  if (theirsChanged) return { keep: inTheirs, value: t };
  return { keep: inBase, value: b };
}

function has(record: object | undefined, key: string): boolean {
  return !!record && Object.prototype.hasOwnProperty.call(record, key);
}

function canonical(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
    .join(",")}}`;
}
