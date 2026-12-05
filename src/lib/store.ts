import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { householdPlansEnabled } from "./flags";
import { createHouseholdApi } from "./householdApi";
import type { AppState, DataStore, Session } from "../types";

const ACCOUNTS_KEY = "supperclub.accounts.v1";
const SESSION_KEY = "supperclub.session.v1";

type LocalAccount = {
  email: string;
  passwordHash: string;
  userId: string;
  state: AppState | null;
  savedAt: string | null;
};

function config() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

// One client per page. React's development mode mounts the app twice, and two
// Supabase clients would fight over the same login.
let singleton: DataStore | null = null;

export function createStore(): DataStore {
  if (singleton) return singleton;
  const settings = config();
  singleton = settings ? supabaseStore(createClient(settings.url, settings.anonKey)) : localStore();
  return singleton;
}

function cleanEmail(email: string): string {
  return email.trim().toLowerCase();
}

function checkLogin(email: string, password: string) {
  if (!cleanEmail(email).includes("@") || password.length < 6) {
    throw new Error("Enter an email and a password of at least 6 characters.");
  }
}

async function hashPassword(password: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readAccounts(): Record<string, LocalAccount> {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "{}") as Record<string, LocalAccount>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAccounts(accounts: Record<string, LocalAccount>) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function localStore(): DataStore {
  return {
    mode: "local",
    async signUp(email, password) {
      checkLogin(email, password);
      const key = cleanEmail(email);
      const accounts = readAccounts();
      if (accounts[key]) throw new Error("That email already has an account. Sign in instead.");
      const account: LocalAccount = {
        email: key,
        passwordHash: await hashPassword(password),
        userId: crypto.randomUUID(),
        state: null,
        savedAt: null,
      };
      accounts[key] = account;
      writeAccounts(accounts);
      localStorage.setItem(SESSION_KEY, key);
      return { email: key, userId: account.userId };
    },
    async signIn(email, password) {
      checkLogin(email, password);
      const key = cleanEmail(email);
      const account = readAccounts()[key];
      if (!account || account.passwordHash !== (await hashPassword(password))) {
        throw new Error("Email or password does not match.");
      }
      localStorage.setItem(SESSION_KEY, key);
      return { email: key, userId: account.userId };
    },
    async signOut() {
      localStorage.removeItem(SESSION_KEY);
    },
    async currentSession() {
      const key = localStorage.getItem(SESSION_KEY);
      if (!key) return null;
      const account = readAccounts()[key];
      if (!account) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return { email: account.email, userId: account.userId };
    },
    async load(session) {
      const account = readAccounts()[session.email];
      return { state: account?.state ?? null, savedAt: account?.savedAt ?? null };
    },
    async save(session, state) {
      const accounts = readAccounts();
      const account = accounts[session.email];
      if (!account) throw new Error("Sign in again to save this plan.");
      const savedAt = new Date().toISOString();
      accounts[session.email] = { ...account, state, savedAt };
      writeAccounts(accounts);
      return savedAt;
    },
    household: null,
  };
}

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login") || lower.includes("invalid credentials")) return "Email or password does not match.";
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "That email already has an account. Sign in instead.";
  }
  return message;
}

function sessionFrom(user: { id: string; email?: string }, fallbackEmail: string): Session {
  return { email: user.email ?? fallbackEmail, userId: user.id };
}

function supabaseStore(client: SupabaseClient): DataStore {
  return {
    mode: "supabase",
    async signUp(email, password) {
      checkLogin(email, password);
      const { data, error } = await client.auth.signUp({ email: cleanEmail(email), password });
      if (error) throw new Error(friendlyAuthError(error.message));
      if (!data.user || !data.session) {
        throw new Error("Check your email to confirm your account, then sign in.");
      }
      return sessionFrom(data.user, cleanEmail(email));
    },
    async signIn(email, password) {
      checkLogin(email, password);
      const { data, error } = await client.auth.signInWithPassword({ email: cleanEmail(email), password });
      if (error) throw new Error(friendlyAuthError(error.message));
      if (!data.user) throw new Error("Email or password does not match.");
      return sessionFrom(data.user, cleanEmail(email));
    },
    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw new Error(error.message);
    },
    async currentSession() {
      const { data, error } = await client.auth.getSession();
      if (error || !data.session?.user) return null;
      return sessionFrom(data.session.user, data.session.user.email ?? "");
    },
    async load(session) {
      const { data, error } = await client
        .from("user_state")
        .select("data, updated_at")
        .eq("user_id", session.userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return {
        state: (data?.data as AppState | null) ?? null,
        savedAt: (data?.updated_at as string | null) ?? null,
      };
    },
    async save(session, state) {
      const savedAt = new Date().toISOString();
      const { error } = await client.from("user_state").upsert({
        user_id: session.userId,
        data: state,
        updated_at: savedAt,
      });
      if (error) throw new Error(error.message);
      return savedAt;
    },
    household: householdPlansEnabled() ? createHouseholdApi(client) : null,
  };
}
