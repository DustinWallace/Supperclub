-- Each signed-in person gets one row holding their meal plan, grocery list,
-- favorites, logs, templates, and imported recipes.
-- Row level security keeps that row private to them.

create table public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.user_state enable row level security;

create policy "Users read their own meal data"
  on public.user_state
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users add their own meal data"
  on public.user_state
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users update their own meal data"
  on public.user_state
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete their own meal data"
  on public.user_state
  for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on table public.user_state to authenticated;
