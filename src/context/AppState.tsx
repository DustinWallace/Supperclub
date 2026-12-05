import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BUILTIN_BY_ID, RECIPES } from "../data/catalog";
import { startOfWeek } from "../lib/dates";
import { applyShared, emptyShared, mergeShared, pickShared, sameShared, type SharedPlan } from "../lib/household";
import type { HouseholdMembership } from "../lib/householdApi";
import { clearInvite, inviteUrl, peekInvite } from "../lib/invite";
import { normalizeState, seedState } from "../lib/state";
import type { AppState, DataStore, Recipe, Session } from "../types";

export type HouseholdControls = {
  membership: HouseholdMembership | null;
  inviteUrl: string | null;
  busy: boolean;
  message: string;
  create: (name: string) => Promise<void>;
  createInvite: () => Promise<void>;
  revokeInvites: () => Promise<void>;
  leave: () => Promise<void>;
  removeMember: (userId: string) => Promise<void>;
};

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
  household: HouseholdControls | null;
};

type Live = {
  base: SharedPlan;
  revision: number;
  dirty: boolean;
  membership: HouseholdMembership | null;
  stop: () => void;
  flushing: boolean;
  again: boolean;
  ignoreMemberDrop: boolean;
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
  const [householdOn, setHouseholdOn] = useState(false);
  const [membership, setMembership] = useState<HouseholdMembership | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [householdMessage, setHouseholdMessage] = useState("");
  const stateRef = useRef<AppState | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const live = useRef<Live>({
    base: emptyShared(),
    revision: 0,
    dirty: false,
    membership: null,
    stop: () => undefined,
    flushing: false,
    again: false,
    ignoreMemberDrop: false,
  });
  const flushRef = useRef<() => Promise<void>>(async () => undefined);

  function notify(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3000);
  }

  function remember(next: AppState) {
    stateRef.current = next;
    setState(next);
  }

  function adopt(plan: SharedPlan, revision: number) {
    live.current.base = structuredClone(plan);
    live.current.revision = revision;
  }

  async function pushShared() {
    const api = store.household;
    const group = live.current.membership;
    const current = stateRef.current;
    if (!api || !group || !current || !live.current.dirty) return;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const local = pickShared(stateRef.current ?? current);
      const merged = mergeShared(live.current.base, local, live.current.base, true);
      if (sameShared(merged, live.current.base)) {
        live.current.dirty = false;
        return;
      }
      const written = await api.writeShared(group.householdId, live.current.revision, merged);
      if (written) {
        adopt(written.plan, written.revision);
        live.current.dirty = !sameShared(pickShared(stateRef.current ?? current), written.plan);
        if (!live.current.dirty) return;
        continue;
      }
      const remote = await api.readShared(group.householdId);
      if (!remote) {
        live.current.dirty = false;
        return;
      }
      const kept = mergeShared(live.current.base, pickShared(stateRef.current ?? current), remote.plan, true);
      adopt(remote.plan, remote.revision);
      remember(applyShared(stateRef.current ?? current, kept));
      live.current.dirty = !sameShared(kept, remote.plan);
    }
    throw new Error("Could not save the household plan.");
  }

  async function flush() {
    if (live.current.flushing) {
      live.current.again = true;
      return;
    }
    live.current.flushing = true;
    try {
      let spins = 0;
      do {
        live.current.again = false;
        spins += 1;
        const current = stateRef.current;
        if (!current) return;
        setSavedAt(await store.save(session, current));
        if (live.current.membership && live.current.dirty) await pushShared();
      } while (live.current.again && spins < 6);
    } finally {
      live.current.flushing = false;
    }
  }
  flushRef.current = flush;

  function listen(householdId: string) {
    const api = store.household;
    if (!api) return;
    live.current.stop();
    live.current.stop = api.subscribe(householdId, {
      onPlan(plan, revision) {
        const current = stateRef.current;
        if (!current) return;
        if (revision === live.current.revision && sameShared(plan, live.current.base)) return;
        const merged = mergeShared(live.current.base, pickShared(current), plan, live.current.dirty);
        adopt(plan, revision);
        remember(applyShared(current, merged));
        live.current.dirty = !sameShared(merged, plan);
        void flushRef.current().catch(() => notify("Could not save your changes."));
      },
      onMembers() {
        void refreshMembers();
      },
    });
  }

  async function refreshMembers() {
    const api = store.household;
    const current = live.current.membership;
    if (!api || !current) return;
    const found = await api.load();
    if (!found.available || !live.current.membership) return;
    if (!found.membership || found.membership.householdId !== current.householdId) {
      live.current.membership = null;
      live.current.dirty = false;
      live.current.stop();
      setMembership(null);
      if (!live.current.ignoreMemberDrop) {
        notify("You are no longer in that household. This plan is now yours.");
      }
      void flushRef.current().catch(() => undefined);
      return;
    }
    live.current.membership = found.membership;
    setMembership(found.membership);
  }

  useEffect(() => {
    let cancel = false;
    store
      .load(session)
      .then(async (loaded) => {
        if (cancel) return;
        let next = loaded.state ? normalizeState(loaded.state) : seedState();
        let stamp = loaded.savedAt;
        if (!loaded.state) {
          try {
            stamp = await store.save(session, next);
          } catch {
            if (!cancel) notify("Could not save your meal plan.");
          }
        }
        if (cancel) return;

        const api = store.household;
        let available = false;
        let group: HouseholdMembership | null = null;
        if (api) {
          const found = await api.load();
          if (cancel) return;
          available = found.available;
          group = found.membership;
          const token = peekInvite();
          if (available && token) {
            try {
              group = await api.join(token);
              clearInvite();
            } catch (error) {
              if (!cancel) notify(error instanceof Error ? error.message : "Invite link is not valid.");
            }
          }
          if (group) {
            const snapshot = await api.readShared(group.householdId);
            if (cancel) return;
            if (snapshot) {
              next = applyShared(next, snapshot.plan);
              adopt(snapshot.plan, snapshot.revision);
            }
          }
        }

        if (cancel) return;
        stateRef.current = next;
        live.current.membership = group;
        live.current.dirty = false;
        setState(next);
        setSavedAt(stamp);
        setHouseholdOn(available);
        setMembership(group);
        if (group) listen(group.householdId);
        if (group) {
          void store
            .save(session, next)
            .then((saved) => {
              if (!cancel) setSavedAt(saved);
            })
            .catch(() => undefined);
        }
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
      live.current.stop();
      live.current.stop = () => undefined;
    };
  }, [session, store]);

  useEffect(() => {
    const onHide = () => {
      void flushRef.current().catch(() => undefined);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  function update(change: (current: AppState) => AppState, message?: string) {
    const current = stateRef.current;
    if (!current) return;
    const next = change(current);
    if (live.current.membership && !sameShared(pickShared(current), pickShared(next))) live.current.dirty = true;
    remember(next);
    void flush().catch(() => notify("Could not save your changes."));
    if (message) notify(message);
  }

  async function signOut() {
    try {
      if (stateRef.current) await flush();
    } catch {
      notify("Could not save your changes.");
    }
    live.current.stop();
    await onSignOut();
  }

  async function createHousehold(name: string) {
    const api = store.household;
    const current = stateRef.current;
    if (!api || !current) return;
    setBusy(true);
    setHouseholdMessage("");
    try {
      const created = await api.create(name, pickShared(current));
      const snapshot = await api.readShared(created.householdId);
      live.current.membership = created;
      live.current.dirty = false;
      if (snapshot) {
        adopt(snapshot.plan, snapshot.revision);
        remember(applyShared(stateRef.current ?? current, snapshot.plan));
      }
      setMembership(created);
      listen(created.householdId);
      notify(`Created ${created.name}.`);
    } catch (error) {
      setHouseholdMessage(error instanceof Error ? error.message : "Could not create the household.");
    } finally {
      setBusy(false);
    }
  }

  async function createInvite() {
    const api = store.household;
    if (!api) return;
    setBusy(true);
    setHouseholdMessage("");
    try {
      const invite = await api.createInvite();
      setInviteLink(inviteUrl(invite.token));
    } catch (error) {
      setHouseholdMessage(error instanceof Error ? error.message : "Could not create an invite link.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvites() {
    const api = store.household;
    if (!api) return;
    setBusy(true);
    setHouseholdMessage("");
    try {
      await api.revokeInvites();
      setInviteLink(null);
      notify("Invite links revoked.");
    } catch (error) {
      setHouseholdMessage(error instanceof Error ? error.message : "Could not revoke invite links.");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    const api = store.household;
    if (!api || !live.current.membership) return;
    setBusy(true);
    setHouseholdMessage("");
    live.current.ignoreMemberDrop = true;
    try {
      live.current.dirty = true;
      await flush();
      await api.leave();
      live.current.membership = null;
      live.current.dirty = false;
      live.current.stop();
      live.current.stop = () => undefined;
      setMembership(null);
      setInviteLink(null);
      notify("You left the household. This plan is now yours.");
    } catch (error) {
      setHouseholdMessage(error instanceof Error ? error.message : "Could not leave the household.");
    } finally {
      live.current.ignoreMemberDrop = false;
      setBusy(false);
    }
  }

  async function removeMember(userId: string) {
    const api = store.household;
    if (!api) return;
    setBusy(true);
    setHouseholdMessage("");
    try {
      await api.removeMember(userId);
      await refreshMembers();
      notify("Removed. They keep a copy of the plan.");
    } catch (error) {
      setHouseholdMessage(error instanceof Error ? error.message : "Could not remove that person.");
    } finally {
      setBusy(false);
    }
  }

  const byId = useMemo(() => ({ ...BUILTIN_BY_ID, ...state?.importedRecipes }), [state]);
  const recipes = useMemo(() => [...RECIPES, ...Object.values(state?.importedRecipes ?? {})], [state]);

  if (!state) return <p className="page-status">Loading your meal plan…</p>;

  const household: HouseholdControls | null = householdOn
    ? {
        membership,
        inviteUrl: inviteLink,
        busy,
        message: householdMessage,
        create: createHousehold,
        createInvite,
        revokeInvites,
        leave,
        removeMember,
      }
    : null;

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
    household,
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
