import { describe, expect, it } from "vitest";
import { ImportError, assertPublicHttpUrl, importRecipeResponse, readPublicPage } from "./fetchRecipe";

const publicLookup = async () => ["93.184.216.34"];

describe("recipe fetch guard", () => {
  it("allows a public http or https address", async () => {
    const url = await assertPublicHttpUrl("https://example.com/recipes/soup", publicLookup);
    expect(url.href).toBe("https://example.com/recipes/soup");
    const http = await assertPublicHttpUrl("http://example.com/soup", publicLookup);
    expect(http.protocol).toBe("http:");
  });

  it("rejects anything that is not a public web address", async () => {
    const lookup = async () => {
      throw new Error("lookup should not run");
    };
    const blocked = [
      "file:///etc/passwd",
      "ftp://example.com/soup",
      "http://localhost/soup",
      "http://127.0.0.1/soup",
      "http://10.1.2.3/secret",
      "http://192.168.0.8/router",
      "http://172.16.4.4/",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "https://user:pass@example.com/soup",
      "http://2130706433/",
      "http://0177.0.0.1/",
    ];
    for (const input of blocked) {
      await expect(assertPublicHttpUrl(input, lookup)).rejects.toBeInstanceOf(ImportError);
    }
  });

  it("rejects a hostname that points at a private address", async () => {
    await expect(assertPublicHttpUrl("https://intranet.example/soup", async () => ["10.0.0.5"])).rejects.toThrow(
      /isn't allowed/,
    );
    await expect(assertPublicHttpUrl("http://loopback.example/", async () => ["127.0.0.1"])).rejects.toThrow(
      /isn't allowed/,
    );
  });

  it("stops after the size limit and will not follow a redirect to a private address", async () => {
    const big = readPublicPage("https://example.com/big", {
      lookup: publicLookup,
      fetchImpl: async () => new Response("x".repeat(50), { status: 200, headers: { "content-type": "text/html" } }),
      maxBytes: 20,
    });
    await expect(big).rejects.toThrow(/too large/);

    const redirected = readPublicPage("https://example.com/jump", {
      lookup: publicLookup,
      fetchImpl: async (input) => {
        const href = String(input);
        if (href.includes("example.com")) {
          return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret" } });
        }
        return new Response("nope", { status: 200, headers: { "content-type": "text/html" } });
      },
    });
    await expect(redirected).rejects.toThrow(/isn't allowed/);
  });

  it("returns the parsed recipe and hides the page's images", async () => {
    const html = `<script type="application/ld+json">
      {"@type":"Recipe","name":"Toast","image":"https://example.com/toast.jpg","recipeYield":"1","totalTime":"PT5M",
       "recipeIngredient":["1 slice bread"],"recipeInstructions":["Toast it."]}
    </script>`;
    const response = await importRecipeResponse(
      new Request("http://local.test/api/import-recipe", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com/toast" }),
      }),
      {
        lookup: publicLookup,
        fetchImpl: async () => new Response(html, { status: 200, headers: { "content-type": "text/html" } }),
      },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.recipe.title).toBe("Toast");
    expect(body.recipe.ingredients).toEqual([{ quantity: 1, unit: "slices", name: "bread" }]);
    expect(JSON.stringify(body)).not.toContain("toast.jpg");
  });

  it("offers manual entry when the page is not a recipe", async () => {
    const response = await importRecipeResponse(
      new Request("http://local.test/api/import-recipe", {
        method: "POST",
        body: JSON.stringify({ url: "https://example.com/about" }),
      }),
      {
        lookup: publicLookup,
        fetchImpl: async () =>
          new Response("<html><title>About</title><p>Hello</p></html>", {
            status: 200,
            headers: { "content-type": "text/html" },
          }),
      },
    );
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body).toMatchObject({
      ok: false,
      manual: true,
      source: "https://example.com/about",
    });
    expect(body.error).toMatch(/enter it yourself/i);
  });
});
