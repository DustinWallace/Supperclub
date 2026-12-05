import { describe, expect, it } from "vitest";
import { BUILTIN_BY_ID } from "../data/catalog";
import { groceryTotals, groceryView, quantityLabel } from "./grocery";
import { weekMeals } from "./plan";
import { seedState } from "./state";
import type { Recipe } from "../types";

function recipe(ingredients: string[], extras: Partial<Recipe> = {}): Recipe {
  return {
    id: extras.id ?? "test-recipe",
    name: extras.name ?? "Test recipe",
    type: "Dinner",
    minutes: 10,
    servings: 1,
    ingredients,
    steps: ["Cook."],
    ...extras,
  };
}

describe("grocery list", () => {
  it("combines the sample week into shopper amounts", () => {
    const start = new Date(2026, 10, 30);
    const state = seedState(start);
    const view = groceryView(state, start, weekMeals(state, start, BUILTIN_BY_ID));
    const amount = (name: string) => view.rows.find((row) => row.name === name)?.quantity;

    expect(view.rows).toHaveLength(12);
    expect(amount("boneless chicken thighs")).toBe("2 lb");
    expect(amount("ground beef")).toBe("1 lb");
    expect(amount("dry white rice")).toBe("2 cups");
    expect(amount("corn")).toBe("1.75 cups");
    expect(amount("shredded cheese")).toBe("1.5 cups");
    expect(amount("guacamole cup")).toBe("6");
    expect(amount("frozen fries")).toBe("1 serving");
    expect(amount("pasta")).toBe("3 oz");
    expect(amount("marinara")).toBe("0.75 cups");
    expect(amount("salsa")).toBe("2 tbsp");
    expect(amount("taco seasoning")).toBe("1 tbsp");
    expect(amount("SPG seasoning")).toBe("1 tsp");
  });

  it("adds cups and tablespoons of the same ingredient", () => {
    const totals = groceryTotals([
      { recipe: recipe(["2 tbsp milk"]), servings: 1 },
      { recipe: recipe(["1 cup milk"]), servings: 2 },
    ]);
    const milk = totals.get("milk|volume");
    expect(milk?.unit).toBe("tbsp");
    expect(quantityLabel(milk?.amount ?? 0, milk?.unit ?? "")).toBe("34 tbsp");
  });

  it("turns chicken ounces into pounds", () => {
    const totals = groceryTotals([
      { recipe: recipe(["8 oz boneless chicken thighs"]), servings: 1 },
    ]);
    const chicken = [...totals.values()][0];
    expect(quantityLabel(chicken.amount, chicken.unit ?? "")).toBe("0.5 lb");
  });

  it("adds a link import with the same units as a built-in recipe", () => {
    const linked = recipe(["1 cup milk", "2 tbsp milk"], { imported: true, fromLink: true, servings: 1 });
    const totals = groceryTotals([{ recipe: linked, servings: 1 }]);
    const milk = totals.get("milk|volume");
    expect(milk?.raw).toBeFalsy();
    expect(quantityLabel(milk?.amount ?? 0, milk?.unit ?? "")).toBe("1.125 cups");
  });

  it("scales an imported recipe as a multiplier instead of mixing units", () => {
    const imported = recipe(["1 cup special sauce"], { imported: true, servings: 1 });
    const totals = groceryTotals([
      { recipe: imported, servings: 1 },
      { recipe: imported, servings: 2 },
    ]);
    const line = [...totals.values()][0];
    expect(line.raw).toBe(true);
    expect(line.amount).toBe(3);
  });

  it("combines andouille, seasoning, and the trinity across Cajun recipes", () => {
    const beans = BUILTIN_BY_ID["red-beans-rice"];
    const jambalaya = BUILTIN_BY_ID["cajun-jambalaya"];
    const totals = groceryTotals([
      { recipe: beans, servings: 2 },
      { recipe: jambalaya, servings: 3 },
    ]);
    const label = (name: string) => {
      const item = [...totals.values()].find((entry) => entry.name === name);
      return quantityLabel(item?.amount ?? 0, item?.unit ?? "");
    };

    expect(label("andouille sausage")).toBe("10 oz");
    expect(label("Cajun seasoning")).toBe("5 tsp");
    expect(label("onion")).toBe("1.25");
    expect(label("celery")).toBe("1.25 cups");
    expect(label("bell peppers")).toBe("2 cups");
  });
});
