// Ingredient lines are stored as "1.5 cup flour" so the grocery list can read them
// with the same measureIngredient pattern the built-in recipes already use.

export type IngredientPart = {
  quantity: number;
  unit: string;
  name: string;
};

export const INGREDIENT_UNITS = ["cup", "tbsp", "tsp", "lb", "oz", "g", "serving", "bunch", "can", "slices"] as const;

const FRACTIONS: Record<string, number> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};

// Longer names come first so "tablespoon" wins over "t" and "gram" wins over "g".
const UNIT_WORDS =
  "tablespoons?|teaspoons?|tbsp|tbsps?|tsp|tsps?|tbs|pounds?|lbs?|ounces?|kilograms?|grams?|cups?|milliliters?|bunche?s?|servings?|slices?|cans?|kg|oz|lb|ml|g|c";
const UNIT_PATTERN = new RegExp(`^(${UNIT_WORDS})\\.?(?![a-z])`, "i");

export function cleanText(value: string): string {
  return decodeEntities(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/\u2044/g, "/")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitIngredient(input: string): IngredientPart {
  let text = cleanText(input)
    .replace(/^[-*•]\s*/, "")
    .replace(/^(about|approximately|roughly)\s+/i, "");
  text = stripAlternateMeasures(text).replace(/\s+/g, " ").trim();
  const amount = parseLeadingAmount(text);
  if (!amount || amount.value <= 0) {
    return { quantity: 1, unit: "", name: text || "ingredient" };
  }

  let rest = amount.rest.trimStart();
  let quantity = amount.value;
  let unit = "";
  let prefix = "";
  const unitMatch = rest.match(UNIT_PATTERN);
  if (unitMatch) {
    const mapped = canonicalUnit(unitMatch[1]);
    quantity *= mapped.quantityScale;
    unit = mapped.unit;
    prefix = mapped.prefix;
    rest = rest.slice(unitMatch[0].length).trimStart();
    rest = dropSecondMeasure(rest);
  }

  let name = rest.replace(/^of\s+/i, "").trim();
  if (prefix) name = `${prefix} ${name}`.trim();
  if (!name) name = text;
  return { quantity: roundQuantity(quantity), unit, name };
}

export function ingredientLine(part: IngredientPart): string {
  const name = part.name.replace(/\s+/g, " ").trim();
  if (!name) throw new Error("Ingredient needs a name.");
  if (!Number.isFinite(part.quantity) || part.quantity <= 0) throw new Error("Ingredient needs a quantity.");
  const known = (INGREDIENT_UNITS as readonly string[]).includes(part.unit);
  const unit = known ? part.unit : "";
  const fullName = known || !part.unit.trim() ? name : `${part.unit.trim()} ${name}`;
  return [String(roundQuantity(part.quantity)), unit, fullName].filter(Boolean).join(" ");
}

function roundQuantity(value: number): number {
  return Number(value.toFixed(3));
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, digits: string) => String.fromCharCode(Number(digits)))
    .replace(/&#x([0-9a-f]+);/gi, (_, digits: string) => String.fromCharCode(parseInt(digits, 16)));
}

// "(28 ounce)" and "(12 Tbsp; 170g)" are a second way of writing the same amount.
// Notes such as "(softened)" or "(spooned and leveled)" stay in the name.
function stripAlternateMeasures(value: string): string {
  return value.replace(/\(([^)]*)\)/g, (full, inner: string) => (isAlternateMeasure(inner) ? " " : full));
}

function isAlternateMeasure(inner: string): boolean {
  if (!/\d|½|⅓|⅔|¼|¾|⅛/.test(inner)) return false;
  const leftover = inner
    .replace(/\b(about|approx(?:imately)?|or|and)\b/gi, "")
    .replace(/\b(cups?|tablespoons?|teaspoons?|tbsp|tbs|tsp|pounds?|lbs?|ounces?|oz|grams?|kilograms?|kg|milliliters?|ml|sticks?)\b/gi, "")
    .replace(/(\d)\s*(g|kg|ml|oz|lb|mg)\b/gi, "$1")
    .replace(/[^a-z]/gi, "");
  return leftover.length === 0;
}

function parseLeadingAmount(source: string): { value: number; rest: string } | null {
  const first = parseAmountToken(source);
  if (!first) return null;
  const range = first.rest.match(/^\s*(?:to|–)\s+|^\s*-\s*(?=\d)/i);
  if (!range) return first;
  const second = parseAmountToken(first.rest.slice(range[0].length));
  if (!second) return first;
  return { value: Math.max(first.value, second.value), rest: second.rest };
}

function parseAmountToken(source: string): { value: number; rest: string } | null {
  const text = source.trimStart();
  let match = text.match(/^(\d+)\s+and\s+(\d+)\s*\/\s*(\d+)\b/i);
  if (match && Number(match[3])) {
    return { value: Number(match[1]) + Number(match[2]) / Number(match[3]), rest: text.slice(match[0].length) };
  }
  match = text.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)\b/);
  if (match && Number(match[3])) {
    return { value: Number(match[1]) + Number(match[2]) / Number(match[3]), rest: text.slice(match[0].length) };
  }
  match = text.match(/^(\d+)\s*([½⅓⅔¼¾⅛⅜⅝⅞])/);
  if (match) return { value: Number(match[1]) + FRACTIONS[match[2]], rest: text.slice(match[0].length) };
  match = text.match(/^(\d+)\s*\/\s*(\d+)\b/);
  if (match && Number(match[2])) {
    return { value: Number(match[1]) / Number(match[2]), rest: text.slice(match[0].length) };
  }
  match = text.match(/^([½⅓⅔¼¾⅛⅜⅝⅞])/);
  if (match) return { value: FRACTIONS[match[1]], rest: text.slice(match[0].length) };
  match = text.match(/^(\d+(?:\.\d+)?)/);
  if (match) return { value: Number(match[1]), rest: text.slice(match[0].length) };
  return null;
}

// "8 tablespoons/113 grams butter" keeps the first measure. The part after the slash is the same amount in grams.
function dropSecondMeasure(rest: string): string {
  const slash = rest.match(/^\/\s*/);
  if (!slash) return rest;
  const second = parseLeadingAmount(rest.slice(slash[0].length));
  if (!second) return rest;
  const secondUnit = second.rest.trimStart().match(UNIT_PATTERN);
  if (!secondUnit) return rest;
  return second.rest.trimStart().slice(secondUnit[0].length).trimStart();
}

function canonicalUnit(raw: string): { unit: string; quantityScale: number; prefix: string } {
  const word = raw.toLowerCase().replace(/\.$/, "");
  if (word === "cup" || word === "cups" || word === "c") return { unit: "cup", quantityScale: 1, prefix: "" };
  if (word === "tablespoon" || word === "tablespoons" || word === "tbsp" || word === "tbsps" || word === "tbs") {
    return { unit: "tbsp", quantityScale: 1, prefix: "" };
  }
  if (word === "teaspoon" || word === "teaspoons" || word === "tsp" || word === "tsps") {
    return { unit: "tsp", quantityScale: 1, prefix: "" };
  }
  if (word === "pound" || word === "pounds" || word === "lb" || word === "lbs") {
    return { unit: "lb", quantityScale: 1, prefix: "" };
  }
  if (word === "ounce" || word === "ounces" || word === "oz") return { unit: "oz", quantityScale: 1, prefix: "" };
  if (word === "gram" || word === "grams" || word === "g") return { unit: "g", quantityScale: 1, prefix: "" };
  if (word === "kilogram" || word === "kilograms" || word === "kg") return { unit: "g", quantityScale: 1000, prefix: "" };
  if (word === "serving" || word === "servings") return { unit: "serving", quantityScale: 1, prefix: "" };
  if (word === "bunch" || word === "bunches") return { unit: "bunch", quantityScale: 1, prefix: "" };
  if (word === "can" || word === "cans") return { unit: "can", quantityScale: 1, prefix: "" };
  if (word === "slice" || word === "slices") return { unit: "slices", quantityScale: 1, prefix: "" };
  if (word === "ml" || word === "milliliter" || word === "milliliters") return { unit: "", quantityScale: 1, prefix: "ml" };
  return { unit: "", quantityScale: 1, prefix: word };
}
