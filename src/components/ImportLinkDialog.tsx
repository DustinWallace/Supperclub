import { useState, type FormEvent } from "react";
import { useApp } from "../context/AppState";
import { INGREDIENT_UNITS, ingredientLine } from "../lib/ingredients";
import { NUTRIENTS } from "../lib/nutrition";
import { recipePageUrl } from "../lib/pageUrl";
import type { ParsedRecipe } from "../lib/recipeImport";
import { MEAL_TYPES, type MealType, type Recipe } from "../types";
import { Dialog } from "./Dialog";

type IngredientRow = { quantity: string; unit: string; name: string };

type Draft = {
  name: string;
  type: MealType;
  servings: string;
  minutes: string;
  ingredients: IngredientRow[];
  steps: string;
  source: string;
};

const emptyRow = (): IngredientRow => ({ quantity: "1", unit: "", name: "" });

export function ImportLinkDialog({
  onClose,
  onSaved,
  initial = null,
}: {
  onClose: () => void;
  onSaved: (id: string) => void;
  initial?: ParsedRecipe | null;
}) {
  const { byId, update } = useApp();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [manualSource, setManualSource] = useState("");
  const [draft, setDraft] = useState<Draft | null>(initial ? draftFrom(initial) : null);

  async function onFetch(event: FormEvent) {
    event.preventDefault();
    const trimmed = url.trim();
    const source = recipePageUrl(trimmed);
    if (!source) {
      setError("Use a full link, like https://example.com/recipe.");
      setManualSource("");
      setDraft(null);
      return;
    }
    setBusy(true);
    setError("");
    setDraft(null);
    try {
      const response = await fetch("/api/import-recipe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: source }),
      });
      const payload = (await response.json()) as
        | { ok: true; recipe: ParsedRecipe }
        | { ok: false; error?: string; source?: string | null };
      if (payload.ok) {
        setDraft(draftFrom(payload.recipe));
        return;
      }
      setError(payload.error || "No recipe was found on that page. You can enter it yourself.");
      setManualSource(payload.source || "");
    } catch {
      setError("We couldn't reach the import service. You can enter the recipe yourself.");
      setManualSource(source);
    } finally {
      setBusy(false);
    }
  }

  function onSave(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      setError("Add a name for this recipe.");
      return;
    }
    const ingredients: string[] = [];
    for (const row of draft.ingredients) {
      const itemName = row.name.trim();
      if (!itemName) continue;
      const quantity = Number(row.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        setError(`Add a quantity for ${itemName}.`);
        return;
      }
      ingredients.push(ingredientLine({ quantity, unit: row.unit, name: itemName }));
    }
    const steps = draft.steps
      .split(/\n+/)
      .map((step) => step.trim())
      .filter(Boolean);
    if (!ingredients.length && !steps.length) {
      setError("Add at least one ingredient or step.");
      return;
    }
    const servings = Number(draft.servings);
    const minutes = Number(draft.minutes);
    const recipe: Recipe = {
      id: "pending",
      name,
      type: draft.type,
      minutes: Number.isFinite(minutes) && minutes >= 0 ? Math.round(minutes) : 0,
      ingredients,
      steps,
      servings: Number.isFinite(servings) && servings > 0 ? servings : null,
      imported: true,
      fromLink: true,
      photo: "",
      categories: [],
      nutrition: NUTRIENTS.map(() => null),
      source: recipePageUrl(draft.source),
      description: "",
      servingSize: "",
    };
    let savedId = "";
    update((current) => {
      savedId = linkId(name, (id) => Boolean(current.importedRecipes[id] || byId[id]));
      return { ...current, importedRecipes: { ...current.importedRecipes, [savedId]: { ...recipe, id: savedId } } };
    }, "Recipe saved");
    onSaved(savedId);
  }

  return (
    <Dialog title={draft ? "Check this recipe" : "Import from a link"} onClose={onClose} wide>
      {draft ? (
        <form onSubmit={onSave}>
          <img src="/images/imported-placeholder.svg" alt="" />
          <p className="import-note">
            This placeholder stands in for the photo. Supperclub does not copy pictures from the other site.
          </p>
          <p className="import-note">
            Nutrition is blank on purpose. Calories and macros will be calculated in a later update.
          </p>
          {recipePageUrl(draft.source) ? (
            <p>
              <a className="btn" href={recipePageUrl(draft.source)} target="_blank" rel="noopener noreferrer">
                Source
              </a>
            </p>
          ) : null}
          <label>
            Name
            <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required />
          </label>
          <label>
            Meal
            <select
              value={draft.type}
              onChange={(event) => {
                const value = event.target.value as MealType;
                if (MEAL_TYPES.includes(value)) setDraft({ ...draft, type: value });
              }}
            >
              {MEAL_TYPES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <label>
            Servings
            <input
              inputMode="decimal"
              value={draft.servings}
              onChange={(event) => setDraft({ ...draft, servings: event.target.value })}
            />
          </label>
          <label>
            Total time (minutes)
            <input
              inputMode="numeric"
              value={draft.minutes}
              onChange={(event) => setDraft({ ...draft, minutes: event.target.value })}
            />
          </label>
          <fieldset>
            <legend>Ingredients</legend>
            {draft.ingredients.map((row, index) => (
              <div className="ingredient-edit" key={index}>
                <input
                  aria-label={`Quantity ${index + 1}`}
                  inputMode="decimal"
                  value={row.quantity}
                  onChange={(event) => changeRow(draft, index, "quantity", event.target.value, setDraft)}
                />
                <select
                  aria-label={`Unit ${index + 1}`}
                  value={row.unit}
                  onChange={(event) => changeRow(draft, index, "unit", event.target.value, setDraft)}
                >
                  <option value="">no unit</option>
                  {INGREDIENT_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Ingredient ${index + 1}`}
                  value={row.name}
                  onChange={(event) => changeRow(draft, index, "name", event.target.value, setDraft)}
                />
                <button
                  className="btn"
                  type="button"
                  aria-label={`Remove ingredient ${index + 1}`}
                  onClick={() => {
                    const ingredients = draft.ingredients.filter((_, rowIndex) => rowIndex !== index);
                    setDraft({ ...draft, ingredients: ingredients.length ? ingredients : [emptyRow()] });
                  }}
                >
                  ×
                </button>
              </div>
            ))}
            <button
              className="btn"
              type="button"
              onClick={() => setDraft({ ...draft, ingredients: [...draft.ingredients, emptyRow()] })}
            >
              Add ingredient
            </button>
          </fieldset>
          <label>
            Steps, one per line
            <textarea
              className="step-box"
              value={draft.steps}
              onChange={(event) => setDraft({ ...draft, steps: event.target.value })}
            />
          </label>
          <p className="auth-error" role="status">
            {error}
          </p>
          <div className="import-actions">
            <button className="btn primary" type="submit">
              Save recipe
            </button>
            <button className="btn" type="button" onClick={() => setDraft(null)}>
              Start over
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>
            Paste a link to a recipe. Supperclub reads the page and shows it here so you can edit it before saving. The
            picture stays a placeholder.
          </p>
          <p>
            Some sites block this fetch. <a href="#bookmark">Get the Save to Supperclub button</a> and save the recipe
            from the page itself.
          </p>
          <form onSubmit={onFetch}>
            <label>
              Recipe link
              <input
                type="url"
                name="url"
                required
                placeholder="https://example.com/recipe"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
            <p className="auth-error" role="status">
              {error}
            </p>
            <div className="import-actions">
              <button className="btn primary" type="submit" disabled={busy}>
                {busy ? "Reading that page…" : "Fetch recipe"}
              </button>
              {error ? (
                <button className="btn" type="button" onClick={() => setDraft(emptyDraft(manualSource))}>
                  Enter it yourself
                </button>
              ) : null}
            </div>
          </form>
        </>
      )}
    </Dialog>
  );
}

function draftFrom(recipe: ParsedRecipe): Draft {
  return {
    name: recipe.title,
    type: recipe.meal,
    servings: recipe.servings ? String(recipe.servings) : "",
    minutes: recipe.minutes ? String(recipe.minutes) : "",
    ingredients: recipe.ingredients.length
      ? recipe.ingredients.map((item) => ({ quantity: String(item.quantity), unit: item.unit, name: item.name }))
      : [emptyRow()],
    steps: recipe.steps.join("\n"),
    source: recipe.sourceUrl,
  };
}

function emptyDraft(source: string): Draft {
  return {
    name: "",
    type: "Dinner",
    servings: "",
    minutes: "",
    ingredients: [emptyRow()],
    steps: "",
    source,
  };
}

function changeRow(
  draft: Draft,
  index: number,
  field: keyof IngredientRow,
  value: string,
  setDraft: (draft: Draft) => void,
) {
  setDraft({
    ...draft,
    ingredients: draft.ingredients.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)),
  });
}

function linkId(name: string, taken: (id: string) => boolean): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "recipe";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = `link-${slug}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`.slice(0, 90);
    if (!taken(id)) return id;
  }
  return `link-${slug}-${crypto.randomUUID().replace(/-/g, "")}`.slice(0, 90);
}
