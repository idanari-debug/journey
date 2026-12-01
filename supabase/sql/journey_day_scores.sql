-- Journey day scores: the same habit score as dayScore()/weekReport() in engine.js, in the database,
-- so the coach reads it instead of computing. Habits only, never the body, never moves the position.
-- Weights: protein 25, kcal 20, sleep 15, train 15, steps 15, water 10. Credit ramps from a floor to the goal.
-- A day not closed as complete (or without meals) is "partial": no score. Missing components are left out
-- and the weights re-normalize. Rest days earn the training credit only up to 2 per Sunday-Saturday week (in date order);
-- a rest day on which he trained counts as training.
-- Missing water counts as 0 from 2026-12-01 (for days that are over).
-- Default range: the 7 days that ended yesterday (today is still in progress).
create or replace function public.journey_day_scores(
  p_user uuid default auth.uid(),
  p_to date default (now() at time zone 'Asia/Jerusalem')::date - 1,
  p_from date default null)
returns jsonb language sql stable set search_path = public as $$
with t as (
  select coalesce((s.targets->>'kcal_lo')::numeric, 2200) kcal_lo, coalesce((s.targets->>'kcal_hi')::numeric, 2400) kcal_hi,
         coalesce((s.targets->>'protein_lo')::numeric, 140) protein_lo, coalesce((s.targets->>'steps')::numeric, 9000) steps,
         coalesce((s.targets->>'sleep_h')::numeric, 7.5) sleep_h, coalesce((s.targets->>'water_l')::numeric, 3) water_l
  from (select 1) one left join settings s on s.user_id = p_user
), days as (
  select g::date d from generate_series(coalesce(p_from, p_to - 6), p_to, interval '1 day') g
), m as (
  select (eaten_at at time zone 'Asia/Jerusalem')::date d, count(*) n, sum(coalesce(kcal, 0)) kcal, sum(coalesce(protein, 0)) protein
  from meals where user_id = p_user group by 1
), base as (
  select days.d, l.day_complete, coalesce(m.n, 0) n, m.kcal, m.protein, l.steps, l.rest_day, l.trained,
    exists (select 1 from workouts w where w.user_id = p_user and w.day = days.d) has_w,
    case when l.sleep_start is not null and l.sleep_end is not null then
      (select round(((case when x <= 0 then x + 1440 else x end) / 6.0)) / 10 from (
        select (split_part(substr(l.sleep_end::text, 1, 5), ':', 1)::int * 60 + split_part(substr(l.sleep_end::text, 1, 5), ':', 2)::int)
             - (split_part(substr(l.sleep_start::text, 1, 5), ':', 1)::int * 60 + split_part(substr(l.sleep_start::text, 1, 5), ':', 2)::int) x) q)
      else l.sleep_h end sleep,
    case when l.water_ml is not null then l.water_ml::numeric
         when days.d >= date '2026-12-01' and days.d < (now() at time zone 'Asia/Jerusalem')::date then 0 end water
  from days left join daily_logs l on l.user_id = p_user and l.day = days.d left join m on m.d = days.d
), c as (
  select b.*, (b.day_complete is not false and ((b.day_complete is true and b.n > 0) or (b.day_complete is null and b.n >= 3))) complete,
    -- credits 0..1 (greatest/least skip NULLs in Postgres, so every ramp is guarded)
    case when b.protein is not null then least(1, greatest(0, (b.protein - t.protein_lo * 0.5) / (t.protein_lo * 0.5))) end c_protein,
    case when b.kcal is not null then least(1, greatest(0, 1 - (case when b.kcal < t.kcal_lo then t.kcal_lo - b.kcal when b.kcal > t.kcal_hi then b.kcal - t.kcal_hi else 0 end) / 400.0)) end c_kcal,
    case when b.sleep is not null then least(1, greatest(0, (b.sleep - 5) / (t.sleep_h - 5))) end c_sleep,
    -- rest days earn the credit only up to 2 per Sunday-Saturday week, in date order; a rest day with training counts as training
    case when b.trained is true or b.has_w then 1
         when b.rest_day is true then case when (
           select count(*) from daily_logs r where r.user_id = p_user and r.rest_day is true and r.trained is not true
             and r.day between b.d - extract(dow from b.d)::int and b.d
             and not exists (select 1 from workouts w2 where w2.user_id = p_user and w2.day = r.day)) <= 2 then 1 else 0 end
         when b.trained is false then 0 end c_train,
    case when b.steps is not null then least(1, greatest(0, (b.steps - 3000) / (t.steps - 3000))) end c_steps,
    case when b.water is not null then least(1, greatest(0, (b.water - 1000) / (t.water_l * 1000 - 1000))) end c_water
  from base b, t
), s as (
  select c.*,
    case when complete and n > 0 then c_protein end p_, case when complete and n > 0 then c_kcal end k_
  from c
), scored as (
  select s.*, (not complete or p_ is null or k_ is null) partial,
    (25 * coalesce(p_, 0) + 20 * coalesce(k_, 0) + 15 * coalesce(c_sleep, 0) + 15 * coalesce(c_train, 0) + 15 * coalesce(c_steps, 0) + 10 * coalesce(c_water, 0))
    / nullif(25 * (p_ is not null)::int + 20 * (k_ is not null)::int + 15 * (c_sleep is not null)::int + 15 * (c_train is not null)::int + 15 * (c_steps is not null)::int + 10 * (c_water is not null)::int, 0) frac
  from s
), out_days as (
  select d, partial, case when partial then null else round(100 * frac)::int end score,
    jsonb_strip_nulls(jsonb_build_object(
      'protein', case when p_ is not null then jsonb_build_object('v', round(protein), 'credit', round(p_, 2)) end,
      'kcal', case when k_ is not null then jsonb_build_object('v', round(kcal), 'credit', round(k_, 2)) end,
      'sleep', case when c_sleep is not null then jsonb_build_object('v', sleep, 'credit', round(c_sleep, 2)) end,
      'train', case when c_train is not null then jsonb_build_object('v', case when trained is true or has_w then 'yes' when rest_day and c_train = 1 then 'rest' when rest_day then 'rest_over' when c_train = 1 then 'yes' else 'no' end, 'credit', c_train) end,
      'steps', case when c_steps is not null then jsonb_build_object('v', steps, 'credit', round(c_steps, 2)) end,
      'water', case when c_water is not null then jsonb_build_object('v', water, 'credit', round(c_water, 2)) end)) comps
  from scored
)
select jsonb_build_object(
  'from', min(d), 'to', max(d),
  'avg_score', round(avg(score))::int,
  'scored_days', count(score), 'partial_days', count(*) filter (where partial),
  'days', jsonb_agg(jsonb_build_object('day', d, 'partial', partial, 'score', score, 'comps', comps) order by d),
  -- a day "on target" in a domain = credit >= 0.9, same as the app's weekly sheet
  'domains', (select jsonb_object_agg(k, jsonb_build_object('hit', hit, 'of', n_))
     from (select k, count(*) filter (where (comps->k->>'credit')::numeric >= 0.9) hit, count(comps->k) n_
           from out_days, unnest(array['protein','kcal','sleep','train','steps','water']) k group by k) z),
  'weights', '{"protein":25,"kcal":20,"sleep":15,"train":15,"steps":15,"water":10}'::jsonb)
from out_days;
$$;
revoke execute on function public.journey_day_scores(uuid, date, date) from public, anon;
grant execute on function public.journey_day_scores(uuid, date, date) to authenticated, service_role;
