-- Journey — calculation core (called by public.journey_calc, which adds phases, lean mass and strength).
-- v45 (22.12): (1) maintenance = mean of two windows (21 and 14 days); the gap between them lowers the confidence, and the
--        confidence never reaches 1, so one noisy window can no longer move the target alone (maintenance_range shows both);
--        (2) targets.hold_until: the calorie target stays as it is until that date, unless a safety guard fires;
--        (3) neck for body fat = median of the last 3 measured dates (1 cm of neck noise moved lean mass by half a kilo).
-- 11.12: (1) an odd weigh-in is left out only with 6+ weigh-ins over 14+ days (was 4 at any span: with few points,
--        the reading that showed the new level was thrown out); (2) the fast-loss guard needs 14+ days of
--        weigh-ins and 6+ kept weigh-ins (the first weeks of a cut drop water and glycogen, not muscle);
--        (3) trend.now_est = today's level from the 14-day Theil-Sen line (no smoothing lag), for display.
create or replace function public.journey_calc_core(p_user uuid default auth.uid(), p_day date default ((now() at time zone 'Asia/Jerusalem'))::date)
returns jsonb language plpgsql stable set search_path to 'public' set jit to off as $function$
declare
  v_end date := p_day - 1;
  v_start date := p_day - 21;
  r record;
  v_trend numeric; v_prev date;
  v_series jsonb := '[]'::jsonb;
  t_now numeric; t_week numeric; t_start numeric; t_start_d date; t_end_d date;
  n_w int; n_c int; n_out int := 0; v_out_days text; v_out date[]; v_slope numeric; v_slope14 numeric; n_14 int; v_intake numeric; v_span int;
  v_ic14 numeric; v_span14 int; v_now_est numeric;
  m_raw numeric; w numeric; m_prior numeric; m numeric;
  v_waist numeric; v_rate numeric; v_deficit numeric;
  v_targets jsonb; cur_mid numeric; raw_mid numeric; mid numeric; step numeric;
  v_guards jsonb := '[]'::jsonb; v_override boolean := false;
  v_weekly_kg numeric; v_weekly_pct numeric;
  v_low_p int; v_cd7 int; v_tr7 int; v_energy int[]; v_waists numeric[];
  height numeric; p_lo int; p_hi int; k_lo int; k_hi int; label text;
  m21 numeric; m14 numeric; v_intake14 numeric; n_c14 int; v_spread numeric; v_agree numeric; v_hold date; v_held boolean := false;
  v_wt numeric; v_nw numeric; v_nn numeric; v_bf numeric; v_ffm numeric; v_pmin numeric;
begin
  if p_user is null then return jsonb_build_object('error', 'no user'); end if;
  select coalesce(height_cm, 175), targets into height, v_targets from settings where user_id = p_user;
  height := coalesce(height, 175);

  for r in
    select x.dd as d, avg(x.kg)::numeric as w from (
      select day as dd, weight_kg as kg from daily_logs where user_id = p_user and weight_kg is not null and day <= v_end
      union all
      select measured_on, weight_kg from measurements where user_id = p_user and weight_kg is not null and measured_on <= v_end
    ) x group by x.dd order by x.dd
  loop
    if v_trend is null then v_trend := r.w;
    else v_trend := v_trend + (1 - power(0.9, (r.d - v_prev))) * (r.w - v_trend); end if;
    v_prev := r.d;
    v_series := v_series || jsonb_build_object('d', r.d, 'w', round(r.w, 2), 't', round(v_trend, 2));
  end loop;

  select (e->>'t')::numeric into t_now from jsonb_array_elements(v_series) e order by (e->>'d')::date desc limit 1;
  select (e->>'t')::numeric into t_week from jsonb_array_elements(v_series) e where (e->>'d')::date <= v_end - 7 order by (e->>'d')::date desc limit 1;
  select (e->>'t')::numeric, (e->>'d')::date into t_start, t_start_d from jsonb_array_elements(v_series) e where (e->>'d')::date <= v_start order by (e->>'d')::date desc limit 1;
  if t_start is null then
    select (e->>'t')::numeric, (e->>'d')::date into t_start, t_start_d from jsonb_array_elements(v_series) e where (e->>'d')::date between v_start and v_end order by (e->>'d')::date limit 1;
  end if;
  select (e->>'d')::date into t_end_d from jsonb_array_elements(v_series) e order by (e->>'d')::date desc limit 1;
  select count(*) into n_w from jsonb_array_elements(v_series) e where (e->>'d')::date between v_start and v_end;

  with days as (
    select g::date d from generate_series(v_start, v_end, interval '1 day') g
  ), m as (
    select (eaten_at at time zone 'Asia/Jerusalem')::date d, count(*) n, sum(kcal) kcal, sum(protein) prot
    from meals where user_id = p_user and (eaten_at at time zone 'Asia/Jerusalem')::date between v_start and v_end group by 1
  ), c as (
    select days.d, m.kcal, m.prot from days join m on m.d = days.d
    left join daily_logs l on l.user_id = p_user and l.day = days.d
    where (l.day_complete is true and m.n > 0) or (l.day_complete is null and m.n >= 3)
  )
  select count(*), avg(kcal) into n_c, v_intake from c;

  with pts as (
    select x.dd, avg(x.kg) kg from (
      select day dd, weight_kg kg from daily_logs where user_id = p_user and weight_kg is not null and day between v_start and v_end
      union all select measured_on, weight_kg from measurements where user_id = p_user and weight_kg is not null and measured_on between v_start and v_end) x group by x.dd)
  , s1 as (select percentile_cont(0.5) within group (order by (b.kg - a.kg) / (b.dd - a.dd)) sl from pts a join pts b on b.dd > a.dd)
  , fit as (select (select sl from s1) sl, percentile_cont(0.5) within group (order by kg - (select sl from s1) * (dd - v_start)) ic from pts)
  , res as (select p.dd, p.kg, p.kg - (f.ic + f.sl * (p.dd - v_start)) resid from pts p, fit f)
  , mad as (select percentile_cont(0.5) within group (order by abs(res.resid)) m from res)
  , n as (select count(*) c from pts)
  , bad as (select res.dd from res, mad, n where n.c >= 6 and (select max(dd) - min(dd) from pts) >= 14 and res.resid is not null and abs(res.resid) > greatest(1.0, 3 * 1.4826 * coalesce(mad.m, 0)))
  , keep as (select dd, kg from pts where dd not in (select dd from bad))
  select (select percentile_cont(0.5) within group (order by (b.kg - a.kg) / (b.dd - a.dd)) from keep a join keep b on b.dd > a.dd),
         (select max(dd) - min(dd) from keep),
         (select count(*) from pts) - (select count(*) from keep),
         (select string_agg(to_char(dd, 'DD.MM'), ', ' order by dd) from bad),
         (select array_agg(dd) from bad)
    into v_slope, v_span, n_out, v_out_days, v_out;
  v_span := coalesce(v_span, 0);
  if n_c > 0 and v_slope is not null and v_span >= 10 then
    m_raw := v_intake - v_slope * 7700;
  end if;

  if n_out > 0 then
    v_guards := v_guards || jsonb_build_object('key', 'outlier', 'text', format('שקילה חריגה (%s) נשארה מחוץ לחישוב קצב הירידה. סטייה כזו היא בדרך כלל מים, מלח או קריאטין, לא שומן.', v_out_days));
  end if;
  -- weekly rate and today's level: Theil-Sen line over the last 14 days (needs 4 weigh-ins), without the excluded odd readings
  with pts as (
    select x.dd, avg(x.kg) kg from (
      select day dd, weight_kg kg from daily_logs where user_id = p_user and weight_kg is not null and day between p_day - 14 and v_end
      union all select measured_on, weight_kg from measurements where user_id = p_user and weight_kg is not null and measured_on between p_day - 14 and v_end) x
      where not (x.dd = any(coalesce(v_out, '{}'::date[]))) group by x.dd)
  , s as (select percentile_cont(0.5) within group (order by (b.kg - a.kg) / (b.dd - a.dd)) sl from pts a join pts b on b.dd > a.dd)
  select (select sl from s),
         (select percentile_cont(0.5) within group (order by kg - (select sl from s) * (dd - v_end)) from pts),
         (select max(dd) - min(dd) from pts),
         (select count(*) from pts)
    into v_slope14, v_ic14, v_span14, n_14;
  if n_14 >= 4 and v_slope14 is not null and t_now is not null then
    v_weekly_kg := round(v_slope14 * 7, 2);
    v_weekly_pct := round(v_slope14 * 7 / t_now * 100, 2);
    v_now_est := round(v_ic14, 2);
  end if;

  m21 := m_raw;
  select count(*), avg(kcal) into n_c14, v_intake14 from (
    select sum(m.kcal) kcal from meals m left join daily_logs l on l.user_id = p_user and l.day = (m.eaten_at at time zone 'Asia/Jerusalem')::date
    where m.user_id = p_user and (m.eaten_at at time zone 'Asia/Jerusalem')::date between p_day - 14 and v_end
    group by (m.eaten_at at time zone 'Asia/Jerusalem')::date, l.day_complete
    having l.day_complete is true or (l.day_complete is null and count(*) >= 3)) z;
  if v_slope14 is not null and n_14 >= 4 and v_span14 >= 7 and n_c14 >= 7 then m14 := v_intake14 - v_slope14 * 7700; end if;
  if m21 is not null and m14 is not null then
    m_raw := (m21 + m14) / 2; v_spread := abs(m21 - m14);
    v_agree := least(1, greatest(0.4, 1 - greatest(0, v_spread - 200) / 1000));
  else v_agree := 0.7; end if;
  w := 0.85 * v_agree * least(1, n_c / 14.0) * least(1, (n_w - n_out) / 8.0);
  if m_raw is null or m_raw < 1800 or m_raw > 4200 then
    if m_raw is not null then v_guards := v_guards || jsonb_build_object('key', 'implausible', 'text', 'השמירה שחושבה מהנתונים יצאה לא סבירה, ולכן לא נעשה בה שימוש השבוע. כנראה חסרות ארוחות בימים שסומנו כשלמים.'); end if;
    w := 0;
  end if;
  m_prior := round(((10 * coalesce(t_now, (select (s.goals->'start'->>'weight')::numeric from settings s where s.user_id = p_user), 75) + 6.25 * height - 5 * coalesce((select (s.goals->>'age')::int from settings s where s.user_id = p_user), 30) + 5) * 1.45) / 10) * 10;
  m := round(w * coalesce(m_raw, 0) + (1 - w) * m_prior);
  label := case when w >= 0.75 then 'גבוה' when w >= 0.5 then 'בינוני' when w >= 0.25 then 'נמוך' else 'נמוך מאוד' end;

  select waist from (select measured_on, avg(waist_cm) waist from measurements where user_id = p_user and waist_cm is not null group by 1 order by 1 desc limit 1) z into v_waist;
  v_rate := case when v_waist is not null and v_waist <= 84 then 0.005 else 0.0075 end;
  v_deficit := coalesce(t_now, (select (s.goals->'start'->>'weight')::numeric from settings s where s.user_id = p_user), 75) * v_rate * 7700 / 7;
  raw_mid := m - v_deficit;
  cur_mid := case when v_targets ? 'kcal_lo' and v_targets ? 'kcal_hi' then ((v_targets->>'kcal_lo')::numeric + (v_targets->>'kcal_hi')::numeric) / 2 end;

  -- fast loss: only on a real record (14+ days, 6+ kept weigh-ins), confirmed on both the 14- and 21-day lines
  if v_weekly_pct is not null and v_weekly_pct < -1 and v_slope is not null and v_slope * 7 / t_now * 100 < -0.8
     and v_span >= 14 and (n_w - n_out) >= 6 then
    v_guards := v_guards || jsonb_build_object('key', 'fast_loss', 'text', 'ירידה של יותר מאחוז ממשקל הגוף בשבוע. היעד עולה כדי לשמור על השריר.');
    raw_mid := coalesce(cur_mid + 200, greatest(raw_mid, 2000)); v_override := true;
  end if;
  select array_agg(energy order by measured_on desc) into v_energy from (select measured_on, min(energy) energy from measurements where user_id = p_user and energy is not null group by 1 order by 1 desc limit 2) e;
  if array_length(v_energy, 1) = 2 and v_energy[1] <= 2 and v_energy[2] <= 2 then
    v_guards := v_guards || jsonb_build_object('key', 'low_energy', 'text', 'אנרגיה נמוכה שבועיים ברציפות. שבוע קל יותר ותוספת של 150 קלוריות.');
    raw_mid := greatest(raw_mid, coalesce(cur_mid + 150, raw_mid)); if cur_mid is not null then raw_mid := least(raw_mid, cur_mid + 150); end if; v_override := true;
  end if;
  -- lean mass for protein (Navy body fat from the latest waist+neck pair since the start date)
  v_wt := coalesce(t_now, (select (s.goals->'start'->>'weight')::numeric from settings s where s.user_id = p_user), 75);
  select avg(waist_cm) into v_nw from measurements
   where user_id = p_user and waist_cm is not null and neck_cm is not null
     and measured_on = (select max(measured_on) from measurements where user_id = p_user and waist_cm is not null and neck_cm is not null
                          and measured_on >= coalesce((select (s.goals->'start'->>'date')::date from settings s where s.user_id = p_user), date '1900-01-01'));
  select percentile_cont(0.5) within group (order by ne) into v_nn from (
    select avg(neck_cm) ne from measurements where user_id = p_user and neck_cm is not null
      and measured_on >= coalesce((select (s.goals->'start'->>'date')::date from settings s where s.user_id = p_user), date '1900-01-01')
    group by measured_on order by measured_on desc limit 3) q;
  if v_nw is not null and v_nw - v_nn > 0 and height > 0 then
    v_bf := 495 / (1.0324 - 0.19077 * log(v_nw - v_nn) + 0.15456 * log(height)) - 450;
    if v_bf between 4 and 45 then v_ffm := v_wt * (1 - v_bf / 100); else v_bf := null; end if;
  end if;
  v_pmin := case when v_ffm is not null then 2.0 * v_ffm else 1.6 * v_wt end;
  with m7 as (
    select (eaten_at at time zone 'Asia/Jerusalem')::date d, count(*) n, sum(protein) prot from meals
    where user_id = p_user and (eaten_at at time zone 'Asia/Jerusalem')::date between p_day - 7 and v_end group by 1
  ), c7 as (
    select m7.* from m7 left join daily_logs l on l.user_id = p_user and l.day = m7.d
    where (l.day_complete is true and m7.n > 0) or (l.day_complete is null and m7.n >= 3)
  )
  select count(*), count(*) filter (where prot < v_pmin) into v_cd7, v_low_p from c7;
  if v_cd7 >= 4 and v_low_p * 2 > v_cd7 then
    v_guards := v_guards || jsonb_build_object('key', 'protein_low', 'text', format('החלבון היה מתחת ל־%s גרם ברוב הימים השלמים השבוע. זה הקו התחתון לשמירה על השריר בזמן גירעון.', round(v_pmin)));
  end if;
  select array_agg(waist order by d) into v_waists from (select measured_on d, avg(waist_cm) waist from measurements where user_id = p_user and waist_cm is not null group by 1 order by 1 desc limit 4) q;
  select count(distinct day) into v_tr7 from (
    select day from workouts where user_id = p_user and day between p_day - 7 and v_end
    union select day from daily_logs where user_id = p_user and trained is true and day between p_day - 7 and v_end) t;
  if array_length(v_waists, 1) = 4 and v_waists[1] - v_waists[4] < 0.5 and v_cd7 >= 5 and v_tr7 >= 3 then
    v_guards := v_guards || jsonb_build_object('key', 'plateau', 'text', 'שלושה שבועות בלי תזוזה במותניים למרות עמידה ביעדים. מומלץ שבוע אחד ברמת שמירה, לא קיצוץ נוסף.');
    raw_mid := case when cur_mid is null then m else least(m, cur_mid + 300) end; v_override := true;
  end if;

  step := case when w >= 0.5 then 150 when w >= 0.25 then 75 else 0 end;
  if cur_mid is null then mid := raw_mid;
  elsif v_override then mid := raw_mid;
  else mid := greatest(cur_mid - step, least(cur_mid + step, raw_mid)); end if;
  mid := greatest(mid, 2000);
  k_lo := (round((mid - 100) / 50) * 50)::int; k_hi := k_lo + 200;
  -- his decision to keep the target: the engine keeps measuring, but waits until the date. Safety guards still win.
  v_hold := case when v_targets->>'hold_until' ~ '^\d{4}-\d{2}-\d{2}$' then (v_targets->>'hold_until')::date end;
  if v_hold is not null and p_day < v_hold and cur_mid is not null and not v_override then
    v_held := true; mid := cur_mid; k_lo := (v_targets->>'kcal_lo')::int; k_hi := (v_targets->>'kcal_hi')::int;
  end if;
  if v_ffm is not null then
    p_lo := greatest(140, (round(2.3 * v_ffm / 5) * 5)::int);
    p_hi := greatest(p_lo + 20, (round(2.7 * v_ffm / 5) * 5)::int);
  else
    p_lo := greatest(140, (round(1.8 * v_wt / 5) * 5)::int);
    p_hi := greatest(p_lo + 20, (round(2.2 * v_wt / 5) * 5)::int);
  end if;

  return jsonb_build_object(
    'as_of', p_day, 'window', jsonb_build_object('from', v_start, 'to', v_end),
    'slope_kg_per_week', round(v_slope * 7, 2), 'trend', jsonb_build_object('now', round(t_now, 2), 'now_est', v_now_est, 'week_ago', round(t_week, 2), 'weekly_change_kg', v_weekly_kg, 'weekly_change_pct', v_weekly_pct, 'series', v_series),
    'weighins', n_w, 'weighins_excluded', n_out, 'complete_days', n_c, 'intake', round(v_intake), 'span_days', v_span,
    'maintenance_measured', round(m_raw), 'maintenance_range', case when m21 is null and m14 is null then null else jsonb_build_object('lo', round(least(m21, m14)), 'hi', round(greatest(m21, m14)), 'days21', round(m21), 'days14', round(m14)) end,
    'held', v_held, 'hold_until', v_hold, 'maintenance_prior', m_prior, 'maintenance', m,
    'confidence', jsonb_build_object('w', round(w, 2), 'label', label),
    'target_rate_pct', v_rate * 100, 'waist_latest', round(v_waist, 1),
    'current', case when cur_mid is null then null else jsonb_build_object('kcal_lo', (v_targets->>'kcal_lo')::int, 'kcal_hi', (v_targets->>'kcal_hi')::int) end,
    'raw_target_mid', round(raw_mid), 'brake_step', step, 'braked', (cur_mid is not null and not v_override and not v_held and round(mid) <> round(greatest(raw_mid, 2000))),
    'suggested', jsonb_build_object('kcal_lo', k_lo, 'kcal_hi', k_hi, 'protein_lo', p_lo, 'protein_hi', p_hi),
    'protein_basis', jsonb_build_object('basis', case when v_ffm is not null then 'lean_mass' else 'body_weight' end,
      'body_fat_pct', round(v_bf, 1), 'lean_mass_kg', round(v_ffm, 1), 'weight_kg', round(v_wt, 1), 'low_line_g', round(v_pmin)),
    'change_kcal', case when cur_mid is null then null else round(mid - cur_mid) end,
    'guards', v_guards,
    'habits', public.journey_day_scores(p_user, p_day - 1),
    'habits_note', 'ציון הרגלים 0-100 לכל יום. עד 01.12: חלבון 25, קלוריות 20, שינה 15, אימון או מנוחה 15, צעדים 15, מים 10. מ-02.12: חלבון 22, קלוריות 18, שינה 14, אימון או מנוחה 14, צעדים 14, מים 8, מבנה האכילה 10 (ראה structure_note). יום שלא נסגר כשלם = partial בלי ציון. domains: בכמה ימים כל תחום היה ביעד (90% ומעלה). לא משפיע על המיקום ועל היעדים, רק על הליווי. היררכיה: קודם קלוריות וחלבון; מבנה האכילה רק כשהם ביעד, ונקודת מבנה אחת לכל היותר בתדריך.');
end $function$;
