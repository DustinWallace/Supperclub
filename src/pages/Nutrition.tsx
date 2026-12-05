import { useState } from "react";
import { FoodLogDialog } from "../components/FoodLogDialog";
import { LogMealDialog } from "../components/LogMealDialog";
import { MealFormDialog } from "../components/MealFormDialog";
import { NutritionSummary } from "../components/NutritionSummary";
import { RecipeDialog } from "../components/RecipeDialog";
import { WeekBar } from "../components/WeekBar";
import { useApp } from "../context/AppState";
import { longDay, slotKey } from "../lib/dates";
import { NUTRITION_NOTE, weekNutrition } from "../lib/nutrition";
import { servingLabel } from "../lib/portions";
import type { MealType } from "../types";

type OpenDialog =
  | { kind: "recipe"; id: string; day: number; mealType: MealType }
  | { kind: "log"; id: string; slot: string; servings: number }
  | { kind: "food"; dayIndex: number; logId?: string }
  | { kind: "form"; day: number; mealType: MealType; recipeId: string }
  | null;

export function Nutrition() {
  const { state, week, setWeek, byId } = useApp();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const report = weekNutrition(state, week, byId);

  return (
    <>
      <div className="page-head">
        <h1>Nutrition tracker</h1>
        <p>Track portions of planned meals and food you ate out.</p>
      </div>
      {report.incomplete ? <p className="nutrition-note">Some items have missing nutrition. Totals include only known amounts.</p> : null}
      <WeekBar
        label={`${report.logCount} food ${report.logCount === 1 ? "log" : "logs"}`}
        week={week}
        onWeek={setWeek}
      />
      <div className="nutrition-week">
        <section className="nutrition-panel">
          <h2>Planned this week</h2>
          <NutritionSummary values={report.planned} />
        </section>
        <section className="nutrition-panel">
          <h2>Logged this week</h2>
          <NutritionSummary values={report.logged} />
        </section>
      </div>
      <div className="nutrition-days">
        {report.days.map((day, index) => (
          <section key={longDay(day.date)} className="nutrition-panel">
            <h3>{longDay(day.date)}</h3>
            {day.planned.length ? (
              <>
                <p>
                  <strong>Planned</strong> ·{" "}
                  {day.planned.map((meal) => `${meal.recipe.name} (${servingLabel(meal.servings)})`).join(" · ")}
                </p>
                <NutritionSummary values={day.plannedTotals} />
              </>
            ) : (
              <p>No meals planned.</p>
            )}
            {day.manual.length || day.planned.some((meal) => meal.eaten) ? (
              <>
                <p>
                  <strong>Logged</strong>
                </p>
                <NutritionSummary values={day.loggedTotals} />
              </>
            ) : null}
            <div className="tools">
              {day.planned.map((meal) => (
                <button
                  key={meal.key}
                  className="btn"
                  type="button"
                  onClick={() => setDialog({ kind: "recipe", id: meal.recipe.id, day: index, mealType: meal.type })}
                >
                  {meal.type}
                  {meal.eaten ? ` · ${servingLabel(meal.eaten)}` : ""}
                </button>
              ))}
              <button className="btn" type="button" onClick={() => setDialog({ kind: "food", dayIndex: index })}>
                + Log food
              </button>
            </div>
            {day.manual.length ? (
              <ul className="manual-log">
                {day.manual.map((item) => (
                  <li key={item.id}>
                    <span>{item.name}</span>
                    <button className="btn" type="button" onClick={() => setDialog({ kind: "food", dayIndex: index, logId: item.id })}>
                      Edit
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
      <p className="nutrition-note">{NUTRITION_NOTE}</p>
      {dialog?.kind === "recipe" && byId[dialog.id] ? (
        <RecipeDialog
          recipe={byId[dialog.id]}
          dayIndex={dialog.day}
          mealType={dialog.mealType}
          onClose={() => setDialog(null)}
          onPickMeal={() => setDialog({ kind: "form", day: dialog.day, mealType: dialog.mealType, recipeId: dialog.id })}
          onLog={() => {
            const recipe = byId[dialog.id];
            if (!recipe) return;
            const key = slotKey(report.days[dialog.day].date, dialog.mealType);
            const meal = report.days[dialog.day].planned.find((item) => item.key === key);
            setDialog({ kind: "log", id: recipe.id, slot: key, servings: meal?.servings ?? 1 });
          }}
        />
      ) : null}
      {dialog?.kind === "log" && byId[dialog.id] ? (
        <LogMealDialog recipe={byId[dialog.id]} slot={dialog.slot} servings={dialog.servings} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "food" ? <FoodLogDialog dayIndex={dialog.dayIndex} logId={dialog.logId} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "form" ? (
        <MealFormDialog day={dialog.day} mealType={dialog.mealType} recipeId={dialog.recipeId} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
