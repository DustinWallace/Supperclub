import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOOKMARK_ALERT,
  bookmarkletHref,
  captureBookmark,
  collectRecipePage,
  forgetBookmark,
  loadBookmark,
  recipeFromBookmarkHash,
} from "./bookmarkImport";

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

type El = {
  textContent: string | null;
  outerHTML: string;
  getAttribute(name: string): string | null;
};

// A tiny stand-in for the two DOM calls the bookmarklet makes.
function pageFrom(html: string): { querySelectorAll(selector: string): El[] } {
  const scripts: El[] = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const type = /type\s*=\s*["']([^"']*)["']/i.exec(match[1])?.[1] ?? "";
    scripts.push({
      textContent: match[2],
      outerHTML: match[0],
      getAttribute: (name) => (name.toLowerCase() === "type" ? type : null),
    });
  }
  const nodes: El[] = [];
  for (const match of html.matchAll(/<([a-zA-Z0-9]+)\b([^>]*\bitemtype\s*=\s*["'][^"']+["'][^>]*)>/gi)) {
    const tag = match[1];
    const itemtype = /itemtype\s*=\s*["']([^"']+)["']/i.exec(match[2])?.[1] ?? "";
    const start = match.index ?? 0;
    const rest = html.slice(start);
    const end = rest.search(new RegExp(`</${tag}>`, "i"));
    const outer = end >= 0 ? rest.slice(0, end + `</${tag}>`.length) : match[0];
    nodes.push({
      textContent: outer,
      outerHTML: outer,
      getAttribute: (name) => (name.toLowerCase() === "itemtype" ? itemtype : null),
    });
  }
  return {
    querySelectorAll(selector: string) {
      if (selector === "script") return scripts;
      if (selector === "[itemtype]") return nodes;
      return [];
    },
  };
}

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

function recipePacket(extra?: Record<string, unknown>) {
  return {
    url: "https://example.com/soup",
    jsonLd: [
      JSON.stringify({
        "@type": "Recipe",
        name: "<script>alert(1)</script>Tomato soup",
        image: "https://example.com/soup.jpg",
        recipeYield: "4",
        totalTime: "PT40M",
        recipeIngredient: ["2 tablespoons olive oil"],
        recipeInstructions: ["Warm the oil.", "Use 100% whole wheat."],
      }),
    ],
    microdata: "<img src=x onerror=alert(1)>",
    ...extra,
  };
}

function saveHref(packet: unknown, base = "https://supperclub.example/"): string {
  return `${base}#save=${encodeURIComponent(JSON.stringify(packet))}`;
}

describe("page-to-recipe extraction", () => {
  it("reads JSON-LD from the page and keeps the recipe text", () => {
    const found = collectRecipePage(pageFrom(fixture("json-ld.html")));
    expect(found?.jsonLd.length).toBe(1);
    const recipe = recipeFromBookmarkHash(
      saveHref({ url: "https://example.com/beans", jsonLd: found?.jsonLd, microdata: "" }),
    );
    expect(recipe).toMatchObject({
      title: "Weeknight beans",
      servings: 6,
      minutes: 85,
      sourceUrl: "https://example.com/beans",
      steps: ["Soak the beans.", "Simmer with the tomatoes."],
    });
    expect(JSON.stringify(recipe)).not.toContain("beans.jpg");
  });

  it("reads a recipe tucked in @graph", () => {
    const found = collectRecipePage(pageFrom(fixture("json-ld-graph.html")));
    const recipe = recipeFromBookmarkHash(
      saveHref({ url: "https://example.com/oats", jsonLd: found?.jsonLd, microdata: "" }),
    );
    expect(recipe).toMatchObject({ title: "Morning oats", meal: "Breakfast", servings: 2 });
    expect(JSON.stringify(recipe)).not.toContain("logo.jpg");
  });

  it("falls back to microdata and skips a nested author", () => {
    const found = collectRecipePage(pageFrom(fixture("microdata.html")));
    expect(found?.jsonLd).toEqual([]);
    const recipe = recipeFromBookmarkHash(
      saveHref({ url: "https://example.com/soup", jsonLd: [], microdata: found?.microdata }),
    );
    expect(recipe).toMatchObject({
      title: "Tomato soup",
      steps: ["Warm the oil.", "Add the tomatoes and simmer."],
    });
    expect(JSON.stringify(recipe)).not.toContain("Ada");
    expect(JSON.stringify(recipe)).not.toContain("soup.jpg");
  });

  it("returns nothing when the page has no recipe", () => {
    expect(collectRecipePage(pageFrom(fixture("no-recipe.html")))).toBeNull();
  });

  it("still reads JSON-LD when the script type has a charset", () => {
    const html = `<script type="application/ld+json; charset=utf-8">
      {"@type":"Recipe","name":"Toast","recipeIngredient":["1 slice bread"],"recipeInstructions":["Toast it."]}
    </script>`;
    const found = collectRecipePage(pageFrom(html));
    expect(found?.jsonLd).toHaveLength(1);
    expect(recipeFromBookmarkHash(saveHref({ url: "https://example.com/toast", jsonLd: found?.jsonLd, microdata: "" }))?.title).toBe(
      "Toast",
    );
  });

  it("uses microdata when the only JSON-LD is not a recipe", () => {
    const html = `${fixture("no-recipe.html")}
      <article itemscope itemtype="https://schema.org/Recipe">
        <h1 itemprop="name">Toast</h1>
        <span itemprop="recipeIngredient">1 slice bread</span>
        <span itemprop="recipeInstructions">Toast it.</span>
      </article>`;
    const found = collectRecipePage(pageFrom(html));
    expect(found?.jsonLd).toEqual([]);
    expect(found?.microdata).toContain("Toast");
  });
});

describe("bookmark fragment", () => {
  const storage = new MemoryStorage();

  afterEach(() => {
    forgetBookmark(storage);
  });

  it("validates the fragment through the recipe parser and drops markup", () => {
    const recipe = recipeFromBookmarkHash(saveHref(recipePacket()));
    expect(recipe).toMatchObject({
      title: "alert(1) Tomato soup",
      sourceUrl: "https://example.com/soup",
      steps: ["Warm the oil.", "Use 100% whole wheat."],
    });
    expect(recipe?.title).not.toContain("<");
    expect(JSON.stringify(recipe)).not.toContain("onerror");
    expect(JSON.stringify(recipe)).not.toContain("soup.jpg");
    expect(JSON.stringify(recipe)).toContain("100%");
  });

  it("rejects a fragment that is not a parsed recipe", () => {
    expect(recipeFromBookmarkHash("#recipes")).toBeNull();
    expect(recipeFromBookmarkHash("#save=" + encodeURIComponent("{"))).toBeNull();
    expect(
      recipeFromBookmarkHash(
        saveHref({
          url: "https://example.com/x",
          title: "<img src=x onerror=alert(1)>",
          ingredients: ["1 cup evil"],
        }),
      ),
    ).toBeNull();
    expect(
      recipeFromBookmarkHash(
        saveHref({
          url: "javascript:alert(1)",
          jsonLd: recipePacket().jsonLd,
          microdata: "",
        }),
      ),
    ).toBeNull();
    expect(
      recipeFromBookmarkHash(
        saveHref({
          url: "https://user:pass@example.com/soup",
          jsonLd: recipePacket().jsonLd,
          microdata: "",
        }),
      ),
    ).toBeNull();
  });

  it("rejects a fragment that is too large to trust", () => {
    expect(
      recipeFromBookmarkHash(
        saveHref({
          url: "https://example.com/x",
          jsonLd: ["x".repeat(300_000)],
          microdata: "",
        }),
      ),
    ).toBeNull();
  });

  it("stores a valid fragment and points the page at recipes", () => {
    const href = saveHref(recipePacket(), "https://supperclub.example/?from=bookmark");
    expect(captureBookmark(href, storage)).toBe("https://supperclub.example/?from=bookmark#recipes");
    expect(loadBookmark(storage)?.title).toBe("alert(1) Tomato soup");
    expect(captureBookmark("https://supperclub.example/#recipes", storage)).toBe("");
  });

  it("clears a fragment that is not a recipe and does not keep it", () => {
    const next = captureBookmark("https://supperclub.example/#save=" + encodeURIComponent(JSON.stringify({ url: "https://example.com/x", html: "<p>Hi</p>" })), storage);
    expect(next).toBe("https://supperclub.example/#recipes");
    expect(loadBookmark(storage)).toBeNull();
  });

  it("keeps the recipe for sign-in after a fresh page load", async () => {
    captureBookmark(saveHref(recipePacket()), storage);
    vi.resetModules();
    const fresh = await import("./bookmarkImport");
    expect(fresh.loadBookmark(storage)?.sourceUrl).toBe("https://example.com/soup");
    fresh.forgetBookmark(storage);
    expect(fresh.loadBookmark(storage)).toBeNull();
  });
});

describe("bookmarklet", () => {
  it("opens the app with the fragment and does not call the network", () => {
    const href = bookmarkletHref("https://supperclub.example");
    expect(href.startsWith("javascript:")).toBe(true);
    expect(href).toContain("https://supperclub.example");
    expect(href).toContain("/#save=");
    expect(href).not.toMatch(/fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/);

    let opened = "";
    let alerted = "";
    runInNewContext(
      href.slice("javascript:".length),
      {
        document: pageFrom(fixture("json-ld.html")),
        location: { href: "https://example.com/beans#comments" },
        window: {
          open(url: string) {
            opened = url;
          },
        },
        alert(message: string) {
          alerted = message;
        },
      },
      { timeout: 1000 },
    );
    expect(alerted).toBe("");
    const recipe = recipeFromBookmarkHash(opened);
    expect(recipe).toMatchObject({ title: "Weeknight beans", sourceUrl: "https://example.com/beans" });
    expect(opened.startsWith("https://supperclub.example/#save=")).toBe(true);
  });

  it("alerts instead of opening the app when the page has no recipe", () => {
    const href = bookmarkletHref("https://supperclub.example");
    let opened = "";
    let alerted = "";
    runInNewContext(
      href.slice("javascript:".length),
      {
        document: pageFrom(fixture("no-recipe.html")),
        location: { href: "https://example.com/about" },
        window: {
          open(url: string) {
            opened = url;
          },
        },
        alert(message: string) {
          alerted = message;
        },
      },
      { timeout: 1000 },
    );
    expect(opened).toBe("");
    expect(alerted).toBe(BOOKMARK_ALERT);
  });
});
