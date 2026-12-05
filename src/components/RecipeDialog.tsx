import { useApp } from "../context/AppState";
import { addDays, slotKey } from "../lib/dates";
import { quantityLabel, scaledIngredient } from "../lib/grocery";
import {
  displayNutrition,
  measureIngredient,
  NUTRIENTS,
  NUTRITION_NOTE,
  nutritionForIngredient,
  recipeNutritionAt,
  recipeTime,
} from "../lib/nutrition";
import { recipePageUrl } from "../lib/pageUrl";
import { setMeal, toggleFavorite } from "../lib/plan";
import { plannedServings, recipeYield, servingLabel } from "../lib/portions";
import { httpsUrl } from "../lib/pestle";
import type { MealType, Recipe } from "../types";
import { Dialog } from "./Dialog";
import { NutritionSummary } from "./NutritionSummary";
import { RecipePhoto } from "./RecipePhoto";

export function RecipeDialog({
  recipe,
  dayIndex,
  mealType,
  previewServings,
  onClose,
  onPickMeal,
  onLog,
}: {
  recipe: Recipe;
  dayIndex?: number;
  mealType?: MealType;
  previewServings?: number;
  onClose: () => void;
  onPickMeal: () => void;
  onLog: () => void;
}) {
  const { state, update, week, byId } = useApp();
  const key = dayIndex === undefined || !mealType ? null : slotKey(addDays(week, dayIndex), mealType);
  const onPlan = Boolean(key && state.meals[key] === recipe.id);
  const eaten = Boolean(key && state.eaten[key] === recipe.id);
  const servings = previewServings || (key ? plannedServings(state, key, recipe) : recipeYield(recipe));
  const perServing = recipeNutritionAt(recipe, 1);
  const scale = servings / recipeYield(recipe);
  const favorite = Boolean(state.favorites[recipe.id]);
  const source = recipe.fromLink ? recipePageUrl(recipe.source ?? "") : httpsUrl(recipe.source ?? "");

  return (
    <Dialog title={recipe.name} onClose={onClose}>
      <RecipePhoto recipe={recipe} eager />
      <p>
        {recipe.type} · {recipeTime(recipe)} · {servingLabel(servings)}
      </p>
      <div className="tools">
        {onPlan ? (
          <button className="btn primary" type="button" onClick={onLog}>
            {eaten ? "Edit meal log" : "Log servings eaten"}
          </button>
        ) : null}
        <button className={onPlan ? "btn" : "btn primary"} type="button" onClick={onPickMeal}>
          {onPlan ? "Change meal" : "Add to meal plan"}
        </button>
        {onPlan && key ? (
          <button
            className="btn"
            type="button"
            onClick={() => {
              update((current) => setMeal(current, key, null, null, byId), "Meal removed");
              onClose();
            }}
          >
            Remove meal
          </button>
        ) : null}
        <button
          className="btn"
          type="button"
          aria-pressed={favorite}
          onClick={() => update((current) => toggleFavorite(current, recipe.id))}
        >
          {favorite ? "Remove favorite" : "Save favorite"}
        </button>
      </div>
      {recipe.fromLink ? (
        <>
          <p className="import-note">
            Nutrition isn't calculated yet. Calories and the other macros are blank on purpose, until a later update fills them in.
          </p>
          <strong>Ingredients</strong>
          <ul>
            {recipe.ingredients.map((line) => (
              <li key={line}>{showIngredient(line, scale)}</li>
            ))}
          </ul>
          {source ? (
            <p>
              <a className="btn" href={source} target="_blank" rel="noopener noreferrer">
                Source
              </a>
            </p>
          ) : null}
        </>
      ) : recipe.imported ? (
        <>
          {recipe.description ? <p>{recipe.description}</p> : null}
          <strong>
            Nutrition from Pestle
            {recipe.servingSize ? ` · ${recipe.servingSize}` : " per serving"}
          </strong>
          {perServing.some((value) => value !== null) ? (
            <NutritionSummary values={perServing} />
          ) : (
            <p>Nutrition data was unavailable in the export.</p>
          )}
          <strong>Ingredients from Pestle</strong>
          {scale !== 1 ? <p>Use {Number(scale.toFixed(2))}× the listed quantities.</p> : null}
          <ul>
            {recipe.ingredients.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {source ? (
            <p>
              <a className="btn" href={source} target="_blank" rel="noopener noreferrer">
                Original recipe
              </a>
            </p>
          ) : null}
        </>
      ) : (
        <>
          <strong>Estimated nutrition per serving</strong>
          <NutritionSummary values={perServing} />
          <strong>Ingredients and nutrition for {servingLabel(servings)}</strong>
          <div className="nutrition-table-scroll" tabIndex={0} aria-label="Ingredient nutrition">
            <table className="nutrition-table">
              <thead>
                <tr>
                  <th scope="col">Ingredient</th>
                  {NUTRIENTS.map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recipe.ingredients.map((ingredient) => (
                  <tr key={ingredient}>
                    <th scope="row">{scaledIngredient(ingredient, scale)}</th>
                    {ingredientCells(ingredient, scale).map((value, index) => (
                      <td key={NUTRIENTS[index]}>{value ?? "—"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nutrition-note">{NUTRITION_NOTE}</p>
        </>
      )}
      <strong>Directions</strong>
      <ol>
        {recipe.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </Dialog>
  );
}

function showIngredient(line: string, scale: number): string {
  try {
    const { amount, unit, name } = measureIngredient(line);
    return `${quantityLabel(amount * scale, unit)} ${name}`.trim();
  } catch {
    return line;
  }
}

function ingredientCells(ingredient: string, scale: number): (string | null)[] {
  try {
    return nutritionForIngredient(ingredient).map((value, index) => displayNutrition(value * scale, index));
  } catch {
    return NUTRIENTS.map(() => null);
  }
}
