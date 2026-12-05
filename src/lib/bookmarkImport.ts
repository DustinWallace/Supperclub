import { recipePageUrl } from "./pageUrl";
import { parseRecipeHtml, type ParsedRecipe } from "./recipeImport";

export const BOOKMARK_ALERT = "Supperclub couldn't find a recipe on this page.";

const STORAGE_KEY = "supperclub.bookmark-import.v1";
const MAX_SCRIPTS = 12;
const MAX_SCRIPT = 250_000;

export type CollectedRecipe = {
  jsonLd: string[];
  microdata: string;
};

type PageNode = {
  textContent: string | null;
  outerHTML?: string;
  getAttribute(name: string): string | null;
};

type PageDocument = {
  querySelectorAll(selector: string): ArrayLike<PageNode>;
};

// Survives a reload during sign-in. The fragment itself is cleared right away.
let memoryHash = "";

// This function is copied into the bookmarklet with toString(). It must not use
// anything from outside its own body: the recipe page cannot load our app code.
export function collectRecipePage(doc: PageDocument): CollectedRecipe | null {
  function hasRecipe(value: unknown, depth: number): boolean {
    if (depth > 8 || value == null || typeof value !== "object") return false;
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        if (hasRecipe(value[index], depth + 1)) return true;
      }
      return false;
    }
    const record = value as Record<string, unknown>;
    const types = Array.isArray(record["@type"]) ? record["@type"] : [record["@type"]];
    for (let index = 0; index < types.length; index += 1) {
      const type = types[index];
      if (typeof type === "string" && /(^|\/)Recipe$/i.test(type)) return true;
    }
    return hasRecipe(record["@graph"], depth + 1) || hasRecipe(record.mainEntity, depth + 1);
  }

  const jsonLd: string[] = [];
  const scripts = doc.querySelectorAll("script");
  for (let index = 0; index < scripts.length; index += 1) {
    const script = scripts[index];
    const type = script.getAttribute("type") ?? "";
    if (!/ld\+json/i.test(type)) continue;
    const text = script.textContent ?? "";
    if (!text.trim()) continue;
    try {
      if (!hasRecipe(JSON.parse(text), 0)) continue;
    } catch {
      continue;
    }
    jsonLd.push(text);
  }
  if (jsonLd.length) return { jsonLd, microdata: "" };

  const nodes = doc.querySelectorAll("[itemtype]");
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const itemtype = node.getAttribute("itemtype") ?? "";
    if (!/(^|\/|\s)Recipe\b/i.test(itemtype)) continue;
    const microdata = node.outerHTML ?? "";
    if (microdata) return { jsonLd: [], microdata };
  }
  return null;
}

function scriptBlock(text: string): string {
  // A recipe title could contain the characters </script>. Escaping the slash keeps the tag intact.
  return `<script type="application/ld+json">${text.replace(/<\/script/gi, "<\\/script")}</script>`;
}

function readPacket(value: unknown): CollectedRecipe & { url: string } | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.url !== "string" || record.url.length > 2000) return null;
  if (!Array.isArray(record.jsonLd) || record.jsonLd.length > MAX_SCRIPTS) return null;
  const jsonLd: string[] = [];
  for (const item of record.jsonLd) {
    if (typeof item !== "string" || item.length > MAX_SCRIPT) return null;
    jsonLd.push(item);
  }
  if (typeof record.microdata !== "string" || record.microdata.length > MAX_SCRIPT) return null;
  return { url: record.url, jsonLd, microdata: record.microdata };
}

// Reads the encoded fragment from a full href. location.hash is already decoded,
// and decoding it again would break a recipe that contains a % sign.
export function recipeFromBookmarkHash(value: string): ParsedRecipe | null {
  const mark = value.indexOf("#");
  const hash = mark >= 0 ? value.slice(mark) : value;
  if (!hash.startsWith("#save=")) return null;
  let decoded = hash.slice("#save=".length);
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return null;
  }
  let packet: unknown;
  try {
    packet = JSON.parse(decoded);
  } catch {
    return null;
  }
  const parsed = readPacket(packet);
  if (!parsed) return null;
  const source = recipePageUrl(parsed.url);
  if (!source) return null;
  const html = parsed.jsonLd.map(scriptBlock).join("") + parsed.microdata;
  if (!html.trim()) return null;
  return parseRecipeHtml(html, source);
}

type BookmarkStorage = {
  getItem?(key: string): string | null;
  setItem?(key: string, value: string): void;
  removeItem?(key: string): void;
};

export function captureBookmark(href: string, storage: BookmarkStorage | null): string {
  const mark = href.indexOf("#");
  if (mark < 0) return "";
  const hash = href.slice(mark);
  if (!hash.startsWith("#save=")) return "";
  if (recipeFromBookmarkHash(hash)) {
    memoryHash = hash;
    try {
      storage?.setItem?.(STORAGE_KEY, hash);
    } catch {
      // Private browsing can refuse storage. The in-memory copy still covers this tab.
    }
  }
  return `${href.slice(0, mark)}#recipes`;
}

export function loadBookmark(storage: BookmarkStorage | null): ParsedRecipe | null {
  let saved = "";
  try {
    saved = storage?.getItem?.(STORAGE_KEY) ?? "";
  } catch {
    saved = "";
  }
  const hash = saved || memoryHash;
  if (!hash) return null;
  const recipe = recipeFromBookmarkHash(hash);
  if (!recipe) {
    memoryHash = "";
    try {
      storage?.removeItem?.(STORAGE_KEY);
    } catch {
      // Ignore a storage that cannot be updated.
    }
  }
  return recipe;
}

export function forgetBookmark(storage: BookmarkStorage | null): void {
  memoryHash = "";
  try {
    storage?.removeItem?.(STORAGE_KEY);
  } catch {
    // Ignore a storage that cannot be updated.
  }
}

export function bookmarkletHref(appOrigin: string): string {
  const origin = appOrigin.replace(/\/$/, "");
  const collect = collectRecipePage.toString().replace(/[\n\r]+/g, " ");
  const code = `(function(){var found=(${collect})(document);if(!found){alert(${JSON.stringify(BOOKMARK_ALERT)});return;}var page=String(location.href||"").split("#")[0];var packet=JSON.stringify({url:page,jsonLd:found.jsonLd,microdata:found.microdata});window.open(${JSON.stringify(origin)}+"/#save="+encodeURIComponent(packet));})();`;
  return `javascript:${code}`;
}
