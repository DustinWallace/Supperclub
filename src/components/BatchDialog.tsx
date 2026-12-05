import type { FormEvent } from "react";
import { useState } from "react";
import { useApp } from "../context/AppState";
import { planFiveLunches } from "../lib/plan";
import { parsePortion } from "../lib/portions";
import { Dialog } from "./Dialog";

export function BatchDialog({ onClose, onPlanned }: { onClose: () => void; onPlanned: (recipeId: string, servings: number) => void }) {
  const { state, update, week, byId, recipes } = useApp();
  const lunches = recipes.filter((recipe) => recipe.type === "Lunch");
  const [message, setMessage] = useState("");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const id = String(data.get("recipe") ?? "");
    const servings = parsePortion(String(data.get("servings") ?? ""));
    if (!servings) return;
    const result = planFiveLunches(state, week, id, servings, data.get("replace") === "on", byId);
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    update(() => result.state, "Five lunches planned");
    onPlanned(id, servings);
  }

  return (
    <Dialog title="Prep five lunches" onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label>
          Lunch recipe
          <select name="recipe" required defaultValue={lunches[0]?.id ?? ""}>
            {lunches.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {recipe.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Servings per day
          <input name="servings" type="number" min="0.25" max="100" step="0.25" defaultValue={1} required />
        </label>
        <p>Schedules the same lunch Monday through Friday in the selected week.</p>
        <label className="check-line">
          <input type="checkbox" name="replace" /> Replace lunches already scheduled
        </label>
        <p role="status">{message}</p>
        <button className="btn primary" type="submit">
          Plan five lunches
        </button>
      </form>
    </Dialog>
  );
}
