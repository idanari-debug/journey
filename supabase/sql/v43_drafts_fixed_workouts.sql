-- v43 (15.12.2026): meals waiting for analysis + fixed workouts. Applied as migration v43_meal_drafts_fixed_workouts.
-- meal_drafts: a short description kept on its real day and meal when the meal station cannot run (Claude quota out).
-- fixed_workouts: a saved routine (exercises as free text, no targets, no rep counting) logged in one tap.
-- Both: RLS, own rows only, restrictive aal2 policy, no grants to anon.
create table public.meal_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('breakfast','lunch','dinner','snack')),
  note text not null check (char_length(note) between 1 and 400),
  created_at timestamptz not null default now()
);
create table public.fixed_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null default 'strength' check (kind in ('strength','walk','run','treadmill','other')),
  parts jsonb not null default '[]'::jsonb check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) <= 30),
  duration_min integer check (duration_min between 0 and 600),
  intensity integer check (intensity between 1 and 5),
  note text check (char_length(note) <= 300),
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.workouts add column fixed_workout_id uuid references public.fixed_workouts(id) on delete set null;
-- + indexes, set_updated_at trigger, RLS, grants (select/insert/update/delete to authenticated only),
--   own_select/own_insert/own_update/own_delete and restrictive require_two_step (aal2) on both tables.
