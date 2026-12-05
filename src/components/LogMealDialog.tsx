import type { FormEvent } from "react";
import { useApp } from "../context/AppState";
import { clearMealLog, logMeal } from "../lib/plan";
import { parsePortion } from "../lib/portions";
import type { Recipe } from "../types";
import { Dialog } from "./Dialog";

export function LogMealDialog({
  recipe,
  slot,
  servings,
  onClose,
}: {
  recipe: Recipe;
  slot: string;
  servings: number;
  onClose: () => void;
}) {
  const { state, update } = useApp();
  const known = state.eaten[slot] === recipe.id;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = parsePortion(String(new FormData(event.currentTarget).get("servings") ?? ""));
    if (!amount) return;
    update((current) => logMeal(current, slot, recipe.id, amount), "Meal logged");
    onClose();
  }

  return (
    <Dialog title={`Log ${recipe.name}`} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label>
          Servings eaten
          <input
            name="servings"
            type="number"
            min="0.25"
            max="100"
            step="0.25"
            defaultValue={state.eatenPortions[slot] || servings}
            required
          />
        </label>
        <div className="tools">
          <button className="btn primary" type="submit">
            Save meal log
          </button>
          {known ? (
            <button
              className="btn"
              type="button"
              onClick={() => {
                update((current) => clearMealLog(current, slot), "Meal log removed");
                onClose();
              }}
            >
              Undo meal log
            </button>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}
