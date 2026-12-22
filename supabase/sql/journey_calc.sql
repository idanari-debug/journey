-- Journey — the single entry point of the engine: journey_calc_core (targets, trend, maintenance) + phases, lean mass, strength.
-- v45 (22.12): (1) lean mass uses the median neck of the last 3 measured dates, like the core; (2) the lean floor can never sit
-- above (first lean mass - 1 kg): a floor taken from a wrong first measurement kept the guard on forever; (3) the "clear drop"
-- rule needs 3 measurements.
create or replace function public.journey_calc(p_user uuid default auth.uid(), p_day date default ((now() at time zone 'Asia/Jerusalem'))::date)
returns jsonb language plpgsql stable set search_path to 'public' set jit to off as $function$
declare
  base jsonb;
  g jsonb; height numeric; v_start_d date;
  v_series jsonb := '[]'::jsonb;
  r record; v_w numeric; v_bf numeric; v_ffm numeric; v_neck numeric;
  v_first_ffm numeric; v_prev_ffm numeric; v_last_ffm numeric; v_last_bf numeric; v_last_d date; v_first_d date; n_pts int := 0;
  v_floor numeric; v_goal_bf numeric; v_dyn numeric; v_dyn_lo int; v_dyn_hi int;
  v_waist numeric; v_phase text; v_phase_name text;
  v_cut_to numeric; v_fin_to numeric;
  s7 int; s14 int; w7 int;
  v_guards jsonb; v_lean_loss boolean := false; v_text text;
  v_sugg jsonb; v_add int;
begin
  base := public.journey_calc_core(p_user, p_day);
  if base ? 'error' then return base; end if;

  select goals, coalesce(height_cm, 175) into g, height from settings where user_id = p_user;
  v_start_d := coalesce((g->'start'->>'date')::date, date '1900-01-01');
  v_floor := (g->>'lean_floor_kg')::numeric;
  v_goal_bf := coalesce((g->'goal'->>'bf')::numeric, 12);

  -- lean mass over time: Navy body fat from each waist+neck date since start, weight from the same +-3 days
  for r in
    select measured_on d, avg(waist_cm) wa from measurements
    where user_id = p_user and waist_cm is not null and neck_cm is not null and measured_on >= v_start_d and measured_on < p_day
    group by 1 order by 1
  loop
    select percentile_cont(0.5) within group (order by ne) into v_neck from (
      select avg(neck_cm) ne from measurements where user_id = p_user and neck_cm is not null and measured_on >= v_start_d and measured_on <= r.d
      group by measured_on order by measured_on desc limit 3) q;
    select avg(kg) into v_w from (
      select weight_kg kg from daily_logs where user_id = p_user and weight_kg is not null and day between r.d - 3 and r.d + 3 and day < p_day
      union all select weight_kg from measurements where user_id = p_user and weight_kg is not null and measured_on between r.d - 3 and r.d + 3 and measured_on < p_day) x;
    if v_w is not null and r.wa - v_neck > 0 then
      v_bf := 495 / (1.0324 - 0.19077 * log(r.wa - v_neck) + 0.15456 * log(height)) - 450;
      if v_bf between 4 and 45 then
        v_ffm := v_w * (1 - v_bf / 100);
        n_pts := n_pts + 1;
        if v_first_ffm is null then v_first_ffm := v_ffm; v_first_d := r.d; end if;
        v_prev_ffm := v_last_ffm; v_last_ffm := v_ffm; v_last_bf := v_bf; v_last_d := r.d;
        v_series := v_series || jsonb_build_object('d', r.d, 'weight', round(v_w, 1), 'bf', round(v_bf, 1), 'lean', round(v_ffm, 1));
      end if;
    end if;
  end loop;

  if v_last_ffm is not null then
    v_dyn := v_last_ffm / (1 - v_goal_bf / 100);
    v_dyn_lo := round(v_dyn - 1)::int;
    v_dyn_hi := round(v_dyn + 2.5)::int;
  end if;
  if v_floor is not null and v_first_ffm is not null then v_floor := round(least(v_floor, v_first_ffm - 1), 1); end if;

  -- phase from latest navel waist
  v_waist := (base->>'waist_latest')::numeric;
  select (e->>'to_waist')::numeric into v_cut_to from jsonb_array_elements(coalesce(g->'phases','[]'::jsonb)) e where e->>'key' = 'cut';
  select (e->>'to_waist')::numeric into v_fin_to from jsonb_array_elements(coalesce(g->'phases','[]'::jsonb)) e where e->>'key' = 'finish';
  v_cut_to := coalesce(v_cut_to, 84);
  v_fin_to := coalesce(v_fin_to, (g->'goal'->>'waist')::numeric, 80);
  if v_waist is null or v_waist > v_cut_to then v_phase := 'cut'; v_phase_name := 'חיטוב';
  elsif v_waist > v_fin_to then v_phase := 'finish'; v_phase_name := 'גימור';
  else v_phase := 'decide'; v_phase_name := 'נקודת החלטה'; end if;

  -- strength sessions apart from walks and runs
  select count(distinct day) into s7 from workouts where user_id = p_user and kind = 'strength' and day between p_day - 7 and p_day - 1;
  select count(distinct day) into s14 from workouts where user_id = p_user and kind = 'strength' and day between p_day - 14 and p_day - 8;
  select count(distinct day) into w7 from workouts where user_id = p_user and kind <> 'strength' and day between p_day - 7 and p_day - 1;

  -- lean loss guard: estimate is noisy (about +-3% body fat), so only a clear drop counts
  v_guards := coalesce(base->'guards', '[]'::jsonb);
  if n_pts >= 3 and v_last_d - v_first_d >= 14 and v_last_ffm < v_first_ffm - 1.5 then
    v_lean_loss := true;
    v_text := format('המסה הרזה המוערכת ירדה בכ־%s ק״ג מאז %s. ייתכן שזה רעש של הנוסחה, אבל ייתכן שזה שריר: הקצב מואט, והחלבון ואימוני הכוח בעדיפות ראשונה.', round(v_first_ffm - v_last_ffm, 1), to_char(v_first_d, 'DD.MM'));
  elsif n_pts >= 3 and v_floor is not null and v_last_ffm < v_floor and v_prev_ffm < v_floor then
    v_lean_loss := true;
    v_text := format('המסה הרזה המוערכת (%s ק״ג) מתחת לרף של %s ק״ג. הקצב מואט כדי לשמור על השריר.', round(v_last_ffm, 1), v_floor);
  end if;

  v_sugg := base->'suggested';
  if v_lean_loss then
    v_guards := v_guards || jsonb_build_object('key', 'lean_loss', 'text', v_text);
    v_add := 150;
    v_sugg := v_sugg || jsonb_build_object('kcal_lo', (v_sugg->>'kcal_lo')::int + v_add, 'kcal_hi', (v_sugg->>'kcal_hi')::int + v_add);
  end if;
  if s7 is not null and s7 < 2 and s14 is not null and s14 < 2 and (base->>'complete_days')::int >= 5 then
    v_guards := v_guards || jsonb_build_object('key', 'strength_low', 'text', 'פחות משני אימוני כוח בשבוע, שבועיים ברציפות. בגירעון, אימוני כוח הם מה ששומר על השריר: לפחות 3 בשבוע.');
  end if;

  -- final goal reached: stop the deficit, hold at measured maintenance until he decides the next phase
  if v_phase = 'decide' then
    v_sugg := v_sugg || jsonb_build_object(
      'kcal_lo', greatest(1900, (round(((base->>'maintenance')::numeric - 100) / 50) * 50)::int),
      'kcal_hi', greatest(1900, (round(((base->>'maintenance')::numeric - 100) / 50) * 50)::int) + 200);
    v_guards := v_guards || jsonb_build_object('key', 'goal_reached', 'text', 'הגעת ליעד הסופי במותניים. הגירעון נעצר והיעד עובר לרמת שמירה, עד שתחליט על השלב הבא: בנייה או שימור.');
  end if;

  return base
    || jsonb_build_object(
      'guards', v_guards,
      'suggested', v_sugg,
      'phase', jsonb_build_object('key', v_phase, 'name', v_phase_name, 'waist', v_waist, 'cut_to', v_cut_to, 'finish_to', v_fin_to),
      'body', jsonb_build_object(
        'bf_now', round(v_last_bf, 1), 'lean_now', round(v_last_ffm, 1), 'lean_first', round(v_first_ffm, 1),
        'lean_change_kg', round(v_last_ffm - v_first_ffm, 1), 'lean_floor', v_floor, 'points', n_pts, 'series', v_series,
        'goal_bf', v_goal_bf,
        'goal_weight_dynamic', case when v_dyn is null then null else jsonb_build_object('mid', round(v_dyn, 1), 'lo', v_dyn_lo, 'hi', v_dyn_hi) end,
        'note', 'אחוז שומן לפי נוסחת חיל הים האמריקאי מהמותניים בקו הטבור ומחציון הצוואר בשלוש המדידות האחרונות, בערך פלוס מינוס 3%. מגמה לאורך שבועות אמינה יותר ממספר בודד.'),
      'strength', jsonb_build_object('sessions_7d', s7, 'sessions_prev_7d', s14, 'other_sessions_7d', w7, 'target_min', 3)
    );
end $function$;
