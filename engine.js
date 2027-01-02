// Journey — deterministic calculation engine. Every number that drives a decision comes from here, not from AI.
import { store, logFor, mealsFor } from './data.js';
import { iso, shiftDay, daysBetween } from './ui.js';

export const REGIONS = [
  { key: 'coast', name: 'החוף', from: 0, img: 'assets/world/1-coast.jpg' },
  { key: 'hills', name: 'הגבעות', from: 2, img: 'assets/world/2-hills.jpg' },
  { key: 'crater', name: 'המכתש', from: 6, img: 'assets/world/3-crater.jpg' },
  { key: 'summit', name: 'הפסגה', from: 9, img: 'assets/world/4-summit.jpg' }
];
// Which region a station belongs to. Follows the illustrated map (stations evenly spaced along its road).
// Display only: the index and the station thresholds (every 100/12 points) never depend on it.
export const regionOfStation = (s) => s >= REGIONS[3].from ? 3 : s >= REGIONS[2].from ? 2 : s >= REGIONS[1].from ? 1 : 0;
export const STATIONS = 12;
const W = { waist: 0.40, belly: 0.25, weight: 0.20, bf: 0.15 };

export const goals = () => {
  const g = store.settings?.goals || {};
  return {
    // Personal numbers live only in the cloud settings (behind sign-in), never in this public code.
    // These neutral placeholders are used only for the instant before settings load.
    start: g.start || { date: '2026-01-01', weight: 80, waist: 90, belly: 95 },
    goal: g.goal || { waist: 80, belly: 85, weight_lo: 70, weight_hi: 75, bf: 15 },
    weighDays: g.weigh_days || [0, 3, 5]
  };
};
export const targets = () => ({ kcal_lo: 2200, kcal_hi: 2400, protein_lo: 140, protein_hi: 170, steps: 7500, sleep_h: 7.5, water_l: 3, bottle_ml: 750, ...(store.settings?.targets || {}) });
// The targets that were in force on a given day (v45), so a past day keeps the score it earned when the coach moves the targets.
// Today, and anything the history does not cover, uses the live targets. Same rule as journey_day_scores in the database.
export function targetsOn(day) {
  const live = targets(), H = store.targetHistory || [];
  const h = day >= iso() || !H.length ? null : [...H].reverse().find(x => x.from_day <= day) || H[0];
  return warTargets(day, h ? { ...live, ...(h.targets || {}) } : live);
}

// ---------- war mode (v52) ----------
// goals.war = [{ from, to, days: { day: { lv: 'g'|'y'|'r', sl: [{ m: minutes, s?, e? }] } } }]. An open period has to = null.
// sl (v53) = the sleep of the last 24 hours in blocks. The total is also saved as sleep_h, so the coach reads the same number.
// It is a layer on top: the saved targets never change, and every day outside a period is computed exactly as before.
export const WAR_SHORT_GOAL = 2;
export const warPeriod = (day = iso()) => { const a = store.settings?.goals?.war; return (Array.isArray(a) && a.find(p => p.from <= day && (!p.to || day <= p.to))) || null; };
export function warDay(day = iso()) {
  const p = warPeriod(day); if (!p) return null;
  const x = p.days?.[day] || {}, l = logFor(day) || {};
  const night = l.sleep_start && l.sleep_end ? sleepHours(l.sleep_start, l.sleep_end) : l.sleep_h ?? null;
  // A night logged the regular way, or a nap from v52, is shown as blocks too.
  const old = [...(night > 0 ? [{ m: Math.round(night * 60), ...(l.sleep_start && l.sleep_end ? { s: l.sleep_start.slice(0, 5), e: l.sleep_end.slice(0, 5) } : {}) }] : []), ...(Number(x.nap) > 0 ? [{ m: Number(x.nap) }] : [])];
  const blocks = Array.isArray(x.sl) ? x.sl : old, known = Array.isArray(x.sl) || night != null || old.length > 0;
  const min = blocks.reduce((a, b) => a + (Number(b.m) || 0), 0), sleep = known ? Math.round(min / 6) / 10 : null;
  // Without his own choice the sleep decides; before it is logged the day is treated as a middle one.
  const auto = !known ? 'y' : min < 240 ? 'r' : min < 360 ? 'y' : 'g', chosen = ['g', 'y', 'r'].includes(x.lv);
  return { lv: chosen ? x.lv : auto, auto, chosen, known, blocks, min, sleep, n: daysBetween(p.from, day) + 1, from: p.from };
}
function warTargets(day, t) {
  const w = warDay(day); if (!w) return t;
  if (w.lv === 'g') return { ...t, sleep_h: 6 };
  if (w.lv === 'y') return { ...t, sleep_h: 6, protein_lo: Math.min(130, t.protein_lo), kcal_hi: t.kcal_hi + 100 };
  return { ...t, sleep_h: 6, protein_lo: Math.min(100, t.protein_lo), kcal_hi: t.kcal_hi + 300 };
}
// Strength sessions of any length in the Sunday-Saturday week of a day.
export const strengthDaysInWeek = (day = iso()) => { const s = weekStart(day), e = shiftDay(s, 6); return new Set(store.workouts.filter(w => w.kind === 'strength' && w.day >= s && w.day <= e).map(w => w.day)).size; };
const height = () => Number(store.settings?.height_cm) || 175;

export function sleepHours(start, end) {
  if (!start || !end) return null;
  const [a, b] = [start, end].map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; });
  let d = b - a; if (d <= 0) d += 1440;
  return Math.round(d / 6) / 10;
}

// Weekly measurements: takes on the same date are averaged.
export function weekly() {
  const by = new Map();
  for (const m of store.measurements) {
    const e = by.get(m.measured_on) || { date: m.measured_on, n: 0, waist: [], belly: [], neck: [], weight: [], energy: null };
    if (m.waist_cm != null) e.waist.push(m.waist_cm);
    if (m.lower_belly_cm != null) e.belly.push(m.lower_belly_cm);
    if (m.neck_cm != null) e.neck.push(m.neck_cm);
    if (m.weight_kg != null) e.weight.push(m.weight_kg);
    if (m.energy != null) e.energy = m.energy;
    by.set(m.measured_on, e);
  }
  const avg = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const out = [...by.values()].sort((a, b) => a.date.localeCompare(b.date))
    .map(e => ({ date: e.date, waist: avg(e.waist), belly: avg(e.belly), neck: avg(e.neck), weight: avg(e.weight), energy: e.energy }));
  // neckMed: median neck of the last 3 measured dates since the start. The neck barely changes in a cut, but one centimetre
  // of measuring noise moves body fat by 0.7 of a point, so body fat is computed from it (same as journey_calc).
  const from = goals().start.date, seen = [];
  for (const e of out) {
    if (e.neck != null && e.date >= from) seen.push(e.neck);
    const l = seen.slice(-3).sort((a, b) => a - b), n = l.length;
    e.neckMed = n ? (n % 2 ? l[n >> 1] : (l[n / 2 - 1] + l[n / 2]) / 2) : e.neck;
  }
  return out;
}

// All known weights by day (daily log weights + measurement weights).
// Every weigh-in (daily logs and measurement takes), averaged per date. Same inputs as journey_calc in the database.
export function weights() {
  const map = new Map();
  const add = (d, v) => { if (v == null) return; const a = map.get(d) || []; a.push(Number(v)); map.set(d, a); };
  for (const m of store.measurements) add(m.measured_on, m.weight_kg);
  for (const l of store.logs) add(l.day, l.weight_kg);
  return [...map.entries()].map(([x, a]) => ({ x, y: a.reduce((s, v) => s + v, 0) / a.length })).sort((a, b) => a.x.localeCompare(b.x));
}
// Trend weight: time-aware exponential smoothing, identical to journey_calc: each weigh-in moves the trend
// by k = 1 - 0.9^(days since the previous one). One odd reading moves it about a fifth of the way.
export function ewma(points) {
  let t = null, prev = null; const out = [];
  for (const p of points) {
    t = t == null ? p.y : t + (1 - Math.pow(0.9, daysBetween(prev, p.x))) * (p.y - t);
    prev = p.x; out.push({ x: p.x, y: t });
  }
  return out;
}
export function weightTrend(day = iso()) {
  const s = ewma(weights()).filter(p => p.x <= day);
  return s.length ? s[s.length - 1].y : null;
}
// Today's level without smoothing lag: Theil-Sen line (median of pairwise slopes) through the weigh-ins of the
// last 14 days, read at the latest weigh-in. Needs 4 weigh-ins; otherwise null and the screen shows the trend only.
// Same line journey_calc uses for the weekly rate (trend.now_est there runs to yesterday; here today counts too).
export function weightNow(day = iso()) {
  const pts = weights().filter(p => p.x <= day && daysBetween(p.x, day) <= 14);
  if (pts.length < 4) return null;
  const sl = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) sl.push((pts[j].y - pts[i].y) / daysBetween(pts[i].x, pts[j].x));
  const med = (a) => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const slope = med(sl), end = pts[pts.length - 1].x;
  return { value: med(pts.map(p => p.y - slope * daysBetween(end, p.x))), weekly: slope * 7, n: pts.length, span: daysBetween(pts[0].x, end), date: end };
}
export function trendSeries() {
  return ewma(weights()).map(p => ({ x: p.x, y: Math.round(p.y * 10) / 10 }));
}

export function navyBF(waist, neck) {
  if (!waist || !neck || waist <= neck) return null;
  return 495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(height())) - 450;
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// Journey Index v2: position is moved ONLY by measured change in the body.
export function journeyIndex() {
  const { start, goal } = goals();
  const wk = weekly();
  const recent = wk.slice(-2);
  const sm = (k) => { const v = recent.map(r => r[k]).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const waist = sm('waist'), belly = sm('belly');
  const comps = {};
  if (waist != null) comps.waist = { raw: (start.waist - waist) / (start.waist - goal.waist), value: waist, label: 'מותניים', unit: 'ס״מ', from: start.waist, to: goal.waist };
  if (belly != null) comps.belly = { raw: (start.belly - belly) / (start.belly - goal.belly), value: belly, label: 'בטן תחתונה', unit: 'ס״מ', from: start.belly, to: goal.belly };
  const wt = weightTrend();
  let capped = false;
  if (wt != null) {
    const mid = (goal.weight_lo + goal.weight_hi) / 2;
    const weeks = Math.max(1, daysBetween(start.date, iso()) / 7);
    const allowed = weeks * 0.01 * start.weight;
    const loss = start.weight - wt;
    capped = loss > allowed;
    comps.weight = { raw: Math.min(loss, allowed) / (start.weight - mid), value: wt, label: 'מגמת משקל', unit: 'ק״ג', from: start.weight, to: mid, capped };
  }
  const withNeck = wk.filter(w => w.neck != null && w.waist != null);
  if (withNeck.length >= 2) {
    const bf0 = navyBF(withNeck[0].waist, withNeck[0].neckMed);
    const last = withNeck[withNeck.length - 1];
    const bf = navyBF(waist ?? last.waist, last.neckMed);
    if (bf0 != null && bf != null && bf0 > goal.bf) comps.bf = { raw: (bf0 - bf) / (bf0 - goal.bf), value: bf, label: 'אחוז שומן משוער', unit: '%', from: bf0, to: goal.bf, estimate: true };
  }
  const keys = Object.keys(comps);
  const wsum = keys.reduce((s, k) => s + W[k], 0) || 1;
  let idx = 0;
  for (const k of keys) { comps[k].weight = W[k] / wsum; comps[k].progress = clamp(comps[k].raw); idx += comps[k].progress * comps[k].weight; }
  const index = Math.round(idx * 1000) / 10;
  const station = Math.min(STATIONS, Math.floor(index * STATIONS / 100 + 1e-9));
  const regionIdx = regionOfStation(station);
  const nextStationAt = station >= STATIONS ? 100 : Math.ceil((station + 1) * 100 / STATIONS * 10) / 10;
  return { index, station, regionIdx, region: REGIONS[regionIdx], comps, capped, nextStationAt, measuredWeeks: wk.length };
}

// Body status: the real numbers (not progress), each against its start and goal. Display only.
export function bodyStatus() {
  const { start, goal } = goals();
  const wk = weekly().filter(w => w.date >= start.date);
  const last = (k) => { for (let i = wk.length - 1; i >= 0; i--) if (wk[i][k] != null) return wk[i]; return null; };
  const lw = last('waist'), lb = last('belly'), ln = last('neck');
  const firstNeck = wk.find(w => w.neck != null && w.waist != null);
  const h = height();
  const bfNow = lw && ln ? navyBF(lw.waist, ln.neckMed) : null;
  const bfStart = firstNeck ? navyBF(firstNeck.waist, firstNeck.neckMed) : null;
  const wt = weightTrend();
  const r1 = (v) => v == null ? null : Math.round(v * 10) / 10;
  const rows = [];
  rows.push({ key: 'bf', label: 'אחוז שומן משוער', unit: '%', now: r1(bfNow), from: r1(bfStart), goal: goal.bf, note: 'הערכה לפי טבור וצוואר, ±3%' });
  rows.push({ key: 'waist', label: 'מותניים (טבור)', unit: 'ס״מ', now: lw ? r1(lw.waist) : null, from: start.waist, goal: goal.waist });
  rows.push({ key: 'belly', label: 'בטן תחתונה', unit: 'ס״מ', now: lb ? r1(lb.belly) : null, from: start.belly, goal: goal.belly });
  rows.push({ key: 'weight', label: 'משקל (מגמה)', unit: 'ק״ג', now: r1(wt), from: r1(weightTrend(start.date) ?? start.weight), goal: (goal.weight_lo + goal.weight_hi) / 2, edge: goal.weight_hi, goalText: `${goal.weight_lo}–${goal.weight_hi}` });
  rows.push({ key: 'whtr', label: 'מותניים לגובה', unit: '', now: lw ? Math.round(lw.waist / h * 100) / 100 : null, from: Math.round(start.waist / h * 100) / 100, goal: Math.round(goal.waist / h * 100) / 100, digits: 2 });
  return { rows, date: lw?.date || null };
}

// Daily supplies: what is known about a day, mostly derived.
export function daySupplies(day = iso()) {
  const l = logFor(day) || {};
  const ms = mealsFor(day);
  const t = targetsOn(day);
  const sum = (k) => ms.reduce((s, m) => s + (m[k] || 0), 0);
  const war = warDay(day);
  const sleep = war ? war.sleep : l.sleep_start && l.sleep_end ? sleepHours(l.sleep_start, l.sleep_end) : l.sleep_h; // in war mode naps count too
  // Day total = what the iPhone counted + the treadmill steps it did not count (the server keeps them apart, v44).
  const tread = Number(l.tread_steps) || 0, treadKm = Number(l.tread_km) || 0;
  const steps = l.steps == null && !tread ? null : (l.steps || 0) + tread;
  const phoneKm = l.distance_km != null ? Number(l.distance_km) : null;
  const trainedToday = l.trained === true || store.workouts.some(w => w.day === day);
  return {
    steps: { v: steps, goal: t.steps, p: steps != null ? clamp(steps / t.steps) : 0, phone: l.steps ?? null, tread },
    sleep: { v: sleep ?? null, goal: t.sleep_h, p: sleep != null ? clamp(sleep / t.sleep_h) : 0 },
    protein: { v: ms.length ? sum('protein') : null, goal: t.protein_lo, p: ms.length ? clamp(sum('protein') / t.protein_lo) : 0 },
    kcal: { v: ms.length ? sum('kcal') : null, lo: ms.length ? sum('kcal_low') || sum('kcal') : null, hi: ms.length ? sum('kcal_high') || sum('kcal') : null, goal: t.kcal_hi, p: ms.length ? clamp(sum('kcal') / t.kcal_hi) : 0 },
    train: { v: l.rest_day ? 'rest' : trainedToday ? true : l.trained === false ? false : null, p: (l.rest_day || trainedToday) ? 1 : 0 },
    activity: { km: phoneKm == null && !treadKm ? null : (phoneKm || 0) + treadKm, phoneKm, kcal: l.active_kcal ?? null, min: l.exercise_min ?? null },
    meals: ms.length, creatine: l.creatine ?? null, weight: l.weight_kg ?? null, log: l
  };
}

// Treadmill steps from minutes and km, by his own walking cadence. Same formula as treadmill_credit in the database;
// here it only feeds the preview line, the saved number is always the server's.
export function treadmillSteps(min, km) {
  if (!(min > 0)) return null;
  const spm = km > 0 ? Math.min(175, Math.max(70, 114 + 12 * (km / (min / 60) - 5.4))) : 114;
  return Math.round(min * spm);
}

// Quality of the road over the last 7 days. Affects forecast and briefing, never position.
export function roadQuality(day = iso()) {
  const t = targets(); const days = [...Array(7)].map((_, i) => shiftDay(day, -i));
  const sup = days.map(d => daySupplies(d));
  const avg = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const steps = avg(sup.map(s => s.steps.v).filter(v => v != null));
  const sleep = avg(sup.map(s => s.sleep.v).filter(v => v != null));
  const mealDays = sup.filter(s => s.meals >= 2);
  const protDays = mealDays.filter(s => s.protein.v >= t.protein_lo).length;
  const trainings = sup.filter(s => s.train.v === true).length;
  const kmWeek = sup.reduce((s, x) => s + (x.activity.km || 0), 0);
  return {
    logged: { v: mealDays.length, of: 7, label: 'ימים עם ארוחות מתועדות' },
    protein: { v: protDays, of: mealDays.length, label: 'ימים ביעד החלבון' },
    steps: { v: steps, goal: t.steps, label: 'ממוצע צעדים' },
    sleep: { v: sleep, goal: t.sleep_h, label: 'ממוצע שינה' },
    training: { v: trainings, goal: 3, label: 'אימונים השבוע' },
    km: { v: kmWeek, label: 'ק״מ הליכה וריצה' }
  };
}

// Health guards (from the research): they slow the coach down, they never push harder.
export function guards() {
  // Same guards as the coach, from journey_calc. Strength comes from the app (lifts parsed from his notes).
  const c = store.calc;
  if (c && !c.error) {
    const out = (c.guards || []).filter(g => !(warPeriod() && ['strength_low', 'plateau'].includes(g.key))).map(g => ({ level: g.key === 'outlier' || g.key === 'plateau' ? 'info' : 'warn', text: g.text }));
    const st = strength();
    if (st.dropping.length && !warPeriod()) out.push({ level: 'warn', text: `הכוח יורד שבועיים ברצף ב: ${st.dropping.join(', ')}. התחנה הבאה ממתינה, והמאמן יוסיף אוכל או מנוחה.` });
    return out;
  }
  const out = [];
  const now = weightTrend(), weekAgo = weightTrend(shiftDay(iso(), -7));
  if (now != null && weekAgo != null && weekAgo - now > 0.01 * weekAgo) out.push({ level: 'warn', text: 'ירידה של יותר מ-1% ממשקל הגוף בשבוע. מה שמעבר לקצב הבריא לא נספר במסלול, והמאמן יוסיף אוכל.' });
  const t = targets(); const w = now || goals().start.weight;
  const last7 = [...Array(7)].map((_, i) => daySupplies(shiftDay(iso(), -i))).filter(s => s.meals >= 2);
  const low = last7.filter(s => s.protein.v < 1.6 * w).length;
  if (last7.length >= 4 && low >= 4) out.push({ level: 'warn', text: `חלבון מתחת ל-${Math.round(1.6 * w)} גרם (1.6 לכל ק״ג) ברוב הימים השבוע. זה הגבול ששומר על השריר בחיטוב.` });
  const en = weekly().map(x => x.energy).filter(v => v != null).slice(-2);
  if (en.length === 2 && en.every(v => v <= 2)) out.push({ level: 'warn', text: 'אנרגיה נמוכה שבועיים ברצף. השבוע הבא יהיה קל יותר.' });
  const st = strength();
  if (st.dropping.length) out.push({ level: 'warn', text: `הכוח יורד שבועיים ברצף ב: ${st.dropping.join(', ')}. התחנה הבאה ממתינה, והמאמן יוסיף אוכל או מנוחה.` });
  const pl = plateau(); if (pl) out.push({ level: 'info', text: pl.text });
  return out;
}

// Forecast from the waist slope (linear fit over weekly measurements).
export function forecast() {
  const wk = weekly().filter(w => w.waist != null);
  if (wk.length < 3) return null;
  const x0 = wk[0].date;
  const pts = wk.map(w => [daysBetween(x0, w.date), w.waist]);
  const n = pts.length, sx = pts.reduce((s, p) => s + p[0], 0), sy = pts.reduce((s, p) => s + p[1], 0);
  const sxx = pts.reduce((s, p) => s + p[0] * p[0], 0), sxy = pts.reduce((s, p) => s + p[0] * p[1], 0);
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  if (!(slope < 0)) return { slopeWeek: slope * 7, eta: null };
  const last = pts[pts.length - 1];
  const daysLeft = (last[1] - goals().goal.waist) / -slope;
  return { slopeWeek: slope * 7, eta: shiftDay(wk[wk.length - 1].date, Math.round(daysLeft)) };
}

export function lastMeasureDate() { const w = weekly(); return w.length ? w[w.length - 1].date : null; }

// ---------- adaptive calibration (MacroFactor-style) ----------
// Maintenance = average logged intake + energy implied by the weight-trend change (7,700 kcal per kg).
// Uses only COMPLETE days (confirmed, or unanswered with 3+ meals) over the last 21 days. A day he marked as
// not fully logged is never used: it would make him look like he eats less than he does.
// Calibration comes from the database engine (journey_calc), the same numbers the coach uses.
// Offline or before it loads, nothing is invented: the card says it is not ready.
export function calibration() {
  const c = store.calc;
  if (!c || c.error) return { ready: false, loggedDays: c?.complete_days ?? 0, need: 7, offline: !c };
  return {
    ready: c.complete_days >= 7 && c.maintenance_measured != null,
    intake: c.intake, maintenance: c.maintenance, measured: c.maintenance_measured, prior: c.maintenance_prior,
    weeklyRate: c.slope_kg_per_week, loggedDays: c.complete_days, weighins: c.weighins, excluded: c.weighins_excluded,
    confidence: c.confidence, suggested: c.suggested, guards: c.guards || []
  };
}

// Plateau: three weeks without waist movement while habits are on target.
export function plateau() {
  const wk = weekly().filter(w => w.waist != null);
  if (wk.length < 4) return null;
  const last = wk.slice(-4);
  const moved = last[0].waist - last[last.length - 1].waist;
  const q = roadQuality();
  const onTrack = q.logged.v >= 5 && q.training.v >= 3;
  return moved < 0.5 && onTrack ? { weeks: 3, text: 'שלושה שבועות בלי תזוזה במותניים למרות עמידה ביעדים. המאמן יציע שבוע אכילה ברמת שמירה, לא חיתוך נוסף.' } : null;
}

// Strength guard: estimated 1RM (Epley) per key lift, week over week.
export function strength() {
  const byLift = new Map();
  for (const w of store.workouts) for (const l of (w.key_lifts || [])) {
    if (!l || !l.name || !(l.kg > 0) || !(l.reps > 0)) continue;
    const e = l.kg * (1 + l.reps / 30);
    const wkKey = shiftDay(w.day, -new Date(w.day + 'T12:00:00').getDay());
    const name = exerciseOf(l.name)?.name || l.name, m = byLift.get(name) || new Map();
    m.set(wkKey, Math.max(m.get(wkKey) || 0, e));
    byLift.set(name, m);
  }
  const lifts = [...byLift.entries()].map(([name, m]) => {
    const series = [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([x, y]) => ({ x, y: Math.round(y * 10) / 10 }));
    const n = series.length;
    const dropping = n >= 3 && series[n - 1].y < series[n - 2].y && series[n - 2].y < series[n - 3].y;
    return { name, series, dropping };
  });
  return { lifts, dropping: lifts.filter(l => l.dropping).map(l => l.name) };
}

// A day counts for calibration when he confirmed it, or did not answer and logged 3+ meals.
export function isCompleteDay(day) {
  const l = logFor(day);
  if (l?.day_complete === false) return false;
  if ((store.drafts || []).some(d => d.day === day)) return false; // a meal still waiting for analysis: the day is not whole yet
  if (l?.day_complete === true) return mealsFor(day).length > 0;
  return mealsFor(day).length >= 3;
}

// ---------- evening plan (from 18:30): what is left for dinner, computed, no AI ----------
const COMMON = [
  { name: 'חזה עוף 200 ג׳ עם ירקות', kcal: 330, protein: 62 },
  { name: 'קופסת טונה במים עם סלט', kcal: 160, protein: 27 },
  { name: 'גביע קוטג׳ 5%', kcal: 215, protein: 25 },
  { name: '3 ביצים עם סלט', kcal: 230, protein: 19 },
  { name: 'יוגורט חלבון', kcal: 120, protein: 20 },
  { name: 'שייק חלבון במים', kcal: 120, protein: 24 },
  { name: 'סלמון 150 ג׳ עם ירקות', kcal: 330, protein: 31 },
  { name: 'טופו 200 ג׳ מוקפץ עם ירקות', kcal: 290, protein: 30 },
  { name: 'סלט ירקות גדול עם כף שמן', kcal: 150, protein: 3 }
];
export function eveningPlan(day = iso()) {
  const t = targetsOn(day), S = daySupplies(day);
  const kcal = S.kcal.v || 0, prot = S.protein.v || 0;
  const roomLo = Math.max(0, t.kcal_lo - kcal), roomHi = t.kcal_hi - kcal, needP = Math.max(0, t.protein_lo - prot);
  const pool = [...store.fixedMeals.filter(f => f.kcal > 0).map(f => ({ name: f.name, kcal: f.kcal, protein: f.protein || 0, fixed: true })), ...COMMON];
  // Best single item or pair that fits the remaining calories, closing the protein gap with the fewest calories.
  const combos = [];
  pool.forEach((a, i) => { combos.push([a]); pool.slice(i + 1).forEach(b => combos.push([a, b])); });
  const score = (c) => {
    const k = c.reduce((s, x) => s + x.kcal, 0), p = c.reduce((s, x) => s + x.protein, 0);
    if (k > roomHi + 30) return -Infinity;
    const pScore = needP > 0 ? Math.min(p, needP) * 10 - Math.max(0, p - needP - 25) : 0;
    const kScore = needP > 0 ? -k * 0.4 : -Math.abs(k - Math.min(roomHi, Math.max(roomLo, 350)));
    return pScore + kScore + (c.some(x => x.fixed) ? 40 : 0) - (c.length - 1) * 30;
  };
  let pick = null, best = -Infinity;
  if (roomHi >= 120) for (const c of combos) { const sc = score(c); if (sc > best) { best = sc; pick = c; } }
  const pk = pick ? { items: pick, kcal: pick.reduce((s, x) => s + x.kcal, 0), protein: pick.reduce((s, x) => s + x.protein, 0) } : null;
  let state;
  if (!S.meals) state = 'empty';
  else if (roomHi < 0) state = 'over';
  else if (roomHi < 120) state = 'tight';
  else state = 'room';
  return { state, kcal, prot, roomLo, roomHi, needP, pick: pk, steps: S.steps.v, stepsGoal: t.steps, train: S.train.v, creatine: S.creatine === true, meals: S.meals };
}

// ---------- daily score: the quality of the road for one day (habits only, never the body) ----------
// Nutrition is the gate: a day that was not closed as complete gets no score ("partial"), so the score never lies.
// Every component gives partial credit 0..1; a component without data is left out and the weights re-normalize.
// From STRUCT_FROM the day score also weighs "מבנה האכילה" (10 points); earlier days keep the weights they were scored with.
export const STRUCT_FROM = '2026-12-02';
const SCORE_W_OLD = { protein: 25, kcal: 20, sleep: 15, train: 15, steps: 15, water: 10 };
export const SCORE_W = { protein: 22, kcal: 18, sleep: 14, train: 14, steps: 14, water: 8, structure: 10 };
export const SCORE_LABEL = { protein: 'חלבון', kcal: 'קלוריות', sleep: 'שינה', train: 'אימון או מנוחה', steps: 'צעדים', water: 'מים', structure: 'מבנה האכילה' };
const weightsFor = (day) => day < STRUCT_FROM ? SCORE_W_OLD : SCORE_W;

// Meal structure, built for his goal (lose fat in a deficit, keep muscle): three parts, only from meals that carry the data.
//  pd  – protein spread: meals of the day (by slot) with 30 g protein or more. 3 = full credit. weight 4
//  veg – vegetables in grams, from the station's photo estimate. 100 g = 0, 400 g = full. weight 4
//  fat – share of calories from fat. No floor (his decision); full up to 35%, zero at 45%. weight 2
// A part needs meals with that number covering at least 60% of the day's calories, otherwise it stays out (no penalty for missing data).
export const STRUCT_W = { pd: 4, veg: 4, fat: 2 };
const slotOfMeal = (m) => m.slot || (() => { const h = new Date(m.eaten_at).getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : 'dinner'; })();
export function mealStructure(day) {
  const ms = mealsFor(day); if (!ms.length) return null;
  const kc = (m) => Number(m.kcal) || 0, total = ms.reduce((s, m) => s + kc(m), 0);
  const parts = {};
  const bySlot = {}; for (const m of ms) { const k = slotOfMeal(m); bySlot[k] = (bySlot[k] || 0) + (Number(m.protein) || 0); }
  const hits = Object.values(bySlot).filter(p => p >= 30).length;
  parts.pd = { s: clamp(hits / 3), v: hits };
  const withFat = ms.filter(m => m.fat != null), fk = withFat.reduce((s, m) => s + kc(m), 0);
  if (total > 0 && fk / total >= 0.6 && fk > 0) {
    const share = withFat.reduce((s, m) => s + Number(m.fat) * 9, 0) / fk;
    parts.fat = { s: share <= 0.35 ? 1 : clamp(1 - (share - 0.35) / 0.10), v: Math.round(share * 100) };
  }
  const withVeg = ms.filter(m => m.veg_g != null), vk = withVeg.reduce((s, m) => s + kc(m), 0);
  if (total > 0 && vk / total >= 0.6) {
    const veg = withVeg.reduce((s, m) => s + Number(m.veg_g), 0);
    parts.veg = { s: ramp(veg, 100, 400), v: Math.round(veg) };
  }
  let a = 0, w = 0; for (const [k, x] of Object.entries(parts)) { a += STRUCT_W[k] * x.s; w += STRUCT_W[k]; }
  return { s: w ? a / w : 0, parts };
}
// Plate composition ("הרכב הצלחת"): share of calories from protein, carbs and fat, against the targets he already has.
// Same rules as mealStructure: a share is shown only when meals carrying that macro cover 60% of the day's calories.
//  protein – target band = protein target in grams ×4 over the calorie band (low: protein_lo/kcal_hi, high: protein_hi/kcal_lo)
//  fat     – full up to 35% of calories, no floor (his decision), off at 45%
//  carbs   – what is left; no target of its own, shown so the bar adds up
// Over several days (the week view) the shares are calorie-weighted, i.e. totals over totals.
export const FAT_OK = 35, FAT_OFF = 45;
export function macroTargets() {
  const t = targets();
  return { p_lo: Math.round(t.protein_lo * 4 / t.kcal_hi * 100), p_hi: Math.round(t.protein_hi * 4 / t.kcal_lo * 100), fat_ok: FAT_OK, fat_off: FAT_OFF, veg: 400 };
}
export function macroMix(days) {
  const list = (Array.isArray(days) ? days : [days]).flatMap(d => mealsFor(d));
  if (!list.length) return null;
  const kc = (m) => Number(m.kcal) || 0, total = list.reduce((s, m) => s + kc(m), 0);
  if (!(total > 0)) return null;
  const share = (key, f) => {
    const w = list.filter(m => m[key] != null), k = w.reduce((s, m) => s + kc(m), 0);
    if (k / total < 0.6 || !(k > 0)) return null;
    return Math.round(w.reduce((s, m) => s + Number(m[key]) * f, 0) / k * 100);
  };
  const p = share('protein', 4), f = share('fat', 9), c = share('carbs', 4) ?? (p != null && f != null ? Math.max(0, 100 - p - f) : null);
  const T = macroTargets();
  const withVeg = list.filter(m => m.veg_g != null), vk = withVeg.reduce((s, m) => s + kc(m), 0);
  const nDays = Array.isArray(days) ? new Set(list.map(m => iso(new Date(m.eaten_at)))).size || 1 : 1;
  const veg = vk / total >= 0.6 ? Math.round(withVeg.reduce((s, m) => s + Number(m.veg_g), 0) / nDays) : null;
  const pState = p == null ? null : p >= T.p_lo ? 'ok' : p >= T.p_lo - 4 ? 'near' : 'low';
  const fState = f == null ? null : f <= FAT_OK ? 'ok' : f < FAT_OFF ? 'near' : 'high';
  // The bar is drawn from the three shares, normalised so it always fills exactly (macro sums can drift a few %).
  const sum = (p || 0) + (c || 0) + (f || 0);
  const bar = sum > 0 && p != null && f != null ? { p: (p / sum) * 100, c: ((c || 0) / sum) * 100, f: (f / sum) * 100 } : null;
  return { p, c, f, veg, pState, fState, bar, T, kcal: Math.round(total / nDays), days: nDays };
}
const WATER_FROM = '2026-12-01'; // first full day of water tracking; before it, no water data is "missing", not zero
const r1 = (n) => Math.round(n * 10) / 10;
// Credit rises from 0 at the floor to full at the goal, so a real shortfall costs real points.
const ramp = (v, floor, goal) => clamp((v - floor) / (goal - floor));

// Weighing: no fixed days, a commitment of N weigh-ins per Sunday–Saturday week (default 4, his choice).
// "due" = today is needed to still reach N (missing >= days left including today). Never nags otherwise.
export function weighWeek(day = iso()) {
  const per = Number(store.settings?.goals?.weigh_per_week) || 4;
  const start = weekStart(day), dow = new Date(day + 'T12:00:00').getDay();
  let done = 0; for (let i = 0; i < 7; i++) { const d = shiftDay(start, i); if (logFor(d)?.weight_kg != null) done++; }
  const today = logFor(day)?.weight_kg != null, missing = Math.max(0, per - done), left = 7 - dow;
  return { per, done, today, missing, left, due: !today && missing > 0 && missing >= left };
}

// Rest days earn the training credit only up to REST_PER_WEEK per Sunday–Saturday week (in date order).
// A rest day on which he trained anyway counts as a training day, not as rest.
export const REST_PER_WEEK = 2;
const trainedOn = (d) => logFor(d)?.trained === true || store.workouts.some(w => w.day === d);
export function restRank(day) {
  const start = weekStart(day); let n = 0;
  for (let d = start; d <= day; d = shiftDay(d, 1)) if (logFor(d)?.rest_day && !trainedOn(d)) n++;
  return n;
}
export function dayScore(day) {
  const t = targetsOn(day), S = daySupplies(day), l = S.log || {}, war = warDay(day);
  const complete = isCompleteDay(day);
  const c = {};
  if (complete && S.protein.v != null) c.protein = { s: ramp(S.protein.v, t.protein_lo * 0.5, t.protein_lo), v: S.protein.v };
  if (complete && S.kcal.v != null) {
    const k = S.kcal.v, off = k < t.kcal_lo ? t.kcal_lo - k : k > t.kcal_hi ? k - t.kcal_hi : 0;
    c.kcal = { s: clamp(1 - off / 400), v: k, side: k < t.kcal_lo ? 'low' : k > t.kcal_hi ? 'high' : 'in' };
  }
  if (S.sleep.v != null) c.sleep = { s: ramp(S.sleep.v, war ? 3 : 5, t.sleep_h), v: S.sleep.v };
  if (S.train.v === true || (S.train.v === 'rest' && trainedOn(day))) c.train = { s: 1, v: true };
  else if (S.train.v === 'rest') c.train = restRank(day) <= REST_PER_WEEK ? { s: 1, v: 'rest' } : { s: 0, v: 'rest_over' };
  else if (S.train.v === false) c.train = { s: 0, v: false };
  if (S.steps.v != null) c.steps = { s: ramp(S.steps.v, 3000, t.steps), v: S.steps.v };
  const wml = l.water_ml != null ? Number(l.water_ml) : (day >= WATER_FROM && day < iso() ? 0 : null);
  const wgoal = (Number(t.water_l) || 3) * 1000;
  if (wml != null) c.water = { s: ramp(wml, 1000, wgoal), v: wml };
  const W = weightsFor(day);
  if (complete && W.structure) { const st = mealStructure(day); if (st) c.structure = { s: st.s, v: st.parts }; }
  // War mode: steps (the phone is not on him), the meal structure and a missing workout are not judged; a workout that was done counts.
  if (war) { delete c.steps; delete c.structure; if (c.train?.v !== true) delete c.train; if (war.lv === 'r') return { day, partial: true, red: true, war, comps: c }; }
  if (!complete || !c.protein || !c.kcal) return { day, partial: true, war, comps: c };
  let sum = 0, wsum = 0;
  for (const [k, x] of Object.entries(c)) { sum += W[k] * x.s; wsum += W[k]; }
  const score = Math.round(100 * sum / wsum);
  const keys = Object.keys(c), basic = keys.filter(k => k !== 'structure');
  const best = keys.slice().sort((a, b) => c[b].s - c[a].s || W[b] - W[a])[0];
  const worstK = basic.slice().sort((a, b) => c[a].s - c[b].s || W[b] - W[a])[0];
  const worst = c[worstK].s < 0.9 ? worstK : null;
  // Hierarchy: the structure tip speaks only when protein and calories are already on target.
  const meal = c.structure && c.structure.s < 0.9 && c.protein.s >= 0.9 && c.kcal.s >= 0.9 ? structureTip(c.structure.v) : null;
  return { day, partial: false, war, score, comps: c, missing: Object.keys(W).filter(k => !c[k]),
    strong: scoreLine(best, c[best], t, true), fix: worst ? scoreLine(worst, c[worst], t, false) : null, meal };
}

// The one structure point that would most improve the day (the weakest part, by weight).
function structureTip(parts) {
  const k = Object.keys(parts).sort((a, b) => (parts[a].s - parts[b].s) || (STRUCT_W[b] - STRUCT_W[a]))[0], x = parts[k];
  if (k === 'pd') return `${x.v} ארוחות עם 30 גרם חלבון ומעלה מתוך 3. להעביר חלק מהחלבון של הערב לארוחה מוקדמת יותר`;
  if (k === 'veg') return `${x.v} גרם ירק מתוך 400. סלט גדול או ירקות מבושלים לצד ארוחה אחת סוגרים את רוב הפער, ומשביעים בלי קלוריות`;
  return `${x.v}% מהקלוריות משומן. שמן, רטבים וטחינה דוחקים חלבון ונפח מהצלחת`;
}
export const structureSummary = (parts) => [parts.pd ? `${parts.pd.v}/3 ארוחות חלבון` : '', parts.veg ? `${parts.veg.v} ג׳ ירק` : '', parts.fat ? `${parts.fat.v}% שומן` : ''].filter(Boolean).join(' · ');

function scoreLine(k, x, t, good) {
  const n = (v, d = 0) => Number(v).toLocaleString('he-IL', { maximumFractionDigits: d });
  switch (k) {
    case 'protein': return good ? `חלבון ${n(x.v)} גרם` : `חלבון ${n(x.v)} מתוך ${t.protein_lo} גרם. מנת חלבון בארוחה הראשונה סוגרת את רוב הפער`;
    case 'kcal': return good ? `קלוריות בתוך הטווח, ${n(x.v)}` : x.side === 'high' ? `${n(x.v)} קלוריות, מעל הטווח. היום כדאי ארוחת ערב קלה יותר` : `${n(x.v)} קלוריות, מתחת לטווח. אכילה נמוכה מדי פוגעת בשריר ובאנרגיה באימון`;
    case 'sleep': return good ? `${n(x.v, 1)} שעות שינה` : `${n(x.v, 1)} שעות שינה. נסה להירדם חצי שעה מוקדם יותר`;
    case 'train': return good ? (x.v === 'rest' ? 'יום מנוחה מתוכנן' : 'היה אימון') : x.v === 'rest_over' ? `יום מנוחה מעבר ל־${REST_PER_WEEK} בשבוע, ולכן בלי זיכוי. גם הליכה של חצי שעה נחשבת אימון` : 'לא היה אימון ולא יום מנוחה מתוכנן';
    case 'steps': return good ? `${n(x.v)} צעדים` : `${n(x.v)} צעדים. הליכה של 20 דקות מוסיפה בערך 2,500`;
    case 'water': return good ? `${n(x.v / 1000, 1)} ליטר מים` : `${n(x.v / 1000, 1)} ליטר מים. בקבוק ליד כל ארוחה סוגר את זה`;
    case 'structure': return `מבנה אכילה טוב: ${structureSummary(x.v)}`;
  }
  return '';
}

// Week = Sunday to Saturday. Per day a score (or partial / future), averages, and success rate per domain.
export const weekStart = (day = iso()) => shiftDay(day, -new Date(day + 'T12:00:00').getDay());
export function weekReport(start = weekStart()) {
  const today = iso();
  const days = [...Array(7)].map((_, i) => shiftDay(start, i)).map(d => d > today ? { day: d, future: true } : dayScore(d));
  const scored = days.filter(d => !d.future && !d.partial);
  const avg = scored.length ? Math.round(scored.reduce((s, d) => s + d.score, 0) / scored.length) : null;
  const domains = Object.keys(weightsFor(shiftDay(start, 6))).map(k => {
    const have = days.filter(d => !d.future && d.comps?.[k]);
    const hit = have.filter(d => d.comps[k].s >= 0.9).length;
    const vals = have.map(d => d.comps[k].v).filter(v => typeof v === 'number');
    return { k, label: SCORE_LABEL[k], hit, of: have.length, avg: vals.length ? r1(vals.reduce((s, v) => s + v, 0) / vals.length) : null };
  });
  return { start, days, avg, scoredDays: scored.length, domains };
}

// ---------- his real hours (v45) ----------
// Median wake-up time over the last 14 logged nights, in minutes. Needs 5 nights; otherwise null.
// The morning card follows it instead of a fixed early hour.
export function wakeMinutes(day = iso()) {
  const xs = store.logs.filter(l => l.sleep_end && l.day <= day && daysBetween(l.day, day) <= 14)
    .map(l => { const [h, m] = l.sleep_end.split(':').map(Number); return h * 60 + m; }).sort((a, b) => a - b);
  if (xs.length < 5) return null;
  return xs.length % 2 ? xs[xs.length >> 1] : Math.round((xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2);
}
// Until when the morning card stays: four hours after his usual wake-up, between 13:00 and 16:00.
export const morningEnd = () => Math.max(13 * 60, Math.min(16 * 60, (wakeMinutes() ?? 9 * 60) + 240));

// ---------- weekly step budget (v45) ----------
// The daily goal ×7, Sunday to Saturday. A long walk is measured from his own days: the typical day with a walk or run of
// 5 km or more, minus the typical day without one.
export function weekSteps(day = iso()) {
  const goal = targets().steps, start = weekStart(day), dow = daysBetween(start, day), left = 7 - dow;
  const st = (d) => daySupplies(d).steps.v;
  let done = 0; for (let i = 0; i <= dow; i++) done += st(shiftDay(start, i)) || 0;
  const med = (a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };
  const longOn = (d) => store.workouts.some(w => w.day === d && w.kind !== 'strength' && Number(w.distance_km) >= 5);
  const past = [...Array(28)].map((_, i) => shiftDay(day, -(i + 1))).filter(d => st(d) != null);
  const base = med(past.filter(d => !longOn(d)).map(st)), walkDay = med(past.filter(longOn).map(st));
  const perWalk = base != null && walkDay != null && past.filter(longOn).length >= 2 && walkDay - base > 2000 ? walkDay - base : null;
  const budget = goal * 7, rest = Math.max(0, budget - done);
  const perDay = Math.ceil(rest / left / 100) * 100;
  // What is still missing after ordinary days, in long walks. More than one walk a day is not a plan: then a realistic end is shown.
  const extra = Math.max(0, rest - (base || 0) * left), walks = perWalk ? Math.ceil(extra / perWalk - 0.15) : null;
  // A plan he can actually keep: long walks on up to about 60% of the days left. Above that the full budget is off the table,
  // and the screen says where the week ends with the realistic number of walks (or with 10,000 a day when no walk data exists).
  const maxWalks = Math.max(1, Math.ceil(left * 0.6));
  const realistic = perDay <= 12000 && (walks == null || walks <= maxWalks);
  const plan = perWalk ? maxWalks : null;
  const reach = Math.round((perWalk ? done + base * left + perWalk * maxWalks : done + 10000 * left) / 7 / 100) * 100;
  return { goal, budget, done, rest, left, perDay, perWalk, walks, realistic, plan, reach };
}

// ---------- muscle balance (v45) ----------
// Read from his own words: how many exercises each muscle group got in the last days. No reps, no targets.
// One exercise = one line (or one sentence) that has a detail; a short summary line counts once for every group it names.
export const MUSCLES = [['chest', 'חזה'], ['back', 'גב ושכמות'], ['shoulders', 'כתפיים'], ['arms', 'ידיים'], ['legs', 'רגליים'], ['core', 'בטן']];
const MUSCLE_RX = [
  ['core', /בטן|פלאנק|פלנק|\babs?\b|\bcore\b|plank|crunch/i],
  ['legs', /רגליים|רגלים|לרגל|סקוו?אט|סקווט|דדליפט|ירכ|שוקיים|תאומים|ישבן|לאנג|\bleg|squat|deadlift|lunge/i],
  ['back', /הפוכ\S*.*משיכ|לגב|הגב|\sגב|^גב|שכמ|פולי|מתח(?=\s|$|[,.:-])|חתיר|pull ?-?(down|up)|\brow\b|\blat/i],
  ['chest', /חזה|שכיבות ?ס?ש?מיכה|פרפר|chest|bench|push ?-?up/i],
  ['arms', /יד(יים)? ק(י)?דמית|יד(יים)? אחורית|אחורית|ידיים(?=\s+(ו|כתפ)|[,.]|$)|ידיי|מקבילים|מרפק|bicep|tricep|curl|\bdips?\b/i],
  ['shoulders', /כתפ|כפתיים|כפתי|מעל הראש|אגרוף|shoulder|overhead/i]
];
const INS_GROUP = { 'חזה': 'chest', 'גב': 'back', 'גב עליון': 'back', 'שכמות': 'back', 'כתפיים': 'shoulders', 'יד קדמית': 'arms', 'יד אחורית': 'arms', 'ידיים': 'arms', 'רגליים': 'legs', 'ישבן': 'legs', 'שוקיים': 'legs', 'בטן': 'core' };
// An exercise by its id, its name, or a name it had before a rename or a merge (v49).
export const exerciseOf = (name, id) => { const on = (store.exercises || []).filter(x => x.active !== false); return on.find(x => x.name === name) || on.find(x => (x.aka || []).includes(name)) || (id && on.find(x => x.id === id)) || null; };
export const guessMuscle = (t) => MUSCLE_RX.find(([, rx]) => rx.test(t))?.[0] || null;
export function musclesIn(w) {
  if (w.sets_log?.some(e => !e.c)) { const c = {}; for (const e of w.sets_log) { if (e.c) continue; const m = exerciseOf(e.n, e.x)?.muscle || e.m; if (m) c[m] = (c[m] || 0) + 1; } return c; } // a live workout says it exactly
  const n = {}; const add = (g) => { n[g] = (n[g] || 0) + 1; };
  const text = String(w.note || '').replace(/[\u200e\u200f\u202a-\u202e]/g, ' ').replace(/[ \t]+/g, ' ');
  const lines = text.split(/\n|\. (?=\S)|(?=לאחר מכן|אחר כך|המשכתי|סיימתי)/).map(x => x.trim()).filter(x => x.length > 2);
  for (const l of lines) {
    const hits = MUSCLE_RX.filter(([, rx]) => rx.test(l)).map(([g]) => g);
    if (!hits.length) continue;
    if (!/\d|חזרות|סטים|כשל/.test(l)) hits.forEach(add); else add(hits[0]);
  }
  // Groups the coach recognised in the text and the rules above missed.
  for (const m of w.insights?.muscles || []) { const g = INS_GROUP[m]; if (g && !n[g]) add(g); }
  return n;
}
export function muscleBalance(day = iso(), span = 14) {
  const from = shiftDay(day, -(span - 1));
  const ws = store.workouts.filter(w => w.kind === 'strength' && w.day >= from && w.day <= day);
  const rows = MUSCLES.map(([k, label]) => ({ k, label, n: 0, last: null }));
  for (const w of ws) { const n = musclesIn(w); for (const r of rows) if (n[r.k]) { r.n += n[r.k]; if (!r.last || w.day > r.last) r.last = w.day; } }
  const max = Math.max(1, ...rows.map(r => r.n));
  const low = ws.length >= 3 ? [...rows].sort((a, b) => a.n - b.n)[0] : null;
  return { rows, max, sessions: ws.length, span, low: low && low.n <= max * 0.4 ? low : null };
}

// ---------- the morning status (v45): computed, no AI ----------
// Where the week stands up to yesterday, and ONE thing for today with a number. Same order of importance as the coach.
export function morningStatus(day = iso()) {
  const y = shiftDay(day, -1), t = targets(), start = weekStart(day), n = daysBetween(start, day);
  const fresh = n === 0, days = [...Array(fresh ? 7 : n)].map((_, i) => shiftDay(day, -(i + 1)));
  const full = days.filter(isCompleteDay), avg = (f) => full.length ? Math.round(full.reduce((s, d) => s + f(daySupplies(d)), 0) / full.length) : null;
  const kcal = avg(s => s.kcal.v || 0), protein = avg(s => s.protein.v || 0);
  const strengthDays = new Set(store.workouts.filter(w => w.kind === 'strength' && days.includes(w.day)).map(w => w.day)).size;
  const doneToday = store.workouts.some(w => w.kind === 'strength' && w.day === day);
  const W = weighWeek(day), steps = weekSteps(day), left = 7 - n;
  const trT = store.calc?.trend?.weekly_change_pct, rate = store.calc?.target_rate_pct;
  const M = muscleBalance(day);
  const needS = Math.max(0, 3 - (fresh ? 0 : strengthDays) - (doneToday ? 1 : 0));
  const r5 = (v) => Math.round(v / 5) * 5, r50 = (v) => Math.round(v / 50) * 50;
  let act;
  if (W.due) act = { k: 'weight', title: 'שקילה, לפני האוכל', text: W.missing > W.left ? `השבוע ${W.done}. ליעד של ${W.per} כבר לא תגיע, אבל כל שקילה מחדדת את החישוב של ראשון.` : `השבוע ${W.done} מתוך ${W.per}. בלי היום לא תגיע ל־${W.per}.` };
  else if (!fresh && full.length && protein < t.protein_lo) {
    const need = Math.min(t.protein_hi + 20, Math.max(t.protein_lo, r5((t.protein_lo * 7 - protein * n) / left)));
    act = { k: 'protein', title: `${need} ג׳ חלבון היום`, text: `הממוצע השבוע ${protein}, מתחת ל־${t.protein_lo}. 40 ג׳ כבר בארוחה הראשונה עושים את רוב העבודה.` };
  } else if (!fresh && needS > 0 && needS >= left - 1) {
    act = { k: 'train', title: needS === 1 ? 'נשאר אימון כוח אחד' : `נשארו ${needS} אימוני כוח`, text: `ועד שבת נשארו ${left} ימים.${M.low ? ` הכי פחות עבודה בשבועיים האחרונים: ${M.low.label}.` : ''}` };
  } else if (!fresh && full.length >= 2 && kcal > t.kcal_hi + 100) act = { k: 'kcal', title: `להישאר סביב ${fmt(t.kcal_lo)} קלוריות`, text: `הממוצע השבוע ${fmt(kcal)}, מעל הטווח. החלק הנמוך של הטווח מספיק, בלי לרדת ממנו.` };
  else if (!fresh && full.length >= 2 && kcal < t.kcal_lo - 100) act = { k: 'kcal', title: `לא לרדת מ־${fmt(t.kcal_lo)} קלוריות`, text: `הממוצע השבוע ${fmt(kcal)}, מתחת לטווח. אכילה נמוכה מדי פוגעת בשריר ובאימון.` };
  else if (steps.perDay > t.steps * 1.1) act = steps.realistic
    ? { k: 'steps', title: `${fmt(steps.perDay)} צעדים ביום עד שבת`, text: steps.walks > 0 ? `זה בערך ${steps.walks === 1 ? 'הליכה ארוכה אחת' : `${steps.walks} הליכות ארוכות`} מעבר לתנועה הרגילה שלך.` : 'ככה נסגר תקציב הצעדים של השבוע.' }
    : { k: 'steps', title: steps.plan ? (steps.plan === 1 ? 'הליכה ארוכה אחת עד שבת' : `${steps.plan} הליכות ארוכות עד שבת`) : '10,000 צעדים ביום עד שבת', text: `תקציב הצעדים המלא כבר לא ריאלי. ככה השבוע יסתיים בממוצע ${fmt(steps.reach)} ביום.` };
  else if (needS > 0) act = { k: 'train', title: needS === 1 ? 'נשאר אימון כוח אחד השבוע' : `${needS} אימוני כוח השבוע`, text: `בימים שתבחר.${M.low ? ` כדאי להתחיל ב${M.low.label}.` : ''}` };
  else act = { k: 'ok', title: 'להמשיך בדיוק ככה', text: 'כל התחומים במסלול השבוע.' };
  const war = warDay(day);
  let warSleep = null, warStrength = 0;
  if (war) {
    const sl = days.map(d => daySupplies(d).sleep.v).filter(v => v != null);
    warSleep = sl.length ? Math.round(sl.reduce((a, b) => a + b, 0) / sl.length * 10) / 10 : null;
    warStrength = strengthDaysInWeek(day);
    const T = targetsOn(day);
    act = !war.chosen && !war.known ? { k: 'war', title: 'לבחור את סוג היום', text: 'לחיצה אחת בכרטיס מצב מלחמה, וכל היעדים של היום מתאימים את עצמם.' }
      : war.lv === 'r' ? { k: 'war', title: 'לאכול ולישון כשאפשר', text: 'היום לא נמדד. כל מנת חלבון שתפגוש היא רווח.' }
      : war.lv === 'g' && warStrength < WAR_SHORT_GOAL ? { k: 'war', title: '12 דקות אימון, כשיש חלון', text: `השבוע ${warStrength} מתוך ${WAR_SHORT_GOAL}. גם אימון אחד בשבוע שומר על הכוח.` }
      : { k: 'war', title: `${T.protein_lo} ג׳ חלבון היום`, text: 'החלבון קודם בכל ארוחה. הקלוריות רק אחריו.' };
  }
  return { y, score: dayScore(y), fresh, days: days.length, full: full.length, kcal, protein, strength: strengthDays, weigh: W, steps, t,
    kState: kcal == null ? null : kcal > t.kcal_hi || kcal < t.kcal_lo ? (Math.min(Math.abs(kcal - t.kcal_hi), Math.abs(kcal - t.kcal_lo)) <= 100 ? 'near' : 'off') : 'ok',
    pState: protein == null ? null : protein >= t.protein_lo ? 'ok' : protein >= t.protein_lo - 15 ? 'near' : 'off',
    war, warSleep, warStrength,
    rate: trT != null && !war ? { now: Number(trT), goal: Number(rate) || 0.75 } : null, act };
}
const fmt = (n) => Math.round(n).toLocaleString('en-US');
