// Journey — push notifications. Called every 15 minutes by pg_cron (secret header), or by the app itself
// (user JWT) to send a test. Slots are in Israel time and sent at most once a day each (notify_log).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { sendPush } from './webpush.js';

const TZ = 'Asia/Jerusalem';
const APP = 'https://idanari-debug.github.io/journey/';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

function local(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute), dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
const dayOf = (ts: string) => local(new Date(ts)).day;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const at = (h: number, m = 0) => h * 60 + m;
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

async function secrets() {
  const { data } = await db.from('app_secrets').select('key,value');
  return Object.fromEntries((data || []).map(r => [r.key, r.value]));
}

async function pushTo(userId: string, payload: Record<string, unknown>, S: Record<string, string>) {
  const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', userId);
  let ok = 0; const statuses: (number | string)[] = [];
  for (const s of subs || []) {
    try {
      const st = await sendPush(s, payload, { jwk: JSON.parse(S.vapid_jwk), pub: S.vapid_pub, subject: APP });
      statuses.push(st);
      if (st === 404 || st === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
      else if (st < 300) ok++;
      else console.log('push status', st);
    } catch (e) { statuses.push('error'); console.log('push error', String(e)); }
  }
  return { subs: subs?.length || 0, ok, statuses };
}

// Claim a slot for today; true only the first time.
async function claim(userId: string, day: string, slot: string) {
  const { data, error } = await db.from('notify_log').upsert({ user_id: userId, day, slot }, { onConflict: 'user_id,day,slot', ignoreDuplicates: true }).select();
  return !error && (data?.length || 0) > 0;
}

async function dueFor(userId: string, L: ReturnType<typeof local>) {
  const out: { slot: string; title: string; body: string; url: string }[] = [];
  const Y = local(new Date(Date.now() - 24 * 3600e3)).day;
  const [{ data: st }, { data: log }, { data: ms }, { data: lastM }, { data: wk }, { data: ylog }] = await Promise.all([
    db.from('settings').select('goals,targets').eq('user_id', userId).maybeSingle(),
    db.from('daily_logs').select('*').eq('user_id', userId).eq('day', L.day).maybeSingle(),
    db.from('meals').select('kcal,protein,eaten_at').eq('user_id', userId).gte('eaten_at', new Date(Date.now() - 48 * 3600e3).toISOString()),
    db.from('measurements').select('measured_on').eq('user_id', userId).order('measured_on', { ascending: false }).limit(1),
    db.from('workouts').select('kind').eq('user_id', userId).eq('day', L.day),
    db.from('daily_logs').select('day_complete,steps').eq('user_id', userId).eq('day', Y).maybeSingle()
  ]);
  const goals = st?.goals || {}, T = { kcal_lo: 2200, kcal_hi: 2400, protein_lo: 140, ...(st?.targets || {}) };
  const meals = (ms || []).filter(m => dayOf(m.eaten_at) === L.day);
  const kcal = meals.reduce((s, m) => s + Number(m.kcal || 0), 0), prot = meals.reduce((s, m) => s + Number(m.protein || 0), 0);
  // Weighing: no fixed days, N per Sunday-Saturday week (default 4). Remind only when today is needed to reach N.
  // Morning reminders start at 08:30 (his choice, 22.12).
  if (L.min >= at(8, 30) && L.min < at(11) && log?.weight_kg == null) {
    const per = Number(goals.weigh_per_week) || 4;
    const sun = local(new Date(Date.now() - L.dow * 24 * 3600e3)).day;
    const { count } = await db.from('daily_logs').select('day', { count: 'exact', head: true }).eq('user_id', userId).gte('day', sun).lte('day', L.day).not('weight_kg', 'is', null);
    const missing = Math.max(0, per - (count || 0)), left = 7 - L.dow;
    if (missing > 0 && missing >= left)
      out.push({ slot: 'weigh', title: 'שקילה', body: missing > left ? `השבוע ${count || 0} מתוך ${per}. כל שקילה מחדדת את החישוב של ראשון. לפני אוכל, אחרי שירותים.` : `השבוע ${count || 0} מתוך ${per}. בלי היום לא תגיע ל־${per}. לפני אוכל, אחרי שירותים.`, url: '#today' });
  }

  const last = lastM?.[0]?.measured_on;
  // Yesterday not closed: one gentle morning reminder (the app lets him close it until midnight).
  const yMeals = (ms || []).filter(m => dayOf(m.eaten_at) === Y).length;
  if (L.min >= at(8, 45) && L.min < at(12) && ylog?.day_complete == null && (yMeals || ylog))
    out.push({ slot: 'close_y', title: 'אתמול עוד פתוח', body: yMeals ? `נרשמו אתמול ${yMeals} ארוחות. רשמת הכול? אפשר לסגור עד חצות.` : 'אתמול לא נסגר. אפשר להשלים ולסגור עד חצות.', url: '#close' });
  // Watchdog: yesterday's phone data never arrived (the shortcut normally fills it on the first WhatsApp open).
  if (L.min >= at(10) && L.min < at(11) && ylog?.steps == null)
    out.push({ slot: 'sync_y', title: 'נתוני אתמול לא הגיעו', body: 'הצעדים והאימון של אתמול לא נקלטו מהאייפון. פתיחה של וואטסאפ, או הרצה של "ג׳רני אתמול", משלימה אותם.', url: '#today' });
  // Weekly measurement: Sunday morning (and once more on Monday if missed) when this week has no measurement yet.
  const weekSun = local(new Date(Date.now() - L.dow * 24 * 3600e3)).day;
  if (L.min >= at(8, 30) && L.min < at(12) && L.dow <= 1 && (!last || last < weekSun))
    out.push({ slot: 'measure', title: 'המדידה השבועית', body: 'דקה אחת עם מטר: מותניים ובטן תחתונה. זה מה שמזיז אותך במסלול.', url: '#measure' });

  if (L.min >= at(19) && L.min < at(20, 30)) {
    const kLeft = T.kcal_hi - kcal, pLeft = T.protein_lo - prot;
    let body: string;
    if (!meals.length) body = 'עוד לא נרשם אוכל היום. לפני ארוחת הערב, כדאי לרשום את מה שכבר נאכל.';
    else if (kLeft < 0) body = `עברת את היעד בכ-${fmt(-kLeft)} קק״ל. ארוחת ערב קלה של חלבון וירקות, ומחר ממשיכים כרגיל.`;
    else body = `נשארו כ-${fmt(kLeft)} קק״ל${pLeft > 0 ? ` וחסרים ${fmt(pLeft)} ג׳ חלבון` : ', והחלבון כבר ביעד'}. ההצעה לארוחת הערב מחכה באפליקציה.`;
    const extra = [!(wk?.length) && !log?.rest_day && !log?.trained ? 'אימון עוד לא נרשם' : '', log?.creatine !== true ? 'קריאטין' : ''].filter(Boolean);
    out.push({ slot: 'evening', title: 'לפני ארוחת הערב', body: body + (extra.length ? ` · עוד פתוח: ${extra.join(', ')}` : ''), url: '#evening' });
  }

  // Water: no nagging during the day; one reminder at 23:00 only if the day is under the goal.
  const wGoal = Math.round(Number(T.water_l || 3) * 1000), wNow = Number(log?.water_ml || 0);
  if (L.min >= at(23) && L.min < at(23, 30) && wNow < wGoal)
    out.push({ slot: 'water', title: 'מים', body: wNow ? `נרשמו ${(wNow / 1000).toFixed(1)} ליטר מתוך ${(wGoal / 1000).toFixed(1)}. אם שתית ולא רשמת, לחיצה על כרטיס המים מתקנת.` : `עוד לא נרשמו מים היום. אם שתית, לחיצה על כרטיס המים פותחת את הבקבוק.`, url: '#today' });
  if (L.min >= at(21, 30) && L.min < at(23, 30) && log?.day_complete == null)
    out.push({ slot: 'close', title: 'סגירת היום', body: meals.length ? `נרשמו ${meals.length} ארוחות היום. זה הכול? אישור אחד עוזר לכיול להיות מדויק.` : 'עוד לא נרשם אוכל היום. כמה שניות של רישום שומרות על הכיול מדויק.', url: '#close' });
  return out;
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const S = await secrets();
  const L = local();
  // App test: the signed-in user asks for a test push to their own devices.
  const auth = req.headers.get('Authorization') || '';
  if (req.headers.get('x-cron-secret') !== S.cron_secret) {
    if (!auth.startsWith('Bearer ')) return new Response('forbidden', { status: 403, headers: CORS });
    const { data: u } = await db.auth.getUser(auth.slice(7));
    if (!u?.user) return new Response('forbidden', { status: 403, headers: CORS });
    const r = await pushTo(u.user.id, { title: 'ג׳רני', body: 'ההתראות פועלות. תזכורות יגיעו רק כשיש מה לעשות.', tag: 'test', url: '#today' }, S);
    return Response.json(r, { headers: CORS });
  }
  const { data: users } = await db.from('push_subscriptions').select('user_id');
  const sent: unknown[] = [];
  for (const uid of [...new Set((users || []).map(u => u.user_id))]) {
    for (const n of await dueFor(uid, L)) {
      if (!(await claim(uid, L.day, n.slot))) continue;
      const r = await pushTo(uid, { title: n.title, body: n.body, tag: n.slot, url: n.url }, S);
      // Delivery record: what Apple's push service answered, so a missing reminder can be traced.
      await db.from('notify_log').update({ result: r }).eq('user_id', uid).eq('day', L.day).eq('slot', n.slot);
      sent.push({ slot: n.slot, ...r });
    }
  }
  return Response.json({ at: L, sent });
});
