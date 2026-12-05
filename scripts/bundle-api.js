import * as esbuild from "esbuild";

// Vercel runs api/import-recipe.js as-is. It does not bundle TypeScript imports,
// so this step packs the handler and the parser into that one file.
await esbuild.build({
  entryPoints: ["src/server/importRecipe.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "api/import-recipe.js",
  banner: {
    js: "// Built from src/server/importRecipe.ts. Edit the TypeScript, then run npm run build.",
  },
});
