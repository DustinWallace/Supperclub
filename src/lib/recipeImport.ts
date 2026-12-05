import type { MealType } from "../types";
import { cleanText, splitIngredient, type IngredientPart } from "./ingredients";

export type ParsedRecipe = {
  title: string;
  ingredients: IngredientPart[];
  steps: string[];
  servings: number | null;
  minutes: number;
  sourceUrl: string;
  meal: MealType;
};

// Photos are intentionally ignored. The recipe keeps a placeholder instead of the site's image.
export function parseRecipeHtml(html: string, sourceUrl: string): ParsedRecipe | null {
  const found: ParsedRecipe[] = [];
  for (const block of jsonLdBlocks(html)) {
    eachRecord(block, (record) => {
      const recipe = fromRecord(record, sourceUrl);
      if (recipe) found.push(recipe);
    });
  }
  if (found.length) {
    return found.sort((a, b) => b.ingredients.length - a.ingredients.length || b.steps.length - a.steps.length)[0];
  }
  return microdataRecipe(html, sourceUrl);
}

export function durationMinutes(value: unknown): number {
  const text = String(value ?? "").trim();
  if (!text) return 0;
  const iso = text.match(
    /^P(?:\d+Y)?(?:\d+M)?(?:\d+W)?(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i,
  );
  if (iso && /^P/i.test(text)) {
    return Math.round(Number(iso[1] || 0) * 1440 + Number(iso[2] || 0) * 60 + Number(iso[3] || 0));
  }
  const hours = Number(text.match(/(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?/i)?.[1] || 0);
  const minutes = Number(text.match(/(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?/i)?.[1] || 0);
  return Math.round(hours * 60 + minutes);
}

function fromRecord(record: Record<string, unknown>, sourceUrl: string): ParsedRecipe | null {
  if (!isRecipeType(record["@type"])) return null;
  const title = titleFrom(record.name);
  const ingredients = ingredientsFrom(record.recipeIngredient ?? record.ingredients);
  const steps = stepsFrom(record.recipeInstructions).slice(0, 80);
  if (!title || (ingredients.length === 0 && steps.length === 0)) return null;
  const minutes = durationMinutes(record.totalTime) || durationMinutes(record.prepTime) + durationMinutes(record.cookTime);
  return {
    title,
    ingredients,
    steps,
    servings: servingsFrom(record.recipeYield ?? record.yield),
    minutes,
    sourceUrl,
    meal: mealFrom(record.recipeCategory),
  };
}

function jsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const pattern = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(pattern)) {
    const raw = match[1].replace(/<!--|-->/g, "").trim();
    if (!raw) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      // A broken script is skipped. Another script on the page may still hold the recipe.
    }
  }
  return blocks;
}

function eachRecord(node: unknown, visit: (record: Record<string, unknown>) => void, depth = 0): void {
  if (depth > 6 || node == null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) eachRecord(item, visit, depth + 1);
    return;
  }
  const record = node as Record<string, unknown>;
  visit(record);
  if (record["@graph"]) eachRecord(record["@graph"], visit, depth + 1);
  if (record.mainEntity) eachRecord(record.mainEntity, visit, depth + 1);
}

function isRecipeType(value: unknown): boolean {
  const types = Array.isArray(value) ? value : [value];
  return types.some((type) => typeof type === "string" && /(^|\/)Recipe$/i.test(type));
}

function titleFrom(value: unknown): string {
  if (typeof value === "string") return cleanText(value).slice(0, 180);
  if (Array.isArray(value)) return titleFrom(value[0]);
  return "";
}

function ingredientsFrom(value: unknown): IngredientPart[] {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const parts: IngredientPart[] = [];
  for (const item of list) {
    const text = typeof item === "string" ? item : textField(item);
    const clean = cleanText(text);
    if (!clean) continue;
    parts.push(splitIngredient(clean));
    if (parts.length === 80) break;
  }
  return parts;
}

function textField(value: unknown): string {
  if (!value || typeof value !== "object" || !("text" in value)) return "";
  return typeof value.text === "string" ? value.text : "";
}

function stepsFrom(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === "string") {
    const broken = value.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|div)>/gi, "\n");
    return cleanText(broken)
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap((item) => stepsFrom(item));
  if (typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  if (record.itemListElement) {
    const nested = stepsFrom(record.itemListElement);
    if (nested.length) return nested;
  }
  const text = typeof record.text === "string" ? cleanText(record.text) : "";
  const name = typeof record.name === "string" ? cleanText(record.name) : "";
  if (/^step\s*\d+$/i.test(name)) return text ? [text] : [];
  if (text && name && name !== text && !text.startsWith(name)) return [`${name.replace(/:$/, "")}. ${text}`];
  if (text) return [text];
  if (name) return [name];
  return [];
}

function servingsFrom(value: unknown): number | null {
  const parts = Array.isArray(value) ? value : [value];
  const text = parts.map((part) => (typeof part === "number" ? String(part) : String(part ?? ""))).join(" ");
  const dozen = text.match(/(\d+(?:\.\d+)?)\s*dozen/i);
  if (dozen) {
    const amount = Number(dozen[1]) * 12;
    if (amount > 0 && amount < 1000) return amount;
  }
  for (const part of parts) {
    if (typeof part === "number" && part > 0 && part < 1000) return part;
    const match = String(part ?? "").match(/(\d+(?:\.\d+)?)/);
    if (!match) continue;
    const amount = Number(match[1]);
    if (amount > 0 && amount < 1000) return amount;
  }
  return null;
}

function mealFrom(value: unknown): MealType {
  const categories = Array.isArray(value) ? value : [value];
  const text = categories.map((item) => String(item ?? "")).join(" ");
  if (/breakfast/i.test(text)) return "Breakfast";
  if (/lunch/i.test(text)) return "Lunch";
  return "Dinner";
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

type Frame = { tag: string; scope: boolean; prop: string | null; text: string };

function microdataRecipe(html: string, sourceUrl: string): ParsedRecipe | null {
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "");
  const frames: Frame[] = [];
  const props: Record<string, string[]> = {};
  let sawRecipe = false;

  const scopes = () => frames.reduce((count, frame) => count + (frame.scope ? 1 : 0), 0);
  const add = (prop: string, value: string) => {
    const text = cleanText(value);
    if (!text) return;
    (props[prop] ??= []).push(text);
  };
  const addText = (value: string) => {
    for (let index = frames.length - 1; index >= 0; index -= 1) {
      if (frames[index].prop) {
        frames[index].text += value;
        return;
      }
    }
  };

  let cursor = 0;
  while (cursor < cleaned.length) {
    const start = cleaned.indexOf("<", cursor);
    if (start < 0) {
      addText(cleaned.slice(cursor));
      break;
    }
    if (start > cursor) addText(cleaned.slice(cursor, start));
    const tagEnd = findTagEnd(cleaned, start);
    if (tagEnd < 0) break;
    const tag = cleaned.slice(start, tagEnd);
    cursor = tagEnd;
    if (tag.startsWith("<!") || tag.startsWith("<?")) continue;
    const name = tag.match(/^<\s*\/?\s*([a-zA-Z0-9]+)/)?.[1]?.toLowerCase() ?? "";
    if (!name) continue;
    if (/^<\s*\//.test(tag)) {
      while (frames.length) {
        const frame = frames.pop();
        if (!frame) break;
        if (frame.prop) add(frame.prop, frame.text);
        if (frame.tag === name) break;
      }
      continue;
    }
    const attrs = tagAttrs(tag);
    const scope = Object.hasOwn(attrs, "itemscope");
    const recipe = /schema\.org\/Recipe\b/i.test(attrs.itemtype ?? "");
    if (recipe) sawRecipe = true;
    const openScopes = scopes();
    const prop = (recipe || openScopes > 0) && openScopes <= 1 ? (attrs.itemprop ?? "").toLowerCase() : "";
    const capture = prop && !scope ? prop : "";
    if (capture && attrs.content) add(capture, attrs.content);
    if (tag.endsWith("/>") || VOID_TAGS.has(name)) continue;
    frames.push({
      tag: name,
      scope: scope || recipe,
      prop: capture && !attrs.content ? capture : null,
      text: "",
    });
  }
  while (frames.length) {
    const frame = frames.pop();
    if (frame?.prop) add(frame.prop, frame.text);
  }
  if (!sawRecipe) return null;

  const title = props.name?.[0] ?? "";
  const ingredients = (props.recipeingredient ?? props.ingredients ?? []).slice(0, 80).map((line) => splitIngredient(line));
  const steps = (props.recipeinstructions ?? []).slice(0, 80);
  if (!title || (ingredients.length === 0 && steps.length === 0)) return null;
  const minutes =
    durationMinutes(props.totaltime?.[0]) || durationMinutes(props.preptime?.[0]) + durationMinutes(props.cooktime?.[0]);
  return {
    title,
    ingredients,
    steps,
    servings: servingsFrom(props.recipeyield?.[0] ?? props.yield?.[0]),
    minutes,
    sourceUrl,
    meal: mealFrom(props.recipecategory),
  };
}

function findTagEnd(html: string, start: number): number {
  let quote = "";
  for (let index = start + 1; index < html.length; index += 1) {
    const char = html[index];
    if (quote) {
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ">") return index + 1;
  }
  return -1;
}

function tagAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const body = tag.replace(/^<\s*\/?\s*[a-zA-Z0-9]+\s*/, "").replace(/\/?\s*>$/, "");
  for (const match of body.matchAll(/([:@\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}
