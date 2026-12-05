import { useEffect, useMemo, useState, type FormEvent } from "react";
import { MealFormDialog } from "../components/MealFormDialog";
import { RecipeDialog } from "../components/RecipeDialog";
import { RecipePhoto } from "../components/RecipePhoto";
import { useApp } from "../context/AppState";
import { CATEGORY_FILTERS } from "../data/catalog";
import { cardCalories, recipeTime } from "../lib/nutrition";
import { pestleRecipes } from "../lib/pestle";
import { BACKUP_LIMIT } from "../lib/backup";
import { MEAL_TYPES, type Recipe } from "../types";
import { Dialog } from "../components/Dialog";
import { ImportLinkDialog } from "../components/ImportLinkDialog";
import { forgetBookmark, loadBookmark } from "../lib/bookmarkImport";
import type { ParsedRecipe } from "../lib/recipeImport";

type Filter = { id: string; label: string; match: (recipe: Recipe) => boolean };

export function Recipes() {
  const { state, recipes } = useApp();
  const [query, setQuery] = useState("");
  const [meal, setMeal] = useState("All meals");
  const [categoryId, setCategoryId] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [linking, setLinking] = useState(false);
  const [bookmarkRecipe, setBookmarkRecipe] = useState<ParsedRecipe | null>(null);

  useEffect(() => {
    const recipe = loadBookmark(window.sessionStorage);
    if (!recipe) return;
    setBookmarkRecipe(recipe);
    setLinking(true);
  }, []);

  function closeImport() {
    setLinking(false);
    setBookmarkRecipe(null);
    forgetBookmark(window.sessionStorage);
  }

  const filters: Filter[] = useMemo(
    () => [
      { id: "favorites", label: "Favorites", match: (recipe) => state.favorites[recipe.id] === true },
      ...CATEGORY_FILTERS.map((category) => ({
        id: category.label,
        label: category.label,
        match: (recipe: Recipe) => category.ids.has(recipe.id),
      })),
      { id: "pestle", label: "My Pestle Recipes", match: (recipe) => Boolean(state.importedRecipes[recipe.id] && !recipe.fromLink) },
      { id: "link", label: "From a link", match: (recipe) => recipe.fromLink === true },
    ],
    [state.favorites, state.importedRecipes],
  );
  const active = filters.find((filter) => filter.id === categoryId) ?? null;
  const term = query.trim().toLowerCase();
  const matches = recipes.filter((recipe) => {
    if (meal !== "All meals" && recipe.type !== meal) return false;
    if (active && !active.match(recipe)) return false;
    const haystack = [recipe.name, ...recipe.ingredients, ...(recipe.categories ?? [])].join(" ").toLowerCase();
    return haystack.includes(term);
  });
  const open = openId ? recipes.find((recipe) => recipe.id === openId) ?? null : null;

  return (
    <>
      <div className="page-head">
        <h1>Recipe library</h1>
        <p>{recipes.length} recipes</p>
      </div>
      <div className="filters">
        <button className="btn" type="button" onClick={() => setLinking(true)}>
          Import from a link
        </button>
        <button className="btn" type="button" onClick={() => setImporting(true)}>
          Import from Pestle
        </button>
        <input
          type="search"
          aria-label="Search recipes"
          placeholder="Search recipes…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select aria-label="Filter by meal" value={meal} onChange={(event) => setMeal(event.target.value)}>
          <option>All meals</option>
          {MEAL_TYPES.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </div>
      <div className="category-filters" role="group" aria-label="Recipe categories">
        <button className="btn" type="button" aria-pressed={!active} onClick={() => setCategoryId("")}>
          All recipes
        </button>
        {filters.map((filter) => (
          <button
            key={filter.id}
            className="btn"
            type="button"
            aria-pressed={categoryId === filter.id}
            onClick={() => setCategoryId(filter.id)}
          >
            {filter.label}
          </button>
        ))}
      </div>
      <p className="recipe-count" role="status">
        {matches.length} {matches.length === 1 ? "recipe" : "recipes"}
      </p>
      {matches.length ? (
        <div className="recipe-grid">
          {matches.map((recipe) => (
            <article key={recipe.id} className="recipe">
              <button type="button" onClick={() => setOpenId(recipe.id)}>
                <RecipePhoto recipe={recipe} />
                <div className="recipe-copy">
                  <h3>{recipe.name}</h3>
                  <p>
                    {recipe.type} · {recipeTime(recipe)} · {cardCalories(recipe)}
                  </p>
                </div>
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p className="empty-state">No recipes match these filters.</p>
      )}
      {open ? (
        <RecipeDialog
          recipe={open}
          onClose={() => setOpenId(null)}
          onPickMeal={() => {
            setAdding(open.id);
            setOpenId(null);
          }}
          onLog={() => undefined}
        />
      ) : null}
      {adding ? <MealFormDialog recipeId={adding} onClose={() => setAdding(null)} /> : null}
      {linking ? (
        <ImportLinkDialog
          initial={bookmarkRecipe}
          onClose={closeImport}
          onSaved={(id) => {
            closeImport();
            setCategoryId("link");
            setOpenId(id);
          }}
        />
      ) : null}
      {importing ? (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={() => {
            setCategoryId("pestle");
            setImporting(false);
          }}
        />
      ) : null}
    </>
  );
}

function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const { update } = useApp();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("cookbook");
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > BACKUP_LIMIT) throw new Error("The cookbook exceeds the 4 MB import limit.");
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error("This file could not be read as a Pestle cookbook.");
      }
      const imported = pestleRecipes(data);
      update((current) => {
        const next = { ...current.importedRecipes };
        for (const recipe of imported) next[recipe.id] = recipe;
        return { ...current, importedRecipes: next };
      }, `${imported.length} Pestle ${imported.length === 1 ? "recipe" : "recipes"} imported`);
      onImported();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "This file could not be read as a Pestle cookbook.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Import from Pestle" onClose={onClose}>
      <p>Choose your .pestle export. Supperclub saves the recipes with your account. Imported photos load from their original addresses.</p>
      <form onSubmit={onSubmit}>
        <label>
          Pestle cookbook
          <input name="cookbook" type="file" accept=".pestle,.json,application/json" required />
        </label>
        <p role="status">{message}</p>
        <button className="btn primary" type="submit" disabled={busy}>
          Import recipes
        </button>
      </form>
    </Dialog>
  );
}
