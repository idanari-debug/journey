// Journey ingest: the iPhone shortcut sends the day's activity from Apple Health once a night
// (steps, active energy, walking+running distance, exercise minutes, distance, minutes and calories recorded by Nike Run Club, optional sleep).
// A real walk or run is recorded automatically as a workout:
//  - nike_km >= 1 (only distance whose source is Nike Run Club, so everyday steps never count), or
//  - with an Apple Watch: day distance >= 3 km AND >= 25 exercise minutes.
// v14: Nike minutes and energy are kept per hour too, and the automatic workout is one per 05:00 day; Nike durations by pace.
// v13: steps, distance and energy can arrive hour by hour (see "Hourly mode" below); the server assigns each hour to
// its day, where a day runs from 05:00 to 04:59 of the next calendar day.
// Auth: a private token, checked against its SHA-256 hash. It can only write these fields.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
async function sha256(t: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const todayIL = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const hourIL = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false }).format(new Date())) % 24;
// His day ends at 05:00, not at midnight (decided 04.12): a workout that starts between 00:00 and 05:00 belongs to the day before.
// The shortcuts count calendar days (the 05:00 window failed in Shortcuts); a send before 05:00 keeps only sleep and the night workout.
const DAY_END_H = 5;
const toTime = (v: unknown) => {
  if (typeof v !== 'string') return null;
  const m = v.match(/(\d{1,2}):(\d{2})/); if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}` : null;
};
const num = (v: unknown) => {
  if (v == null) return null;
  let s = String(v).trim().replace(/[^0-9.,]/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s); return s !== '' && Number.isFinite(n) ? n : null;
};
// Durations: plain minutes, seconds (>=600), "1:05[:30]", or words like "1 שעה 5 דקות" / "1 hr 5 min".
const minutes = (v: unknown) => {
  if (v == null) return null;
  const t = String(v).trim();
  const clock = t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]) + (clock[3] ? Number(clock[3]) / 60 : 0);
  const h = t.match(/(\d+(?:[.,]\d+)?)\s*(?:שעות|שעה|ש׳|ש'|hours?|hrs?|h\b)/i);
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:דקות|דקה|דק׳|דק'|דק|minutes?|mins?|m\b)/i);
  const sec = t.match(/(\d+(?:[.,]\d+)?)\s*(?:שניות|שנייה|שנ׳|seconds?|secs?|s\b)/i);
  const f = (x: RegExpMatchArray | null) => x ? Number(x[1].replace(',', '.')) : 0;
  if (h || m || sec) return f(h) * 60 + f(m) + f(sec) / 60;
  const n = num(t); if (n == null) return null;
  return n >= 600 && n < 36000 ? n / 60 : n; // a shortcut that sums sample durations may send seconds
};
const km1 = (v: unknown) => { let k = num(v); if (k != null && k > 100 && k < 100000) k = k / 1000; return k; };
// "ג'רני אתמול" counts 05:00-05:00, which spans midnight: a search grouped by day then returns two values,
// one per line. Each line is read on its own and the lines are summed (one line = exactly the old behaviour).
const lines = (v: unknown) => v == null ? [] : String(v).split(/[\r\n]+/).map(x => x.trim()).filter(Boolean);
const sumOf = (v: unknown, f: (x: unknown) => number | null) => {
  const ls = lines(v); if (ls.length <= 1) return f(v);
  const ns = ls.map(f).filter((n): n is number => n != null);
  return ns.length ? ns.reduce((a, b) => a + b, 0) : null;
};
const km = (v: unknown) => { const k = sumOf(v, km1); return k != null && k >= 0 && k <= 100 ? Math.round(k * 100) / 100 : null; };

const WALK_KM = 3, WALK_MIN = 25, NIKE_KM = 1;
// Night workouts (v12, 04.12): the shortcuts count calendar days (midnight to midnight) again, and send nike_start,
// the start time of every Nike sample ("4 בדצמ׳ 2026, 0:29", one per line). A sample that starts before 05:00
// belongs to the day before, whenever the shortcut happens to run. Only the workout moves; the day's steps,
// distance and energy stay on the calendar day, as before.
const startMins = (v: unknown) => lines(v).map(l => { const m = l.match(/(\d{1,2}):(\d{2})(?!.*\d{1,2}:\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; })
  .filter((n): n is number => n != null && n < 1440);
const prevDay = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
const nextDay = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };

// Hourly mode (v13, 04.12). The shortcut sends steps, distance and active energy one line per hour, with the start time of
// every line in steps_start / distance_start / kcal_start ("4 בדצמ׳ 2026, 0:11"). The server keeps the raw hours in
// activity_hours and assigns each hour to its logical day: a day runs from 05:00 to 04:59 of the next calendar day.
// daily_logs steps, distance and energy are computed from those hours, so nothing is estimated and nothing falls in a gap.
// Without the three start fields (or when the line counts do not match) everything behaves exactly as v12.
const dom = (l: string) => { const m = l.match(/^\D*(\d{1,2})(?!\d)/); return m ? Number(m[1]) : null; };
const hourOf = (l: string) => { const m = l.match(/(\d{1,2}):(\d{2})(?!.*\d{1,2}:\d{2})/); const h = m ? Number(m[1]) : NaN; return h >= 0 && h < 24 ? h : null; };
type HRow = { dom: number; hour: number; v: number };
const series = (vals: unknown, starts: unknown, f: (x: unknown) => number | null, max: number) => {
  const vl = lines(vals), sl = lines(starts);
  if (vl.length !== sl.length) return null;
  const rows: HRow[] = []; let bad = 0;
  vl.forEach((x, i) => {
    const v = f(x), d = dom(sl[i]), h = hourOf(sl[i]);
    if (v == null || v < 0 || v > max || d == null || h == null) bad++; else rows.push({ dom: d, hour: h, v });
  });
  return { rows, bad };
};
type Hourly = { day: string; steps: HRow[]; dist: HRow[]; kcal: HRow[]; nikeCount: Map<number, number>; nikeTotal: number; distCal: number | null; bad: number };
const parseHourly = (body: Record<string, unknown>, explicitDay: boolean, base: string): Hourly | { off: string } | null => {
  if (!['steps_start', 'distance_start', 'kcal_start'].every(k => k in body)) return null;
  const s = series(body.steps, body.steps_start, num, 100000), d = series(body.distance_km, body.distance_start, km1, 100), k = series(body.active_kcal, body.kcal_start, num, 6000);
  if (!s || !d || !k) return { off: 'row count mismatch' };
  const doms = new Set([...s.rows, ...d.rows, ...k.rows].map(r => r.dom));
  if (doms.size === 0) return { off: 'no hourly rows' };
  if (doms.size > 1) return { off: 'several dates' };
  const [m] = doms;
  // The rows say which calendar date they cover; it must be the sent day, or (no day sent) today, or yesterday if the clock just passed midnight.
  const day = (explicitDay ? [base] : [base, prevDay(base)]).find(c => Number(c.slice(8, 10)) === m);
  if (!day) return { off: 'date mismatch' };
  const nikeCount = new Map<number, number>(); let nikeTotal = 0;
  for (const l of lines(body.nike_start)) {
    const h = hourOf(l); if (h == null || dom(l) !== m) continue;
    nikeCount.set(h, (nikeCount.get(h) || 0) + 1); nikeTotal++;
  }
  const dsum = d.rows.reduce((a, r) => a + r.v, 0);
  return { day, steps: s.rows, dist: d.rows, kcal: k.rows, nikeCount, nikeTotal, distCal: d.rows.length ? Math.round(dsum * 100) / 100 : null, bad: s.bad + d.bad + k.bad };
};
const paceK = (d: number, m: number) => `קצב ${Math.floor(m / d)}:${String(Math.round(((m / d) % 1) * 60)).padStart(2, '0')} לק״מ`;
const effortK = (p: number) => p < 6.5 ? 5 : p < 7.5 ? 4 : p < 10.5 ? 4 : p < 12.5 ? 3 : 2;
const EFFK = ['', '', 'קלה', 'בינונית', 'גבוהה', 'גבוהה מאוד'];
type HrAcc = { steps?: number | null; dist?: number | null; kcal?: number | null; nike?: number | null; nmin?: number | null; nkcal?: number | null };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = req.headers.get('x-journey-token') || '';
  if (token.length < 20) return json({ error: 'unauthorized' }, 401);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: tok } = await sb.from('ingest_tokens').select('user_id').eq('token_hash', await sha256(token)).maybeSingle();
  if (!tok) return json({ error: 'unauthorized' }, 401);

  let body: Record<string, unknown> = {};
  const raw = await req.text();
  try { body = JSON.parse(raw); } catch { return json({ error: 'bad json' }, 400); }
  const explicitDay = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day);
  let day = explicitDay ? body.day as string : todayIL();
  // Hourly lines are read before anything is deleted from the body; the calendar date comes from the rows themselves.
  const hp = parseHourly(body, explicitDay, day);
  const hourly = hp && !('off' in hp) ? hp : null;
  const hoursOff = hp && 'off' in hp ? hp.off : null;
  if (hourly) day = hourly.day;
  // Before 05:00 a send without a day is the new calendar day's first minutes, which are still last night:
  // keep only sleep (if sent) and leave all activity to the "yesterday" send. (In hourly mode the hours are placed by their own time.)
  const nightTail = !explicitDay && hourIL() < DAY_END_H;
  // Night samples are placed by their own start times below, so a send with nike_start keeps its Nike fields.
  const starts = startMins(body.nike_start);
  if (nightTail) for (const k of ['steps', 'active_kcal', 'distance_km', 'exercise_min', ...(starts.length ? [] : ['nike_km', 'nike_min', 'nike_kcal'])]) delete body[k];
  const row: Record<string, unknown> = { user_id: tok.user_id, day };
  // Hourly mode: steps, distance and energy are computed per logical day from activity_hours (below), not from this send's sum.
  if (!hourly) {
    const steps = sumOf(body.steps, num); if (steps != null && steps >= 0 && steps <= 100000) row.steps = Math.round(steps);
    const kcal = sumOf(body.active_kcal, num); if (kcal != null && kcal >= 0 && kcal <= 6000) row.active_kcal = Math.round(kcal);
    const dkm = km(body.distance_km); if (dkm != null) row.distance_km = dkm;
  }
  const ex = sumOf(body.exercise_min, num); if (ex != null && ex >= 0 && ex <= 1000) row.exercise_min = Math.round(ex);
  const ss = toTime(body.sleep_start), se = toTime(body.sleep_end);
  if (ss && se) {
    row.sleep_start = ss; row.sleep_end = se;
    const [a, b] = [ss, se].map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; });
    let d = b - a; if (d <= 0) d += 1440; row.sleep_h = Math.round(d / 6) / 10;
  }
  const nikeKm = km(body.nike_km);
  // v14: the shortcut sums sample durations in seconds. A short segment (e.g. 261 s before midnight) is under 600 and was
  // read as 261 minutes. With a distance, the reading whose pace is plausible wins (2-30 min per km).
  let nm = sumOf(body.nike_min, minutes);
  if (nm != null && nikeKm != null && nikeKm > 0 && /^\s*[\d.,\s]+\s*$/.test(String(body.nike_min ?? ''))) {
    const asMin = nm / nikeKm, asSec = nm / 60 / nikeKm;
    if (!(asMin >= 2 && asMin <= 30) && asSec >= 2 && asSec <= 30) nm = nm / 60;
  }
  const nikeMinF = nm != null && nm > 0 && nm < 600 ? nm : null;
  const nikeMin = nikeMinF != null ? Math.round(nikeMinF) : null;
  const nk = sumOf(body.nike_kcal, num); const nikeKcal = nk != null && nk > 0 && nk < 3000 ? Math.round(nk) : null;
  // Nike Run Club writes its distance to Health while the iPhone counts the same walk: the shortcut's
  // "walking + running" sum then holds it twice. Remove Nike's share only when the day is clearly inflated
  // (over 1 m per step), and never below what the steps themselves walked (0.7 m per step). Steps are never touched.
  // (Hourly mode applies the same rule per logical day, from the stored hours.)
  const stepsN = row.steps as number | undefined;
  if (!hourly && row.distance_km != null && nikeKm != null && nikeKm > 0 && stepsN && stepsN > 0) {
    const d = row.distance_km as number;
    if (d * 1000 / stepsN > 1.0) row.distance_km = Math.round(Math.max(d - nikeKm, stepsN * 0.0007) * 100) / 100;
  }
  // Share of the Nike samples that started before 05:00 (0 = all today, 1 = all last night). No nike_start = 0, the old behaviour.
  const nightShare = starts.length ? starts.filter(t => t < DAY_END_H * 60).length / starts.length : 0;
  // Without a watch Health has no exercise minutes; the Nike session is the honest figure (only today's part of it).
  // A send without nike_start (an older shortcut) for a day whose session already moved to last night adds no minutes here.
  const movedAway = !starts.length && nikeMin != null
    ? !!(await sb.from('workouts').select('id').eq('user_id', tok.user_id).eq('moved_from', day).eq('source', 'health').limit(1)).data?.length : false;
  // (Hourly mode: exercise minutes come from the stored Nike minutes of the logical day, below.)
  if (!hourly && row.exercise_min == null && nikeMin != null && !movedAway) {
    const own = Math.round(nikeMin * (1 - nightShare));
    if (own > 0) row.exercise_min = own; else if (starts.length && !nightTail) row.exercise_min = null;
  }
  if (!hourly && nightTail && Object.keys(row).length <= 2 && !(nikeKm != null && starts.length)) return json({ ok: true, day, skipped: 'before 05:00: activity belongs to yesterday' });
  if (!hourly && Object.keys(row).length <= 2 && nikeKm == null) return json({ error: 'nothing to save' }, 400);
  if (Object.keys(row).length > 2) {
    const { error } = await sb.from('daily_logs').upsert(row, { onConflict: 'user_id,day' });
    if (error) return json({ error: error.message }, 500);
  }

  // Hourly mode: store this calendar date's hours, then recompute the two logical days they touch.
  // A logical day L = hours 05-23 of L + hours 00-04 of L+1. The send for date D touches L = D-1 (its night part) and L = D.
  let hoursInfo: unknown = hoursOff ? `off: ${hoursOff}` : null;
  // v14: one automatic Nike workout per logical day, built from that day's stored hours. It replaces the v12 split
  // (night part moved / own part) in hourly mode. Manual walks and runs are never overwritten, as before.
  const walkRunK = ['walk', 'run', 'treadmill'];
  const dayWorkout = async (L: string, km: number | null, mn: number | null, kc: number | null) => {
    const uid = tok.user_id as string;
    const { data: ws } = await sb.from('workouts').select('id, source, note, moved_from').eq('user_id', uid).eq('day', L).in('kind', walkRunK);
    const nikeAuto = (ws || []).filter(w => w.source === 'health' && (w.moved_from != null || String(w.note || '').includes('בנייקי')));
    const manual = (ws || []).find(w => w.source !== 'health');
    if (km == null || km < NIKE_KM) {
      // No session on this day (it may have been counted here by an older split): remove only Nike auto workouts.
      if (!nikeAuto.length) return null;
      await sb.from('workouts').delete().in('id', nikeAuto.map(w => w.id));
      const { data: left } = await sb.from('workouts').select('id').eq('user_id', uid).eq('day', L).limit(1);
      if (!left?.length) await sb.from('daily_logs').update({ trained: false }).eq('user_id', uid).eq('day', L).eq('trained', true);
      return 'removed';
    }
    const k = Math.round(km * 100) / 100, m = mn != null && mn >= 0.5 ? Math.round(mn) : null, c = kc != null && kc >= 1 ? Math.round(kc) : null;
    const p = m ? m / k : null, intensity = p != null ? effortK(p) : null;
    const f = { kind: p != null && p < 7.5 ? 'run' : 'walk', duration_min: m, distance_km: k, active_kcal: c, intensity,
      note: `${k} ק״מ בנייקי${m ? ` · ${m} דק׳ · ${paceK(k, m)}` : ''}${c ? ` · ${c} קק״ל` : ''}${intensity ? ` · עצימות ${EFFK[intensity]}` : ''}` };
    if (nikeAuto.length) {
      // Hours stored before v14 carry no Nike minutes or energy: never blank a value that is already there.
      const upd: Record<string, unknown> = { ...f, day: L };
      if (m == null) { delete upd.duration_min; delete upd.intensity; delete upd.kind; delete upd.note; }
      if (c == null) delete upd.active_kcal;
      await sb.from('workouts').update(upd).eq('id', nikeAuto[0].id);
      if (nikeAuto.length > 1) await sb.from('workouts').delete().in('id', nikeAuto.slice(1).map(w => w.id));
    } else if (manual) return 'manual kept';
    else await sb.from('workouts').insert({ user_id: uid, day: L, source: 'health', key_lifts: [], ...f });
    await sb.from('daily_logs').upsert({ user_id: uid, day: L, trained: true, rest_day: false }, { onConflict: 'user_id,day' });
    return `${k} km${m ? ` ${m} min` : ''}`;
  };
  if (hourly) {
    const uid = tok.user_id as string;
    const D = hourly.day;
    const { data: ex0, error: e0 } = await sb.from('activity_hours').select('hour, steps, distance_km, active_kcal, nike_km, nike_min, nike_kcal').eq('user_id', uid).eq('cal_day', D);
    if (e0) return json({ error: e0.message }, 500);
    const cur = new Map<number, HrAcc>();
    for (const r of ex0 || []) cur.set(r.hour, { steps: r.steps, dist: r.distance_km, kcal: r.active_kcal, nike: r.nike_km, nmin: r.nike_min, nkcal: r.nike_kcal });
    // A metric that arrives empty keeps what is stored (a failed search must never wipe a day); one that arrives replaces the date's column.
    const put = (key: keyof HrAcc, rows: { hour: number; v: number }[]) => {
      if (!rows.length) return;
      for (const o of cur.values()) o[key] = null;
      for (const r of rows) { const o = cur.get(r.hour) || {}; o[key] = (o[key] ?? 0) + r.v; cur.set(r.hour, o); }
    };
    put('steps', hourly.steps); put('dist', hourly.dist); put('kcal', hourly.kcal);
    // Nike's distance is spread over the hours by its share of the sample start times (as v12 splits it between days).
    // v14: Nike minutes and energy are spread the same way, so a session that crosses midnight adds up to one workout.
    if (nikeKm != null && nikeKm > 0 && hourly.nikeTotal > 0) {
      const share = (x: number) => [...hourly.nikeCount].map(([hour, n]) => ({ hour, v: x * n / hourly.nikeTotal }));
      put('nike', share(nikeKm));
      if (nikeMinF != null) put('nmin', share(nikeMinF));
      if (nikeKcal != null) put('nkcal', share(nikeKcal));
    }
    const up: Record<string, unknown>[] = [], del: number[] = [];
    for (const [hour, o] of cur) {
      if (o.steps == null && o.dist == null && o.kcal == null && o.nike == null) { del.push(hour); continue; }
      up.push({ user_id: uid, cal_day: D, hour, steps: o.steps == null ? null : Math.round(o.steps), distance_km: o.dist ?? null, active_kcal: o.kcal ?? null, nike_km: o.nike ?? null,
        nike_min: o.nike != null ? o.nmin ?? null : null, nike_kcal: o.nike != null ? o.nkcal ?? null : null, updated_at: new Date().toISOString() });
    }
    if (up.length) { const { error } = await sb.from('activity_hours').upsert(up, { onConflict: 'user_id,cal_day,hour' }); if (error) return json({ error: error.message }, 500); }
    if (del.length) { const { error } = await sb.from('activity_hours').delete().eq('user_id', uid).eq('cal_day', D).in('hour', del); if (error) return json({ error: error.message }, 500); }

    const { data: all, error: e1 } = await sb.from('activity_hours').select('cal_day, hour, steps, distance_km, active_kcal, nike_km, nike_min, nike_kcal')
      .eq('user_id', uid).in('cal_day', [prevDay(D), D, nextDay(D)]);
    if (e1) return json({ error: e1.message }, 500);
    const hrs = all || [];
    const logical: Record<string, unknown>[] = [];
    for (const L of [prevDay(D), D]) {
      const own = hrs.filter(r => r.cal_day === L && r.hour >= DAY_END_H);
      const tail = hrs.filter(r => r.cal_day === nextDay(L) && r.hour < DAY_END_H);
      // A day with no hours of its own yet (before the move to hours) is never touched.
      if (!own.some(r => r.steps != null)) { logical.push({ day: L, skipped: 'no hours of its own' }); continue; }
      const part = [...own, ...tail];
      const sum = (k: 'steps' | 'distance_km' | 'active_kcal' | 'nike_km' | 'nike_min' | 'nike_kcal') => { const v = part.map(r => r[k]).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
      const st = sum('steps'), dk = sum('distance_km'), kc = sum('active_kcal'), nk = sum('nike_km');
      let dist = dk;
      if (dist != null && nk != null && nk > 0 && st && st > 0 && dist * 1000 / st > 1.0) dist = Math.max(dist - nk, st * 0.0007);
      const out: Record<string, unknown> = { user_id: uid, day: L };
      if (st != null && st <= 100000) out.steps = Math.round(st);
      out.distance_km = dist != null && dist <= 100 ? Math.round(dist * 100) / 100 : null;
      out.active_kcal = kc != null && kc <= 6000 ? Math.round(kc) : null;
      // v14: the Nike session of the logical day, whatever calendar date each part fell on.
      const nmn = sum('nike_min'), nkc = sum('nike_kcal');
      if (!('exercise_min' in body)) out.exercise_min = nmn != null && nmn >= 0.5 && nk != null && nk > 0 ? Math.round(nmn) : null;
      const { error } = await sb.from('daily_logs').upsert(out, { onConflict: 'user_id,day' });
      if (error) return json({ error: error.message }, 500);
      const wk = await dayWorkout(L, nk, nmn, nkc);
      logical.push({ day: L, steps: out.steps ?? null, distance_km: out.distance_km, active_kcal: out.active_kcal, exercise_min: out.exercise_min ?? null, workout: wk, ...(nextDay(L) <= todayIL() && !hrs.some(r => r.cal_day === nextDay(L)) ? { night_missing: true } : {}) });
    }
    hoursInfo = { date: D, rows: up.length, bad: hourly.bad, logical };
  }
  console.log('ingest v14', JSON.stringify({ day, hours: hoursInfo }));

  // Automatic walk/run workout.
  const pace = (d: number, m: number) => `קצב ${Math.floor(m / d)}:${String(Math.round(((m / d) % 1) * 60)).padStart(2, '0')} לק״מ`;
  // Intensity 1-5 from pace (minutes per km): no heart rate without a watch, pace is the honest signal.
  const effort = (p: number) => p < 6.5 ? 5 : p < 7.5 ? 4 : p < 10.5 ? 4 : p < 12.5 ? 3 : 2;
  const EFF = ['', '', 'קלה', 'בינונית', 'גבוהה', 'גבוהה מאוד'];
  const nikeFields = (k: number, m: number | null, c: number | null) => {
    const p = m ? m / k : null;
    const kind = p != null && p < 7.5 ? 'run' : 'walk';
    const intensity = p != null ? effort(p) : null;
    return { kind, duration_min: m, distance_km: k, active_kcal: c, intensity,
      note: `${k} ק״מ בנייקי${m ? ` · ${m} דק׳ · ${pace(k, m)}` : ''}${c ? ` · ${c} קק״ל` : ''}${intensity ? ` · עצימות ${EFF[intensity]}` : ''}` };
  };
  const part = (f: number) => {
    const k = Math.round(nikeKm! * f * 100) / 100;
    return { k, m: nikeMin != null ? Math.round(nikeMin * f) : null, c: nikeKcal != null ? Math.round(nikeKcal * f) : null };
  };
  const log = (d: string, p: Record<string, unknown>) => sb.from('daily_logs').upsert({ user_id: tok.user_id, day: d, ...p }, { onConflict: 'user_id,day' });
  const walkRun = ['walk', 'run', 'treadmill'];
  const result: string[] = [];
  if (hourly) {
    // v14: handled per logical day above.
  } else if (nikeKm != null && nikeKm >= NIKE_KM) {
    const night = part(nightShare), own = part(1 - nightShare);
    // Last night's part: the workout already moved from this day, or (first time) this day's own health
    // workout when the whole session was at night, or a new one on the day before.
    if (nightShare > 0 && night.k > 0) {
      const prev = prevDay(day);
      const f = nikeFields(night.k, night.m, night.c);
      const { data: moved } = await sb.from('workouts').select('id').eq('user_id', tok.user_id).eq('moved_from', day).eq('source', 'health').limit(1);
      let id = moved?.[0]?.id as string | undefined;
      if (!id && nightShare === 1) {
        const { data: here } = await sb.from('workouts').select('id').eq('user_id', tok.user_id).eq('day', day).eq('source', 'health').is('moved_from', null).in('kind', walkRun).limit(1);
        id = here?.[0]?.id;
      }
      if (id) { await sb.from('workouts').update({ ...f, day: prev, moved_from: day }).eq('id', id); result.push('night updated'); }
      else { await sb.from('workouts').insert({ user_id: tok.user_id, day: prev, moved_from: day, source: 'health', key_lifts: [], ...f }); result.push('night created'); }
      await log(prev, { trained: true, rest_day: false });
    }
    // Today's part (the whole session when nothing was at night): exactly the old rule, except that a workout
    // moved here from another day is never overwritten by this day's numbers.
    if (own.k > 0) {
      const f = nikeFields(own.k, own.m, own.c);
      const { data: existing } = await sb.from('workouts').select('id, source').eq('user_id', tok.user_id).eq('day', day).is('moved_from', null).in('kind', walkRun);
      const { data: moved } = nightShare > 0 ? { data: [] } : await sb.from('workouts').select('id').eq('user_id', tok.user_id).eq('moved_from', day).eq('source', 'health').limit(1);
      const auto = (moved && moved[0]) || (existing || []).find(w => w.source === 'health');
      const manual = (existing || []).find(w => w.source !== 'health');
      if (auto) { await sb.from('workouts').update(f).eq('id', auto.id); result.push('updated'); }
      else if (!manual) {
        await sb.from('workouts').insert({ user_id: tok.user_id, day, source: 'health', key_lifts: [], ...f });
        await log(day, { trained: true, rest_day: false });
        result.push('created');
      }
    } else {
      // Everything was last night: if this day is left with no workout, it is not a training day (as the app's move does).
      const { data: left } = await sb.from('workouts').select('id').eq('user_id', tok.user_id).eq('day', day).limit(1);
      if (!left?.length) await sb.from('daily_logs').update({ trained: false }).eq('user_id', tok.user_id).eq('day', day).eq('trained', true);
    }
  } else {
    // (Hourly mode: the calendar date's distance, as the old day sum.)
    const dist = (hourly ? hourly.distCal ?? undefined : row.distance_km) as number | undefined, mins = row.exercise_min as number | undefined;
    if (dist != null && mins != null && dist >= WALK_KM && mins >= WALK_MIN) {
      const f = { kind: mins / dist < 7.5 ? 'run' : 'walk', intensity: effort(mins / dist), duration_min: mins, distance_km: dist, active_kcal: null,
        // Day totals, not the session: the day's active energy is not attributed to the workout.
        note: `סך היום: ${dist} ק״מ · ${mins} דק׳ פעילות · ${pace(dist, mins)} (מאפליקציית הבריאות, לא אימון נפרד)` };
      const { data: existing } = await sb.from('workouts').select('id, source').eq('user_id', tok.user_id).eq('day', day).is('moved_from', null).in('kind', walkRun);
      const { data: moved } = await sb.from('workouts').select('id').eq('user_id', tok.user_id).eq('moved_from', day).eq('source', 'health').limit(1);
      const auto = (moved && moved[0]) || (existing || []).find(w => w.source === 'health');
      const manual = (existing || []).find(w => w.source !== 'health');
      if (auto) { await sb.from('workouts').update(f).eq('id', auto.id); result.push('updated'); }
      else if (!manual) {
        await sb.from('workouts').insert({ user_id: tok.user_id, day, source: 'health', key_lifts: [], ...f });
        await log(day, { trained: true, rest_day: false });
        result.push('created');
      }
    }
  }
  const workout = result.length ? result.join(', ') : null;
  return json({ ok: true, day, saved: Object.keys(row).filter(k => k !== 'user_id' && k !== 'day'), nike_km: nikeKm, workout, hours: hoursInfo });
});
