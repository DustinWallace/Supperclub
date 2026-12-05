import type { SupabaseClient } from "@supabase/supabase-js";
import { coerceShared, isMissingHouseholdSchema, type SharedPlan } from "./household";

export type HouseholdMember = {
  userId: string;
  email: string;
  role: "owner" | "member";
};

export type HouseholdMembership = {
  householdId: string;
  name: string;
  role: "owner" | "member";
  members: HouseholdMember[];
};

export type HouseholdSnapshot = {
  plan: SharedPlan;
  revision: number;
};

type LoadResult =
  | { available: false; membership: null }
  | { available: true; membership: HouseholdMembership | null };

type PlanListener = {
  onPlan: (plan: SharedPlan, revision: number) => void;
  onMembers: () => void;
};

export type HouseholdApi = {
  load(): Promise<LoadResult>;
  create(name: string, plan: SharedPlan): Promise<HouseholdMembership>;
  createInvite(): Promise<{ token: string; expiresAt: string }>;
  revokeInvites(): Promise<void>;
  join(token: string): Promise<HouseholdMembership>;
  leave(): Promise<void>;
  removeMember(userId: string): Promise<void>;
  readShared(householdId: string): Promise<HouseholdSnapshot | null>;
  writeShared(householdId: string, revision: number, plan: SharedPlan): Promise<HouseholdSnapshot | null>;
  subscribe(householdId: string, listener: PlanListener): () => void;
};

type RowError = { code?: string; message: string };

export function createHouseholdApi(client: SupabaseClient): HouseholdApi {
  async function userId(): Promise<string> {
    const { data, error } = await client.auth.getSession();
    if (error) throw new Error(error.message);
    const id = data.session?.user.id;
    if (!id) throw new Error("Sign in again to use your household.");
    return id;
  }

  async function membership(): Promise<HouseholdMembership | null> {
    const uid = await userId();
    const mine = await client.from("household_members").select("household_id, role").eq("user_id", uid).maybeSingle();
    if (mine.error) throw mine.error;
    if (!mine.data) return null;

    const householdId = String(mine.data.household_id);
    const role = mine.data.role === "owner" ? "owner" : "member";
    const [household, members] = await Promise.all([
      client.from("households").select("name").eq("id", householdId).single(),
      client.from("household_members").select("user_id, email, role").eq("household_id", householdId),
    ]);
    if (household.error) throw household.error;
    if (members.error) throw members.error;

    return {
      householdId,
      name: String(household.data.name ?? "Household"),
      role,
      members: (members.data ?? [])
        .map((row) => ({
          userId: String(row.user_id),
          email: String(row.email ?? ""),
          role: row.role === "owner" ? ("owner" as const) : ("member" as const),
        }))
        .sort((a, b) => a.email.localeCompare(b.email) || a.userId.localeCompare(b.userId)),
    };
  }

  function missing(error: RowError): boolean {
    return isMissingHouseholdSchema(error);
  }

  return {
    async load() {
      try {
        return { available: true, membership: await membership() };
      } catch (error) {
        const row = error as RowError;
        if (missing(row)) return { available: false, membership: null };
        throw new Error(row.message || "Could not load your household.");
      }
    },
    async create(name, plan) {
      const { error } = await client.rpc("create_household", {
        household_name: name,
        initial_data: plan,
      });
      if (error) throw new Error(error.message);
      const created = await membership();
      if (!created) throw new Error("Could not create the household.");
      return created;
    },
    async createInvite() {
      const { data, error } = await client.rpc("create_household_invite");
      if (error) throw new Error(error.message);
      const row = data as { token?: string; expires_at?: string } | null;
      if (!row?.token) throw new Error("Could not create an invite link.");
      return { token: row.token, expiresAt: String(row.expires_at ?? "") };
    },
    async revokeInvites() {
      const { error } = await client.rpc("revoke_household_invites");
      if (error) throw new Error(error.message);
    },
    async join(token) {
      const { error } = await client.rpc("join_household", { token });
      if (error) throw new Error(error.message);
      const joined = await membership();
      if (!joined) throw new Error("Could not join that household.");
      return joined;
    },
    async leave() {
      const { error } = await client.rpc("leave_household");
      if (error) throw new Error(error.message);
    },
    async removeMember(memberId) {
      const { error } = await client.rpc("remove_household_member", { member_id: memberId });
      if (error) throw new Error(error.message);
    },
    async readShared(householdId) {
      const { data, error } = await client
        .from("household_state")
        .select("data, revision")
        .eq("household_id", householdId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return { plan: coerceShared(data.data), revision: asRevision(data.revision) };
    },
    async writeShared(householdId, revision, plan) {
      const { data, error } = await client
        .from("household_state")
        .update({ data: plan })
        .eq("household_id", householdId)
        .eq("revision", revision)
        .select("data, revision")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return { plan: coerceShared(data.data), revision: asRevision(data.revision) };
    },
    subscribe(householdId, listener) {
      const channel = client
        .channel(`household-${householdId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "household_state", filter: `household_id=eq.${householdId}` },
          (payload) => {
            const row = payload.new as { data?: unknown; revision?: unknown } | null;
            if (!row || typeof row !== "object" || !("data" in row)) return;
            listener.onPlan(coerceShared(row.data), asRevision(row.revision));
          },
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "household_members", filter: `household_id=eq.${householdId}` },
          () => listener.onMembers(),
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") listener.onMembers();
        });
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

function asRevision(value: unknown): number {
  const revision = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(revision) || revision < 0) throw new Error("Could not read the household plan.");
  return revision;
}
