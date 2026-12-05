// Search address for each grocery store. {query} is replaced with the item name.
// Affiliate parameters can be added to these addresses later. None are included now.

export const GROCERY_STORES = [
  { id: "walmart", name: "Walmart", search: "https://www.walmart.com/search?q={query}" },
  { id: "target", name: "Target", search: "https://www.target.com/s?searchTerm={query}" },
  { id: "kroger", name: "Kroger", search: "https://www.kroger.com/search?query={query}&searchType=default_search" },
  { id: "instacart", name: "Instacart", search: "https://www.instacart.com/store/s?k={query}" },
  { id: "amazon-fresh", name: "Amazon Fresh", search: "https://www.amazon.com/s?k={query}&i=amazonfresh" },
] as const;

export type GroceryStoreId = (typeof GROCERY_STORES)[number]["id"];

export const DEFAULT_GROCERY_STORE: GroceryStoreId = "walmart";

export function isGroceryStore(value: unknown): value is GroceryStoreId {
  return GROCERY_STORES.some((store) => store.id === value);
}

export function groceryStoreName(storeId: string): string {
  return (GROCERY_STORES.find((store) => store.id === storeId) ?? GROCERY_STORES[0]).name;
}

export function grocerySearchUrl(storeId: string, itemName: string): string {
  const store = GROCERY_STORES.find((item) => item.id === storeId) ?? GROCERY_STORES[0];
  return store.search.replace("{query}", encodeURIComponent(itemName));
}
