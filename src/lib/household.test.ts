import { describe, expect, it } from "vitest";
import type { AppState, Recipe } from "../types";
import { emptyState } from "./state";
import { householdPlansEnabled } from "./flags";
import {
  applyShared,
  coerceShared,
  emptyShared,
  isMissingHouseholdSchema,
  mergeShared,
  pickShared,
  sameShared,
  type SharedPlan,
} from "./household";

function plan(patch: Partial<SharedPlan> = {}): SharedPlan {
  return { ...emptyShared(), ...patch };
}

function recipe(id: string, name: string): Recipe {
  return {
    id,
    name,
    type: "Dinner",
    minutes: 10,
    ingredients: ["1 onion"],
    steps: ["Cook."],
    imported: true,
    servings: 2,
  };
}

describe("mergeShared", () => {
  it("keeps both meal slots when two people edit different slots", () => {
    const base = plan({ meals: { "2026-12-07 Breakfast": "oats" } });
    const mine = plan({ meals: { ...base.meals, "2026-12-07 Lunch": "soup" } });
    const theirs = plan({ meals: { ...base.meals, "2026-12-08 Dinner": "tacos" } });
    const merged = mergeShared(base, mine, theirs, true);
    expect(merged.meals).toEqual({
      "2026-12-07 Breakfast": "oats",
      "2026-12-07 Lunch": "soup",
      "2026-12-08 Dinner": "tacos",
    });
  });

  it("lets the later save win when both people edit the same meal slot", () => {
    const base = plan({ meals: { "2026-12-07 Breakfast": "oats" } });
    const mine = plan({ meals: { "2026-12-07 Breakfast": "pancakes" } });
    const theirs = plan({ meals: { "2026-12-07 Breakfast": "eggs" } });
    expect(mergeShared(base, mine, theirs, true).meals["2026-12-07 Breakfast"]).toBe("pancakes");
    expect(mergeShared(base, mine, theirs, false).meals["2026-12-07 Breakfast"]).toBe("eggs");
  });

  it("treats clearing a slot as an edit", () => {
    const base = plan({ meals: { "2026-12-07 Breakfast": "oats" } });
    const mine = plan({ meals: {} });
    const untouched = plan({ meals: { "2026-12-07 Breakfast": "oats" } });
    expect(mergeShared(base, mine, untouched, true).meals).toEqual({});
    const remote = plan({ meals: { "2026-12-07 Breakfast": "eggs" } });
    expect(mergeShared(base, untouched, remote, true).meals["2026-12-07 Breakfast"]).toBe("eggs");
  });

  it("merges portions the same way as meal slots", () => {
    const base = plan({ portions: { "2026-12-07 Breakfast": 1 } });
    const mine = plan({ portions: { "2026-12-07 Breakfast": 2 } });
    const theirs = plan({ portions: { "2026-12-07 Breakfast": 3, "2026-12-07 Lunch": 4 } });
    const merged = mergeShared(base, mine, theirs, true);
    expect(merged.portions["2026-12-07 Breakfast"]).toBe(2);
    expect(merged.portions["2026-12-07 Lunch"]).toBe(4);
  });

  it("keeps grocery checks and have-it marks on different items", () => {
    const day = "2026-12-07";
    const base = plan();
    const mine = plan({
      checked: { [day]: { milk: true } },
      groceryHidden: { [day]: { eggs: true } },
    });
    const theirs = plan({
      checked: { [day]: { bread: true } },
      groceryHidden: { [day]: { salt: true } },
    });
    const merged = mergeShared(base, mine, theirs, true);
    expect(merged.checked[day]).toEqual({ milk: true, bread: true });
    expect(merged.groceryHidden[day]).toEqual({ eggs: true, salt: true });
  });

  it("lets the later grocery edit win for the same item", () => {
    const day = "2026-12-07";
    const base = plan({ checked: { [day]: { milk: false } }, groceryHidden: { [day]: { eggs: true } } });
    const mine = plan({ checked: { [day]: { milk: true } }, groceryHidden: {} });
    const theirs = plan({ checked: { [day]: { milk: false } }, groceryHidden: { [day]: { eggs: true } } });
    const merged = mergeShared(base, mine, theirs, true);
    expect(merged.checked[day].milk).toBe(true);
    expect(merged.groceryHidden[day]).toBeUndefined();
  });

  it("keeps added grocery items from both people", () => {
    const day = "2026-12-07";
    const base = plan();
    const mine = plan({ groceryExtras: { [day]: { paper: { name: "Paper towels", quantity: "1" } } } });
    const theirs = plan({ groceryExtras: { [day]: { soap: { name: "Soap", quantity: "2" } } } });
    expect(mergeShared(base, mine, theirs, true).groceryExtras[day]).toEqual({
      paper: { name: "Paper towels", quantity: "1" },
      soap: { name: "Soap", quantity: "2" },
    });
    const renamed = plan({ groceryExtras: { [day]: { paper: { name: "Napkins", quantity: "1" } } } });
    expect(mergeShared(base, mine, renamed, false).groceryExtras[day].paper.name).toBe("Napkins");
  });

  it("keeps recipes each person added, and the later edit of the same recipe", () => {
    const soup = recipe("pestle-soup", "Soup");
    const stew = recipe("pestle-stew", "Stew");
    const renamed = recipe("pestle-soup", "Tomato soup");
    const base = plan();
    const mine = plan({ importedRecipes: { [soup.id]: soup } });
    const theirs = plan({ importedRecipes: { [stew.id]: stew } });
    expect(Object.keys(mergeShared(base, mine, theirs, true).importedRecipes).sort()).toEqual(["pestle-soup", "pestle-stew"]);

    const edited = plan({ importedRecipes: { [soup.id]: recipe(soup.id, "My soup") } });
    const conflict = plan({ importedRecipes: { [renamed.id]: renamed } });
    expect(mergeShared(mine, edited, conflict, true).importedRecipes[soup.id].name).toBe("My soup");
    expect(mergeShared(mine, edited, conflict, false).importedRecipes[soup.id].name).toBe("Tomato soup");
  });

  it("lets a deletion win when the other person did not edit that recipe", () => {
    const soup = recipe("pestle-soup", "Soup");
    const base = plan({ importedRecipes: { [soup.id]: soup } });
    const mine = plan({ importedRecipes: {} });
    const theirs = plan({ importedRecipes: { [soup.id]: soup } });
    expect(mergeShared(base, mine, theirs, true).importedRecipes).toEqual({});
  });
});

describe("shared and private fields", () => {
  it("leaves the nutrition log, store, favorites, and templates alone", () => {
    const personal = emptyState();
    personal.foodLog["2026-12-07"] = { taco: { name: "Taco", values: [1, 2, 3, 4, 5, 6] } };
    personal.eaten["2026-12-07 Lunch"] = "chicken-bowl";
    personal.eatenPortions["2026-12-07 Lunch"] = 2;
    personal.favorites["chicken-bowl"] = true;
    personal.templates.week = { name: "Week", meals: [] };
    personal.groceryStore = "kroger";
    personal.meals["2026-12-07 Breakfast"] = "mine";

    const shared = plan({ meals: { "2026-12-07 Dinner": "theirs" } });
    const next = applyShared(personal, shared);
    expect(next.meals).toEqual({ "2026-12-07 Dinner": "theirs" });
    expect(next.foodLog).toEqual(personal.foodLog);
    expect(next.eaten).toEqual(personal.eaten);
    expect(next.eatenPortions).toEqual(personal.eatenPortions);
    expect(next.favorites).toEqual(personal.favorites);
    expect(next.templates).toEqual(personal.templates);
    expect(next.groceryStore).toBe("kroger");
    expect(sameShared(pickShared(next), coerceShared(shared))).toBe(true);
  });

  it("ignores private keys that were stuffed into a household payload", () => {
    const shared = coerceShared({
      meals: { "2026-12-07 Breakfast": "oats" },
      foodLog: { "2026-12-07": { secret: { name: "Secret", values: [1, 1, 1, 1, 1, 1] } } },
      groceryStore: "target",
    });
    expect(shared.meals["2026-12-07 Breakfast"]).toBe("oats");
    expect(shared).not.toHaveProperty("foodLog");
    expect(shared).not.toHaveProperty("groceryStore");
  });
});

describe("household feature flag and missing schema", () => {
  it("is on unless the flag is the string false", () => {
    expect(householdPlansEnabled(undefined)).toBe(true);
    expect(householdPlansEnabled("")).toBe(true);
    expect(householdPlansEnabled("true")).toBe(true);
    expect(householdPlansEnabled("false")).toBe(false);
    expect(householdPlansEnabled(false)).toBe(false);
  });

  it("recognizes a database that does not have the household tables yet", () => {
    expect(isMissingHouseholdSchema({ code: "PGRST205", message: "schema cache" })).toBe(true);
    expect(isMissingHouseholdSchema({ code: "PGRST202", message: "Could not find the function" })).toBe(true);
    expect(isMissingHouseholdSchema({ code: "42P01", message: "relation does not exist" })).toBe(true);
    expect(isMissingHouseholdSchema({ message: "permission denied for table household_state" })).toBe(false);
    expect(isMissingHouseholdSchema(null)).toBe(false);
  });
});

describe("backup still sees a full plan", () => {
  it("round-trips the shared slice through a normal app state", () => {
    const state: AppState = {
      ...emptyState(),
      meals: { "2026-12-07 Breakfast": "oats" },
      checked: { "2026-12-07": { milk: true } },
      groceryStore: "walmart",
    };
    expect(pickShared(applyShared(state, pickShared(state)))).toEqual(pickShared(state));
    expect(applyShared(state, pickShared(state)).groceryStore).toBe("walmart");
  });
});
