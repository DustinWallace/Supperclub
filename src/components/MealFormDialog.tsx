import type { FormEvent } from "react";
import { useApp } from "../context/AppState";
import { addDays, longDay, slotKey, weekDates } from "../lib/dates";
import { setMeal } from "../lib/plan";
import { parsePortion, plannedServings } from "../lib/portions";
import { MEAL_TYPES, type MealType, type Recipe } from "../types";
import { Dialog } from "./Dialog";

export function MealFormDialog({
  day,
  mealType,
  recipeId,
  onClose,
}: {
  day?: number;
  mealType?: MealType;
  recipeId?: string;
  onClose: () => void;
}) {
  const { state, update, week, byId, recipes } = useApp();
  const dates = weekDates(week);
  const selected = recipeId ? byId[recipeId] : undefined;
  const initialType = mealType || selected?.type || "Dinner";
  const initialServings =
    day !== undefined && mealType && selected ? plannedServings(state, slotKey(addDays(week, day), mealType), selected) : 1;
  const options = optionsIncluding(recipes, selected);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextDay = Number(data.get("day"));
    const type = String(data.get("type")) as MealType;
    const id = String(data.get("recipe") ?? "");
    const servings = parsePortion(String(data.get("servings") ?? ""));
    const date = dates[nextDay];
    if (!byId[id] || !servings || !date || !MEAL_TYPES.includes(type)) return;
    const key = slotKey(date, type);
    const replaced = Boolean(state.meals[key]);
    update((current) => setMeal(current, key, id, servings, byId), replaced ? "Meal updated" : "Meal added");
    onClose();
    if (location.hash === "#recipes") location.hash = "planner";
  }

  return (
    <Dialog title="Add to meal plan" onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label>
          Day
          <select name="day" defaultValue={day ?? 0}>
            {dates.map((date, index) => (
              <option key={index} value={index}>
                {longDay(date)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Meal
          <select name="type" defaultValue={initialType}>
            {MEAL_TYPES.map((meal) => (
              <option key={meal}>{meal}</option>
            ))}
          </select>
        </label>
        <label>
          Recipe
          <select name="recipe" required defaultValue={recipeId ?? ""}>
            <option value="">Choose a recipe</option>
            {options.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {recipe.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Servings planned
          <input name="servings" type="number" min="0.25" max="100" step="0.25" defaultValue={initialServings} required />
        </label>
        <button className="btn primary" type="submit">
          Save meal
        </button>
      </form>
    </Dialog>
  );
}

function optionsIncluding(recipes: Recipe[], selected: Recipe | undefined): Recipe[] {
  if (!selected || recipes.some((recipe) => recipe.id === selected.id)) return recipes;
  return [selected, ...recipes];
}
