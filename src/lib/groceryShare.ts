export type GroceryShareRow = {
  name: string;
  quantity: string;
  checked: boolean;
};

export const AISLE_ORDER = ["Produce", "Meat", "Dairy", "Bakery", "Frozen", "Pantry", "Other"] as const;

// First match wins. Packaged foods are listed before meat and produce so
// names like "chicken broth" and "lemon pepper seasoning" stay in the pantry.
const AISLE_KEYWORDS: [string, string[]][] = [
  ["Frozen", ["frozen"]],
  [
    "Pantry",
    [
      "seasoning",
      "powder",
      "flake",
      "sauce",
      "salsa",
      "marinara",
      "alfredo",
      "pesto",
      "oil",
      "vinegar",
      "broth",
      "rice",
      "pasta",
      "penne",
      "spaghetti",
      "fettuccine",
      "ziti",
      "rigatoni",
      "oat",
      "syrup",
      "honey",
      "sugar",
      "flour",
      "breadcrumb",
      "chip",
      "soy",
      "ketchup",
      "pickle",
      "cocoa",
      "coffee",
      "chia",
      "peanut",
      "almond",
      "walnut",
      "pecan",
      "cinnamon",
      "vanilla",
      "coconut",
      "curry",
      "sesame",
      "pepperoni",
    ],
  ],
  ["Bakery", ["bread", "bun", "tortilla", "sourdough", "tostada"]],
  ["Dairy", ["cheese", "mozzarella", "parmesan", "milk", "yogurt", "butter", "egg"]],
  ["Meat", ["chicken", "beef", "steak", "sirloin", "turkey", "pork", "sausage", "bacon", "shrimp", "salmon", "chuck"]],
  [
    "Produce",
    [
      "apple",
      "banana",
      "berry",
      "berries",
      "blueberry",
      "strawberry",
      "peach",
      "pear",
      "lemon",
      "lime",
      "onion",
      "pepper",
      "broccoli",
      "corn",
      "lettuce",
      "spinach",
      "tomato",
      "potato",
      "avocado",
      "cabbage",
      "carrot",
      "celery",
      "cucumber",
      "bean",
      "guacamole",
      "peas",
      "garlic",
    ],
  ],
];

export function groceryAisle(name: string): string {
  const haystack = name.toLowerCase();
  for (const [aisle, keywords] of AISLE_KEYWORDS) {
    if (keywords.some((keyword) => haystack.includes(keyword))) return aisle;
  }
  return "Other";
}

export function groupGroceryRows<T extends { name: string }>(rows: T[]): { aisle: string; rows: T[] }[] {
  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    const aisle = groceryAisle(row.name);
    const list = buckets.get(aisle);
    if (list) list.push(row);
    else buckets.set(aisle, [row]);
  }
  return AISLE_ORDER.filter((aisle) => buckets.has(aisle)).map((aisle) => ({
    aisle,
    rows: [...(buckets.get(aisle) ?? [])].sort((a, b) => a.name.localeCompare(b.name, "en")),
  }));
}

export function formatGroceryShare(rows: GroceryShareRow[]): string {
  const sections = groupGroceryRows(rows).map(({ aisle, rows: group }) => {
    const lines = group.map((row) => {
      const mark = row.checked ? "[x]" : "[ ]";
      const amount = row.quantity.trim();
      return amount ? `${mark} ${row.name} — ${amount}` : `${mark} ${row.name}`;
    });
    return `${aisle}\n${lines.join("\n")}`;
  });
  if (!sections.length) return "Grocery list\n\n(Nothing to buy)";
  return `Grocery list\n\n${sections.join("\n\n")}`;
}
