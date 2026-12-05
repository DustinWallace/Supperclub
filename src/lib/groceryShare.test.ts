import { describe, expect, it } from "vitest";
import { BUILTIN_BY_ID } from "../data/catalog";
import { groceryView } from "./grocery";
import { formatGroceryShare, groceryAisle } from "./groceryShare";
import { weekMeals } from "./plan";
import { seedState } from "./state";

describe("formatGroceryShare", () => {
  it("writes the sample week as a plain checklist grouped by aisle", () => {
    const start = new Date(2026, 10, 30);
    const state = seedState(start);
    const view = groceryView(state, start, weekMeals(state, start, BUILTIN_BY_ID));

    expect(formatGroceryShare(view.rows)).toBe(`Grocery list

Produce
[ ] corn — 1.75 cups
[ ] guacamole cup — 6

Meat
[ ] boneless chicken thighs — 2 lb
[ ] ground beef — 1 lb

Dairy
[ ] shredded cheese — 1.5 cups

Frozen
[ ] frozen fries — 1 serving

Pantry
[ ] dry white rice — 2 cups
[ ] marinara — 0.75 cups
[ ] pasta — 3 oz
[ ] salsa — 2 tbsp
[ ] SPG seasoning — 1 tsp
[ ] taco seasoning — 1 tbsp`);
  });

  it("includes no links", () => {
    const start = new Date(2026, 10, 30);
    const text = formatGroceryShare(groceryView(seedState(start), start, weekMeals(seedState(start), start, BUILTIN_BY_ID)).rows);
    expect(text).not.toMatch(/https?:|www\.|walmart/i);
  });

  it("marks checked items and leaves off a blank quantity", () => {
    expect(
      formatGroceryShare([
        { name: "milk", quantity: "1 cup", checked: true },
        { name: "paper towels", quantity: "  ", checked: false },
      ]),
    ).toBe(`Grocery list

Dairy
[x] milk — 1 cup

Other
[ ] paper towels`);
  });

  it("says the list is empty when there is nothing to buy", () => {
    expect(formatGroceryShare([])).toBe("Grocery list\n\n(Nothing to buy)");
  });
});

describe("groceryAisle", () => {
  it("keeps packaged foods in the pantry when the name also mentions meat or produce", () => {
    expect(groceryAisle("chicken broth")).toBe("Pantry");
    expect(groceryAisle("lemon pepper seasoning")).toBe("Pantry");
    expect(groceryAisle("peanut butter")).toBe("Pantry");
    expect(groceryAisle("tortilla chips")).toBe("Pantry");
  });

  it("uses bakery for bread and frozen for freezer items", () => {
    expect(groceryAisle("tortillas")).toBe("Bakery");
    expect(groceryAisle("frozen fries")).toBe("Frozen");
  });
});
