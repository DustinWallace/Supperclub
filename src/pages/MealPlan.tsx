import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BatchDialog } from "../components/BatchDialog";
import { LogMealDialog } from "../components/LogMealDialog";
import { MealFormDialog } from "../components/MealFormDialog";
import { RecipeDialog } from "../components/RecipeDialog";
import { RecipePhoto } from "../components/RecipePhoto";
import { TemplateDialog } from "../components/TemplateDialog";
import { WeekBar } from "../components/WeekBar";
import { useApp } from "../context/AppState";
import { addDays, dateKey, longDay, slotKey, startOfWeek, weekDates } from "../lib/dates";
import { moveMeal, weekMeals } from "../lib/plan";
import { plannedServings, servingLabel } from "../lib/portions";
import { MEAL_TYPES, type MealType } from "../types";

type OpenDialog =
  | { kind: "recipe"; id: string; day?: number; mealType?: MealType; previewServings?: number }
  | { kind: "form"; day?: number; mealType?: MealType; recipeId?: string }
  | { kind: "templates" }
  | { kind: "batch" }
  | { kind: "log"; id: string; slot: string; servings: number }
  | null;

const marks = ["☼", "◉", "☾"];

type Drag = { fromKey: string; name: string; x: number; y: number; overKey: string | null };

function slotAt(x: number, y: number): string | null {
  for (const element of document.elementsFromPoint(x, y)) {
    const slot = element.closest<HTMLElement>("[data-slot]");
    if (slot?.dataset.slot) return slot.dataset.slot;
  }
  return null;
}

function swallowNextClick() {
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    window.removeEventListener("click", swallow, true);
  };
  window.addEventListener("click", swallow, true);
  window.setTimeout(() => window.removeEventListener("click", swallow, true), 500);
}

function useMealDrag(onDrop: (fromKey: string, toKey: string) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  useEffect(() => () => cleanup.current?.(), []);

  function beginDrag(event: ReactPointerEvent<HTMLElement>, fromKey: string, name: string) {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("select")) return;
    cleanup.current?.();

    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;

    function stopListening() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      cleanup.current = null;
    }

    function move(pointer: PointerEvent) {
      if (pointer.pointerId !== pointerId) return;
      const dx = pointer.clientX - startX;
      const dy = pointer.clientY - startY;
      if (!moved && dx * dx + dy * dy < 64) return;
      moved = true;
      pointer.preventDefault();
      setDrag({
        fromKey,
        name,
        x: pointer.clientX,
        y: pointer.clientY,
        overKey: slotAt(pointer.clientX, pointer.clientY),
      });
    }

    function finish(pointer: PointerEvent) {
      if (pointer.pointerId !== pointerId) return;
      stopListening();
      const toKey = moved && pointer.type !== "pointercancel" ? slotAt(pointer.clientX, pointer.clientY) : null;
      if (moved) swallowNextClick();
      setDrag(null);
      if (toKey && toKey !== fromKey) onDropRef.current(fromKey, toKey);
    }

    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    cleanup.current = stopListening;
  }

  return { drag, beginDrag };
}

export function MealPlan() {
  const { state, week, setWeek, byId, update } = useApp();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const days = weekDates(week);
  const today = dateKey(new Date());
  const count = weekMeals(state, week, byId).length;
  const viewingCurrent = dateKey(week) === dateKey(startOfWeek(new Date()));

  function openAdd(day = viewingCurrent ? (new Date().getDay() + 6) % 7 : 0, mealType?: MealType) {
    setDialog({ kind: "form", day, mealType });
  }

  const choices = days.flatMap((day) =>
    MEAL_TYPES.map((type) => {
      const key = slotKey(day, type);
      const name = byId[state.meals[key] ?? ""]?.name;
      const when = `${day.toLocaleDateString("en-US", { weekday: "short" })} ${type.toLowerCase()}`;
      return { key, label: name ? `${when} · swap with ${name}` : when };
    }),
  );

  function relocate(fromKey: string, toKey: string, focusMenu = false) {
    const moving = byId[state.meals[fromKey] ?? ""];
    const occupant = byId[state.meals[toKey] ?? ""];
    if (!moving || fromKey === toKey) return;
    update(
      (current) => moveMeal(current, fromKey, toKey),
      occupant ? `Swapped ${moving.name} and ${occupant.name}` : `Moved ${moving.name}`,
    );
    if (!focusMenu) return;
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLSelectElement>(`[data-slot="${toKey}"] .slot-move`)?.focus();
    });
  }

  const { drag, beginDrag } = useMealDrag((fromKey, toKey) => relocate(fromKey, toKey));
  const overRecipe =
    drag?.overKey && drag.overKey !== drag.fromKey ? byId[state.meals[drag.overKey] ?? ""] : undefined;

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="kicker">The weekly meal planner</div>
          <h1>
            Good food.
            <br />
            <em>Good week.</em>
          </h1>
          <p>Plan what’s cooking and shop the week in one go.</p>
        </div>
        <div className="hero-art">
          <span>On the menu · Chipotle-Style Chicken Bowl</span>
        </div>
      </section>
      <section aria-labelledby="week-title">
        <div className="section-head">
          <div>
            <h2 id="week-title">Your meal plan</h2>
            <p>Breakfast, lunch, and dinner for the week ahead. Drag a meal to another day, or use Move to.</p>
          </div>
          <div className="tools">
            <button className="btn" type="button" onClick={() => setDialog({ kind: "templates" })}>
              Week templates
            </button>
            <button className="btn" type="button" onClick={() => setDialog({ kind: "batch" })}>
              Prep five lunches
            </button>
            <button className="btn primary" type="button" onClick={() => openAdd()}>
              + Add meal
            </button>
          </div>
        </div>
        <WeekBar
          label={`${count} ${count === 1 ? "meal" : "meals"} planned`}
          week={week}
          onWeek={setWeek}
        />
        <div className="calendar-scroll" tabIndex={0} aria-label="Weekly meal calendar">
          <table className="calendar">
            <thead>
              <tr>
                <th scope="col" aria-label="Meal" />
                {days.map((day) => (
                  <th key={dateKey(day)} scope="col" className={dateKey(day) === today ? "today" : undefined}>
                    <b>{day.toLocaleDateString("en-US", { weekday: "short" })}</b>
                    <small>{day.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MEAL_TYPES.map((type, row) => (
                <tr key={type}>
                  <th scope="row">
                    <span aria-hidden="true">{marks[row]}</span>
                    {type}
                  </th>
                  {days.map((day, column) => {
                    const key = slotKey(day, type);
                    const recipe = byId[state.meals[key] ?? ""];
                    const spoken = `${longDay(day)} ${type.toLowerCase()}`;
                    const dropping = Boolean(drag && drag.overKey === key && drag.fromKey !== key);
                    return (
                      <td key={key} data-slot={key} className={dropping ? "drop-over" : undefined}>
                        {recipe ? (
                          <div
                            className={drag?.fromKey === key ? "slot is-source" : "slot"}
                            onPointerDown={(event) => beginDrag(event, key, recipe.name)}
                            onDragStart={(event) => event.preventDefault()}
                          >
                            <button
                              className="slot-open"
                              type="button"
                              aria-label={`${spoken}, ${recipe.name}`}
                              onClick={() =>
                                setDialog({ kind: "recipe", id: recipe.id, day: column, mealType: type })
                              }
                            >
                              <RecipePhoto recipe={recipe} />
                              <b>{recipe.name}</b>
                              <small className="slot-servings">
                                {servingLabel(plannedServings(state, key, recipe))}
                              </small>
                            </button>
                            <select
                              className="slot-move"
                              aria-label={`Move ${recipe.name} to`}
                              value=""
                              onChange={(event) => {
                                const toKey = event.target.value;
                                if (toKey) relocate(key, toKey, true);
                              }}
                            >
                              <option value="">Move to…</option>
                              {choices
                                .filter((choice) => choice.key !== key)
                                .map((choice) => (
                                  <option key={choice.key} value={choice.key}>
                                    {choice.label}
                                  </option>
                                ))}
                            </select>
                          </div>
                        ) : (
                          <button
                            className="slot empty"
                            type="button"
                            aria-label={`Add ${spoken}`}
                            onClick={() => openAdd(column, type)}
                          >
                            +
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {drag ? (
          <div className="drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
            {overRecipe ? `Swap with ${overRecipe.name}` : drag.name}
          </div>
        ) : null}
      </section>
      {dialog?.kind === "form" ? (
        <MealFormDialog day={dialog.day} mealType={dialog.mealType} recipeId={dialog.recipeId} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "recipe" && byId[dialog.id] ? (
        <RecipeDialog
          recipe={byId[dialog.id]}
          dayIndex={dialog.day}
          mealType={dialog.mealType}
          previewServings={dialog.previewServings}
          onClose={() => setDialog(null)}
          onPickMeal={() => setDialog({ kind: "form", day: dialog.day, mealType: dialog.mealType, recipeId: dialog.id })}
          onLog={() => {
            const recipe = byId[dialog.id];
            if (dialog.day === undefined || !dialog.mealType || !recipe) return;
            const key = slotKey(addDays(week, dialog.day), dialog.mealType);
            const meal = weekMeals(state, week, byId).find((item) => item.key === key);
            setDialog({ kind: "log", id: recipe.id, slot: key, servings: meal?.servings ?? 1 });
          }}
        />
      ) : null}
      {dialog?.kind === "log" && byId[dialog.id] ? (
        <LogMealDialog recipe={byId[dialog.id]} slot={dialog.slot} servings={dialog.servings} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "templates" ? <TemplateDialog onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "batch" ? (
        <BatchDialog
          onClose={() => setDialog(null)}
          onPlanned={(id, servings) => setDialog({ kind: "recipe", id, previewServings: servings * 5 })}
        />
      ) : null}
    </>
  );
}
