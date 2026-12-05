import { displayNutrition, NUTRIENTS } from "../lib/nutrition";

export function NutritionSummary({ values }: { values: (number | null)[] }) {
  return (
    <dl className="nutrition-summary">
      {NUTRIENTS.map((name, index) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{values[index] === null ? "Unavailable" : displayNutrition(values[index] ?? 0, index)}</dd>
        </div>
      ))}
    </dl>
  );
}
