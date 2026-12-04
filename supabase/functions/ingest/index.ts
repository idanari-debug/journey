// Journey ingest: the iPhone shortcut sends the day's activity from Apple Health once a night
// (steps, active energy, walking+running distance, exercise minutes, distance, minutes and calories recorded by Nike Run Club, optional sleep).
// A real walk or run is recorded automatically as a workout:
//  - nike_km >= 1 (only distance whose source is Nike Run Club, so everyday steps never count), or
//  - with an Apple Watch: day distance >= 3 km AND >= 25 exercise minutes.
// Auth: a private token, checked against its SHA-256 hash. It can only write these fields.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
async function sha256(t: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const todayIL = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const hourIL = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false }).format(new Date())) % 24;
// His day ends at 05:00, not at midnight (decided 04.12): activity between 00:00 and 05:00 belongs to the day before.
// The shortcuts count each day 05:00-05:00, so "today" sent before 05:00 is yesterday's tail; "ג'רני אתמול" carries it.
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

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = req.headers.get('x-journey-token') || '';
  if (token.length < 20) return json({ error: 'unauthorized' }, 401);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: tok } = await sb.from('ingest_tokens').select('user_id').eq('token_hash', await sha256(token)).maybeSingle();
  if (!tok) return json({ error: 'unauthorized' }, 401);

  let body: Record<string, unknown> = {};
  const raw = await req.text();
  // TEMP diagnostics (04.12): what the shortcut actually sends. No token here; remove after the 05:00 migration.
  const peek = (v: unknown) => JSON.stringify(v).slice(0, 300);
  try { body = JSON.parse(raw); } catch { console.log('ingest-diag bad json', raw.slice(0, 600)); return json({ error: 'bad json' }, 400); }
  console.log('ingest-diag', Object.entries(body).map(([k, v]) => `${k}=${peek(v)}`).join(' | '));
  const explicitDay = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day);
  const day = explicitDay ? body.day as string : todayIL();
  // Before 05:00 a send without a day is the new calendar day's first minutes, which are still last night:
  // keep only sleep (if sent) and leave all activity to the "yesterday" send.
  const nightTail = !explicitDay && hourIL() < DAY_END_H;
  if (nightTail) for (const k of ['steps', 'active_kcal', 'distance_km', 'exercise_min', 'nike_km', 'nike_min', 'nike_kcal']) delete body[k];
  const row: Record<string, unknown> = { user_id: tok.user_id, day };
  const steps = sumOf(body.steps, num); if (steps != null && steps >= 0 && steps <= 100000) row.steps = Math.round(steps);
  const kcal = sumOf(body.active_kcal, num); if (kcal != null && kcal >= 0 && kcal <= 6000) row.active_kcal = Math.round(kcal);
  const dkm = km(body.distance_km); if (dkm != null) row.distance_km = dkm;
  const ex = sumOf(body.exercise_min, num); if (ex != null && ex >= 0 && ex <= 1000) row.exercise_min = Math.round(ex);
  const ss = toTime(body.sleep_start), se = toTime(body.sleep_end);
  if (ss && se) {
    row.sleep_start = ss; row.sleep_end = se;
    const [a, b] = [ss, se].map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; });
    let d = b - a; if (d <= 0) d += 1440; row.sleep_h = Math.round(d / 6) / 10;
  }
  const nikeKm = km(body.nike_km);
  const nm = sumOf(body.nike_min, minutes);
  const nikeMin = nm != null && nm > 0 && nm < 600 ? Math.round(nm) : null;
  const nk = sumOf(body.nike_kcal, num); const nikeKcal = nk != null && nk > 0 && nk < 3000 ? Math.round(nk) : null;
  // Nike Run Club writes its distance to Health while the iPhone counts the same walk: the shortcut's
  // "walking + running" sum then holds it twice. Remove Nike's share only when the day is clearly inflated
  // (over 1 m per step), and never below what the steps themselves walked (0.7 m per step). Steps are never touched.
  const stepsN = row.steps as number | undefined;
  if (row.distance_km != null && nikeKm != null && nikeKm > 0 && stepsN && stepsN > 0) {
    const d = row.distance_km as number;
    if (d * 1000 / stepsN > 1.0) row.distance_km = Math.round(Math.max(d - nikeKm, stepsN * 0.0007) * 100) / 100;
  }
  // Without a watch Health has no exercise minutes; the Nike session is the honest figure.
  if (row.exercise_min == null && nikeMin != null) row.exercise_min = nikeMin;
  if (nightTail && Object.keys(row).length <= 2) return json({ ok: true, day, skipped: 'before 05:00: activity belongs to yesterday' });
  if (Object.keys(row).length <= 2 && nikeKm == null) return json({ error: 'nothing to save' }, 400);
  const { error } = await sb.from('daily_logs').upsert(row, { onConflict: 'user_id,day' });
  if (error) return json({ error: error.message }, 500);

  // Automatic walk/run workout.
  let fields: Record<string, unknown> | null = null;
  const pace = (d: number, m: number) => `קצב ${Math.floor(m / d)}:${String(Math.round(((m / d) % 1) * 60)).padStart(2, '0')} לק״מ`;
  // Intensity 1-5 from pace (minutes per km): no heart rate without a watch, pace is the honest signal.
  const effort = (p: number) => p < 6.5 ? 5 : p < 7.5 ? 4 : p < 10.5 ? 4 : p < 12.5 ? 3 : 2;
  const EFF = ['', '', 'קלה', 'בינונית', 'גבוהה', 'גבוהה מאוד'];
  if (nikeKm != null && nikeKm >= NIKE_KM) {
    const p = nikeMin ? nikeMin / nikeKm : null;
    const kind = p != null && p < 7.5 ? 'run' : 'walk';
    const intensity = p != null ? effort(p) : null;
    fields = { kind, duration_min: nikeMin, distance_km: nikeKm, active_kcal: nikeKcal, intensity,
      note: `${nikeKm} ק״מ בנייקי${nikeMin ? ` · ${nikeMin} דק׳ · ${pace(nikeKm, nikeMin)}` : ''}${nikeKcal ? ` · ${nikeKcal} קק״ל` : ''}${intensity ? ` · עצימות ${EFF[intensity]}` : ''}` };
  } else {
    const dist = row.distance_km as number | undefined, mins = row.exercise_min as number | undefined;
    if (dist != null && mins != null && dist >= WALK_KM && mins >= WALK_MIN)
      fields = { kind: mins / dist < 7.5 ? 'run' : 'walk', intensity: effort(mins / dist), duration_min: mins, distance_km: dist, active_kcal: null,
        // Day totals, not the session: the day's active energy is not attributed to the workout.
        note: `סך היום: ${dist} ק״מ · ${mins} דק׳ פעילות · ${pace(dist, mins)} (מאפליקציית הבריאות, לא אימון נפרד)` };
  }
  let workout: string | null = null;
  if (fields) {
    const { data: existing } = await sb.from('workouts').select('id, source').eq('user_id', tok.user_id).eq('day', day).in('kind', ['walk', 'run', 'treadmill']);
    // A health workout he moved to another day keeps receiving this day's numbers where it now is, never a twin here.
    const { data: moved } = await sb.from('workouts').select('id, source').eq('user_id', tok.user_id).eq('moved_from', day).eq('source', 'health').limit(1);
    const auto = (moved && moved[0]) || (existing || []).find(w => w.source === 'health');
    const manual = (existing || []).find(w => w.source !== 'health');
    if (auto) { await sb.from('workouts').update(fields).eq('id', auto.id); workout = 'updated'; }
    else if (!manual) {
      await sb.from('workouts').insert({ user_id: tok.user_id, day, source: 'health', key_lifts: [], ...fields });
      await sb.from('daily_logs').update({ trained: true, rest_day: false }).eq('user_id', tok.user_id).eq('day', day);
      workout = 'created';
    }
  }
  return json({ ok: true, day, saved: Object.keys(row).filter(k => k !== 'user_id' && k !== 'day'), nike_km: nikeKm, workout });
});
