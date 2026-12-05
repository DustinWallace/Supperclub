import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRecipeHtml } from "./recipeImport";

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

describe("recipe page parser", () => {
  it("reads a Recipe from JSON-LD, including a list of types and grouped steps", () => {
    const recipe = parseRecipeHtml(fixture("json-ld.html"), "https://example.com/beans");
    expect(recipe).toMatchObject({
      title: "Weeknight beans",
      servings: 6,
      minutes: 85,
      meal: "Dinner",
      sourceUrl: "https://example.com/beans",
      steps: ["Soak the beans.", "Simmer with the tomatoes."],
    });
    expect(recipe?.ingredients).toEqual([
      { quantity: 1.5, unit: "cup", name: "dried beans" },
      { quantity: 2, unit: "tbsp", name: "olive oil" },
      { quantity: 1, unit: "can", name: "crushed tomatoes" },
      { quantity: 0.5, unit: "tsp", name: "salt" },
      { quantity: 1, unit: "", name: "Pinch of pepper" },
    ]);
    expect(JSON.stringify(recipe)).not.toContain("beans.jpg");
  });

  it("reads a Recipe wrapped in @graph", () => {
    const recipe = parseRecipeHtml(fixture("json-ld-graph.html"), "https://example.com/oats");
    expect(recipe).toMatchObject({
      title: "Morning oats",
      servings: 2,
      minutes: 15,
      meal: "Breakfast",
      steps: ["Warm the milk.", "Stir in the oats."],
    });
    expect(recipe?.ingredients.map((item) => item.name)).toEqual(["rolled oats", "ml milk", "berries"]);
    expect(JSON.stringify(recipe)).not.toContain("logo.jpg");
  });

  it("falls back to microdata and ignores a nested author", () => {
    const recipe = parseRecipeHtml(fixture("microdata.html"), "https://example.com/soup");
    expect(recipe).toMatchObject({
      title: "Tomato soup",
      servings: 4,
      minutes: 40,
      steps: ["Warm the oil.", "Add the tomatoes and simmer."],
    });
    expect(recipe?.ingredients.map((item) => item.name)).toEqual(["olive oil", "crushed tomatoes"]);
    expect(JSON.stringify(recipe)).not.toContain("Ada");
    expect(JSON.stringify(recipe)).not.toContain("soup.jpg");
  });

  it("counts a dozen as twelve servings", () => {
    const recipe = parseRecipeHtml(
      `<script type="application/ld+json">
        {"@type":"Recipe","name":"Cookies","recipeYield":["2","2 dozen"],"totalTime":"PT30M",
         "recipeIngredient":["1 cup flour"],"recipeInstructions":["Bake."]}
      </script>`,
      "https://example.com/cookies",
    );
    expect(recipe?.servings).toBe(24);
  });

  it("returns nothing when the page has no recipe", () => {
    expect(parseRecipeHtml(fixture("no-recipe.html"), "https://example.com/about")).toBeNull();
    expect(
      parseRecipeHtml(
        `<script type="application/ld+json">{"@type":"Recipe","name":"Empty"}</script>`,
        "https://example.com/empty",
      ),
    ).toBeNull();
  });
});
