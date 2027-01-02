// Journey — data access. One in-memory store, refreshed from the cloud; every write goes straight to the cloud.
import { sb } from './auth.js';
import { iso, shiftDay, endedAt, hhmmOf, toast } from './ui.js';

export const store = {
  calc: null,
  userId: null, settings: null, logs: [], measurements: [], meals: [], fixedMeals: [],
  workouts: [], notes: [], briefings: [], photos: [], drafts: [], fixedWorkouts: [], targetHistory: [], exercises: [], loaded: false
};
const listeners = new Set();
let lastSig = '';
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(store); } catch (e) { console.error(e); } });

export async function loadAll(userId) {
  store.userId = userId;
  await flushLogs(); await flushWar();
  const since = shiftDay(iso(), -120);
  const [st, lg, ms, ml, fx, wk, nt, br, ph, dr, fw, th, ex] = await Promise.all([
    sb.from('settings').select('*').maybeSingle(),
    sb.from('daily_logs').select('*').gte('day', since).order('day'),
    sb.from('measurements').select('*').order('measured_on'),
    sb.from('meals').select('*').gte('eaten_at', since).order('eaten_at'),
    sb.from('fixed_meals').select('*').eq('active', true).order('name'),
    sb.from('workouts').select('*').gte('day', since).order('day'),
    sb.from('coach_notes').select('*').order('created_at', { ascending: false }).limit(30),
    sb.from('briefings').select('*').order('week_start', { ascending: false }).order('created_at', { ascending: false }).limit(8),
    sb.from('progress_photos').select('*').order('taken_on', { ascending: false }),
    sb.from('meal_drafts').select('*').order('day').order('created_at'),
    sb.from('fixed_workouts').select('*').eq('active', true).order('sort').order('name'),
    sb.from('target_history').select('from_day, targets').order('from_day'),
    sb.from('exercises').select('id, name, muscle, per_side, body, photo_at, active, aka, art').order('name')
  ]);
  const err = [st, lg, ms, ml, fx, wk, nt, br, ph].find(r => r.error);
  if (err) throw err.error;
  // The v43 tables and target_history (v45) never block the app: if they are missing or fail, the rest loads as before.
  const sig = JSON.stringify([st, lg, ms, ml, fx, wk, nt, br, ph, dr, fw, th, ex].map(r => r.data));
  if (store.loaded && sig === lastSig) return;
  lastSig = sig;
  store.settings = st.data || { goals: {}, targets: {} }; overlayWar();
  store.logs = lg.data.map(normLog); overlay();
  store.measurements = ms.data.map(m => ({ ...m, waist_cm: num(m.waist_cm), lower_belly_cm: num(m.lower_belly_cm), neck_cm: num(m.neck_cm), weight_kg: num(m.weight_kg) }));
  store.meals = ml.data.map(m => ({ ...m, kcal: num(m.kcal), protein: num(m.protein), carbs: num(m.carbs), fat: num(m.fat), fiber: num(m.fiber), veg_g: num(m.veg_g), kcal_low: num(m.kcal_low), kcal_high: num(m.kcal_high) }));
  store.fixedMeals = fx.data.map(m => ({ ...m, kcal: num(m.kcal), protein: num(m.protein), carbs: num(m.carbs), fat: num(m.fat), fiber: num(m.fiber), veg_g: num(m.veg_g) }));
  store.workouts = wk.data; store.notes = nt.data; store.briefings = br.data; store.photos = ph.data;
  store.drafts = dr.error ? [] : dr.data; store.fixedWorkouts = fw.error ? [] : fw.data;
  store.targetHistory = th.error ? [] : th.data;
  store.exercises = ex.error ? [] : ex.data;
  loadCalc();
  store.loaded = true;
  emit();
}

const num = (v) => v == null ? null : Number(v);

// The single calculation engine lives in the database (journey_calc). Failure here never blocks the app.
export async function loadCalc() {
  try {
    const { data, error } = await sb.rpc('journey_calc');
    if (!error && data) { store.calc = data; emit(); }
  } catch {}
}
function normLog(r) { return { ...r, sleep_h: num(r.sleep_h), weight_kg: num(r.weight_kg) }; }

export const logFor = (day) => store.logs.find(l => l.day === day) || null;
export const mealsFor = (day) => store.meals.filter(m => iso(new Date(m.eaten_at)) === day);

// Daily log. Every change is first kept on the phone (outbox), then sent; it leaves the outbox only after the cloud
// confirmed it, so a save without a connection is never lost. Only the changed fields are sent: an old copy of the row on
// the screen can no longer overwrite the steps or the workout that the iPhone sync wrote meanwhile.
const boxKey = () => `journey.outbox.${store.userId}`;
let boxMem = {};
const readBox = () => { try { return JSON.parse(localStorage.getItem(boxKey()) || '{}') || {}; } catch { return boxMem; } };
const writeBox = (b) => { boxMem = b; try { if (Object.keys(b).length) localStorage.setItem(boxKey(), JSON.stringify(b)); else localStorage.removeItem(boxKey()); } catch {} };
const overlay = () => { for (const [day, p] of Object.entries(readBox())) { const row = logFor(day); if (row) Object.assign(row, p); else store.logs.push({ day, rest_day: false, ...p }); } store.logs.sort((a, b) => a.day.localeCompare(b.day)); };
const pending = new Map(), sending = new Map();
let told = false;
async function sendDay(day) {
  while (sending.has(day)) await sending.get(day);
  const sent = readBox()[day]; if (!sent) return true;
  const job = (async () => {
    let data = null, error = null;
    try { ({ data, error } = await sb.from('daily_logs').upsert({ ...sent, user_id: store.userId, day }, { onConflict: 'user_id,day' }).select().single()); }
    catch (e) { error = e; }
    // A value the database refuses would block the queue forever, so only that kind of failure is dropped, and said aloud.
    const refused = !!error && /^2[23]/.test(String(error.code || ''));
    if (!error || refused) {
      const b = readBox(), left = { ...(b[day] || {}) };
      for (const k of Object.keys(sent)) if (JSON.stringify(left[k]) === JSON.stringify(sent[k])) delete left[k];
      if (Object.keys(left).length) b[day] = left; else delete b[day];
      writeBox(b);
      const row = logFor(day); if (!error && data && row) Object.assign(row, normLog(data), left);
    }
    if (refused) toast('הערך לא נשמר. בדוק אותו ונסה שוב', true);
    else if (error) { if (!told) { told = true; toast('אין חיבור. נשמר בטלפון ויעלה לבד'); } }
    else told = false;
    return !error;
  })();
  sending.set(day, job);
  try { return await job; } finally { sending.delete(day); }
}
export async function flushLogs() { if (!store.userId) return; for (const day of Object.keys(readBox())) if (!pending.has(day) && !(await sendDay(day))) break; }
addEventListener('online', () => { flushLogs(); });
setInterval(() => { if (document.visibilityState === 'visible') flushLogs(); }, 30000);
export function patchLog(day, patch) {
  let row = logFor(day);
  if (!row) { row = { day, rest_day: false }; store.logs.push(row); store.logs.sort((a, b) => a.day.localeCompare(b.day)); }
  Object.assign(row, patch);
  const b = readBox(); b[day] = { ...(b[day] || {}), ...patch }; writeBox(b);
  emit();
  clearTimeout(pending.get(day));
  return new Promise((resolve) => {
    pending.set(day, setTimeout(async () => { pending.delete(day); resolve(await sendDay(day)); }, 450));
  });
}

export async function addMeal(meal) {
  const { data, error } = await sb.from('meals').insert({ ...meal, user_id: store.userId }).select().single();
  if (error) throw error;
  store.meals.push({ ...data, kcal: num(data.kcal), protein: num(data.protein), carbs: num(data.carbs), fat: num(data.fat), fiber: num(data.fiber), veg_g: num(data.veg_g), kcal_low: num(data.kcal_low), kcal_high: num(data.kcal_high) });
  store.meals.sort((a, b) => a.eaten_at.localeCompare(b.eaten_at));
  emit(); return data;
}
export async function deleteMeal(id) {
  const { error } = await sb.from('meals').delete().eq('id', id);
  if (error) throw error;
  store.meals = store.meals.filter(m => m.id !== id); emit();
}
export async function updateMeal(id, patch) {
  const { data, error } = await sb.from('meals').update(patch).eq('id', id).select().single();
  if (error) throw error;
  const m = store.meals.find(x => x.id === id);
  if (m) Object.assign(m, { ...data, kcal: num(data.kcal), protein: num(data.protein), carbs: num(data.carbs), fat: num(data.fat), fiber: num(data.fiber), veg_g: num(data.veg_g), kcal_low: num(data.kcal_low), kcal_high: num(data.kcal_high) });
  emit(); return data;
}
export async function updateFixedMeal(id, patch) {
  const { data, error } = await sb.from('fixed_meals').update(patch).eq('id', id).select().single();
  if (error) throw error;
  const f = store.fixedMeals.find(x => x.id === id);
  if (f) Object.assign(f, { ...data, kcal: num(data.kcal), protein: num(data.protein), carbs: num(data.carbs), fat: num(data.fat), fiber: num(data.fiber), veg_g: num(data.veg_g) });
  emit(); return data;
}
export async function removeFixedMeal(id) {
  const { error } = await sb.from('fixed_meals').update({ active: false }).eq('id', id);
  if (error) throw error;
  store.fixedMeals = store.fixedMeals.filter(x => x.id !== id); emit();
}
export async function addFixedMeal(m) {
  const { data, error } = await sb.from('fixed_meals').insert({ ...m, user_id: store.userId }).select().single();
  if (error) throw error;
  store.fixedMeals.push({ ...data, kcal: num(data.kcal), protein: num(data.protein), carbs: num(data.carbs), fat: num(data.fat), fiber: num(data.fiber), veg_g: num(data.veg_g) }); emit(); return data;
}
export async function addMeasurement(m) {
  const { data, error } = await sb.from('measurements').upsert({ ...m, user_id: store.userId }, { onConflict: 'user_id,measured_on,take' }).select().single();
  if (error) throw error;
  store.measurements = store.measurements.filter(x => !(x.measured_on === data.measured_on && x.take === data.take));
  store.measurements.push({ ...data, waist_cm: num(data.waist_cm), lower_belly_cm: num(data.lower_belly_cm), neck_cm: num(data.neck_cm), weight_kg: num(data.weight_kg) });
  store.measurements.sort((a, b) => a.measured_on.localeCompare(b.measured_on) || a.take - b.take);
  emit(); loadCalc(); return data;
}
// Correct a past measurement. The old value stays in the note, so nothing is lost.
export async function fixMeasurement(id, patch) {
  const m = store.measurements.find(x => x.id === id); if (!m) throw new Error('missing');
  const { data, error } = await sb.from('measurements').update(patch).eq('id', id).eq('user_id', store.userId).select().single();
  if (error) throw error;
  Object.assign(m, { ...data, waist_cm: num(data.waist_cm), lower_belly_cm: num(data.lower_belly_cm), neck_cm: num(data.neck_cm), weight_kg: num(data.weight_kg) });
  emit(); loadCalc(); return m;
}
// The treadmill steps the iPhone missed are computed by the database after a treadmill workout changes; read them back.
// A treadmill workout, or a workout with a treadmill walk inside it (v50).
const onTread = (w) => w.kind === 'treadmill' || (Array.isArray(w.sets_log) && w.sets_log.some(e => e.tm));
async function refreshTread(...days) {
  try {
    const { data, error } = await sb.from('daily_logs').select('day, tread_steps, tread_km').in('day', [...new Set(days)]);
    if (error) return;
    for (const r of data) {
      const row = logFor(r.day);
      if (row) Object.assign(row, r); else store.logs.push({ rest_day: false, ...r });
    }
    store.logs.sort((a, b) => a.day.localeCompare(b.day));
  } catch {}
}
export async function addWorkout(w) {
  const { data, error } = await sb.from('workouts').insert({ ...w, user_id: store.userId }).select().single();
  if (error) throw error;
  store.workouts.push(data);
  if (onTread(data)) await refreshTread(data.day);
  emit(); return data;
}
// A row that was made on the phone (v47). The id comes from the phone, so sending it twice changes the same row, never adds one.
export async function addNew(table, row) {
  const { data, error } = await sb.from(table).upsert({ ...row, user_id: store.userId }, { onConflict: 'id' }).select().single();
  if (error) throw error;
  const list = table === 'exercises' ? store.exercises : store.workouts, i = list.findIndex(x => x.id === data.id);
  if (i >= 0) list[i] = data; else list.push(data);
  list.sort((a, b) => String(a.day || a.name).localeCompare(String(b.day || b.name)));
  if (table === 'workouts' && onTread(data)) await refreshTread(data.day);
  emit(); return data;
}
// Edit a workout he already logged. The coach's reading (insights, key_lifts) is cleared so the next briefing reads
// the corrected text again instead of the old one.
export async function updateWorkout(id, patch) {
  const w = store.workouts.find(x => x.id === id); if (!w) throw new Error('missing');
  const wasTread = onTread(w);
  // A live workout keeps its numbers as long as its text was not rewritten; a rewritten text becomes the only truth.
  const same = w.sets_log && patch.note === w.note && patch.kind === w.kind;
  const reset = same ? { insights: null } : { insights: null, key_lifts: [] };
  if (w.sets_log) {
    // Rewritten text: the lifts are read from it again, but a treadmill walk still named in it keeps counting for the steps.
    let log = same ? w.sets_log : patch.kind === w.kind ? w.sets_log.filter(e => e.c && String(patch.note || '').includes(e.n)) : [];
    const changed = (k) => k in patch && Number(patch[k] || 0) !== Number(w[k] || 0);
    if (w.kind === 'treadmill' && (changed('duration_min') || changed('distance_km'))) log = []; // the row's own numbers count now
    const by = patch.ended_at && w.ended_at ? Date.parse(patch.ended_at) - Date.parse(w.ended_at) : 0; // the hour moved: its walks move with it
    if (by) log = log.map(e => e.at ? { ...e, at: new Date(Date.parse(e.at) + by).toISOString() } : e);
    reset.sets_log = log.length ? log : null;
  }
  const { data, error } = await sb.from('workouts').update({ ...patch, ...reset }).eq('id', id).eq('user_id', store.userId).select().single();
  if (error) throw error;
  Object.assign(w, data);
  if (wasTread || onTread(w)) await refreshTread(w.day);
  emit(); loadCalc(); return w;
}
export async function deleteWorkout(id) {
  const w = store.workouts.find(x => x.id === id); if (!w) return;
  const { error } = await sb.from('workouts').delete().eq('id', id).eq('user_id', store.userId);
  if (error) throw error;
  store.workouts = store.workouts.filter(x => x.id !== id);
  if (onTread(w)) await refreshTread(w.day);
  if (!store.workouts.some(x => x.day === w.day)) patchLog(w.day, { trained: false });
  emit(); loadCalc();
}
// Move a workout to another day (e.g. a night walk that belongs to the day before). moved_from keeps the day it was
// recorded on, so the iPhone sync updates it where it now is instead of creating it again there.
export async function moveWorkout(id, toDay) {
  const w = store.workouts.find(x => x.id === id); if (!w || w.day === toDay) return w;
  const from = w.day;
  // The clock time of a treadmill workout moves with it, so it is compared with the phone's hours of the right day.
  const moved = w.ended_at ? { ended_at: endedAt(toDay, hhmmOf(w.ended_at)) || w.ended_at } : {};
  if (onTread(w) && w.sets_log) moved.sets_log = w.sets_log.map(e => e.at ? { ...e, at: endedAt(toDay, hhmmOf(e.at)) || e.at } : e);
  const { data, error } = await sb.from('workouts').update({ day: toDay, moved_from: w.moved_from || from, ...moved }).eq('id', id).eq('user_id', store.userId).select().single();
  if (error) throw error;
  Object.assign(w, data);
  if (onTread(w)) await refreshTread(from, toDay);
  patchLog(toDay, { trained: true, rest_day: false });
  if (!store.workouts.some(x => x.day === from)) patchLog(from, { trained: false });
  emit(); loadCalc(); return w;
}
export async function addNote(n) {
  const { data, error } = await sb.from('coach_notes').insert({ ...n, user_id: store.userId }).select().single();
  if (error) throw error;
  store.notes.unshift(data); emit(); return data;
}
export async function saveSettings(patch) {
  Object.assign(store.settings, patch);
  const { data, error } = await sb.from('settings').upsert({ user_id: store.userId, height_cm: store.settings.height_cm, plate_cm: store.settings.plate_cm, goals: store.settings.goals, targets: store.settings.targets }).select().single();
  if (error) throw error;
  store.settings = data; emit();
}
// War mode lives in goals.war. The goals are read fresh and only that key is replaced, so nothing the coach wrote is overwritten.
// The day's choices (kind of day, sleep blocks) are kept on the phone first and sent after, like the daily log: a tap answers
// at once, and nothing is lost without a connection.
const warKey = () => `journey.warbox.${store.userId}`;
let warMem = {}, warT = 0, warBusy = null;
const readWar = () => { try { return JSON.parse(localStorage.getItem(warKey()) || '{}') || {}; } catch { return warMem; } };
const writeWar = (b) => { warMem = b; try { if (Object.keys(b).length) localStorage.setItem(warKey(), JSON.stringify(b)); else localStorage.removeItem(warKey()); } catch {} };
const mergeWar = (war, box) => { for (const [day, p] of Object.entries(box)) { const w = war.find(x => x.from <= day && (!x.to || day <= x.to)); if (w) { w.days = w.days || {}; w.days[day] = { ...w.days[day], ...p }; } } return war; };
const overlayWar = () => { const w = store.settings?.goals?.war; if (Array.isArray(w)) mergeWar(w, readWar()); };
export function patchWar(day, patch) {
  const b = readWar(); b[day] = { ...(b[day] || {}), ...patch }; writeWar(b);
  overlayWar(); emit(); clearTimeout(warT); warT = setTimeout(flushWar, 600);
}
export function flushWar() {
  if (!store.userId || !Object.keys(readWar()).length) return Promise.resolve(true);
  return warBusy || (warBusy = (async () => {
    const sent = readWar();
    try { await saveWar(war => mergeWar(war, sent)); } catch { return false; }
    const b = readWar();
    for (const [day, p] of Object.entries(sent)) { for (const k of Object.keys(p)) if (b[day] && JSON.stringify(b[day][k]) === JSON.stringify(p[k])) delete b[day][k]; if (b[day] && !Object.keys(b[day]).length) delete b[day]; }
    writeWar(b); return true;
  })().finally(() => { warBusy = null; }));
}
addEventListener('online', () => { flushWar(); });
setInterval(() => { if (document.visibilityState === 'visible') flushWar(); }, 30000);
export async function saveWar(change) {
  const { data: cur, error: e1 } = await sb.from('settings').select('goals').eq('user_id', store.userId).single();
  if (e1) throw e1;
  const goals = cur.goals || {}, war = change(structuredClone(Array.isArray(goals.war) ? goals.war : []));
  const { data, error } = await sb.from('settings').update({ goals: { ...goals, war } }).eq('user_id', store.userId).select().single();
  if (error) throw error;
  store.settings = data; overlayWar(); emit();
}
export async function addPhotoRow(r) {
  const { data, error } = await sb.from('progress_photos').insert({ ...r, user_id: store.userId }).select().single();
  if (error) throw error;
  store.photos.unshift(data); emit(); return data;
}
// ---------- meals waiting for analysis (v43) ----------
// When the meal station cannot run (his Claude quota is out), the meal is kept as a short description on its real day
// and meal, and completed later: the analysed item lands on that day, and the draft is removed.
export const draftsFor = (day) => store.drafts.filter(d => d.day === day);
export async function addDraft(d) {
  const { data, error } = await sb.from('meal_drafts').insert({ ...d, user_id: store.userId }).select().single();
  if (error) throw error;
  store.drafts.push(data); store.drafts.sort((a, b) => a.day.localeCompare(b.day) || a.created_at.localeCompare(b.created_at));
  // A day with a meal still waiting is not complete. It is marked partial (so the cloud engine and the coach skip it,
  // the same as the app) until the draft is done; then the "רשמת הכול?" question opens again for that day.
  if (logFor(d.day)?.day_complete !== false) patchLog(d.day, { day_complete: false });
  emit(); return data;
}
export async function deleteDraft(id) {
  const { error } = await sb.from('meal_drafts').delete().eq('id', id).eq('user_id', store.userId);
  if (error) throw error;
  const d = store.drafts.find(x => x.id === id);
  store.drafts = store.drafts.filter(x => x.id !== id);
  if (d && !store.drafts.some(x => x.day === d.day) && logFor(d.day)?.day_complete === false) patchLog(d.day, { day_complete: null });
  emit();
}

// ---------- fixed workouts (v43): a saved routine he can log in one tap and fine-tune each time ----------
const cleanParts = (parts) => (Array.isArray(parts) ? parts : []).map(p => ({ n: String(p?.n || '').trim().slice(0, 60), d: String(p?.d || '').trim().slice(0, 80) })).filter(p => p.n).slice(0, 30);
export async function addFixedWorkout(w) {
  const sort = Math.max(0, ...store.fixedWorkouts.map(x => Number(x.sort) || 0)) + 1;
  const { data, error } = await sb.from('fixed_workouts').insert({ ...w, parts: cleanParts(w.parts), sort, user_id: store.userId }).select().single();
  if (error) throw error;
  store.fixedWorkouts.push(data); emit(); return data;
}
export async function updateFixedWorkout(id, patch) {
  const body = { ...patch }; if ('parts' in body) body.parts = cleanParts(body.parts);
  const { data, error } = await sb.from('fixed_workouts').update(body).eq('id', id).eq('user_id', store.userId).select().single();
  if (error) throw error;
  const f = store.fixedWorkouts.find(x => x.id === id); if (f) Object.assign(f, data);
  emit(); return data;
}
export async function removeFixedWorkout(id) {
  const { error } = await sb.from('fixed_workouts').update({ active: false }).eq('id', id).eq('user_id', store.userId);
  if (error) throw error;
  store.fixedWorkouts = store.fixedWorkouts.filter(x => x.id !== id); emit();
}
export { sb };
