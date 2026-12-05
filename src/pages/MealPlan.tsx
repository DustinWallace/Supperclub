import { useState } from "react";
import { BatchDialog } from "../components/BatchDialog";
import { LogMealDialog } from "../components/LogMealDialog";
import { MealFormDialog } from "../components/MealFormDialog";
import { RecipeDialog } from "../components/RecipeDialog";
import { RecipePhoto } from "../components/RecipePhoto";
import { TemplateDialog } from "../components/TemplateDialog";
import { WeekBar } from "../components/WeekBar";
import { useApp } from "../context/AppState";
import { addDays, dateKey, longDay, slotKey, startOfWeek, weekDates } from "../lib/dates";
import { weekMeals } from "../lib/plan";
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

export function MealPlan() {
  const { state, week, setWeek, byId } = useApp();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const days = weekDates(week);
  const today = dateKey(new Date());
  const count = weekMeals(state, week, byId).length;
  const viewingCurrent = dateKey(week) === dateKey(startOfWeek(new Date()));

  function openAdd(day = viewingCurrent ? (new Date().getDay() + 6) % 7 : 0, mealType?: MealType) {
    setDialog({ kind: "form", day, mealType });
  }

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
            <p>Breakfast, lunch, and dinner for the week ahead.</p>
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
                    return (
                      <td key={key}>
                        <button
                          className={recipe ? "slot" : "slot empty"}
                          type="button"
                          aria-label={recipe ? `${spoken}, ${recipe.name}` : `Add ${spoken}`}
                          onClick={() => {
                            if (recipe) setDialog({ kind: "recipe", id: recipe.id, day: column, mealType: type });
                            else openAdd(column, type);
                          }}
                        >
                          {recipe ? (
                            <>
                              <RecipePhoto recipe={recipe} />
                              <b>{recipe.name}</b>
                              <small className="slot-servings">{servingLabel(plannedServings(state, key, recipe))}</small>
                            </>
                          ) : (
                            "+"
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
