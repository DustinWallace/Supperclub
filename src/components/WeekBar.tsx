import { addDays, dateKey, startOfWeek, weekName } from "../lib/dates";

export function WeekBar({ label, week, onWeek }: { label: string; week: Date; onWeek: (next: Date) => void }) {
  const current = startOfWeek(new Date());
  return (
    <div className="week-bar">
      <div className="week-group">
        <button className="btn icon" type="button" aria-label="Previous week" onClick={() => onWeek(addDays(week, -7))}>
          ‹
        </button>
        <strong>{weekName(week)}</strong>
        <button className="btn icon" type="button" aria-label="Next week" onClick={() => onWeek(addDays(week, 7))}>
          ›
        </button>
        <button className="btn" type="button" disabled={dateKey(week) === dateKey(current)} onClick={() => onWeek(current)}>
          Today
        </button>
      </div>
      <span className="pill">{label}</span>
    </div>
  );
}
