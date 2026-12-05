import { useState, type FormEvent } from "react";
import { HouseholdPanel } from "../components/HouseholdPanel";
import { useApp } from "../context/AppState";
import { BACKUP_LIMIT, backupPayload, restoreBackup } from "../lib/backup";
import { dateKey } from "../lib/dates";
import { normalizeState } from "../lib/state";

export function MyData() {
  const { state, update, notify, mode, email, savedAt, signOut } = useApp();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function download() {
    const blob = new Blob([JSON.stringify(backupPayload(state))], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `supperclub-${dateKey(new Date())}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function onRestore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("file");
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    setMessage("");
    try {
      if (!file || file.size > BACKUP_LIMIT) throw new Error("Choose a Supperclub backup smaller than 4 MB.");
      let payload: unknown;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        throw new Error("Choose a Supperclub backup file.");
      }
      const restored = normalizeState(restoreBackup(payload));
      if (!window.confirm("Replace your Supperclub data with this backup?")) return;
      setBusy(true);
      update(() => restored, "Backup restored");
      event.currentTarget.reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Choose a Supperclub backup file.");
    } finally {
      setBusy(false);
    }
  }

  const savedLabel = savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}.` : "Nothing has been saved yet.";

  return (
    <>
      <div className="page-head">
        <h1>My data</h1>
        <p>Keep a copy of your plans, favorites, grocery items, nutrition logs, and Pestle recipes.</p>
      </div>
      <HouseholdPanel />
      <div className="nutrition-week">
        <section className="nutrition-panel">
          <h2>Your account</h2>
          <p role="status">
            Signed in as {email}. {savedLabel}{" "}
            {mode === "supabase"
              ? "Changes save to your Supperclub account."
              : "This browser is keeping your account on this device. Add Supabase when you want the same plan on another computer."}
          </p>
          <div className="tools">
            <button className="btn" type="button" onClick={() => void signOut().catch(() => notify("Could not sign out."))}>
              Sign out
            </button>
          </div>
        </section>
        <section className="nutrition-panel">
          <h2>Backup file</h2>
          <p>Download a copy or restore one from another device.</p>
          <div className="tools">
            <button className="btn primary" type="button" onClick={download}>
              Download backup
            </button>
          </div>
          <form data-restore onSubmit={onRestore}>
            <label>
              Backup file <input type="file" name="file" accept=".json,application/json" required />
            </label>
            <button className="btn" type="submit" disabled={busy}>
              Restore backup
            </button>
          </form>
          <p role="status">{message}</p>
        </section>
      </div>
    </>
  );
}
