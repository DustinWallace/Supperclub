import { describe, expect, it } from "vitest";
import { measureIngredient } from "./nutrition";
import { ingredientLine, splitIngredient } from "./ingredients";

function line(input: string) {
  return ingredientLine(splitIngredient(input));
}

describe("ingredient splitting", () => {
  it("reads mixed numbers, fractions, and words for the grocery units", () => {
    expect(splitIngredient("1 1/2 cups all-purpose flour")).toEqual({
      quantity: 1.5,
      unit: "cup",
      name: "all-purpose flour",
    });
    expect(splitIngredient("1½ cups sugar")).toEqual({ quantity: 1.5, unit: "cup", name: "sugar" });
    expect(splitIngredient("1/2 teaspoon salt")).toEqual({ quantity: 0.5, unit: "tsp", name: "salt" });
    expect(splitIngredient("2 tablespoons olive oil")).toEqual({ quantity: 2, unit: "tbsp", name: "olive oil" });
    expect(splitIngredient("0.75 pound lean ground beef")).toEqual({
      quantity: 0.75,
      unit: "lb",
      name: "lean ground beef",
    });
    expect(splitIngredient("3 large eggs")).toEqual({ quantity: 3, unit: "", name: "large eggs" });
  });

  it("uses the grocery unit when a second measure is written beside the first", () => {
    expect(splitIngredient("1 (28 ounce) can crushed tomatoes")).toEqual({
      quantity: 1,
      unit: "can",
      name: "crushed tomatoes",
    });
    expect(splitIngredient("3 tablespoons (26g) kosher salt")).toEqual({
      quantity: 3,
      unit: "tbsp",
      name: "kosher salt",
    });
    expect(splitIngredient("8 tablespoons/113 grams unsalted butter")).toEqual({
      quantity: 8,
      unit: "tbsp",
      name: "unsalted butter",
    });
    expect(splitIngredient("3/4 cup (12 Tbsp; 170g) unsalted butter, softened")).toEqual({
      quantity: 0.75,
      unit: "cup",
      name: "unsalted butter, softened",
    });
    expect(splitIngredient("1 and 1/4 cup chocolate chips")).toEqual({
      quantity: 1.25,
      unit: "cup",
      name: "chocolate chips",
    });
  });

  it("understands short units and metric amounts stuck to the number", () => {
    expect(splitIngredient("3 c. all-purpose flour")).toEqual({ quantity: 3, unit: "cup", name: "all-purpose flour" });
    expect(splitIngredient("1 tsp. baking powder")).toEqual({ quantity: 1, unit: "tsp", name: "baking powder" });
    expect(splitIngredient("100g plain flour")).toEqual({ quantity: 100, unit: "g", name: "plain flour" });
    expect(splitIngredient("1 kg potatoes")).toEqual({ quantity: 1000, unit: "g", name: "potatoes" });
    expect(splitIngredient("300ml milk")).toEqual({ quantity: 300, unit: "", name: "ml milk" });
  });

  it("keeps a line with no amount, and shops the higher end of a range", () => {
    expect(splitIngredient("Pinch of salt")).toEqual({ quantity: 1, unit: "", name: "Pinch of salt" });
    expect(splitIngredient("2 to 3 very ripe bananas")).toEqual({
      quantity: 3,
      unit: "",
      name: "very ripe bananas",
    });
    expect(splitIngredient("About 2 cups broth")).toEqual({ quantity: 2, unit: "cup", name: "broth" });
  });

  it("writes lines the grocery list already knows how to read", () => {
    for (const input of [
      "1 1/2 cups all-purpose flour",
      "2 tablespoons olive oil",
      "100g plain flour",
      "1 (28 ounce) can crushed tomatoes",
      "Pinch of salt",
      "3 large eggs",
      "1 and 1/4 cup chocolate chips",
    ]) {
      const written = line(input);
      expect(measureIngredient(written)).toMatchObject({
        amount: expect.any(Number),
        name: expect.any(String),
      });
      expect(written).toMatch(/^\d+(?:\.\d+)? /);
    }
    expect(measureIngredient(line("2 tablespoons olive oil"))).toEqual({
      amount: 2,
      unit: "tbsp",
      name: "olive oil",
    });
    expect(measureIngredient(line("1 1/2 cups all-purpose flour"))).toEqual({
      amount: 1.5,
      unit: "cup",
      name: "all-purpose flour",
    });
  });
});
