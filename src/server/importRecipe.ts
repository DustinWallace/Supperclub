import { importRecipeResponse } from "../lib/fetchRecipe";

// Vercel runs the bundled copy of this file at /api/import-recipe.
export function GET(request: Request): Promise<Response> {
  return importRecipeResponse(request);
}

export function POST(request: Request): Promise<Response> {
  return importRecipeResponse(request);
}
