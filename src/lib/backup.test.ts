import { describe, expect, it } from "vitest";
import { BUILTIN_IDS } from "../data/catalog";
import { backupPayload, restoreBackup } from "./backup";
import { pestleRecipes } from "./pestle";
import { emptyState, seedState } from "./state";

describe("backup and restore", () => {
  it("round-trips plans, logs, favorites, and a Pestle recipe", () => {
    const [imported] = pestleRecipes([
      {
        id: "Soup-1",
        name: "Test Soup",
        recipeIngredient: ["1 cup water"],
        recipeInstructions: [{ "@type": "HowToSection", itemListElement: [{ text: "Boil." }] }],
        recipeCategory: ["Lunch"],
        recipeYield: "2 servings",
        totalTime: "PT1H15M",
        image: "https://example.com/soup.jpg",
        source: "https://example.com/soup",
        nutrition: {
          calories: "100 kcal",
          proteinContent: "5 g",
          carbohydrateContent: "10 g",
          fatContent: "2 g",
          fiberContent: "1 g",
          sodiumContent: "1 g",
          servingSize: "1 bowl",
        },
      },
    ]);
    const state = seedState(new Date(2026, 10, 30));
    state.favorites["chicken-bowl"] = true;
    state.importedRecipes[imported.id] = imported;
    state.meals["2026-11-30 Breakfast"] = imported.id;
    state.portions["2026-11-30 Breakfast"] = 1.5;
    state.foodLog["2026-11-30"] = { abc: { name: "Taco", values: [100, 10, 10, 5, 1, 200] } };
    state.templates["week-1"] = { name: "Sample", meals: [{ index: 1, id: "chicken-bowl", servings: 1 }] };
    state.groceryExtras["2026-11-30"] = { paper: { name: "Paper towels", quantity: "1 pack" } };
    const linked = {
      id: "link-tomato-soup-abc123",
      name: "Tomato soup",
      type: "Dinner" as const,
      minutes: 40,
      servings: 4,
      ingredients: ["1 tbsp olive oil", "1 can crushed tomatoes"],
      steps: ["Simmer."],
      imported: true as const,
      fromLink: true as const,
      photo: "",
      categories: [] as string[],
      nutrition: [null, null, null, null, null, null],
      source: "https://example.com/soup",
      description: "",
      servingSize: "",
    };
    state.importedRecipes[linked.id] = linked;

    const restored = restoreBackup(backupPayload(state));
    expect(restored.meals).toEqual(state.meals);
    expect(restored.portions).toEqual(state.portions);
    expect(restored.favorites).toEqual(state.favorites);
    expect(restored.foodLog).toEqual(state.foodLog);
    expect(restored.templates).toEqual(state.templates);
    expect(restored.groceryExtras).toEqual(state.groceryExtras);
    expect(restored.importedRecipes[imported.id]).toMatchObject({
      id: "pestle-soup-1",
      name: "Test Soup",
      type: "Lunch",
      servings: 2,
      minutes: 75,
      photo: "https://example.com/soup.jpg",
      nutrition: [100, 5, 10, 2, 1, 1000],
    });
    expect(restored.importedRecipes[linked.id]).toMatchObject({
      name: "Tomato soup",
      fromLink: true,
      source: "https://example.com/soup",
      photo: "",
      nutrition: [null, null, null, null, null, null],
    });
  });

  it("keeps the preferred grocery store through backup and restore", () => {
    const state = emptyState();
    state.groceryStore = "target";
    expect(restoreBackup(backupPayload(state)).groceryStore).toBe("target");

    const older = backupPayload(emptyState());
    const { groceryStore, ...data } = older.data;
    expect(groceryStore).toBe("walmart");
    expect(restoreBackup({ ...older, data }).groceryStore).toBe("walmart");
  });

  it("drops meals that point at unknown recipes and rejects other files", () => {
    const payload = backupPayload(emptyState());
    payload.data.meals["2026-11-30 Lunch"] = "not-a-recipe";
    payload.data.meals["2026-11-30 Dinner"] = "chicken-bowl";
    payload.data.meals["not-a-slot"] = "chicken-bowl";
    const restored = restoreBackup(payload, BUILTIN_IDS);
    expect(restored.meals).toEqual({ "2026-11-30 Dinner": "chicken-bowl" });
    expect(() => restoreBackup({ format: "other", data: {} })).toThrow(/Supperclub backup/);
  });
});
