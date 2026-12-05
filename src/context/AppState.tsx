import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BUILTIN_BY_ID, RECIPES } from "../data/catalog";
import { startOfWeek } from "../lib/dates";
import { normalizeState, seedState } from "../lib/state";
import type { AppState, DataStore, Recipe, Session } from "../types";

type AppContextValue = {
  state: AppState;
  update: (change: (state: AppState) => AppState, message?: string) => void;
  notify: (message: string) => void;
  week: Date;
  setWeek: (week: Date) => void;
  byId: Record<string, Recipe>;
  recipes: Recipe[];
  mode: DataStore["mode"];
  email: string;
  savedAt: string | null;
  signOut: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside the meal planner");
  return value;
}

export function AppStateProvider({
  session,
  store,
  onSignOut,
  children,
}: {
  session: Session;
  store: DataStore;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}) {
  const [state, setState] = useState<AppState | null>(null);
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [toast, setToast] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const stateRef = useRef<AppState | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  function notify(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3000);
  }

  useEffect(() => {
    let cancel = false;
    store
      .load(session)
      .then((loaded) => {
        if (cancel) return;
        if (loaded.state) {
          const next = normalizeState(loaded.state);
          stateRef.current = next;
          setState(next);
          setSavedAt(loaded.savedAt);
          return;
        }
        const seeded = seedState();
        stateRef.current = seeded;
        setState(seeded);
        store
          .save(session, seeded)
          .then((stamp) => {
            if (!cancel) setSavedAt(stamp);
          })
          .catch(() => notify("Could not save your meal plan."));
      })
      .catch(() => {
        if (cancel) return;
        const seeded = seedState();
        stateRef.current = seeded;
        setState(seeded);
        notify("Could not load your saved plan. Starting from the sample week.");
      });
    return () => {
      cancel = true;
    };
  }, [session, store]);

  useEffect(() => {
    const flush = () => {
      const current = stateRef.current;
      if (!current) return;
      void store.save(session, current).then(setSavedAt).catch(() => undefined);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [session, store]);

  function update(change: (current: AppState) => AppState, message?: string) {
    const current = stateRef.current;
    if (!current) return;
    const next = change(current);
    stateRef.current = next;
    setState(next);
    void store.save(session, next).then(setSavedAt).catch(() => notify("Could not save your changes."));
    if (message) notify(message);
  }

  async function signOut() {
    const current = stateRef.current;
    if (current) {
      try {
        setSavedAt(await store.save(session, current));
      } catch {
        notify("Could not save your changes.");
      }
    }
    await onSignOut();
  }

  const byId = useMemo(() => ({ ...BUILTIN_BY_ID, ...state?.importedRecipes }), [state]);
  const recipes = useMemo(() => [...RECIPES, ...Object.values(state?.importedRecipes ?? {})], [state]);

  if (!state) return <p className="page-status">Loading your meal plan…</p>;

  const value: AppContextValue = {
    state,
    update,
    notify,
    week,
    setWeek,
    byId,
    recipes,
    mode: store.mode,
    email: session.email,
    savedAt,
    signOut,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <div id="notice" role="status">
        {toast}
      </div>
    </AppContext.Provider>
  );
}
