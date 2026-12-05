// Hits real recipe sites. Run with: npx vite-node scripts/check-recipe-sites.ts
// Some sites block this kind of fetch. That is a miss, not a parser bug.
import { ImportError, readPublicPage } from "../src/lib/fetchRecipe";
import { parseRecipeHtml } from "../src/lib/recipeImport";

const sites = [
  ["AllRecipes", "https://www.allrecipes.com/recipe/23600/worlds-best-lasagna/"],
  ["Budget Bytes", "https://www.budgetbytes.com/easy-spaghetti/"],
  ["BBC Good Food", "https://www.bbcgoodfood.com/recipes/easy-pancakes"],
  ["Serious Eats", "https://www.seriouseats.com/the-best-chili-recipe"],
  ["Food Network", "https://www.foodnetwork.com/recipes/food-network-kitchen/classic-meatloaf-5484735"],
  ["Simply Recipes", "https://www.simplyrecipes.com/recipes/banana_bread/"],
  ["NYT Cooking", "https://cooking.nytimes.com/recipes/1024224-skillet-chocolate-chip-cookie"],
  ["Delish", "https://www.delish.com/cooking/recipe-ideas/a58236/chicken-pot-pie-recipe/"],
  ["Tasty", "https://tasty.co/recipe/the-best-chewy-chocolate-chip-cookies"],
  ["Sally's Baking Addiction", "https://sallysbakingaddiction.com/chocolate-chip-cookies/"],
] as const;

const results = await Promise.all(
  sites.map(async ([name, url]) => {
    try {
      const html = await readPublicPage(url);
      const recipe = parseRecipeHtml(html, url);
      if (!recipe) return { name, url, ok: false, detail: "Page opened, but no recipe was found." };
      return {
        name,
        url,
        ok: recipe.ingredients.length > 0 && recipe.steps.length > 0 && recipe.title.length > 0,
        detail: `${recipe.title} · ${recipe.ingredients.length} ingredients · ${recipe.steps.length} steps · ${recipe.servings ?? "?"} servings · ${recipe.minutes} min`,
      };
    } catch (error) {
      const message = error instanceof ImportError || error instanceof Error ? error.message : "Could not open the page.";
      return { name, url, ok: false, detail: message };
    }
  }),
);

for (const result of results) {
  console.log(`${result.ok ? "OK " : "MISS"} ${result.name}`);
  console.log(`  ${result.detail}`);
}
const parsed = results.filter((result) => result.ok).length;
console.log(`\n${parsed} of ${results.length} parsed from the server fetch.`);
