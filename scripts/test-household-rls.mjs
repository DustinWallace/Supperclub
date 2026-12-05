import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const out = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const value = (name) => {
  const match = out.match(new RegExp(`^${name}=(?:"([^"]*)"|([^\\s#]*))`, "m"));
  return match?.[1] ?? match?.[2] ?? "";
};

const url = value("API_URL");
const anonKey = value("ANON_KEY");
const serviceKey = value("SERVICE_ROLE_KEY");
if (!url || !anonKey || !serviceKey) {
  console.error("Local Supabase is not running. Start it with supabase start.");
  process.exit(1);
}

const failures = [];
function check(name, condition) {
  if (condition) {
    console.log(`ok  ${name}`);
    return;
  }
  failures.push(name);
  console.error(`FAIL  ${name}`);
}

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = "supperclub";

function clientFor(key) {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function signUp(label) {
  const client = clientFor(anonKey);
  const email = `${label}-${stamp}@example.com`;
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw new Error(`${label} sign up: ${error.message}`);
  if (!data.session || !data.user) throw new Error(`${label} has no session. Turn off email confirmation.`);
  return { client, email, id: data.user.id };
}

async function rows(promise, label) {
  const { data, error } = await promise;
  return { data: data ?? [], error, label };
}

const admin = clientFor(serviceKey);
const anon = clientFor(anonKey);
const owner = await signUp("owner");
const stranger = await signUp("stranger");
const joiner = await signUp("joiner");
const otherOwner = await signUp("other");
const misdirect = await signUp("misdirect");
const expiredJoiner = await signUp("expired");
const revokedJoiner = await signUp("revoked");

const shared = {
  meals: { "2026-12-07 Breakfast": "oats" },
  portions: { "2026-12-07 Breakfast": 2 },
  checked: { "2026-12-07": { milk: true } },
  groceryHidden: { "2026-12-07": { salt: true } },
  groceryExtras: { "2026-12-07": { paper: { name: "Paper towels", quantity: "1" } } },
  importedRecipes: {},
};

const { data: householdId, error: createError } = await owner.client.rpc("create_household", {
  household_name: "RLS House",
  initial_data: shared,
});
if (createError) throw new Error(createError.message);

const { data: otherId, error: otherError } = await otherOwner.client.rpc("create_household", {
  household_name: "Other House",
  initial_data: shared,
});
if (otherError) throw new Error(otherError.message);

const strangerRead = await rows(
  stranger.client.from("household_state").select("data").eq("household_id", householdId),
  "stranger read",
);
check("a non-member cannot read the household plan", !strangerRead.error && strangerRead.data.length === 0);

const strangerWrite = await stranger.client
  .from("household_state")
  .update({ data: { meals: { hacked: "nope" } } })
  .eq("household_id", householdId)
  .select("household_id");
const afterWrite = await owner.client.from("household_state").select("data").eq("household_id", householdId).single();
check(
  "a non-member cannot change the household plan",
  (strangerWrite.data ?? []).length === 0 && afterWrite.data?.data?.meals?.["2026-12-07 Breakfast"] === "oats",
);

const anonRead = await anon.from("household_state").select("household_id").eq("household_id", householdId);
check("an anonymous visitor cannot read the household plan", Boolean(anonRead.error) || (anonRead.data ?? []).length === 0);

await owner.client.from("user_state").upsert({
  user_id: owner.id,
  data: {
    ...shared,
    foodLog: { "2026-12-07": { secret: { name: "Secret snack", values: [1, 1, 1, 1, 1, 1] } } },
    groceryStore: "kroger",
  },
  updated_at: new Date().toISOString(),
});

const { data: invite, error: inviteError } = await owner.client.rpc("create_household_invite");
if (inviteError) throw new Error(inviteError.message);
check("invite token is a long random string for one household", invite.token?.length >= 64 && invite.household_id === householdId);

const badJoin = await stranger.client.rpc("join_household", { token: "a".repeat(64) });
check("a guessed token is rejected", Boolean(badJoin.error));

const extraArg = await misdirect.client.rpc("join_household", { token: invite.token, household_id: otherId });
const misdirected = await misdirect.client.from("household_members").select("household_id");
const misdirectedIds = (misdirected.data ?? []).map((row) => row.household_id);
check(
  "a token cannot join a different household, even if the request names one",
  Boolean(extraArg.error) || (misdirectedIds.length === 1 && misdirectedIds[0] === householdId && !misdirectedIds.includes(otherId)),
);

const { error: joinError } = await joiner.client.rpc("join_household", { token: invite.token });
if (joinError) throw new Error(joinError.message);

const membership = await joiner.client.from("household_members").select("household_id, user_id");
const mine = (membership.data ?? []).filter((row) => row.user_id === joiner.id);
const otherHomes = (membership.data ?? []).some((row) => row.household_id === otherId);
check("the invite joins only the household that created it", mine.length === 1 && mine[0].household_id === householdId && !otherHomes);

const memberPlan = await joiner.client.from("household_state").select("data").eq("household_id", householdId).single();
check("a member can read the shared plan", memberPlan.data?.data?.meals?.["2026-12-07 Breakfast"] === "oats");

const otherPlan = await joiner.client.from("household_state").select("data").eq("household_id", otherId);
check("a member cannot read a different household", (otherPlan.data ?? []).length === 0);

const privateRows = await joiner.client.from("user_state").select("user_id, data");
const sawSecret = (privateRows.data ?? []).some((row) => JSON.stringify(row.data).includes("Secret snack"));
const sawOwnOnly = (privateRows.data ?? []).every((row) => row.user_id === joiner.id);
check("a member cannot read another member's nutrition log", !privateRows.error && !sawSecret && sawOwnOnly);

const stuffed = await joiner.client
  .from("household_state")
  .update({ data: { ...shared, foodLog: { leak: true }, meals: { "2026-12-07 Breakfast": "eggs" } } })
  .eq("household_id", householdId)
  .eq("revision", 0)
  .select("data, revision")
  .single();
check(
  "the shared plan drops a nutrition log stuffed into the save",
  stuffed.data?.data?.meals?.["2026-12-07 Breakfast"] === "eggs" && stuffed.data?.data?.foodLog === undefined,
);

const moved = await owner.client.from("household_invites").update({ household_id: otherId }).eq("household_id", householdId).select("id");
check("an invite cannot be pointed at a different household", Boolean(moved.error) || (moved.data ?? []).length === 0);

const planted = await stranger.client.from("household_members").insert({
  household_id: otherId,
  user_id: stranger.id,
  role: "member",
  email: stranger.email,
});
check("a person cannot insert themselves into another household", Boolean(planted.error));
const strangerHomes = await stranger.client.from("household_members").select("household_id");
check("the stranger still has no household", (strangerHomes.data ?? []).length === 0);

await joiner.client.from("user_state").upsert({
  user_id: joiner.id,
  data: { foodLog: { "2026-12-07": { mine: { name: "My snack", values: [2, 2, 2, 2, 2, 2] } } }, meals: { old: "mine" } },
  updated_at: new Date().toISOString(),
});

const { error: removeError } = await owner.client.rpc("remove_household_member", { member_id: joiner.id });
if (removeError) throw new Error(removeError.message);

const removedRead = await joiner.client.from("household_state").select("data").eq("household_id", householdId);
check("a removed member cannot read the household plan", (removedRead.data ?? []).length === 0);
const removedWrite = await joiner.client
  .from("household_state")
  .update({ data: shared })
  .eq("household_id", householdId)
  .select("household_id");
check("a removed member cannot write the household plan", (removedWrite.data ?? []).length === 0);

const copy = await joiner.client.from("user_state").select("data").eq("user_id", joiner.id).single();
check(
  "a removed member keeps a copy of the shared plan and their own nutrition log",
  copy.data?.data?.meals?.["2026-12-07 Breakfast"] === "eggs" &&
    copy.data?.data?.foodLog?.["2026-12-07"]?.mine?.name === "My snack" &&
    !JSON.stringify(copy.data?.data).includes("Secret snack"),
);

const { data: secondInvite, error: secondError } = await owner.client.rpc("create_household_invite");
if (secondError) throw new Error(secondError.message);
const expiredAt = new Date(Date.now() - 60_000).toISOString();
const { error: expireError } = await admin
  .from("household_invites")
  .update({ expires_at: expiredAt })
  .eq("household_id", householdId)
  .is("revoked_at", null);
if (expireError) throw new Error(expireError.message);
const expiredJoin = await expiredJoiner.client.rpc("join_household", { token: secondInvite.token });
check("an expired invite cannot be used", Boolean(expiredJoin.error));

const { data: thirdInvite, error: thirdError } = await owner.client.rpc("create_household_invite");
if (thirdError) throw new Error(thirdError.message);
const { error: revokeError } = await owner.client.rpc("revoke_household_invites");
if (revokeError) throw new Error(revokeError.message);
const revokedJoin = await revokedJoiner.client.rpc("join_household", { token: thirdInvite.token });
check("a revoked invite cannot be used", Boolean(revokedJoin.error));
const stillThere = await revokedJoiner.client.from("household_members").select("household_id");
check("a failed join does not add a membership", (stillThere.data ?? []).length === 0);

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nAll household RLS checks passed.");
