-- Households share a meal plan, grocery list, and imported recipes.
-- Nutrition logs, the preferred store, favorites, templates, and the account
-- stay in user_state, which is still private to each person.
--
-- This migration only adds tables, functions, and policies. It does not update
-- or delete user_state. People who never create a household keep today's plan
-- exactly where it is. A household plan is copied out of user_state later,
-- when someone chooses "Create a household" in the app.
--
-- Invite links: the database stores a hash of a random token, not the token.
-- A link belongs to one household, expires after 7 days, and the owner can
-- revoke it. Joining is a narrow SECURITY DEFINER function so a token cannot
-- be pointed at a different household.
--
-- TODO: email invites once the app has a way to send email. Until then the
-- owner copies a link.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to postgres, authenticated;

-- Shared fields only. Anything else (a nutrition log, for example) is dropped
-- so it cannot ride along in the household plan.
create or replace function private.shared_slice(input jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  keys text[] := array['meals', 'portions', 'checked', 'groceryHidden', 'groceryExtras', 'importedRecipes'];
  item text;
  plan jsonb := '{}'::jsonb;
begin
  if input is null or jsonb_typeof(input) <> 'object' then
    return plan;
  end if;
  foreach item in array keys loop
    if input ? item and jsonb_typeof(input -> item) = 'object' then
      plan := plan || jsonb_build_object(item, input -> item);
    else
      plan := plan || jsonb_build_object(item, '{}'::jsonb);
    end if;
  end loop;
  return plan;
end;
$$;

create or replace function private.jwt_email()
returns text
language sql
stable
set search_path = ''
as $$
  select pg_catalog.left(coalesce(auth.jwt() ->> 'email', ''), 320);
$$;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  constraint households_name_length check (char_length(btrim(name)) between 1 and 80)
);

create index households_owner_id_idx on public.households (owner_id);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null,
  email text not null default '',
  joined_at timestamptz not null default pg_catalog.now(),
  primary key (household_id, user_id),
  constraint household_members_role check (role in ('owner', 'member')),
  constraint household_members_email_length check (char_length(email) <= 320)
);

-- One household per person. The primary key already indexes household_id.
create unique index household_members_user_id_idx on public.household_members (user_id);
create unique index household_members_one_owner_idx
  on public.household_members (household_id)
  where role = 'owner';

create table public.household_state (
  household_id uuid primary key references public.households (id) on delete cascade,
  data jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default pg_catalog.now(),
  updated_by uuid references auth.users (id) on delete set null,
  constraint household_state_object check (jsonb_typeof(data) = 'object'),
  constraint household_state_revision check (revision >= 0),
  constraint household_state_size check (octet_length(data::text) <= 2000000)
);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  token_hash text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint household_invites_hash_length check (char_length(token_hash) = 64)
);

create unique index household_invites_token_hash_idx on public.household_invites (token_hash);
create index household_invites_household_id_idx on public.household_invites (household_id);

-- These helpers read membership without going through RLS, which would
-- otherwise loop (a member list that asks the member list who is allowed).
-- They are created after the table so Postgres can check the query.
create or replace function private.member_household_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id
  from public.household_members
  where user_id = (select auth.uid());
$$;

create or replace function private.owned_household_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id
  from public.household_members
  where user_id = (select auth.uid())
    and role = 'owner';
$$;

-- Stamp the time, the editor, and the next revision on the server so two
-- browsers can tell whose save landed last. Also keep only the shared fields.
create or replace function private.touch_household_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.data := private.shared_slice(new.data);
  new.updated_at := pg_catalog.now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    new.household_id := old.household_id;
  end if;
  return new;
end;
$$;

create trigger household_state_touch
  before insert or update on public.household_state
  for each row execute function private.touch_household_state();

-- Copy the shared plan into one person's private row. Their nutrition log and
-- other private keys are left in place. Used when someone leaves or is removed
-- so they keep a copy even if their browser is closed.
create or replace function private.copy_shared_plan(target uuid, hid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  plan jsonb;
begin
  select data into plan from public.household_state where household_id = hid;
  if plan is null then
    plan := private.shared_slice('{}'::jsonb);
  end if;
  insert into public.user_state as saved (user_id, data, updated_at)
  values (target, plan, pg_catalog.now())
  on conflict (user_id) do update
    set data = saved.data || excluded.data,
        updated_at = excluded.updated_at;
end;
$$;

create or replace function public.create_household(household_name text, initial_data jsonb default '{}'::jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  clean_name text := btrim(coalesce(household_name, ''));
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  if char_length(clean_name) < 1 or char_length(clean_name) > 80 then
    raise exception 'Enter a household name of 1 to 80 characters';
  end if;
  if exists (select 1 from public.household_members where user_id = uid) then
    raise exception 'Leave your current household before creating another';
  end if;

  insert into public.households (name, owner_id)
  values (clean_name, uid)
  returning id into hid;

  insert into public.household_members (household_id, user_id, role, email)
  values (hid, uid, 'owner', private.jwt_email());

  insert into public.household_state (household_id, data)
  values (hid, private.shared_slice(initial_data));

  return hid;
end;
$$;

create or replace function public.create_household_invite()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  raw text;
  expires_at timestamptz := pg_catalog.now() + interval '7 days';
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  select household_id into hid
  from public.household_members
  where user_id = uid and role = 'owner';
  if hid is null then
    raise exception 'Only the household owner can invite people';
  end if;

  -- 32 random bytes, shown once. Only the hash is stored.
  -- TODO: email invites once the app has a way to send email.
  raw := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.household_invites (household_id, token_hash, created_by, expires_at)
  values (
    hid,
    encode(extensions.digest(convert_to(raw, 'utf8'), 'sha256'), 'hex'),
    uid,
    expires_at
  );
  return jsonb_build_object('token', raw, 'expires_at', expires_at, 'household_id', hid);
end;
$$;

create or replace function public.revoke_household_invites()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  select household_id into hid
  from public.household_members
  where user_id = uid and role = 'owner';
  if hid is null then
    raise exception 'Only the household owner can revoke invite links';
  end if;
  update public.household_invites
  set revoked_at = pg_catalog.now()
  where household_id = hid and revoked_at is null;
end;
$$;

-- The token decides the household. There is no household id argument, so a
-- link cannot be used to join a different household.
create or replace function public.join_household(token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  current_hid uuid;
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  if token is null or char_length(token) < 32 then
    raise exception 'Invite link is not valid';
  end if;

  select household_id into hid
  from public.household_invites
  where token_hash = encode(extensions.digest(convert_to(token, 'utf8'), 'sha256'), 'hex')
    and revoked_at is null
    and expires_at > pg_catalog.now();

  if hid is null then
    raise exception 'Invite link is not valid';
  end if;

  select household_id into current_hid
  from public.household_members
  where user_id = uid;

  if current_hid = hid then
    return hid;
  end if;
  if current_hid is not null then
    raise exception 'Leave your current household before joining another';
  end if;

  insert into public.household_members (household_id, user_id, role, email)
  values (hid, uid, 'member', private.jwt_email());
  return hid;
end;
$$;

create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  was_owner boolean;
  next_id uuid;
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;

  select m.household_id, m.role = 'owner'
    into hid, was_owner
  from public.household_members m
  join public.households h on h.id = m.household_id
  where m.user_id = uid
  for update of h;

  if hid is null then
    return;
  end if;

  perform private.copy_shared_plan(uid, hid);

  select user_id into next_id
  from public.household_members
  where household_id = hid and user_id <> uid
  order by joined_at, user_id
  limit 1;

  if next_id is null then
    delete from public.households where id = hid;
    return;
  end if;

  if was_owner then
    update public.household_members set role = 'member'
    where household_id = hid and user_id = uid;
    update public.household_members set role = 'owner'
    where household_id = hid and user_id = next_id;
    update public.households set owner_id = next_id where id = hid;
  end if;

  delete from public.household_members
  where household_id = hid and user_id = uid;
end;
$$;

create or replace function public.remove_household_member(member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  if member_id is null or member_id = uid then
    raise exception 'Choose another member to remove';
  end if;

  select m.household_id into hid
  from public.household_members m
  join public.households h on h.id = m.household_id
  where m.user_id = uid and m.role = 'owner'
  for update of h;

  if hid is null then
    raise exception 'Only the household owner can remove members';
  end if;
  if not exists (
    select 1 from public.household_members
    where household_id = hid and user_id = member_id
  ) then
    raise exception 'That person is not in your household';
  end if;

  perform private.copy_shared_plan(member_id, hid);
  delete from public.household_members
  where household_id = hid and user_id = member_id;
end;
$$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_state enable row level security;
alter table public.household_invites enable row level security;

create policy "Members read their household"
  on public.households
  for select
  to authenticated
  using (id in (select private.member_household_ids()));

create policy "Members read who is in the household"
  on public.household_members
  for select
  to authenticated
  using (household_id in (select private.member_household_ids()));

create policy "Members read the shared plan"
  on public.household_state
  for select
  to authenticated
  using (household_id in (select private.member_household_ids()));

create policy "Members update the shared plan"
  on public.household_state
  for update
  to authenticated
  using (household_id in (select private.member_household_ids()))
  with check (household_id in (select private.member_household_ids()));

create policy "Owners read invite links"
  on public.household_invites
  for select
  to authenticated
  using (household_id in (select private.owned_household_ids()));

revoke all on table public.households from public, anon, authenticated;
revoke all on table public.household_members from public, anon, authenticated;
revoke all on table public.household_state from public, anon, authenticated;
revoke all on table public.household_invites from public, anon, authenticated;

grant select on table public.households to authenticated;
grant select on table public.household_members to authenticated;
grant select, update on table public.household_state to authenticated;
grant select on table public.household_invites to authenticated;

grant select, insert, update, delete on table public.households to service_role;
grant select, insert, update, delete on table public.household_members to service_role;
grant select, insert, update, delete on table public.household_state to service_role;
grant select, insert, update, delete on table public.household_invites to service_role;

revoke all on function private.shared_slice(jsonb) from public;
revoke all on function private.jwt_email() from public;
revoke all on function private.member_household_ids() from public;
revoke all on function private.owned_household_ids() from public;
revoke all on function private.touch_household_state() from public;
revoke all on function private.copy_shared_plan(uuid, uuid) from public;

grant execute on function private.shared_slice(jsonb) to postgres;
grant execute on function private.jwt_email() to postgres;
grant execute on function private.copy_shared_plan(uuid, uuid) to postgres;
grant execute on function private.touch_household_state() to postgres, authenticated;
grant execute on function private.member_household_ids() to postgres, authenticated;
grant execute on function private.owned_household_ids() to postgres, authenticated;

revoke all on function public.create_household(text, jsonb) from public;
revoke all on function public.create_household_invite() from public;
revoke all on function public.revoke_household_invites() from public;
revoke all on function public.join_household(text) from public;
revoke all on function public.leave_household() from public;
revoke all on function public.remove_household_member(uuid) from public;

grant execute on function public.create_household(text, jsonb) to authenticated;
grant execute on function public.create_household_invite() to authenticated;
grant execute on function public.revoke_household_invites() to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.leave_household() to authenticated;
grant execute on function public.remove_household_member(uuid) to authenticated;

-- Realtime sends the whole new row, and the old primary key on delete.
alter table public.household_state replica identity full;
alter table public.household_members replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'household_state'
    ) then
      alter publication supabase_realtime add table public.household_state;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'household_members'
    ) then
      alter publication supabase_realtime add table public.household_members;
    end if;
  end if;
end $$;

-- Backfill: read every existing plan and change nothing. Solo accounts are not
-- placed in a household, because that would change how the app behaves today.
do $$
declare
  solo_plans bigint;
begin
  select count(*) into solo_plans from public.user_state;
  raise notice 'Household migration left % user_state plan(s) unchanged', solo_plans;
end $$;
