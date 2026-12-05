import { useEffect, useMemo, useState } from "react";
import { Shell } from "./components/Shell";
import { AppStateProvider } from "./context/AppState";
import { createStore } from "./lib/store";
import { Login } from "./pages/Login";
import type { Session } from "./types";

export function App() {
  const store = useMemo(() => createStore(), []);
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let cancel = false;
    store.currentSession().then((current) => {
      if (!cancel) setSession(current);
    });
    return () => {
      cancel = true;
    };
  }, [store]);

  if (session === undefined) return <p className="page-status">Loading…</p>;
  if (!session) return <Login store={store} onSession={setSession} />;

  return (
    <AppStateProvider session={session} store={store} onSignOut={async () => {
      await store.signOut();
      setSession(null);
    }}>
      <Shell />
    </AppStateProvider>
  );
}
