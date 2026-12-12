// Journey — data access. One in-memory store, refreshed from the cloud; every write goes straight to the cloud.
import { sb } from './auth.js';
import { iso, shiftDay } from './ui.js';

export const store = {
  calc: null,
  userId: null, settings: null, logs: [], measurements: [], meals: [], fixedMeals: [],
  workouts: [], notes: [], briefings: [], photos: [], loaded: false
};
const listeners = new Set();
let lastSig = '';
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(store); } catch (e) { console.error(e); } });

export async function loadAll(userId) {
  store.userId = userId;
  const since = shiftDay(iso(), -120);
  const [st, lg, ms, ml, fx, wk, nt, br, ph] = await Promise.all([
    sb.from('settings').select('*').maybeSingle(),
    sb.from('daily_logs').select('*').gte('day', since).order('day'),
    sb.from('measurements').select('*').order('measured_on'),
    sb.from('meals').select('*').gte('eaten_at', since).order('eaten_at'),
    sb.from('fixed_meals').select('*').eq('active', true).order('name'),
    sb.from('workouts').select('*').gte('day', since).order('day'),
    sb.from('coach_notes').select('*').order('created_at', { ascending: false }).limit(30),
    sb.from('briefings').select('*').order('week_start', { ascending: false }).order('created_at', { ascending: false }).limit(8),
    sb.from('progress_photos').select('*').order('taken_on', { ascending: false })
  ]);
  const err = [st, lg, ms, ml, fx, wk, nt, br, ph].find(r => r.error);
  if (err) throw err.error;
  const sig = JSON.stringify([st, lg, ms, ml, fx, wk, nt, br, ph].map(r => r.data));
  if (store.loaded && sig === lastSig) return;
  lastSig = sig;
  store.settings = st.data || { goals: {}, targets: {} };
  store.logs = lg.data.map(normLog);
  store.measurements = ms.data.map(m => ({ ...m, waist_cm: num(m.waist_cm), lower_belly_cm: num(m.lower_belly_cm), neck_cm: num(m.neck_cm), weight_kg: num(m.weight_kg) }));
  store.meals = ml.data.map(m => ({ ...m, kcal: num(m.kcal), protein: num(m.protein), carbs: num(m.carbs), fat: num(m.fat), fiber: num(m.fiber), veg_g: num(m.veg_g), kcal_low: num(m.kcal_low), kcal_high: num(m.kcal_high) }));
  store.fixedMeals = fx.data.map(m => ({ ...m, kcal: num(m.kcal), protein: num(m.protein), carbs: num(m.carbs), fat: num(m.fat), fiber: num(m.fiber), veg_g: num(m.veg_g) }));
  store.workouts = wk.data; store.notes = nt.data; store.briefings = br.data; store.photos = ph.data;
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

// Daily log: merge a patch and upsert. Debounced per day so rapid taps make one request.
const pending = new Map();
export function patchLog(day, patch) {
  let row = logFor(day);
  if (!row) { row = { day, rest_day: false }; store.logs.push(row); store.logs.sort((a, b) => a.day.localeCompare(b.day)); }
  Object.assign(row, patch);
  emit();
  clearTimeout(pending.get(day));
  return new Promise((resolve) => {
    pending.set(day, setTimeout(async () => {
      pending.delete(day);
      const { id, created_at, updated_at, ...rest } = row;
      const { data, error } = await sb.from('daily_logs').upsert({ ...rest, user_id: store.userId, day }, { onConflict: 'user_id,day' }).select().single();
      if (!error && data) Object.assign(row, normLog(data));
      resolve(!error);
    }, 450));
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
export async function addWorkout(w) {
  const { data, error } = await sb.from('workouts').insert({ ...w, user_id: store.userId }).select().single();
  if (error) throw error;
  store.workouts.push(data); emit(); return data;
}
// Edit a workout he already logged. The coach's reading (insights, key_lifts) is cleared so the next briefing reads
// the corrected text again instead of the old one.
export async function updateWorkout(id, patch) {
  const w = store.workouts.find(x => x.id === id); if (!w) throw new Error('missing');
  const { data, error } = await sb.from('workouts').update({ ...patch, insights: null, key_lifts: [] }).eq('id', id).eq('user_id', store.userId).select().single();
  if (error) throw error;
  Object.assign(w, data); emit(); loadCalc(); return w;
}
export async function deleteWorkout(id) {
  const w = store.workouts.find(x => x.id === id); if (!w) return;
  const { error } = await sb.from('workouts').delete().eq('id', id).eq('user_id', store.userId);
  if (error) throw error;
  store.workouts = store.workouts.filter(x => x.id !== id);
  if (!store.workouts.some(x => x.day === w.day)) patchLog(w.day, { trained: false });
  emit(); loadCalc();
}
// Move a workout to another day (e.g. a night walk that belongs to the day before). moved_from keeps the day it was
// recorded on, so the iPhone sync updates it where it now is instead of creating it again there.
export async function moveWorkout(id, toDay) {
  const w = store.workouts.find(x => x.id === id); if (!w || w.day === toDay) return w;
  const from = w.day;
  const { data, error } = await sb.from('workouts').update({ day: toDay, moved_from: w.moved_from || from }).eq('id', id).eq('user_id', store.userId).select().single();
  if (error) throw error;
  Object.assign(w, data);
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
export async function addPhotoRow(r) {
  const { data, error } = await sb.from('progress_photos').insert({ ...r, user_id: store.userId }).select().single();
  if (error) throw error;
  store.photos.unshift(data); emit(); return data;
}
export { sb };
