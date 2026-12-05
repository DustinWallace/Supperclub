import { MEAL_TYPES, type MealType } from "../types";

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfWeek(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}

export function dateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function weekDates(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

export function slotKey(day: Date, type: MealType): string {
  return `${dateKey(day)} ${type}`;
}

export function weekSlots(weekStart: Date): string[] {
  return weekDates(weekStart).flatMap((day) => MEAL_TYPES.map((type) => slotKey(day, type)));
}

export function longDay(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

export function weekName(start: Date): string {
  const end = addDays(start, 6);
  const endOptions =
    start.getMonth() === end.getMonth()
      ? { day: "numeric" as const }
      : { month: "short" as const, day: "numeric" as const };
  const startLabel = start.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const endLabel = end.toLocaleDateString("en-US", endOptions);
  return `${startLabel} – ${endLabel}`;
}
