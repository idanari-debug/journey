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
const km = (v: unknown) => { let k = num(v); if (k != null && k > 100 && k < 100000) k = k / 1000; return k != null && k >= 0 && k <= 100 ? Math.round(k * 100) / 100 : null; };

const WALK_KM = 3, WALK_MIN = 25, NIKE_KM = 1;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const token = req.headers.get('x-journey-token') || '';
  if (token.length < 20) return json({ error: 'unauthorized' }, 401);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: tok } = await sb.from('ingest_tokens').select('user_id').eq('token_hash', await sha256(token)).maybeSingle();
  if (!tok) return json({ error: 'unauthorized' }, 401);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const day = typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : todayIL();
  const row: Record<string, unknown> = { user_id: tok.user_id, day };
  const steps = num(body.steps); if (steps != null && steps >= 0 && steps <= 100000) row.steps = Math.round(steps);
  const kcal = num(body.active_kcal); if (kcal != null && kcal >= 0 && kcal <= 6000) row.active_kcal = Math.round(kcal);
  const dkm = km(body.distance_km); if (dkm != null) row.distance_km = dkm;
  const ex = num(body.exercise_min); if (ex != null && ex >= 0 && ex <= 1000) row.exercise_min = Math.round(ex);
  const ss = toTime(body.sleep_start), se = toTime(body.sleep_end);
  if (ss && se) {
    row.sleep_start = ss; row.sleep_end = se;
    const [a, b] = [ss, se].map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; });
    let d = b - a; if (d <= 0) d += 1440; row.sleep_h = Math.round(d / 6) / 10;
  }
  const nikeKm = km(body.nike_km);
  // Minutes; a shortcut that sums sample durations may send seconds instead.
  let nm = num(body.nike_min); if (nm != null && nm >= 600 && nm < 36000) nm = nm / 60;
  const nikeMin = nm != null && nm > 0 && nm < 600 ? Math.round(nm) : null;
  const nk = num(body.nike_kcal); const nikeKcal = nk != null && nk > 0 && nk < 3000 ? Math.round(nk) : null;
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
    const auto = (existing || []).find(w => w.source === 'health');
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
