-- Journey activity_hours: the hourly activity the iPhone shortcut sends (steps, walking+running distance, active energy,
-- and Nike Run Club distance), one row per calendar date and hour (Israel time). The server (ingest v13) assigns every
-- hour to its logical day: a day runs from 05:00 to 04:59 of the next calendar day, so the hours 00:00-04:59 of date D+1
-- belong to day D. daily_logs is then computed from this table. Raw hours stay here; nothing is estimated.
-- Server only: RLS is on and no policy exists, so the app (anon / authenticated) can neither read nor write it.
create table if not exists public.activity_hours (
  user_id uuid not null references auth.users(id) on delete cascade,
  cal_day date not null,
  hour smallint not null check (hour between 0 and 23),
  steps integer check (steps is null or steps between 0 and 100000),
  distance_km double precision check (distance_km is null or distance_km between 0 and 100),
  active_kcal double precision check (active_kcal is null or active_kcal between 0 and 6000),
  nike_km double precision check (nike_km is null or nike_km between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, cal_day, hour)
);
alter table public.activity_hours enable row level security;
revoke all on public.activity_hours from anon, authenticated;
-- v14 (06.12): Nike minutes and energy per hour, spread by the share of Nike sample start times in that hour,
-- so a session that crosses midnight becomes one workout on its 05:00 day.
alter table public.activity_hours add column if not exists nike_min double precision check (nike_min is null or nike_min between 0 and 600);
alter table public.activity_hours add column if not exists nike_kcal double precision check (nike_kcal is null or nike_kcal between 0 and 3000);
