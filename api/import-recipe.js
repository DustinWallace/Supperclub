// Built from src/server/importRecipe.ts. Edit the TypeScript, then run npm run build.

// src/lib/fetchRecipe.ts
import { lookup } from "node:dns/promises";

// src/lib/ingredients.ts
var FRACTIONS = {
  "\xBD": 1 / 2,
  "\u2153": 1 / 3,
  "\u2154": 2 / 3,
  "\xBC": 1 / 4,
  "\xBE": 3 / 4,
  "\u215B": 1 / 8,
  "\u215C": 3 / 8,
  "\u215D": 5 / 8,
  "\u215E": 7 / 8
};
var UNIT_WORDS = "tablespoons?|teaspoons?|tbsp|tbsps?|tsp|tsps?|tbs|pounds?|lbs?|ounces?|kilograms?|grams?|cups?|milliliters?|bunche?s?|servings?|slices?|cans?|kg|oz|lb|ml|g|c";
var UNIT_PATTERN = new RegExp(`^(${UNIT_WORDS})\\.?(?![a-z])`, "i");
function cleanText(value) {
  return decodeEntities(value).replace(/<[^>]+>/g, " ").replace(/\u2044/g, "/").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}
function splitIngredient(input) {
  let text = cleanText(input).replace(/^[-*•]\s*/, "").replace(/^(about|approximately|roughly)\s+/i, "");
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
function roundQuantity(value) {
  return Number(value.toFixed(3));
}
function decodeEntities(value) {
  return value.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, digits) => String.fromCharCode(Number(digits))).replace(/&#x([0-9a-f]+);/gi, (_, digits) => String.fromCharCode(parseInt(digits, 16)));
}
function stripAlternateMeasures(value) {
  return value.replace(/\(([^)]*)\)/g, (full, inner) => isAlternateMeasure(inner) ? " " : full);
}
function isAlternateMeasure(inner) {
  if (!/\d|½|⅓|⅔|¼|¾|⅛/.test(inner)) return false;
  const leftover = inner.replace(/\b(about|approx(?:imately)?|or|and)\b/gi, "").replace(/\b(cups?|tablespoons?|teaspoons?|tbsp|tbs|tsp|pounds?|lbs?|ounces?|oz|grams?|kilograms?|kg|milliliters?|ml|sticks?)\b/gi, "").replace(/(\d)\s*(g|kg|ml|oz|lb|mg)\b/gi, "$1").replace(/[^a-z]/gi, "");
  return leftover.length === 0;
}
function parseLeadingAmount(source) {
  const first = parseAmountToken(source);
  if (!first) return null;
  const range = first.rest.match(/^\s*(?:to|–)\s+|^\s*-\s*(?=\d)/i);
  if (!range) return first;
  const second = parseAmountToken(first.rest.slice(range[0].length));
  if (!second) return first;
  return { value: Math.max(first.value, second.value), rest: second.rest };
}
function parseAmountToken(source) {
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
function dropSecondMeasure(rest) {
  const slash = rest.match(/^\/\s*/);
  if (!slash) return rest;
  const second = parseLeadingAmount(rest.slice(slash[0].length));
  if (!second) return rest;
  const secondUnit = second.rest.trimStart().match(UNIT_PATTERN);
  if (!secondUnit) return rest;
  return second.rest.trimStart().slice(secondUnit[0].length).trimStart();
}
function canonicalUnit(raw) {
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
  if (word === "kilogram" || word === "kilograms" || word === "kg") return { unit: "g", quantityScale: 1e3, prefix: "" };
  if (word === "serving" || word === "servings") return { unit: "serving", quantityScale: 1, prefix: "" };
  if (word === "bunch" || word === "bunches") return { unit: "bunch", quantityScale: 1, prefix: "" };
  if (word === "can" || word === "cans") return { unit: "can", quantityScale: 1, prefix: "" };
  if (word === "slice" || word === "slices") return { unit: "slices", quantityScale: 1, prefix: "" };
  if (word === "ml" || word === "milliliter" || word === "milliliters") return { unit: "", quantityScale: 1, prefix: "ml" };
  return { unit: "", quantityScale: 1, prefix: word };
}

// src/lib/recipeImport.ts
function parseRecipeHtml(html, sourceUrl) {
  const found = [];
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
function durationMinutes(value) {
  const text = String(value ?? "").trim();
  if (!text) return 0;
  const iso = text.match(
    /^P(?:\d+Y)?(?:\d+M)?(?:\d+W)?(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i
  );
  if (iso && /^P/i.test(text)) {
    return Math.round(Number(iso[1] || 0) * 1440 + Number(iso[2] || 0) * 60 + Number(iso[3] || 0));
  }
  const hours = Number(text.match(/(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?/i)?.[1] || 0);
  const minutes = Number(text.match(/(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?/i)?.[1] || 0);
  return Math.round(hours * 60 + minutes);
}
function fromRecord(record, sourceUrl) {
  if (!isRecipeType(record["@type"])) return null;
  const title = titleFrom(record.name);
  const ingredients = ingredientsFrom(record.recipeIngredient ?? record.ingredients);
  const steps = stepsFrom(record.recipeInstructions).slice(0, 80);
  if (!title || ingredients.length === 0 && steps.length === 0) return null;
  const minutes = durationMinutes(record.totalTime) || durationMinutes(record.prepTime) + durationMinutes(record.cookTime);
  return {
    title,
    ingredients,
    steps,
    servings: servingsFrom(record.recipeYield ?? record.yield),
    minutes,
    sourceUrl,
    meal: mealFrom(record.recipeCategory)
  };
}
function jsonLdBlocks(html) {
  const blocks = [];
  const pattern = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(pattern)) {
    const raw = match[1].replace(/<!--|-->/g, "").trim();
    if (!raw) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
    }
  }
  return blocks;
}
function eachRecord(node, visit, depth = 0) {
  if (depth > 6 || node == null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) eachRecord(item, visit, depth + 1);
    return;
  }
  const record = node;
  visit(record);
  if (record["@graph"]) eachRecord(record["@graph"], visit, depth + 1);
  if (record.mainEntity) eachRecord(record.mainEntity, visit, depth + 1);
}
function isRecipeType(value) {
  const types = Array.isArray(value) ? value : [value];
  return types.some((type) => typeof type === "string" && /(^|\/)Recipe$/i.test(type));
}
function titleFrom(value) {
  if (typeof value === "string") return cleanText(value).slice(0, 180);
  if (Array.isArray(value)) return titleFrom(value[0]);
  return "";
}
function ingredientsFrom(value) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const parts = [];
  for (const item of list) {
    const text = typeof item === "string" ? item : textField(item);
    const clean = cleanText(text);
    if (!clean) continue;
    parts.push(splitIngredient(clean));
    if (parts.length === 80) break;
  }
  return parts;
}
function textField(value) {
  if (!value || typeof value !== "object" || !("text" in value)) return "";
  return typeof value.text === "string" ? value.text : "";
}
function stepsFrom(value) {
  if (!value) return [];
  if (typeof value === "string") {
    const broken = value.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|div)>/gi, "\n");
    return cleanText(broken).split(/\n+/).map((line) => line.trim()).filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap((item) => stepsFrom(item));
  if (typeof value !== "object") return [];
  const record = value;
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
function servingsFrom(value) {
  const parts = Array.isArray(value) ? value : [value];
  const text = parts.map((part) => typeof part === "number" ? String(part) : String(part ?? "")).join(" ");
  const dozen = text.match(/(\d+(?:\.\d+)?)\s*dozen/i);
  if (dozen) {
    const amount = Number(dozen[1]) * 12;
    if (amount > 0 && amount < 1e3) return amount;
  }
  for (const part of parts) {
    if (typeof part === "number" && part > 0 && part < 1e3) return part;
    const match = String(part ?? "").match(/(\d+(?:\.\d+)?)/);
    if (!match) continue;
    const amount = Number(match[1]);
    if (amount > 0 && amount < 1e3) return amount;
  }
  return null;
}
function mealFrom(value) {
  const categories = Array.isArray(value) ? value : [value];
  const text = categories.map((item) => String(item ?? "")).join(" ");
  if (/breakfast/i.test(text)) return "Breakfast";
  if (/lunch/i.test(text)) return "Lunch";
  return "Dinner";
}
var VOID_TAGS = /* @__PURE__ */ new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
function microdataRecipe(html, sourceUrl) {
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "");
  const frames = [];
  const props = {};
  let sawRecipe = false;
  const scopes = () => frames.reduce((count, frame) => count + (frame.scope ? 1 : 0), 0);
  const add = (prop, value) => {
    const text = cleanText(value);
    if (!text) return;
    (props[prop] ??= []).push(text);
  };
  const addText = (value) => {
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
      text: ""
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
  if (!title || ingredients.length === 0 && steps.length === 0) return null;
  const minutes = durationMinutes(props.totaltime?.[0]) || durationMinutes(props.preptime?.[0]) + durationMinutes(props.cooktime?.[0]);
  return {
    title,
    ingredients,
    steps,
    servings: servingsFrom(props.recipeyield?.[0] ?? props.yield?.[0]),
    minutes,
    sourceUrl,
    meal: mealFrom(props.recipecategory)
  };
}
function findTagEnd(html, start) {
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
function tagAttrs(tag) {
  const attrs = {};
  const body = tag.replace(/^<\s*\/?\s*[a-zA-Z0-9]+\s*/, "").replace(/\/?\s*>$/, "");
  for (const match of body.matchAll(/([:@\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}

// src/lib/fetchRecipe.ts
var BLOCKED = "That address isn't allowed.";
var MAX_BYTES = 2 * 1024 * 1024;
var TIMEOUT_MS = 8e3;
var MAX_REDIRECTS = 3;
var ImportError = class extends Error {
  keepSource;
  constructor(message, keepSource = true) {
    super(message);
    this.name = "ImportError";
    this.keepSource = keepSource;
  }
};
async function dnsLookup(hostname) {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}
function isPrivateAddress(ip) {
  const value = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = value.startsWith("::ffff:") ? value.slice(7) : value;
  if (mapped.includes(":")) {
    if (mapped === "::1" || mapped === "::") return true;
    if (mapped.startsWith("fc") || mapped.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(mapped)) return true;
    return mapped.startsWith("ff");
  }
  const parts = mapped.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return a >= 224;
}
function isIpLiteral(host) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
}
async function assertPublicHttpUrl(raw, resolve = dnsLookup) {
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ImportError("That doesn't look like a web address.", false);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ImportError("Use a link that starts with http:// or https://.", false);
  }
  if (url.username || url.password) {
    throw new ImportError("That link includes a username or password, so it was blocked.", false);
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host === "metadata.google.internal") {
    throw new ImportError(BLOCKED, false);
  }
  if (/^\d+$/.test(host) || host.split(".").some((label) => label.length > 1 && /^0\d+$/.test(label))) {
    throw new ImportError(BLOCKED, false);
  }
  if (isIpLiteral(host)) {
    if (isPrivateAddress(host)) throw new ImportError(BLOCKED, false);
    return url;
  }
  let ips = [];
  try {
    ips = await resolve(host);
  } catch {
    throw new ImportError("We couldn't find that address.", false);
  }
  if (!ips.length || ips.some((ip) => isPrivateAddress(ip))) throw new ImportError(BLOCKED, false);
  return url;
}
async function readPublicPage(rawUrl, options = {}) {
  const resolve = options.lookup ?? dnsLookup;
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const maxBytes = options.maxBytes ?? MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicHttpUrl(current, resolve);
    let response;
    try {
      response = await fetchImpl(url.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "en-US,en;q=0.9",
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        }
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") throw new ImportError("That page took too long to load.");
      throw new ImportError("We couldn't open that page.");
    }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) throw new ImportError("That page redirected too many times.");
      current = new URL(location, url).href;
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new ImportError("We couldn't open that page.");
    const type = response.headers.get("content-type") ?? "";
    if (type && !/text\/html|application\/xhtml\+xml/i.test(type)) {
      throw new ImportError("That link doesn't point to a recipe page.");
    }
    return readLimited(response, maxBytes);
  }
  throw new ImportError("That page redirected too many times.");
}
async function readLimited(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new ImportError("That page is too large to import.");
    return text;
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => void 0);
      throw new ImportError("That page is too large to import.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
async function importRecipeResponse(request, options = {}) {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Send the recipe link with POST.", manual: true, source: null }, 405);
  }
  let payload = null;
  try {
    payload = await request.json();
  } catch {
    payload = null;
  }
  const url = payload && typeof payload === "object" && "url" in payload ? payload.url : "";
  if (typeof url !== "string" || !url.trim() || url.length > 2e3) {
    return json({ ok: false, error: "Paste a recipe link.", manual: true, source: null }, 400);
  }
  try {
    const page = await assertPublicHttpUrl(url, options.lookup);
    const html = await readPublicPage(page.href, options);
    const recipe = parseRecipeHtml(html, page.href);
    if (!recipe) {
      return json(
        {
          ok: false,
          error: "No recipe was found on that page. You can enter it yourself.",
          manual: true,
          source: page.href
        },
        422
      );
    }
    return json({ ok: true, recipe }, 200);
  } catch (error) {
    if (error instanceof ImportError) {
      return json({ ok: false, error: error.message, manual: true, source: error.keepSource ? pageUrl(url) : null }, 400);
    }
    return json(
      { ok: false, error: "Something went wrong reading that page. You can enter it yourself.", manual: true, source: null },
      500
    );
  }
}
function pageUrl(value) {
  try {
    const url = new URL(value);
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}
function json(body, status) {
  return Response.json(body, { status });
}

// src/server/importRecipe.ts
function GET(request) {
  return importRecipeResponse(request);
}
function POST(request) {
  return importRecipeResponse(request);
}
export {
  GET,
  POST
};
