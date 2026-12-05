import { useState, type FormEvent } from "react";
import { Brand } from "../components/Brand";
import type { DataStore, Session } from "../types";

export function Login({ store, onSession }: { store: DataStore; onSession: (session: Session) => void }) {
  const [mode, setMode] = useState<"sign-in" | "create">("sign-in");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    setBusy(true);
    setError("");
    try {
      const session = mode === "create" ? await store.signUp(email, password) : await store.signIn(email, password);
      onSession(session);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <Brand href="#planner" />
      <section className="auth-card">
        <h1>{mode === "create" ? "Create your account." : "Welcome back."}</h1>
        <p>Plan the week, shop once, and keep your meals with your account.</p>
        <form onSubmit={onSubmit}>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={6}
              autoComplete={mode === "create" ? "new-password" : "current-password"}
              required
            />
          </label>
          <p className="auth-error" role="alert">
            {error}
          </p>
          <button className="btn primary" type="submit" disabled={busy}>
            {mode === "create" ? "Create account" : "Sign in"}
          </button>
        </form>
        <button
          className="btn auth-switch"
          type="button"
          onClick={() => {
            setMode(mode === "create" ? "sign-in" : "create");
            setError("");
          }}
        >
          {mode === "create" ? "Already have an account? Sign in" : "Need an account? Create one"}
        </button>
        {store.mode === "local" ? (
          <p className="nutrition-note">
            Supabase is not configured, so this account stays in this browser. The README explains how to turn on cloud sync.
          </p>
        ) : null}
      </section>
    </main>
  );
}
