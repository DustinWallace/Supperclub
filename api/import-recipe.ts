import { importRecipeResponse } from "../src/lib/fetchRecipe";

// Vercel serves this file at /api/import-recipe. The browser cannot read other
// sites directly (they block it), so this function fetches the page for us.
export function GET(request: Request): Promise<Response> {
  return importRecipeResponse(request);
}

export function POST(request: Request): Promise<Response> {
  return importRecipeResponse(request);
}
