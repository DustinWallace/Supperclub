import type { FormEvent } from "react";
import { useApp } from "../context/AppState";
import { weekName } from "../lib/dates";
import { applyTemplate, captureWeek, saveTemplate, usualTemplate } from "../lib/plan";
import { Dialog } from "./Dialog";

export function TemplateDialog({ onClose }: { onClose: () => void }) {
  const { state, update, notify, week, byId } = useApp();
  const saved = Object.entries(state.templates);

  function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    const template = captureWeek(state, week, byId, name);
    if (!template) {
      notify("Enter a name and plan at least one meal first");
      return;
    }
    update((current) => saveTemplate(current, crypto.randomUUID(), template), "Week template saved");
  }

  function onApply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const choice = String(data.get("template") ?? "");
    const template = choice === "usual" ? usualTemplate() : state.templates[choice];
    if (!template) return;
    const replace = data.get("replace") === "on";
    update((current) => applyTemplate(current, week, template, replace, byId), "Week template applied");
    onClose();
  }

  return (
    <Dialog title="Week templates" onClose={onClose}>
      <form key={saved.length} onSubmit={onSave}>
        <label>
          Template name
          <input name="name" maxLength={64} required placeholder="My usual week" />
        </label>
        <button className="btn primary" type="submit">
          Save this week as a template
        </button>
      </form>
      <form onSubmit={onApply}>
        <label>
          Template
          <select name="template">
            <option value="usual">Five lunches, three dinners</option>
            {saved.map(([id, template]) => (
              <option key={id} value={id}>
                {template.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check-line">
          <input type="checkbox" name="replace" /> Replace the selected week’s meal plan
        </label>
        <p>By default, a template fills empty meal slots.</p>
        <button className="btn primary" type="submit">
          Apply to {weekName(week)}
        </button>
      </form>
    </Dialog>
  );
}
