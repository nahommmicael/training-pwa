-- Etappe B2: Offline-First Cloud-Sync Schema for Training App (Supabase Postgres)
-- Safe to run once in Supabase SQL Editor. Re-running is idempotent.

-- 1. user_state: 1 row per authenticated user (settings, profiles, plans, templates, custom exercises, prefs)
create table if not exists public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. workout_logs: 1 row per completed workout session for lossless multi-device merges
create table if not exists public.workout_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  finished_at bigint not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_workout_logs_user_finished
  on public.workout_logs (user_id, finished_at desc);

-- 3. body_metrics: 1 row per measurement entry for lossless multi-device merges
create table if not exists public.body_metrics (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  date text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_body_metrics_user_date
  on public.body_metrics (user_id, date desc);

-- ── Row Level Security & Least-Privilege Grants ──

-- user_state
alter table public.user_state enable row level security;
revoke all on public.user_state from anon;
grant select, insert, update, delete on public.user_state to authenticated;

drop policy if exists "user_state_select_own" on public.user_state;
create policy "user_state_select_own" on public.user_state
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_state_insert_own" on public.user_state;
create policy "user_state_insert_own" on public.user_state
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_state_update_own" on public.user_state;
create policy "user_state_update_own" on public.user_state
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_state_delete_own" on public.user_state;
create policy "user_state_delete_own" on public.user_state
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- workout_logs
alter table public.workout_logs enable row level security;
revoke all on public.workout_logs from anon;
grant select, insert, update, delete on public.workout_logs to authenticated;

drop policy if exists "workout_logs_select_own" on public.workout_logs;
create policy "workout_logs_select_own" on public.workout_logs
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "workout_logs_insert_own" on public.workout_logs;
create policy "workout_logs_insert_own" on public.workout_logs
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "workout_logs_update_own" on public.workout_logs;
create policy "workout_logs_update_own" on public.workout_logs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "workout_logs_delete_own" on public.workout_logs;
create policy "workout_logs_delete_own" on public.workout_logs
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- body_metrics
alter table public.body_metrics enable row level security;
revoke all on public.body_metrics from anon;
grant select, insert, update, delete on public.body_metrics to authenticated;

drop policy if exists "body_metrics_select_own" on public.body_metrics;
create policy "body_metrics_select_own" on public.body_metrics
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "body_metrics_insert_own" on public.body_metrics;
create policy "body_metrics_insert_own" on public.body_metrics
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "body_metrics_update_own" on public.body_metrics;
create policy "body_metrics_update_own" on public.body_metrics
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "body_metrics_delete_own" on public.body_metrics;
create policy "body_metrics_delete_own" on public.body_metrics
  for delete to authenticated
  using ((select auth.uid()) = user_id);
