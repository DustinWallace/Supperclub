import { defineConfig, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { importRecipeResponse } from "./src/lib/fetchRecipe";

type NodeRequest = {
  method?: string;
  headers: { [key: string]: string | string[] | undefined };
  on(event: "data", listener: (chunk: Uint8Array) => void): void;
  on(event: "end", listener: () => void): void;
  on(event: "error", listener: (error: Error) => void): void;
};

function readRequest(req: NodeRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

// The same /api/import-recipe function Vercel runs, so `npm run dev` can import a link too.
function recipeImportDev() {
  return {
    name: "recipe-import",
    configureServer(server: ViteDevServer) {
      server.middlewares.use("/api/import-recipe", async (req, res) => {
        const method = req.method ?? "GET";
        const body = method === "GET" || method === "HEAD" ? undefined : await readRequest(req);
        const header = req.headers["content-type"];
        const request = new Request("http://127.0.0.1/api/import-recipe", {
          method,
          headers: header ? { "content-type": String(header) } : undefined,
          body,
        });
        const response = await importRecipeResponse(request);
        res.statusCode = response.status;
        res.setHeader("content-type", "application/json; charset=utf-8");
        res.end(await response.text());
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), recipeImportDev()],
});
