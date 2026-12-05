import { describe, expect, it } from "vitest";
import { grocerySearchUrl } from "./groceryStores";

const item = "mac & cheese";

describe("grocery store search links", () => {
  it("opens a Walmart search with the item name encoded", () => {
    expect(grocerySearchUrl("walmart", item)).toBe("https://www.walmart.com/search?q=mac%20%26%20cheese");
  });

  it("opens a Target search with the item name encoded", () => {
    expect(grocerySearchUrl("target", item)).toBe("https://www.target.com/s?searchTerm=mac%20%26%20cheese");
  });

  it("opens a Kroger search with the item name encoded", () => {
    expect(grocerySearchUrl("kroger", item)).toBe(
      "https://www.kroger.com/search?query=mac%20%26%20cheese&searchType=default_search",
    );
  });

  it("opens an Instacart search with the item name encoded", () => {
    expect(grocerySearchUrl("instacart", item)).toBe("https://www.instacart.com/store/s?k=mac%20%26%20cheese");
  });

  it("opens an Amazon Fresh search with the item name encoded", () => {
    expect(grocerySearchUrl("amazon-fresh", item)).toBe("https://www.amazon.com/s?k=mac%20%26%20cheese&i=amazonfresh");
  });
});
