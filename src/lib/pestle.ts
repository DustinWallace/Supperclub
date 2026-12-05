import type { MealType, Recipe } from "../types";

export function httpsUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function pestleText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object" && "text" in value && typeof value.text === "string") return value.text.trim();
  return "";
}

function pestleSteps(entries: unknown): string[] {
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry) => {
    const nested = pestleSteps(entry && typeof entry === "object" ? (entry as { itemListElement?: unknown }).itemListElement : undefined);
    return nested.length ? nested : [pestleText(entry)].filter(Boolean);
  });
}

function pestleMinutes(value: unknown): number {
  const text = pestleText(value).toLowerCase();
  const iso = text.match(/^pt(?:(\d+)h)?(?:(\d+)m)?(?:\d+s)?$/);
  if (iso) return Number(iso[1] || 0) * 60 + Number(iso[2] || 0);
  return Number(text.match(/(\d+)\s*h/)?.[1] || 0) * 60 + Number(text.match(/(\d+)\s*m/)?.[1] || 0);
}

function pestleNutrition(entry: { [key: string]: unknown } | undefined): (number | null)[] {
  const fields = ["calories", "proteinContent", "carbohydrateContent", "fatContent", "fiberContent", "sodiumContent"];
  return fields.map((field, index) => {
    const match = String(entry?.[field] ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*([a-z]*)$/i);
    if (!match) return null;
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    const unit = match[2].toLowerCase();
    if (index === 5) return ["g", "gram", "grams"].includes(unit) ? value * 1000 : value;
    if (index === 0 && unit === "kj") return value / 4.184;
    return value;
  });
}

export function pestleRecipes(payload: unknown): Recipe[] {
  if (!Array.isArray(payload)) throw new Error("Choose a cookbook exported in Pestle Recipe Format.");
  const recipes = new Map<string, Recipe>();
  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== "string" || !/^[a-z0-9-]{1,80}$/i.test(record.id)) continue;
    const name = pestleText(record.name);
    const ingredients = Array.isArray(record.recipeIngredient) ? record.recipeIngredient.map(pestleText).filter(Boolean) : [];
    const steps = pestleSteps(record.recipeInstructions);
    if (!name || (!ingredients.length && !steps.length)) continue;
    const categories = Array.isArray(record.recipeCategory)
      ? record.recipeCategory.filter((value): value is string => typeof value === "string")
      : [];
    const type: MealType = categories.some((value) => /breakfast/i.test(value))
      ? "Breakfast"
      : categories.some((value) => /lunch/i.test(value))
        ? "Lunch"
        : "Dinner";
    const amount = Number(String(record.recipeYield ?? "").match(/^\s*(\d+(?:\.\d+)?)(?:\s*(?:servings?|portions?))?\s*$/i)?.[1]);
    const servings = Number.isFinite(amount) && amount > 0 ? amount : null;
    const images = Array.isArray(record.image) ? record.image : [record.image];
    const photo =
      images
        .map((image) => {
          if (image && typeof image === "object" && "url" in image) return httpsUrl(image.url);
          return httpsUrl(image);
        })
        .find(Boolean) || "";
    const id = `pestle-${record.id.toLowerCase()}`;
    const nutritionRecord = record.nutrition && typeof record.nutrition === "object" ? (record.nutrition as Record<string, unknown>) : undefined;
    recipes.set(id, {
      id,
      name,
      ingredients,
      steps,
      type,
      servings,
      photo,
      categories,
      imported: true,
      minutes: pestleMinutes(record.totalTime) || pestleMinutes(record.cookTime) + pestleMinutes(record.prepTime),
      source: httpsUrl(record.source),
      description: pestleText(record.description),
      servingSize: pestleText(nutritionRecord?.servingSize),
      nutrition: pestleNutrition(nutritionRecord),
    });
  }
  if (!recipes.size) throw new Error("No readable recipes were found in this Pestle file.");
  return [...recipes.values()];
}
