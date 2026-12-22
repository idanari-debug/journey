-- Journey day scores: the same habit score as dayScore()/weekReport() in engine.js, in the database,
-- so the coach reads it instead of computing. Habits only, never the body, never moves the position.
-- Weights: protein 25, kcal 20, sleep 15, train 15, steps 15, water 10 until 2026-12-01; from 2026-12-02 protein 22, kcal 18,
-- sleep 14, train 14, steps 14, water 8 and "structure" (meal structure) 10. Credit ramps from a floor to the goal.
-- Structure (= mealStructure() in engine.js): protein spread (slots with 30 g+, 3 = full, weight 4), vegetables (100 -> 400 g, weight 4),
-- fat share (full up to 35% of kcal, zero at 45%, weight 2). A part counts only when meals carrying it cover 60% of the day's kcal.
-- A day not closed as complete (or without meals) is "partial": no score. Missing components are left out
-- and the weights re-normalize. Rest days earn the training credit only up to 2 per Sunday-Saturday week (in date order);
-- a rest day on which he trained counts as training.
-- Missing water counts as 0 from 2026-12-01 (for days that are over).
-- Default range: the 7 days that ended yesterday (today is still in progress).
create or replace function public.journey_day_scores(
  p_user uuid default auth.uid(),
  p_to date default (now() at time zone 'Asia/Jerusalem')::date - 1,
  p_from date default null)
returns jsonb language sql stable set search_path = public set jit = off as $$
with days as (
  select g::date d from generate_series(coalesce(p_from, p_to - 6), p_to, interval '1 day') g
), t as materialized (
  -- v45: every day is scored against the targets that were in force that day (target_history), not today's targets
  select d, coalesce((g->>'kcal_lo')::numeric, 2200) kcal_lo, coalesce((g->>'kcal_hi')::numeric, 2400) kcal_hi,
         coalesce((g->>'protein_lo')::numeric, 140) protein_lo, coalesce((g->>'steps')::numeric, 9000) steps,
         coalesce((g->>'sleep_h')::numeric, 7.5) sleep_h, coalesce((g->>'water_l')::numeric, 3) water_l
  from (select days.d, coalesce(
      (select h.targets from target_history h where h.user_id = p_user and h.from_day <= days.d order by h.from_day desc limit 1),
      (select h.targets from target_history h where h.user_id = p_user order by h.from_day limit 1),
      (select s.targets from settings s where s.user_id = p_user)) g from days) x
), m as (
  select (eaten_at at time zone 'Asia/Jerusalem')::date d, count(*) n, sum(coalesce(kcal, 0)) kcal, sum(coalesce(protein, 0)) protein,
    sum(kcal) filter (where fat is not null) fat_kcal, sum(fat * 9) filter (where fat is not null) fat9,
    sum(kcal) filter (where veg_g is not null) veg_kcal, sum(veg_g) veg
  from meals where user_id = p_user group by 1
), ps as (
  select d, count(*) filter (where p >= 30) hits from (
    select (eaten_at at time zone 'Asia/Jerusalem')::date d,
      coalesce(slot, case when extract(hour from eaten_at at time zone 'Asia/Jerusalem') < 11 then 'breakfast'
                          when extract(hour from eaten_at at time zone 'Asia/Jerusalem') < 16 then 'lunch' else 'dinner' end) sl,
      sum(coalesce(protein, 0)) p
    from meals where user_id = p_user group by 1, 2) q group by d
), base as materialized (
  select days.d, l.day_complete, coalesce(m.n, 0) n, m.kcal, m.protein, case when l.steps is null and l.tread_steps is null then null else coalesce(l.steps, 0) + coalesce(l.tread_steps, 0) end steps, l.rest_day, l.trained,
    m.fat_kcal, m.fat9, m.veg_kcal, m.veg, coalesce(ps.hits, 0) hits,
    exists (select 1 from workouts w where w.user_id = p_user and w.day = days.d) has_w,
    case when l.sleep_start is not null and l.sleep_end is not null then
      (select round(((case when x <= 0 then x + 1440 else x end) / 6.0)) / 10 from (
        select (split_part(substr(l.sleep_end::text, 1, 5), ':', 1)::int * 60 + split_part(substr(l.sleep_end::text, 1, 5), ':', 2)::int)
             - (split_part(substr(l.sleep_start::text, 1, 5), ':', 1)::int * 60 + split_part(substr(l.sleep_start::text, 1, 5), ':', 2)::int) x) q)
      else l.sleep_h end sleep,
    case when l.water_ml is not null then l.water_ml::numeric
         when days.d >= date '2026-12-01' and days.d < (now() at time zone 'Asia/Jerusalem')::date then 0 end water
  from days left join daily_logs l on l.user_id = p_user and l.day = days.d left join m on m.d = days.d left join ps on ps.d = days.d
), c as materialized (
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
    case when b.water is not null then least(1, greatest(0, (b.water - 1000) / (t.water_l * 1000 - 1000))) end c_water,
    least(1, b.hits / 3.0) st_pd,
    case when b.kcal > 0 and b.fat_kcal > 0 and b.fat_kcal / b.kcal >= 0.6 then
      case when b.fat9 / b.fat_kcal <= 0.35 then 1 else greatest(0, 1 - (b.fat9 / b.fat_kcal - 0.35) / 0.10) end end st_fat,
    case when b.kcal > 0 and b.veg_kcal / b.kcal >= 0.6 then least(1, greatest(0, (b.veg - 100) / 300.0)) end st_veg,
    round(100 * b.fat9 / nullif(b.fat_kcal, 0)) fat_pct
  from base b join t on t.d = b.d
), s as materialized (
  select c.*,
    case when complete and n > 0 then c_protein end p_, case when complete and n > 0 then c_kcal end k_,
    case when complete and n > 0 and d >= date '2026-12-02' then
      (4 * st_pd + 4 * coalesce(st_veg, 0) + 2 * coalesce(st_fat, 0)) / (4 + 4 * (st_veg is not null)::int + 2 * (st_fat is not null)::int) end c_struct,
    (d >= date '2026-12-02') neww
  from c
), scored as (
  select s.*, (not complete or p_ is null or k_ is null) partial,
    case when neww then
      (22 * coalesce(p_, 0) + 18 * coalesce(k_, 0) + 14 * coalesce(c_sleep, 0) + 14 * coalesce(c_train, 0) + 14 * coalesce(c_steps, 0) + 8 * coalesce(c_water, 0) + 10 * coalesce(c_struct, 0))
      / nullif(22 * (p_ is not null)::int + 18 * (k_ is not null)::int + 14 * (c_sleep is not null)::int + 14 * (c_train is not null)::int + 14 * (c_steps is not null)::int + 8 * (c_water is not null)::int + 10 * (c_struct is not null)::int, 0)
    else
      (25 * coalesce(p_, 0) + 20 * coalesce(k_, 0) + 15 * coalesce(c_sleep, 0) + 15 * coalesce(c_train, 0) + 15 * coalesce(c_steps, 0) + 10 * coalesce(c_water, 0))
      / nullif(25 * (p_ is not null)::int + 20 * (k_ is not null)::int + 15 * (c_sleep is not null)::int + 15 * (c_train is not null)::int + 15 * (c_steps is not null)::int + 10 * (c_water is not null)::int, 0)
    end frac
  from s
), out_days as (
  select d, partial, case when partial then null else round(100 * frac)::int end score,
    jsonb_strip_nulls(jsonb_build_object(
      'protein', case when p_ is not null then jsonb_build_object('v', round(protein), 'credit', round(p_, 2)) end,
      'kcal', case when k_ is not null then jsonb_build_object('v', round(kcal), 'credit', round(k_, 2)) end,
      'sleep', case when c_sleep is not null then jsonb_build_object('v', sleep, 'credit', round(c_sleep, 2)) end,
      'train', case when c_train is not null then jsonb_build_object('v', case when trained is true or has_w then 'yes' when rest_day and c_train = 1 then 'rest' when rest_day then 'rest_over' when c_train = 1 then 'yes' else 'no' end, 'credit', c_train) end,
      'steps', case when c_steps is not null then jsonb_build_object('v', steps, 'credit', round(c_steps, 2)) end,
      'water', case when c_water is not null then jsonb_build_object('v', water, 'credit', round(c_water, 2)) end,
      'structure', case when c_struct is not null then jsonb_build_object('credit', round(c_struct, 2),
        'protein_meals_30g', hits, 'veg_g', case when st_veg is not null then round(veg) end,
        'fat_pct', case when st_fat is not null then fat_pct end) end)) comps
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
           from out_days, unnest(array['protein','kcal','sleep','train','steps','water','structure']) k group by k) z),
  'weights', case when max(d) >= date '2026-12-02' then '{"protein":22,"kcal":18,"sleep":14,"train":14,"steps":14,"water":8,"structure":10}'::jsonb
                  else '{"protein":25,"kcal":20,"sleep":15,"train":15,"steps":15,"water":10}'::jsonb end,
  'steps_note', 'steps.v כאן הוא סך הצעדים ביום: daily_logs.steps (מה שהאייפון ספר) ועוד daily_logs.tread_steps (צעדי הליכון שהאייפון לא ספר). לממוצע צעדים להשתמש בסך הזה. כך גם המרחק: distance_km ועוד tread_km.', 'structure_note', 'מבנה האכילה: פיזור חלבון (ארוחות עם 30 ג׳ ומעלה, 3 = מלא), ירקות (400 ג׳ = מלא), שומן (עד 35% מהקלוריות מלא, אין רצפה). משוב על מבנה רק כשחלבון וקלוריות ביעד, ולכל היותר נקודת מבנה אחת לשבוע.')
from out_days;
$$;
revoke execute on function public.journey_day_scores(uuid, date, date) from public, anon;
grant execute on function public.journey_day_scores(uuid, date, date) to authenticated, service_role;
