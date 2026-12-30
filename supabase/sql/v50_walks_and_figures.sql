-- Journey v50: a treadmill walk inside a strength workout counts for the day's steps, and an exercise can carry a chosen figure.
-- Only adds: treadmill workouts are counted exactly as before (v44). A walk item in workouts.sets_log looks like
-- {"c":1,"tm":true,"min":10,"km":1,"at":"2026-01-01T18:20:00.000Z"}; `at` is when it ended.
alter table public.exercises add column if not exists art text check (art is null or char_length(art) <= 40);

create or replace function public.treadmill_credit(p_user uuid, p_day date, out o_steps integer, out o_km numeric)
language sql stable security definer set search_path = '' as $$
  with src as (
    select ended_at as e, duration_min::numeric as mn, distance_km as km
    from public.workouts
    where user_id = p_user and day = p_day and kind = 'treadmill' and source = 'manual' and ended_at is not null and duration_min > 0
    union all
    select (i->>'at')::timestamptz, (i->>'min')::numeric, (i->>'km')::numeric
    from public.workouts wo cross join lateral jsonb_array_elements(case when jsonb_typeof(wo.sets_log) = 'array' then wo.sets_log else '[]'::jsonb end) as i
    where wo.user_id = p_user and wo.day = p_day and wo.kind <> 'treadmill' and wo.source = 'manual' and i->'tm' = 'true'::jsonb
      and case when jsonb_typeof(i->'min') = 'number' and jsonb_typeof(coalesce(i->'km', '0'::jsonb)) = 'number'
        and i->>'at' ~ '^20\d\d-(0[1-9]|1[0-2])-([01]\d|2[0-8])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$|^20\d\d-(0[1-9]|1[0-2])-(29|30)T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$|^20\d\d-(0[13578]|1[02])-31T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$'
        and i->>'at' !~ '-02-(29|30)T'
        then (i->>'min')::numeric between 1 and 300 else false end
  ), w as (
    select e at time zone 'Asia/Jerusalem' as e, (e at time zone 'Asia/Jerusalem') - make_interval(mins => mn::int) as s, mn, km,
           case when km > 0 then least(175, greatest(70, 114 + 12 * (km / (mn / 60.0) - 5.4))) else 114 end as spm
    from src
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

create or replace function public.workouts_treadmill() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and (old.kind = 'treadmill' or old.sets_log @> '[{"tm":true}]'::jsonb) then
    update public.daily_logs set tread_steps = null where user_id = old.user_id and day = old.day;
  end if;
  if tg_op <> 'DELETE' and (new.kind = 'treadmill' or new.sets_log @> '[{"tm":true}]'::jsonb) then
    insert into public.daily_logs (user_id, day) values (new.user_id, new.day)
      on conflict (user_id, day) do update set tread_steps = null;
  end if;
  return null;
end $$;
revoke all on function public.treadmill_credit(uuid, date) from public, anon, authenticated;
revoke all on function public.workouts_treadmill() from public, anon, authenticated;
