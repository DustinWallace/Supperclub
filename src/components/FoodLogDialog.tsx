import type { FormEvent } from "react";
import { useApp } from "../context/AppState";
import { dateKey, weekDates } from "../lib/dates";
import { NUTRIENTS, NUTRIENT_UNITS } from "../lib/nutrition";
import { deleteFoodLog, saveFoodLog } from "../lib/plan";
import { Dialog } from "./Dialog";

export function FoodLogDialog({ dayIndex, logId, onClose }: { dayIndex: number; logId?: string; onClose: () => void }) {
  const { state, update, week } = useApp();
  const day = dateKey(weekDates(week)[dayIndex]);
  const previous = logId ? state.foodLog[day]?.[logId] : undefined;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("food") ?? "").trim();
    if (!name) return;
    const values = NUTRIENTS.map((_, index) => {
      const raw = String(data.get(`value${index}`) ?? "");
      if (raw === "") return null;
      const amount = Number(raw);
      return Number.isFinite(amount) && amount >= 0 ? amount : null;
    });
    const id = logId ?? crypto.randomUUID();
    update((current) => saveFoodLog(current, day, id, name, values), "Food logged");
    onClose();
  }

  return (
    <Dialog title={previous ? "Edit food log" : "Log food"} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label>
          Food or meal
          <input name="food" required maxLength={120} defaultValue={previous?.name ?? ""} placeholder="Restaurant taco bowl" />
        </label>
        <p>Enter nutrition for the amount you ate. You can leave unknown amounts blank.</p>
        <div className="log-fields">
          {NUTRIENTS.map((name, index) => (
            <label key={name}>
              {name} ({NUTRIENT_UNITS[index]})
              <input
                name={`value${index}`}
                type="number"
                min="0"
                max="100000"
                step="any"
                defaultValue={previous?.values[index] ?? ""}
              />
            </label>
          ))}
        </div>
        <div className="tools">
          <button className="btn primary" type="submit">
            Save food log
          </button>
          {previous && logId ? (
            <button
              className="btn"
              type="button"
              onClick={() => {
                update((current) => deleteFoodLog(current, day, logId), "Food log removed");
                onClose();
              }}
            >
              Delete entry
            </button>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}
