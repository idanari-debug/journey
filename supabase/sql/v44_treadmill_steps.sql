-- Journey v44: treadmill steps. The phone often lies on the machine, so its step count misses a treadmill workout.
-- daily_logs.steps / distance_km stay exactly what the iPhone sent (ingest is unchanged).
-- daily_logs.tread_steps / tread_km hold ONLY what the phone did not count. Day total = steps + tread_steps.
--
-- Rule, per clock hour: credit = max(0, treadmill steps that fell in the hour - phone steps in that hour).
-- So nothing is counted twice, with the phone on him or off him; when in doubt it counts a little less.
-- Steps of a session = minutes x cadence. Cadence comes from his own outdoor Nike walks in activity_hours
-- (5.4 km/h = 114 a minute, about 6.2 km/h = 115-123, 7.7 km/h = 144): 114 + 12 x (km/h - 5.4), kept within 70-175.

alter table public.workouts add column if not exists ended_at timestamptz;
alter table public.daily_logs
  add column if not exists tread_steps integer check (tread_steps is null or tread_steps between 0 and 100000),
  add column if not exists tread_km numeric check (tread_km is null or tread_km between 0 and 100);

-- security definer: activity_hours is closed to the app. Not callable by any client role (revoked below).
create or replace function public.treadmill_credit(p_user uuid, p_day date, out o_steps integer, out o_km numeric)
language sql stable security definer set search_path = '' as $$
  with w as (
    select ended_at at time zone 'Asia/Jerusalem' as e,
           (ended_at at time zone 'Asia/Jerusalem') - make_interval(mins => duration_min::int) as s,
           duration_min::numeric as mn, distance_km as km,
           case when distance_km > 0 then least(175, greatest(70, 114 + 12 * (distance_km / (duration_min / 60.0) - 5.4))) else 114 end as spm
    from public.workouts
    where user_id = p_user and day = p_day and kind = 'treadmill' and source = 'manual' and ended_at is not null and duration_min > 0
  ), parts as (
    select h.h, extract(epoch from least(w.e, h.h + interval '1 hour') - greatest(w.s, h.h)) / 60.0 as m, w.spm, w.km / w.mn as kpm
    from w cross join lateral generate_series(date_trunc('hour', w.s), w.e, interval '1 hour') as h(h)
  ), hrs as (
    select h, sum(m * spm) as est, sum(m * coalesce(kpm, 0)) as km from parts where m > 0 group by h
  ), cr as (
    select hrs.est, hrs.km, greatest(0, hrs.est - coalesce(a.steps, 0)) as c
    from hrs left join public.activity_hours a
      on a.user_id = p_user and a.cal_day = hrs.h::date and a.hour = extract(hour from hrs.h)::int
  )
  select nullif(round(sum(c)), 0)::int, nullif(round(sum(km * c / est)::numeric, 2), 0) from cr
$$;

-- Every write of a day's row (the iPhone sync or the app) recomputes the addition, so a sync can never erase it
-- and a client can never send its own number.
create or replace function public.daily_logs_treadmill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select o_steps, o_km into new.tread_steps, new.tread_km from public.treadmill_credit(new.user_id, new.day);
  return new;
end $$;
drop trigger if exists t_daily_tread on public.daily_logs;
create trigger t_daily_tread before insert or update on public.daily_logs
  for each row execute function public.daily_logs_treadmill();

-- A treadmill workout added, edited, moved or deleted refreshes the days it touches. Runs as the caller (RLS applies).
create or replace function public.workouts_treadmill() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.kind = 'treadmill' then
    update public.daily_logs set tread_steps = null where user_id = old.user_id and day = old.day;
  end if;
  if tg_op <> 'DELETE' and new.kind = 'treadmill' then
    insert into public.daily_logs (user_id, day) values (new.user_id, new.day)
      on conflict (user_id, day) do update set tread_steps = null;
  end if;
  return null;
end $$;
drop trigger if exists t_workouts_tread on public.workouts;
create trigger t_workouts_tread after insert or update or delete on public.workouts
  for each row execute function public.workouts_treadmill();

revoke all on function public.treadmill_credit(uuid, date) from public, anon, authenticated;
revoke all on function public.daily_logs_treadmill() from public, anon, authenticated;
revoke all on function public.workouts_treadmill() from public, anon, authenticated;

-- The day score and the coach use the total. The live function is patched in place, and the migration stops if it differs.
do $do$
declare d text := pg_get_functiondef('public.journey_day_scores(uuid,date,date)'::regprocedure); n text;
begin
  if position('tread_steps' in d) > 0 then return; end if;
  n := replace(d, 'm.protein, l.steps, l.rest_day,', 'm.protein, case when l.steps is null and l.tread_steps is null then null else coalesce(l.steps, 0) + coalesce(l.tread_steps, 0) end steps, l.rest_day,');
  if n = d then raise exception 'journey_day_scores: steps source not found'; end if;
  d := n;
  n := replace(d, '''structure_note'', ', '''steps_note'', ''steps.v כאן הוא סך הצעדים ביום: daily_logs.steps (מה שהאייפון ספר) ועוד daily_logs.tread_steps (צעדי הליכון שהאייפון לא ספר). לממוצע צעדים להשתמש בסך הזה. כך גם המרחק: distance_km ועוד tread_km.'', ''structure_note'', ');
  if n = d then raise exception 'journey_day_scores: note place not found'; end if;
  execute n;
end $do$;
