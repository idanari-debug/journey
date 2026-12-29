// Journey — live workout (v47). Photograph a machine once; from then on it is a tile that remembers his last numbers.
// One tap opens it filled with last time, one more tap logs it. Everything is kept on the phone until the cloud confirms it.
import { sb, store, addNew, patchLog } from './data.js';
import { esc, sheet, toast, iso, shiftDay, daysBetween } from './ui.js';
import { guessMuscle } from './engine.js';

const DAY_END_H = 5;
export const MUS = [['chest', 'חזה'], ['back', 'גב'], ['shoulders', 'כתפיים'], ['arms', 'ידיים'], ['legs', 'רגליים'], ['core', 'בטן']];
const MUS_HE = Object.fromEntries(MUS);
const FEEL = ['קל מאוד', 'קל', 'בינוני', 'קשה', 'קשה מאוד'];
// name | muscle | flags: s = weight is per side, b = body weight. Names match the ones the coach already uses.
const LIB = `לחיצת חזה במכשיר|chest|s;פרפר במכשיר|chest;פרפר בכבל|chest|s;פרפר בכבל מלמטה|chest|s;לחיצת חזה במוט|chest;לחיצת חזה בשיפוע|chest|s;שכיבות סמיכה|chest|b;
פולי עליון|back|s;חתירה בישיבה|back;חתירה במכשיר|back|s;משיכה לשכמות בכבל|back;מתח|back|b;חתירה הפוכה|back|b;פשיטת גו|back|b;
הרמות כתפיים במכשיר|shoulders|s;לחיצת כתפיים במכשיר|shoulders|s;הרחקה לצד בכבל|shoulders|s;הרחקה לצד במשקולות|shoulders|s;לחיצה מעל הראש בכבל|shoulders|s;פרפר הפוך|shoulders;
כפיפת מרפקים בכבל|arms;כפיפת מרפקים במשקולות|arms|s;כפיפת מרפקים במכשיר|arms;פשיטת מרפקים בכבל|arms;מקבילים|arms|b;יד אחורית על ספסל|arms|b;
לחיצת רגליים בזווית|legs;לחיצת רגליים בישיבה|legs;פשיטת ברכיים|legs;כפיפת ברכיים|legs;סקוואט|legs;קפיצות סקוואט|legs|b;מקרבים|legs;מרחיקים|legs;תאומים במכשיר|legs;גשר אגן|legs;
כפיפות בטן בכבל|core;כפיפות בטן באלכסון בכבל|core;כפיפות בטן בשיפוע|core|b;כפיפות בטן במכשיר|core;הרמות ברכיים בתלייה|core|b;גלגל בטן|core|b`
  .split(';').map(l => { const [name, muscle, f = ''] = l.trim().split('|'); return { name, muscle, per_side: f === 's', body: f === 'b' }; });

// ---------- on the phone: the running workout, workouts waiting for a connection, and the small pictures ----------
const key = (k) => `journey.live.${k}.${store.userId}`;
const mem = {};
const get = (k, d) => { try { const v = localStorage.getItem(key(k)); return v ? JSON.parse(v) : mem[k] ?? d; } catch { return mem[k] ?? d; } };
const put = (k, v) => { mem[k] = v; try { v == null ? localStorage.removeItem(key(k)) : localStorage.setItem(key(k), JSON.stringify(v)); return true; } catch { return false; } };
export const liveDraft = () => store.userId ? get('draft', null) : null;
const uid = () => crypto.randomUUID();
const newDraft = (day) => ({ id: uid(), day, start: Date.now(), items: [], added: {} });

// Every exercise he can tap: the saved ones, changes still waiting to be sent, and those the coach already read from his words.
const namesOf = (x) => [x.name, ...(Array.isArray(x.aka) ? x.aka : [])]; // aka = names it had before a rename or a merge
function rows() {
  const by = new Map(), add = (x) => by.set(x.id, { ...by.get(x.id), ...x });
  store.exercises.forEach(add);
  for (const q of [...get('queue', []), liveDraft()]) Object.values(q?.added || {}).forEach(add); // rows from v47
  Object.values(get('exq', {})).forEach(add);
  return [...by.values()];
}
function exercises() {
  const all = rows(), names = new Set(all.flatMap(namesOf)), out = all.filter(x => x.active !== false);
  for (const w of store.workouts) for (const l of w.key_lifts || []) if (l?.name && !names.has(l.name)) {
    names.add(l.name);
    const k = LIB.find(x => x.name === l.name);
    out.push({ id: 'h:' + l.name, virtual: true, name: l.name, muscle: k?.muscle || guessMuscle(l.name), per_side: k?.per_side || false, body: k ? k.body : l.kg == null });
  }
  return out;
}
// Save an exercise: kept on the phone first, then sent. An exercise that came from his words becomes a row of its own here,
// and one he removed in the past comes back with its picture and history.
function keep(x, patch = {}) {
  const { virtual, created_at, updated_at, user_id, ...r } = { ...x, ...patch };
  if (virtual || !r.id) {
    const old = rows().find(e => e.active === false && e.name === r.name);
    r.id = old?.id || uid(); r.active = patch.active ?? true;
    if (old) { r.aka = r.aka || old.aka; if (!r.photo && old.photo_at) { r.photo_at = old.photo_at; if (old.photo) r.photo = old.photo; } }
  }
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  const q = get('exq', {}); q[r.id] = { ...q[r.id], ...r };
  if (!put('exq', q)) toast('הזיכרון בטלפון מלא. סיים ושמור את האימון', true);
  setTimeout(flushLive, 60);
  return rows().find(e => e.id === r.id) || r;
}
// Last numbers of an exercise, under any name it had: from a live workout, or from what the coach read out of his own words.
function lastOf(x) {
  const names = new Set(namesOf(x)), waiting = get('queue', []).map(q => ({ day: q.row.day, sets_log: q.row.sets_log }));
  for (const w of [...store.workouts, ...waiting].sort((a, b) => b.day.localeCompare(a.day) || String(b.created_at || '').localeCompare(String(a.created_at || '')))) {
    const e = [...(w.sets_log || [])].reverse().find(i => i.x === x.id || names.has(i.n));
    if (e) return { day: w.day, kg: e.kg, r: e.r, s: e.s, side: e.side, fail: e.fail, top: e.top };
    const l = (w.key_lifts || []).find(i => names.has(i?.name));
    if (l) return { day: w.day, kg: l.kg, r: l.reps, s: l.sets || 3, side: x.per_side, fail: false };
  }
  return null;
}
const ago = (day) => { const n = daysBetween(day, iso()); return n <= 0 ? 'היום' : n === 1 ? 'אתמול' : `לפני ${n} ימים`; };
const kgN = (v) => String(Math.round(v * 100) / 100);
const kgTxt = (e) => e.kg > 0 ? `<span class="lv-nb"><b class="num">${kgN(e.kg)}</b> ק״ג${e.side ? ' לכל צד' : ''}</span>` : '<span class="lv-nb">משקל גוף</span>';
const setsN = (n) => n === 1 ? 'סט אחד' : n === 2 ? 'שני סטים' : `<span class="num">${n}</span> סטים`;
const setTxt = (e) => e.fail && e.top ? `<span class="lv-nb">${setsN(e.s)} עד כשל</span>, <span class="lv-nb">${e.s === 1 ? '' : 'הכי טוב '}<span class="num">${e.r}</span></span>`
  : `<span class="lv-nb">${setsN(e.s)} של <span class="num">${e.r}</span></span>${e.fail ? ' <span class="lv-nb">עד כשל</span>' : ''}`;
const nm = (t) => `<bdi>${esc(t)}</bdi>`; // a name in English keeps its own direction inside the Hebrew line
const count = (n) => n === 1 ? 'תרגיל אחד' : `<span class="num">${n}</span> תרגילים`;
const minTxt = (n) => n < 1 ? 'התחיל עכשיו' : n === 1 ? 'דקה אחת' : n > 90 ? `<span class="num">${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}</span> שעות` : `<span class="num">${n}</span> דקות`;
// The text the coach reads. Same information, in words.
const reps = (n) => n === 1 ? 'חזרה אחת' : `${n} חזרות`, sets = (n) => n === 1 ? 'סט אחד' : `${n} סטים`;
const line = (e) => `• ${e.n} (${MUS_HE[e.m] || 'כללי'}): ${e.kg > 0 ? `${e.kg} ק״ג${e.side ? ' כל צד' : ''}, ` : 'משקל גוף, '}${e.fail ? `${sets(e.s)} עד כשל, בסט הטוב ביותר ${reps(e.r)}` : `${reps(e.r)} כפול ${sets(e.s)}`}`;

// ---------- pictures: cropped to a small square on the phone; the original never leaves it ----------
async function thumb(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const n = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 240;
    c.getContext('2d').drawImage(img, (img.naturalWidth - n) / 2, (img.naturalHeight - n) / 2, n, n, 0, 0, 240, 240);
    for (const q of [.72, .55, .4]) { const s = c.toDataURL('image/jpeg', q); if (s.length < 40000) return s; }
    return c.toDataURL('image/jpeg', .25);
  } finally { URL.revokeObjectURL(url); }
}
const okPhoto = (s) => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null;
const photoOf = (x) => okPhoto(x.photo) || okPhoto(get('pics', {})[x.id]?.p);
async function loadPics() {
  const have = get('pics', {}), need = store.exercises.filter(x => x.photo_at && have[x.id]?.at !== x.photo_at).map(x => x.id);
  if (!need.length) return false;
  const { data, error } = await sb.from('exercises').select('id, photo, photo_at').in('id', need);
  if (error) return false;
  for (const r of data) have[r.id] = { at: r.photo_at, p: r.photo };
  put('pics', have); return true;
}

// ---------- sending. Rows carry an id made on the phone, so a retry never creates a second workout ----------
let sending = null;
export function flushLive() { return sending || (sending = run().finally(() => { sending = null; })); }
async function run() {
  if (!store.userId) return true;
  for (const [id, x] of Object.entries(get('exq', {}))) {
    const sent = JSON.stringify(x);
    try { await addNew('exercises', x); }
    catch (e) { console.error(e); if (!/^2[23]/.test(String(e?.code || ''))) return false; toast('השינוי בתרגיל לא נשמר. נסה שוב', true); }
    const q = get('exq', {}); if (JSON.stringify(q[id]) === sent) { delete q[id]; put('exq', Object.keys(q).length ? q : null); }
  }
  for (const q of get('queue', [])) {
    try {
      for (const { virtual, ...x } of Object.values(q.added || {})) await addNew('exercises', x);
      await addNew('workouts', q.row);
    } catch (e) { console.error(e); return false; }
    put('queue', get('queue', []).filter(z => z.row.id !== q.row.id));
  }
  return true;
}
addEventListener('online', () => { flushLive(); });

// ---------- the open workout on the home screen, so it is never forgotten ----------
const since = (t) => Math.max(0, Math.round((Date.now() - t) / 60000));
export function liveCard() {
  const d = liveDraft(); if (!d) return '';
  const quiet = since(d.last || d.start), n = d.items.length, e = d.items[n - 1];
  return `<section class="card lv-card ${quiet > 60 ? 'late' : ''}" data-live-card>
    <button class="lv-card-m" data-live-go><span class="lv-dot" aria-hidden="true"></span><span><b>${quiet > 60 ? 'האימון עדיין פתוח' : 'אימון חי פתוח'}</b>
      <small><span data-live-min>${minTxt(since(d.start))}</span>${n ? ` · ${count(n)}` : ''}</small>
      ${e ? `<small>${quiet > 60 ? 'רישום אחרון' : 'אחרון'}: ${nm(e.n)}</small>` : ''}</span></button>
    <div class="lv-card-b"><button class="btn small" data-live-go>המשך</button><button class="btn small ghost" data-live-end>סיום</button></div></section>`;
}
export function bindLiveCard(root, open) {
  root.querySelectorAll('[data-live-go]').forEach(b => b.onclick = () => open(false));
  const e = root.querySelector('[data-live-end]'); if (e) e.onclick = () => open(true);
}
setInterval(() => { const m = document.querySelector('[data-live-min]'), d = m && liveDraft(); if (d) m.innerHTML = minTxt(since(d.start)); }, 20000);

// ---------- the screen ----------
const IC = { back: 'M9 5l7 7-7 7', pen: 'M5 19l1-4L16.5 4.5l3 3L9 18z', bin: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12', ok: 'M5 12.5l4.5 4.5L19 7.5', down: 'M6 9l6 6 6-6', cam: 'M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4zM12 10.2a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2z', };
const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;

export function openLive(day, { onDone, menu, end = false } = {}) {
  let d = liveDraft();
  if (!d) { if (day === iso() && new Date().getHours() < DAY_END_H) day = shiftDay(day, -1); d = newDraft(day); }
  const s = sheet('<div class="lv" data-lv></div><input type="file" accept="image/*" capture="environment" hidden data-file>', { onClose: () => { clearInterval(tick); onDone?.(); } });
  const root = s.el.querySelector('[data-lv]'), file = s.el.querySelector('[data-file]'), scroller = s.el.closest('.sheet');
  scroller.classList.add('lv-sheet');
  let photoFor = null, stamp = null, all = false, mus = null, man = false;
  const back = `<button class="lv-back" data-back>${svg(IC.back)}לרשימה</button>`;
  const save = () => { if (!put('draft', d)) toast('הזיכרון בטלפון מלא. סיים ושמור את האימון', true); };
  const mins = () => Math.max(0, Math.round((Date.now() - d.start) / 60000));
  // Closed long after the last exercise (forgotten open): the workout ended at the last exercise, not now.
  const length = () => d.last && since(d.last) > 20 ? Math.max(1, Math.round((d.last - d.start) / 60000)) : mins();
  const tick = setInterval(() => { const m = root.querySelector('[data-min]'); if (m) m.innerHTML = minTxt(mins()); }, 15000);
  const show = (html) => { root.innerHTML = html; scroller.scrollTop = 0; };
  const shoot = (x = null, then = edit) => { photoFor = x && { x, then }; file.value = ''; file.click(); };
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    let p; try { p = await thumb(f); } catch { toast('התמונה לא נקראה. נסה שוב', true); return; }
    if (photoFor) photoFor.then(keep(photoFor.x, { photo: p, photo_at: new Date().toISOString() })); else pick(p);
  };

  // What usually comes with what he already did today goes first, then what he did most recently.
  function ordered(list, done, L) {
    const names = new Set(d.items.map(i => i.n)), score = new Map();
    if (names.size) for (const w of store.workouts) {
      const n = (w.sets_log || []).map(i => i.n).concat((w.key_lifts || []).map(i => i?.name));
      if (n.some(x => names.has(x))) for (const x of new Set(n)) score.set(x, (score.get(x) || 0) + 1);
    }
    return list.sort((a, b) => done.has(a.id) - done.has(b.id) || (score.get(b.name) || 0) - (score.get(a.name) || 0) || (L.get(b.id)?.day || '').localeCompare(L.get(a.id)?.day || '') || a.name.localeCompare(b.name, 'he'));
  }
  function logRow(e, i) {
    const x = rows().find(z => z.id === e.x) || { id: e.x, name: e.n, per_side: e.side }, l = lastOf(x), same = l && !!l.side === !!e.side;
    const up = same && l.kg > 0 && e.kg > l.kg ? `עלייה של <span class="num">${kgN(e.kg - l.kg)}</span> ק״ג`
      : same && (l.kg || 0) === (e.kg || 0) && !!l.fail === !!e.fail && !!l.top === !!e.top && e.r > l.r ? (e.r - l.r === 1 ? 'עלייה של חזרה אחת' : `עלייה של <span class="num">${e.r - l.r}</span> חזרות`) : null;
    return `<button class="lv-row ${stamp === i ? 'new' : ''}" data-i="${i}"><span class="lv-ok">${svg(IC.ok)}</span><span class="lv-n">${nm(e.n)}<small>${setTxt(e)}</small></span><span class="lv-v">${kgTxt(e)}${up ? `<small class="lv-up">${up}</small>` : ''}</span></button>`;
  }
  function home() {
    const ex = exercises(), done = new Set(d.items.map(i => i.x)), L = new Map(ex.map(x => [x.id, lastOf(x)])), n = d.items.length;
    ordered(ex, done, L);
    const have = MUS.filter(([k]) => ex.some(x => x.muscle === k)), chips = ex.length > 7 && have.length > 1;
    if (!chips || !have.some(([k]) => k === mus)) mus = null;
    const shown = mus ? ex.filter(x => x.muscle === mus) : ex, from = all ? 0 : Math.max(0, n - 1);
    show(`<div class="lv-top"><h2>אימון חי</h2><span class="muted small"><span data-min>${minTxt(mins())}</span>${d.day !== iso() ? ` · ליום <span class="num">${d.day.slice(8)}.${d.day.slice(5, 7)}</span>` : ''}</span></div>
      ${n ? `<div class="lv-log">${n > 1 ? `<button class="lv-all ${all ? 'open' : ''}" data-all aria-expanded="${all}"><span>נרשמו ${count(n)}</span>${svg(IC.down)}</button>` : ''}${d.items.map((e, i) => i >= from ? logRow(e, i) : '').join('')}</div>` : `<p class="lv-hint">${ex.length ? 'סימון ה־✓ רושם כמו בפעם הקודמת. לחיצה על השם משנה מספרים.' : 'צלם את המכשיר הראשון. מהפעם הבאה הוא יחכה כאן עם המספרים האחרונים.'}</p>`}
      ${chips ? `<div class="chips lv-mus">${have.map(([k, l]) => `<button class="chip ${mus === k ? 'on' : ''}" data-m="${k}" aria-pressed="${mus === k}">${l}</button>`).join('')}</div>` : ''}
      ${ex.length ? `<div class="lv-lh"><h4>${man ? 'עריכת הרשימה' : 'התרגילים שלי'}</h4><button class="link" data-man>${man ? 'חזרה לרישום' : 'עריכה'}</button></div>` : ''}
      <div class="lv-list ${man ? 'man' : ''}">${shown.map(x => { const p = photoOf(x), l = L.get(x.id); return `<div class="lv-item ${done.has(x.id) && !man ? 'done' : ''}">
        ${p ? `<button class="lv-pic" data-x="${esc(x.id)}" tabindex="-1" aria-hidden="true"><img src="${p}" alt=""></button>` : `<button class="lv-pic" data-ph="${esc(x.id)}" aria-label="צילום: ${esc(x.name)}">${svg(IC.cam)}</button>`}
        <button class="lv-main" data-x="${esc(x.id)}"><b>${nm(x.name)}</b><small>${man ? `${MUS_HE[x.muscle] || 'לא נבחר שריר'} · <span class="lv-ed">שינוי פרטים</span>` : l ? `${kgTxt(l)} · ${setTxt(l)}` : 'עוד לא נרשם'}</small></button>
 ${man ? `<button class="lv-same lv-rm" data-rm="${esc(x.id)}" aria-label="הסרה מהרשימה: ${esc(x.name)}">${svg(IC.bin)}</button>` : ''}
        ${l && !l.fail && !man ? `<button class="lv-same" data-same="${esc(x.id)}" aria-label="רישום כמו בפעם הקודמת: ${esc(x.name)}">${svg(IC.ok)}</button>` : ''}</div>`; }).join('')}</div>
      <div class="lv-links"><button class="link" data-list>תרגיל אחר, בלי צילום</button>
      ${menu ? '<button class="link" data-menu>רישום הליכה, ריצה או מנוחה</button>' : ''}
      ${liveDraft() ? '<button class="link danger-link" data-drop>ביטול האימון</button>' : ''}</div>
      <div class="lv-foot"><button class="btn lv-shootb" data-cam>${svg(IC.cam)}צילום מכשיר</button>${n ? '<button class="btn ghost" data-end>סיום</button>' : ''}</div>`);
    stamp = null;
    const of = (id) => ex.find(x => x.id === id), on = (sel, fn) => root.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
    on('[data-cam]', () => shoot());
    on('[data-list]', () => pick(null));
    on('[data-end]', finish);
    on('[data-menu]', () => { s.close(); setTimeout(menu, 280); });
    on('[data-all]', () => { all = !all; home(); });
    on('.lv-mus [data-m]', (b) => { mus = mus === b.dataset.m ? null : b.dataset.m; const y = scroller.scrollTop; home(); scroller.scrollTop = y; });
    on('[data-x]', (b) => man ? form(of(b.dataset.x), home) : edit(of(b.dataset.x)));
    on('[data-ph]', (b) => shoot(of(b.dataset.ph), man ? home : edit));
    on('[data-man]', () => { man = !man; const y = scroller.scrollTop; home(); scroller.scrollTop = y; });
    on('[data-rm]', (b) => {
      if (!b.classList.contains('armed')) { root.querySelectorAll('.lv-rm.armed').forEach(z => { z.classList.remove('armed'); z.innerHTML = svg(IC.bin); }); b.classList.add('armed'); b.textContent = 'להסיר'; return; }
      const y = scroller.scrollTop; remove(of(b.dataset.rm)); home(); scroller.scrollTop = y;
    });
    on('[data-same]', (b) => { const x = of(b.dataset.same), l = lastOf(x); log(x, { kg: l.kg || 0, r: l.r, s: l.s, side: !!l.side, fail: !!l.fail }); });
    on('[data-i]', (b) => { const i = Number(b.dataset.i), e = d.items[i]; edit(of(e.x) || { id: e.x, name: e.n, muscle: e.m, per_side: e.side, body: !e.kg }, i); });
    on('[data-drop]', (b) => { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'לחיצה נוספת תמחק את כל מה שנרשם באימון הזה'; return; } put('draft', null); s.close(); toast('האימון בוטל'); });
  }
  function log(x, e, at = null) {
    const o = x.virtual || !x.id ? keep(x) : x;
    const item = { x: o.id, n: x.name, m: x.muscle || null, kg: e.kg, r: e.r, s: e.s, side: !!e.side && e.kg > 0, fail: !!e.fail, ...(e.fail && e.top ? { top: true } : {}) };
    d.last = Date.now();
    if (at != null) d.items[at] = item; else d.items.push(item);
    stamp = at ?? d.items.length - 1; save(); home();
  }

  // Which machine is this? His own without a picture first, then the full list, or a new name.
  function pick(photo) {
    const mine = exercises(), names = new Set(mine.map(x => x.name));
    const list = [...mine.filter(x => !photo || !photoOf(x)), ...LIB.filter(x => !names.has(x.name)), ...(photo ? mine.filter(photoOf) : [])];
    show(`${back}${photo ? `<img class="lv-shot" src="${photo}" alt="">` : ''}<h2>${photo ? 'מה המכשיר הזה?' : 'איזה תרגיל?'}</h2>
      <input class="ta" data-q maxlength="40" placeholder="חיפוש, או שם חדש" dir="rtl" enterkeyhint="done" aria-label="שם התרגיל" autocomplete="off">
      <div class="chips lv-mus">${MUS.map(([k, l]) => `<button class="chip" data-m="${k}">${l}</button>`).join('')}</div><div class="lv-opts" data-opts></div>`);
    const q = root.querySelector('[data-q]'), box = root.querySelector('[data-opts]'); let m = null;
    const draw = () => {
      const t = q.value.trim(), hit = list.filter(x => (!m || x.muscle === m) && t.split(/\s+/).every(w => x.name.includes(w)));
      box.innerHTML = hit.map(x => `<button data-k="${list.indexOf(x)}"><span>${nm(x.name)}</span><small>${MUS_HE[x.muscle] || ''}</small></button>`).join('') + (t && !list.some(x => x.name === t) ? `<button class="lv-newn" data-new><span>להוסיף: ${nm(t)}</span><small>${MUS_HE[m || guessMuscle(t)] || 'כדאי לבחור שריר למעלה'}</small></button>` : '');
    };
    const take = (x) => { edit(photo ? keep(x, { photo, photo_at: new Date().toISOString() }) : x); };
    q.oninput = () => { q.dir = /^[^\u0590-\u05ff]*[a-z]/i.test(q.value) ? 'ltr' : 'rtl'; draw(); }; draw();
    root.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { m = m === b.dataset.m ? null : b.dataset.m; root.querySelectorAll('[data-m]').forEach(z => z.classList.toggle('on', z.dataset.m === m)); draw(); });
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if ('new' in b.dataset) { const name = q.value.trim().replace(/[\u0000-\u001f<>]/g, '').slice(0, 40); if (name) take({ name, muscle: m || guessMuscle(name), per_side: false, body: false }); return; }
      take({ ...list[Number(b.dataset.k)] });
    };
    root.querySelector('[data-back]').onclick = home;
  }

  // The numbers: filled with last time. Most of the time only the button is needed.
  function edit(x, at = null) {
    const l = lastOf(x), e = at != null ? { ...d.items[at] } : { kg: l ? l.kg || 0 : x.body ? 0 : 20, r: l?.r || 12, s: l?.s || 3, side: l?.side ?? !!x.per_side, fail: !!l?.fail };
    const again = (z) => edit(z, at), failHint = () => { root.querySelector('[data-rl]').textContent = e.fail ? 'בסט השיא' : 'בכל סט'; root.querySelector('[data-fh]').hidden = !e.fail; };
    const p = photoOf(x), cap = { kg: [0, 500], r: [1, 200], s: [1, 20] };
    const row = (k, label, unit = '') => `<div class="lv-st"><span>${label}${unit ? `<small ${k === 'r' ? 'data-rl' : ''}>${unit}</small>` : ''}</span><button data-dn="${k}" aria-label="פחות ${label}">−</button><input class="num" dir="ltr" data-v="${k}" inputmode="${k === 'kg' ? 'decimal' : 'numeric'}" enterkeyhint="done" maxlength="6" value="${k === 'kg' ? (e.kg > 0 ? kgN(e.kg) : '') : e[k]}" ${k === 'kg' ? 'placeholder="גוף"' : ''} aria-label="${label}"><button data-up="${k}" aria-label="עוד ${label}">+</button></div>`;
    show(`${back}
      <div class="lv-ex"><button class="lv-pic" data-shoot aria-label="צילום המכשיר">${p ? `<img src="${p}" alt="">` : svg(IC.cam)}</button><div class="lv-ext"><h2>${nm(x.name)}</h2><p class="muted small">${l ? `<span>${ago(l.day)}</span><span>${kgTxt(l)} · ${setTxt(l)}</span>` : 'פעם ראשונה'}</p></div><button class="lv-pen" data-form aria-label="עריכת התרגיל">${svg(IC.pen)}<small>עריכה</small></button></div>
      ${row('kg', 'משקל', 'ק״ג')}${row('r', 'חזרות', 'בכל סט')}${row('s', 'סטים')}
      <div class="chips"><button class="chip ${e.side ? 'on' : ''}" data-t="side" aria-pressed="${!!e.side}">המשקל לכל צד</button><button class="chip ${e.fail ? 'on' : ''}" data-t="fail" aria-pressed="${!!e.fail}">עד כשל</button></div>
      <p class="muted small lv-fh" data-fh hidden>רושמים את הסט עם הכי הרבה חזרות. בדרך כלל זה הראשון.</p>
      ${at != null ? '<button class="link danger-link" data-del>הסרה מהאימון</button>' : ''}
      <div class="lv-foot"><button class="btn" data-ok>${at != null ? 'שמירת התיקון' : 'רישום'}</button></div>`);
    const inp = (k) => root.querySelector(`[data-v="${k}"]`), side = root.querySelector('[data-t="side"]');
    const read = (k) => { const t = inp(k).value.trim().replace(',', '.'); if (!t) return k === 'kg' ? 0 : null; const v = Number(t); return Number.isFinite(v) && v >= cap[k][0] && v <= cap[k][1] ? (k === 'kg' ? Math.round(v * 100) / 100 : Math.round(v)) : null; };
    const sync = () => { side.hidden = !(read('kg') > 0); };
    const bump = (k, n) => {
      const v = read(k) ?? e[k], by = k === 'kg' && v % 2.5 === 0 ? 2.5 : 1; // plates go by 2.5; a cable stack such as 36 or 41 goes by 1
      e[k] = Math.min(cap[k][1], Math.max(cap[k][0], v + n * by)); inp(k).value = k === 'kg' ? (e.kg > 0 ? kgN(e.kg) : '') : e[k]; sync();
    };
    // A tap moves one step; holding keeps going.
    root.querySelectorAll('[data-up],[data-dn]').forEach(b => {
      const k = b.dataset.up || b.dataset.dn, n = b.dataset.up ? 1 : -1; let t, held = false;
      const stop = () => clearTimeout(t), again = () => { if (!b.isConnected) return; held = true; bump(k, n); t = setTimeout(again, 110); };
      b.onpointerdown = () => { held = false; t = setTimeout(again, 420); };
      b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
      b.onclick = () => { stop(); if (!held) bump(k, n); held = false; };
    });
    root.querySelectorAll('[data-v]').forEach(i => { i.onfocus = () => i.select(); i.oninput = sync; i.onkeydown = (ev) => { if (ev.key === 'Enter') i.blur(); }; });
    root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const v = e[b.dataset.t] = !e[b.dataset.t]; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); failHint(); });
    root.querySelector('[data-back]').onclick = home;
    root.querySelector('[data-shoot]').onclick = () => shoot(x, again);
    root.querySelector('[data-form]').onclick = () => form(x, again);
    root.querySelector('[data-del]')?.addEventListener('click', () => { d.items.splice(at, 1); save(); home(); });
    root.querySelector('[data-ok]').onclick = () => {
      for (const [k, name] of [['kg', 'המשקל'], ['r', 'מספר החזרות'], ['s', 'מספר הסטים']]) { const v = read(k); if (v == null) { toast(`${name} לא נראה תקין`, true); inp(k).focus(); return; } e[k] = v; }
      e.top = e.fail; log(x, e, at);
    };
    sync(); failHint();
  }

  // ---------- change an exercise, join duplicates, or take it off the list. Workouts already saved never change ----------
  const swap = (from, to) => { for (const i of d.items) if (i.x === from.id) Object.assign(i, { x: to.id, n: to.name, m: to.muscle || null }); if (liveDraft()) save(); };
  function remove(x) { keep(x, { active: false }); toast('הוסר מהרשימה. האימונים שנשמרו לא השתנו'); }
  function join(into, from) {
    const p = !photoOf(into) && photoOf(from);
    const to = keep(into, { aka: [...new Set([...namesOf(into), ...namesOf(from)])].filter(n => n !== into.name), ...(p ? { photo: p, photo_at: new Date().toISOString() } : {}) });
    if (!from.virtual) keep(from, { active: false });
    swap(from, to); toast('אוחדו לתרגיל אחד, עם כל ההיסטוריה'); return to;
  }
  function form(x, done) {
    const p = photoOf(x); let m = x.muscle || null;
    show(`<button class="lv-back" data-back>${svg(IC.back)}חזרה</button><h2>עריכת תרגיל</h2>
      <div class="lv-ex"><button class="lv-pic" data-shoot aria-label="החלפת צילום">${p ? `<img src="${p}" alt="">` : svg(IC.cam)}</button><label class="fld lv-ext"><span>שם</span><input class="ta" data-name maxlength="40" value="${esc(x.name)}" dir="${/^[^\u0590-\u05ff]*[a-z]/i.test(x.name) ? 'ltr' : 'rtl'}" autocomplete="off" enterkeyhint="done"></label></div>
      <h4>על איזה שריר הוא עובד?</h4>
      <div class="chips lv-m3">${MUS.map(([k, l]) => `<button class="chip ${m === k ? 'on' : ''}" data-m="${k}" aria-pressed="${m === k}">${l}</button>`).join('')}</div>
      <p class="muted small">שינוי השריר מתעדכן גם באיזון השרירים של האימונים החיים שכבר נשמרו.</p>
      <div class="lv-links"><button class="link" data-join>איחוד עם תרגיל כפול</button><button class="link danger-link" data-del>הסרה מהרשימה</button></div>
      <div class="lv-foot"><button class="btn" data-ok>שמירה</button></div>`);
    const name = root.querySelector('[data-name]'), ok = root.querySelector('[data-ok]'), del = root.querySelector('[data-del]');
    const clean = () => name.value.trim().replace(/[\u0000-\u001f<>]/g, '').slice(0, 40);
    const now = () => ({ ...x, name: clean() || x.name, muscle: m });
    name.oninput = () => { name.dir = /^[^\u0590-\u05ff]*[a-z]/i.test(name.value) ? 'ltr' : 'rtl'; ok.textContent = 'שמירה'; ok.classList.remove('armed'); };
    name.onkeydown = (ev) => { if (ev.key === 'Enter') name.blur(); };
    root.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { m = b.dataset.m; root.querySelectorAll('[data-m]').forEach(z => { z.classList.toggle('on', z === b); z.setAttribute('aria-pressed', z === b); }); });
    root.querySelector('[data-back]').onclick = () => done(x);
    root.querySelector('[data-shoot]').onclick = () => shoot(x, (z) => form(z, done));
    const store1 = () => { const n = now(), aka = [...new Set(namesOf(x))].filter(z => z !== n.name), to = keep(x, { name: n.name, muscle: m, ...(aka.length || x.aka ? { aka } : {}) }); swap(x, to); return to; };
    ok.onclick = () => {
      if (!clean()) { toast('צריך שם לתרגיל', true); name.focus(); return; }
      const twin = exercises().find(z => z.id !== x.id && z.name === clean());
      if (twin && !ok.classList.contains('armed')) { ok.classList.add('armed'); ok.textContent = 'השם כבר קיים. לאחד ביניהם?'; return; }
      if (twin) { done(join({ ...twin, muscle: m }, x)); return; }
      const to = store1(); toast('התרגיל עודכן'); done(to);
    };
    root.querySelector('[data-join]').onclick = () => joinList(store1(), done);
    del.onclick = () => { if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'לחיצה נוספת תסיר אותו מהרשימה'; return; } remove(x); home(); };
  }
  function joinList(x, done) {
    const list = exercises().filter(z => z.id !== x.id).sort((a, b) => (b.muscle === x.muscle) - (a.muscle === x.muscle) || a.name.localeCompare(b.name, 'he'));
    show(`<button class="lv-back" data-back>${svg(IC.back)}חזרה</button><h2>איחוד עם ${nm(x.name)}</h2><p class="muted small">איזה תרגיל הוא בעצם אותו דבר? ההיסטוריה שלו תעבור לכאן, והוא יירד מהרשימה.</p>
      <div class="lv-opts">${list.map((z, i) => `<button data-k="${i}"><span>${nm(z.name)}</span><small>${MUS_HE[z.muscle] || ''}</small></button>`).join('') || '<p class="muted">אין תרגיל נוסף ברשימה.</p>'}</div>`);
    root.querySelector('[data-back]').onclick = () => form(x, done);
    root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      if (!b.classList.contains('armed')) { root.querySelectorAll('[data-k].armed').forEach(z => { z.classList.remove('armed'); z.lastElementChild.textContent = MUS_HE[list[z.dataset.k].muscle] || ''; }); b.classList.add('armed'); b.lastElementChild.textContent = 'לחיצה נוספת לאיחוד'; return; }
      form(join(x, list[Number(b.dataset.k)]), done);
    });
  }

  function finish() {
    const m = length(); let feel = null, busy = false;
    show(`${back}<h2>סיכום האימון</h2>
      <div class="lv-log">${d.items.map(e => `<div class="lv-row"><span class="lv-n">${nm(e.n)}<small>${setTxt(e)}</small></span><span class="lv-v">${kgTxt(e)}</span></div>`).join('')}</div>
      <div class="inline-in"><span>משך</span><input class="num-in num" inputmode="numeric" data-dur value="${m >= 5 && m <= 240 ? m : ''}" placeholder="60"><span>דקות</span></div>${d.last && since(d.last) > 20 ? '<p class="muted small">חושב עד הרישום האחרון, לא עד עכשיו.</p>' : ''}
      <h4>כמה קשה היה?</h4><div class="chips lv-feel">${FEEL.map((f, i) => `<button class="chip" data-f="${i + 1}">${f}</button>`).join('')}</div>
      <label class="fld"><span>עוד משהו? לא חובה</span><textarea class="ta" rows="2" data-note maxlength="600" placeholder="למשל: הכתף הרגישה טוב"></textarea></label>
      <div class="lv-foot"><button class="btn" data-save>שמירת האימון</button></div>`);
    root.querySelector('[data-back]').onclick = home;
    root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { feel = feel === Number(b.dataset.f) ? null : Number(b.dataset.f); root.querySelectorAll('[data-f]').forEach(z => z.classList.toggle('on', Number(z.dataset.f) === feel)); });
    root.querySelector('[data-save]').onclick = async (ev) => {
      if (busy) return; busy = true; ev.target.textContent = 'שומר…';
      const dur = Number(root.querySelector('[data-dur]').value), extra = root.querySelector('[data-note]').value.trim();
      const row = { id: d.id, day: d.day, kind: 'strength', source: 'manual', intensity: feel, duration_min: dur > 0 && dur < 600 ? Math.round(dur) : null,
        note: ['אימון כוח', ...d.items.map(line), extra].filter(Boolean).join('\n'), sets_log: d.items,
        key_lifts: d.items.map(e => ({ name: e.n, kg: e.kg > 0 ? e.kg : null, reps: e.r, sets: e.s, ...(e.fail ? { fail: true } : {}) })) };
      if (!put('queue', [...get('queue', []).filter(q => q.row.id !== d.id), { row, added: d.added || {} }])) { busy = false; ev.target.textContent = 'שמירת האימון'; toast('הזיכרון בטלפון מלא, האימון עוד לא נשמר', true); return; }
      put('draft', null); patchLog(d.day, { trained: true, rest_day: false });
      const ok = await flushLive();
      s.close(); toast(ok ? 'האימון נשמר' : 'נשמר בטלפון. יעלה לבד כשיהיה חיבור');
    };
  }
  if (end && d.items.length) finish(); else home();
  loadPics().then(changed => { if (changed && root.querySelector('.lv-list')) home(); }).catch(() => {});
}
