// Journey — food: items grouped into meals (breakfast, lunch, dinner, snacks).
// A meal can hold several items: two plates photographed apart, a protein shake added later, a fixed item.
import { store, addMeal, deleteMeal, addFixedMeal, updateMeal, updateFixedMeal, removeFixedMeal, sb, addDraft, deleteDraft, draftsFor, logFor } from './data.js';
import { esc, iso, shiftDay, fmtDay, fmtNum, sheet, toast, hourNow, reduced, glide, edgeScroll, pointAt } from './ui.js';

export const STATION_URL = 'https://claude.ai/artifact/5FUPfTohNMTnUkYxhyJShq';
export const SLOTS = [['breakfast', 'בוקר'], ['lunch', 'צהריים'], ['dinner', 'ערב'], ['snack', 'נשנושים ותוספות']];
const SLOT_NAME = Object.fromEntries(SLOTS);
const CONF = { high: 'ביטחון גבוה', medium: 'ביטחון בינוני', low: 'ביטחון נמוך' };
const SRC = { photo: 'צילום', fixed: 'קבוע', manual: 'הערכה', barcode: 'ברקוד', label: 'תווית', text: 'תיאור במילים' };

export const slotNow = () => { const h = hourNow(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : 'dinner'; };
export const slotOf = (m) => m.slot || (() => { const h = new Date(m.eaten_at).getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : 'dinner'; })();
// The time a meal is saved at. Today: now. Another day: a typical time for that meal, so the day and the meal are right
// however late it is logged (days later, after the Claude quota comes back).
const SLOT_TIME = { breakfast: '09:00', lunch: '13:30', dinner: '19:30', snack: '16:30' };
export const whenFor = (day, slot) => day === iso() ? new Date().toISOString() : new Date(`${day}T${SLOT_TIME[slot] || '13:00'}:00`).toISOString();
// Keep the clock time, change the date (moving a meal to another day).
const onDay = (at, day) => { const t = new Date(at); const d = new Date(day + 'T12:00:00'); d.setHours(t.getHours(), t.getMinutes(), 0, 0); return d.toISOString(); };
const dayName = (d) => { const f = fmtDay(d); return f === 'היום' || f === 'אתמול' ? f : (d === shiftDay(iso(), -2) ? 'שלשום' : f); };
const ddmm = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
const timeOf = (m) => new Date(m.eaten_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
const titleOf = (m) => m.note || (Array.isArray(m.items) && m.items.length ? m.items.map(i => i.n || i.name).filter(Boolean).slice(0, 3).join(', ') : 'פריט');

const ICON_EDIT = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
// Two quiet marks for meal structure: a protein-rich meal (30 g+) and a meal with real vegetables (100 g+).
const marks = (m) => (Number(m.protein) >= 30 ? '<span class="mk mk-p" title="30 גרם חלבון ומעלה">30+</span>' : '') + (Number(m.veg_g) >= 100 ? '<span class="mk mk-v" title="ירק">ירק</span>' : '');
const ICON_GRIP = '<svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="1.4"/><circle cx="15" cy="7" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="17" r="1.4"/><circle cx="15" cy="17" r="1.4"/></svg>';
export function mealRow(m) {
  return `<div class="meal-row" data-row="${esc(m.id)}">
    <span class="mr-grip" data-grip="${esc(m.id)}" aria-label="גרירה לארוחה אחרת">${ICON_GRIP}</span>
    <button class="mr-main" data-meal="${esc(m.id)}">
      <span class="meal-time num">${esc(timeOf(m))}</span>
      <span class="meal-name">${esc(titleOf(m))}<small>${esc(SRC[m.source] || '')}${m.confidence ? ' · ' + esc(CONF[m.confidence]) : ''}${marks(m)}</small></span>
      <span class="meal-k"><span class="num">${fmtNum(m.kcal)}</span><small><span class="num">${fmtNum(m.protein)}</span> ג׳ חלבון</small></span></button>
    <button class="ic-btn" data-edit-meal="${esc(m.id)}" aria-label="עריכה">${ICON_EDIT}</button>
    <button class="ic-btn danger" data-del-meal="${esc(m.id)}" aria-label="מחיקה">${ICON_TRASH}</button></div>`;
}

// The day's food, grouped by meal, with a "+" on every meal.
const ICON_WAIT = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
export function draftRow(d) {
  return `<div class="meal-row draft-row" data-draft-row="${esc(d.id)}">
    <span class="dr-ic" aria-hidden="true">${ICON_WAIT}</span>
    <button class="mr-main" data-draft="${esc(d.id)}">
      <span class="meal-name">${esc(d.note)}<small>ממתין לניתוח · לחיצה להשלמה</small></span>
      <span class="dr-go">השלמה</span></button>
    <button class="ic-btn danger" data-del-draft="${esc(d.id)}" aria-label="מחיקה">${ICON_TRASH}</button></div>`;
}
export function mealsHtml(day, items) {
  const drafts = draftsFor(day);
  const groups = SLOTS.map(([k, name]) => ({ k, name, list: items.filter(m => slotOf(m) === k), wait: drafts.filter(d => d.slot === k) }));
  return groups.map(g => `<div class="meal-group ${g.list.length || g.wait.length ? '' : 'is-empty'}" data-drop="${g.k}">
      <div class="mg-h"><b>${g.name}</b>${g.list.length ? `<span class="muted small"><span class="num">${fmtNum(g.list.reduce((s, m) => s + (m.kcal || 0), 0))}</span> קק״ל · <span class="num">${fmtNum(g.list.reduce((s, m) => s + (m.protein || 0), 0))}</span> ג׳ חלבון</span>` : ''}
        <button class="mg-add" data-add-slot="${g.k}" aria-label="הוספת פריט ל${g.name}">+ פריט</button></div>
      ${g.list.map(mealRow).join('')}${g.wait.map(draftRow).join('')}</div>`).join('');
}

document.addEventListener('click', (e) => {
  const ed = e.target.closest('[data-edit-meal]'), dl = e.target.closest('[data-del-meal]'), b = e.target.closest('[data-meal]');
  const find = (id) => store.meals.find(x => x.id === id);
  if (ed) { const m = find(ed.dataset.editMeal); if (m) editItem(m, 'meal'); return; }
  if (dl) { const m = find(dl.dataset.delMeal); if (m) confirmDelete(titleOf(m), async () => { await deleteMeal(m.id); }); return; }
  if (b) { const m = find(b.dataset.meal); if (m) openMealDetail(m); return; }
  const dr = e.target.closest('[data-draft]'), dd = e.target.closest('[data-del-draft]');
  if (dr) { const d = store.drafts.find(x => x.id === dr.dataset.draft); if (d) openDraft(d); return; }
  if (dd) { const d = store.drafts.find(x => x.id === dd.dataset.delDraft); if (d) confirmDelete(d.note, async () => { await deleteDraft(d.id); }); }
});

// Drag a meal by its grip onto another meal of the day (e.g. dinner → lunch). Saved on release.
// Near the top or bottom edge the page scrolls by itself; on release the row glides into its new group,
// and if the save fails it glides back, so the list never shows a place that was not saved.
let mdrag = null;
const placeRow = () => {
  const { row, x, y, x0, y0, sy0 } = mdrag;
  row.style.transform = `translate(${x - x0}px, ${y - y0 + (scrollY - sy0)}px)`;
  const grp = pointAt(x, y, row)?.closest('[data-drop]');
  document.querySelectorAll('[data-drop].drop-on').forEach(g => g !== grp && g.classList.remove('drop-on'));
  if (grp && grp.dataset.drop !== mdrag.from) grp.classList.add('drop-on');
  mdrag.over = grp?.dataset.drop || null;
};
const moveRow = (row, target) => {
  const rows = [...document.querySelectorAll('.meal-row')];
  const from = row.getBoundingClientRect(); // where the finger left it
  row.style.transform = '';
  glide(rows, () => target.append(row), { skip: row });
  const to = row.getBoundingClientRect();
  if (!reduced()) row.animate?.([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
};
const settle = (row) => {
  const from = row.getBoundingClientRect(); row.style.transform = '';
  const to = row.getBoundingClientRect();
  if (!reduced()) row.animate?.([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
};
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('[data-grip]'); if (!g) return;
  const row = g.closest('.meal-row');
  e.preventDefault(); g.setPointerCapture(e.pointerId);
  mdrag = { id: g.dataset.grip, row, g, y0: e.clientY, x0: e.clientX, x: e.clientX, y: e.clientY, sy0: scrollY, from: row.closest('[data-drop]')?.dataset.drop, over: null };
  mdrag.stopScroll = edgeScroll(() => mdrag ? mdrag.y : null, () => mdrag && placeRow());
  row.classList.add('dragging'); document.body.classList.add('meal-dragging');
});
document.addEventListener('pointermove', (e) => {
  if (!mdrag) return;
  mdrag.x = e.clientX; mdrag.y = e.clientY; placeRow();
});
const mend = async () => {
  if (!mdrag) return;
  const { id, row, over, from, stopScroll } = mdrag; mdrag = null; stopScroll();
  row.classList.remove('dragging'); document.body.classList.remove('meal-dragging');
  document.querySelectorAll('[data-drop].drop-on').forEach(x => x.classList.remove('drop-on'));
  const home = document.querySelector(`[data-drop="${from}"]`);
  if (!over || over === from) { settle(row); return; } // back to the same place it came from
  const target = document.querySelector(`[data-drop="${over}"]`);
  if (target) moveRow(row, target); else row.style.transform = ''; // move now, the save follows
  try { await updateMeal(id, { slot: over }); toast(`הועבר ל${SLOT_NAME[over].split(' ')[0]}`); }
  catch { if (home && row.isConnected) moveRow(row, home); toast('לא הועבר, בדוק רשת', true); }
};
document.addEventListener('pointerup', mend); document.addEventListener('pointercancel', mend);

// Delete with a clear confirmation.
export function confirmDelete(name, run) {
  const s = sheet(`<h2>למחוק?</h2><p>"${esc(name)}" יימחק. אי אפשר לבטל.</p>
    <div class="btn-row"><button class="btn danger" data-yes>מחיקה</button><button class="btn ghost" data-no>ביטול</button></div>`);
  s.el.querySelector('[data-no]').onclick = s.close;
  s.el.querySelector('[data-yes]').onclick = async () => { try { await run(); s.close(); toast('נמחק'); } catch { toast('לא נמחק, בדוק רשת', true); } };
}

// Edit name and values of an item (kind 'meal') or a fixed item (kind 'fixed').
function editItem(m, kind) {
  const name = kind === 'meal' ? titleOf(m) : m.name;
  const s = sheet(`<h2>עריכה</h2>
    <label class="fld"><span>שם</span><input class="ta" data-n value="${esc(name)}"></label>
    <div class="edit-grid">
      <label class="fld"><span>קק״ל</span><input class="num-in num" inputmode="decimal" data-k value="${esc(m.kcal ?? '')}"></label>
      <label class="fld"><span>חלבון</span><input class="num-in num" inputmode="decimal" data-p value="${esc(m.protein ?? '')}"></label>
      <label class="fld"><span>פחמימה</span><input class="num-in num" inputmode="decimal" data-c value="${esc(m.carbs ?? '')}"></label>
      <label class="fld"><span>שומן</span><input class="num-in num" inputmode="decimal" data-f value="${esc(m.fat ?? '')}"></label>
    </div>
    ${kind === 'meal' ? `<h4>שייך ל</h4><div class="seg small" data-move>${SLOTS.map(([k, n]) => `<button data-v="${k}" class="${slotOf(m) === k ? 'on' : ''}">${n.split(' ')[0]}</button>`).join('')}</div>
      <label class="time-f day-f"><span>יום</span><input type="date" data-meal-day value="${esc(iso(new Date(m.eaten_at)))}" max="${iso()}" min="${shiftDay(iso(), -119)}"></label>` : ''}
    <button class="btn" data-save>שמירה</button>`);
  let slot = kind === 'meal' ? slotOf(m) : null;
  s.el.querySelectorAll('[data-move] button').forEach(b => b.onclick = () => { slot = b.dataset.v; s.el.querySelectorAll('[data-move] button').forEach(x => x.classList.toggle('on', x === b)); });
  const n = (sel) => { const v = String(s.el.querySelector(sel).value).replace(',', '.').trim(); return v === '' ? null : Number(v); };
  s.el.querySelector('[data-save]').onclick = async () => {
    const kcal = n('[data-k]');
    if (!(kcal >= 0 && kcal < 5000)) { toast('מספר קלוריות לא תקין', true); return; }
    const patch = { kcal, protein: n('[data-p]'), carbs: n('[data-c]'), fat: n('[data-f]') };
    const nm = s.el.querySelector('[data-n]').value.trim();
    try {
      if (kind === 'meal') {
        // Values typed by hand: keep the range consistent with the new number.
        if (kcal !== m.kcal) { patch.kcal_low = Math.round(kcal * 0.9); patch.kcal_high = Math.round(kcal * 1.1); }
        const nd = s.el.querySelector('[data-meal-day]')?.value, od = iso(new Date(m.eaten_at));
        if (nd && nd !== od) { if (nd > iso()) { toast('אי אפשר להעביר ליום שעוד לא הגיע', true); return; } patch.eaten_at = onDay(m.eaten_at, nd); }
        await updateMeal(m.id, { ...patch, note: nm || null, slot });
        if (patch.eaten_at) toast(`נשמר ועבר ל${dayName(nd)}`);
      } else await updateFixedMeal(m.id, { ...patch, name: nm || m.name });
      s.close(); if (!patch.eaten_at) toast('נשמר');
    } catch { toast('לא נשמר, בדוק רשת', true); }
  };
}

// Manage fixed items: rename, change values, remove.
function manageFixed(onDone) {
  const list = () => store.fixedMeals.map(f => `<div class="meal-row"><div class="mr-main static"><span class="meal-name">${esc(f.name)}<small><span class="num">${fmtNum(f.kcal)}</span> קק״ל · <span class="num">${fmtNum(f.protein)}</span> ג׳ חלבון</small></span></div>
      <button class="ic-btn" data-edit-fixed="${esc(f.id)}" aria-label="עריכה">${ICON_EDIT}</button>
      <button class="ic-btn danger" data-del-fixed="${esc(f.id)}" aria-label="מחיקה">${ICON_TRASH}</button></div>`).join('') || '<p class="muted small">אין פריטים קבועים.</p>';
  const s = sheet(`<h2>פריטים קבועים</h2><div data-list>${list()}</div>`, { onClose: onDone });
  s.el.addEventListener('click', (e) => {
    const ed = e.target.closest('[data-edit-fixed]'), dl = e.target.closest('[data-del-fixed]');
    const f = store.fixedMeals.find(x => x.id === (ed || dl)?.dataset[ed ? 'editFixed' : 'delFixed']);
    if (!f) return;
    s.close();
    setTimeout(() => ed ? editItem(f, 'fixed') : confirmDelete(f.name, async () => { await removeFixedMeal(f.id); }), 300);
  });
}

function openMealDetail(m) {
  const items = Array.isArray(m.items) ? m.items : [];
  const s = sheet(`<h2>${esc(titleOf(m))}</h2>
    <div class="macro4"><div><b class="num">${fmtNum(m.kcal)}</b><small>קק״ל</small></div><div><b class="num">${fmtNum(m.protein)}</b><small>חלבון</small></div><div><b class="num">${fmtNum(m.carbs)}</b><small>פחמימה</small></div><div><b class="num">${fmtNum(m.fat)}</b><small>שומן</small></div></div>
    ${m.kcal_low ? `<p class="muted small center">טווח סביר: <span class="num">${fmtNum(m.kcal_low)}–${fmtNum(m.kcal_high)}</span> קק״ל</p>` : ''}
    ${items.length ? `<ul class="items">${items.map(i => `<li><span>${esc(i.n || i.name)}${SOURCES[i.s] ? ` <small class="muted">· ${SOURCES[i.s]}</small>` : ''}</span><span style="white-space:nowrap;margin-inline-start:12px">${i.k != null ? `<span class="num">${fmtNum(i.k)}</span> קק״ל · ` : ''}<span class="num">${fmtNum(i.g || i.grams)}</span> ג׳</span></li>`).join('')}</ul>` : ''}
    ${m.hidden_fat ? `<p class="muted small">שמן ורוטב: ${esc(m.hidden_fat)}</p>` : ''}
    <h4>שייך ל</h4>
    <div class="seg small" data-move>${SLOTS.map(([k, n]) => `<button data-v="${k}" class="${slotOf(m) === k ? 'on' : ''}">${n.split(' ')[0]}</button>`).join('')}</div>
    <div class="btn-row"><button class="btn ghost" data-fix>שמירה כפריט קבוע</button><button class="btn danger" data-del>מחיקה</button></div>`);
  s.el.querySelector('[data-del]').onclick = async () => { try { await deleteMeal(m.id); s.close(); toast('נמחק'); } catch { toast('לא נמחק', true); } };
  s.el.querySelectorAll('[data-move] button').forEach(b => b.onclick = async () => {
    const { error } = await sb.from('meals').update({ slot: b.dataset.v }).eq('id', m.id);
    if (error) { toast('לא נשמר', true); return; }
    m.slot = b.dataset.v; s.el.querySelectorAll('[data-move] button').forEach(x => x.classList.toggle('on', x === b)); toast(`הועבר ל${SLOT_NAME[m.slot]}`);
  });
  s.el.querySelector('[data-fix]').onclick = async () => {
    const name = prompt('שם לפריט הקבוע (למשל: משקה חלבון, הבוקר הקבוע)', titleOf(m)); if (!name) return;
    try { await addFixedMeal({ name, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, fiber: m.fiber ?? null, veg_g: m.veg_g ?? null, items }); toast('נשמר כפריט קבוע'); s.close(); } catch { toast('לא נשמר', true); }
  };
}

// Tolerant: iOS can add line breaks, spaces or invisible marks when copying long text.
export const parse = (txt) => {
  const flat = String(txt || '').replace(/[\s\u00a0\u200b-\u200f\u2028\u2029\ufeff]/g, '');
  const m = flat.match(/JRN1:([A-Za-z0-9+/=_-]+)/) || flat.match(/^([A-Za-z0-9+/=]{24,})$/);
  if (!m) return null;
  let b = m[1].replace(/-/g, '+').replace(/_/g, '/');
  while (b.length % 4) b += '=';
  try { return JSON.parse(decodeURIComponent(escape(atob(b)))); } catch { return null; }
};

// A pasted code is outside input: only sane numbers in sane ranges and short plain item names get through,
// so a forged or broken code can never plant 99,999 kcal, negative protein or junk in the tracking.
const rng = (v, lo, hi) => { const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN; return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 10) / 10 : null; };
const txt = (v, max = 60) => typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) || null : null;
// Where each item's values came from, so an analysis can always be checked later against what was written.
const SOURCES = { said: 'לפי מה שכתבת', typed: 'תיקון שלך', label: 'מהתווית', product: 'מוצר מוכר', web: 'מאתר המוצר', table: 'טבלה', claude: 'הערכה' };
const itemOf = (i) => {
  const o = { n: txt(i.n ?? i.name), g: rng(i.g ?? i.grams, 0, 3000) }, k = rng(i.k, 0, 4000), p = rng(i.p, 0, 400), q = txt(i.q, 80);
  if (k != null) o.k = k; if (p != null) o.p = p; if (Object.hasOwn(SOURCES, i.s)) o.s = i.s; if (q) o.q = q;
  return o;
};
export function clean(p) {
  if (!p || typeof p !== 'object') return null;
  const kcal = rng(p.kcal, 0, 4000); if (kcal == null) return null;
  const items = (Array.isArray(p.items) ? p.items : []).slice(0, 20).map(i => i && typeof i === 'object' ? itemOf(i) : null).filter(i => i && i.n);
  return { src: ['label', 'text', 'photo'].includes(p.src) ? p.src : 'photo', kcal, lo: rng(p.lo, 0, 5000), hi: rng(p.hi, 0, 6000),
    p: rng(p.p, 0, 400), c: rng(p.c, 0, 800), f: rng(p.f, 0, 400), fib: rng(p.fib, 0, 150), veg: rng(p.veg, 0, 3000),
    conf: ['high', 'medium', 'low'].includes(p.conf) ? p.conf : null, items, fat: txt(p.fat, 80) };
}

// Paste, iPhone-proof: a big button reads the clipboard (iOS shows its own "הדבקה" bubble to confirm),
// and a real visible field below it, where a long press anywhere gives the paste menu. Either way the item is added at once.
const PASTE_UI = (attr) => `<div class="paste2">
  <button class="btn" data-paste-now>${'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/></svg>'} הדבקת התוצאה</button>
  <label class="paste-field"><span>או נגיעה ארוכה בשדה ו"הדבק":</span><textarea ${attr} rows="2" dir="ltr" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="JRN1:…" aria-label="הדבקת התוצאה"></textarea></label>
  <p class="muted small center">הפריט נכנס לבד ברגע שהתוצאה מודבקת.</p></div>`;

// When you go to the station, the app remembers where the item belongs and offers the paste on return.
const PENDING = 'journey.pending';
const setPending = (v) => { try { v ? localStorage.setItem(PENDING, JSON.stringify(v)) : localStorage.removeItem(PENDING); } catch {} };
// Kept for 36 hours (a draft: 14 days), because the analysis may finish long after leaving, when the quota is back.
const getPending = () => { try { const v = JSON.parse(localStorage.getItem(PENDING) || 'null'); return v && Date.now() - v.t < (v.draft ? 14 * 24 : 36) * 3600e3 ? v : null; } catch { return null; } };
export function checkPendingPaste() {
  const p = getPending(); if (!p || document.querySelector('.sheet-back')) return;
  if (p.draft && !store.drafts.some(d => d.id === p.draft)) { setPending(null); return; }
  openMeals(p.day, p.slot, { returning: true, draft: p.draft || null });
}

// Fixed items, the ones he uses most first.
const byUse = (list) => {
  const n = {}; for (const m of store.meals) if (m.fixed_meal_id) n[m.fixed_meal_id] = (n[m.fixed_meal_id] || 0) + 1;
  return list.slice().sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0) || String(a.name).localeCompare(String(b.name), 'he'));
};

// Which day an item goes to: today, yesterday, the day before, or any date back (up to the 120 days the app loads).
const dayPicker = (day) => {
  const t = iso(), quick = [[t, 'היום'], [shiftDay(t, -1), 'אתמול'], [shiftDay(t, -2), 'שלשום']];
  const other = !quick.some(([d]) => d === day);
  return `<div class="day-pick" data-daypick>
    ${quick.map(([d, n]) => `<button class="chip ${d === day ? 'on' : ''}" data-d="${d}">${n}</button>`).join('')}
    <label class="chip dp-other ${other ? 'on' : ''}"><span data-dp-label>${other ? ddmm(day) : 'תאריך אחר'}</span><input type="date" data-dp max="${t}" min="${shiftDay(t, -119)}" value="${day}" aria-label="תאריך אחר"></label>
  </div>`;
};
const titleFor = (slot, day) => `הוספת פריט ל${SLOT_NAME[slot].split(' ')[0]}${day === iso() ? '' : ` · ${dayName(day)}${day < shiftDay(iso(), -2) ? '' : ` ${ddmm(day)}`}`}`;

export function openMeals(day = iso(), slot = null, { returning = false, draft = null } = {}) {
  slot = slot || (day === iso() ? slotNow() : 'lunch');
  const fixed = store.fixedMeals;
  const D = draft ? store.drafts.find(x => x.id === draft) : null;
  const s = sheet(`<h2 data-title>${titleFor(slot, day)}</h2>
    ${returning || D ? '' : dayPicker(day)}
    ${D && !returning ? `<blockquote class="draft-note">${esc(D.note)}</blockquote>` : ''}
    <div class="seg small" data-slot>${SLOTS.map(([k, n]) => `<button data-v="${k}" class="${k === slot ? 'on' : ''}">${n.split(' ')[0]}</button>`).join('')}</div>
    ${returning ? `<div class="return-box">
      <b>חזרת מהתחנה. נשאר צעד אחד:</b>
      <p class="muted small rb-where">נכנס ל<b>${SLOT_NAME[slot].split(' ')[0]}</b> של <b>${dayName(day)} ${ddmm(day)}</b>${D ? ` · משלים את "${esc(D.note.slice(0, 40))}"` : ''}</p>
      ${PASTE_UI('data-code-ret')}
      <button class="link" data-cancel>לא עכשיו</button></div>` : ''}
    <div class="meal-paths ${returning ? 'hidden' : ''}">
      <a class="path main" href="${STATION_URL}" target="_blank" rel="noopener" data-station>
        <span class="path-ic"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>
        <span><b>צילום או תמונה מהגלריה</b><small>נפתח בתחנת הארוחות. בסוף לוחצים "העתק לג'רני" וחוזרים לכאן</small></span></a>
      <a class="path" href="${STATION_URL}#text" target="_blank" rel="noopener" data-station>
        <span class="path-ic"><svg viewBox="0 0 24 24"><path d="M5 19h14M7 15l9-9 3 3-9 9H7z"/></svg></span>
        <span><b>שכחתי לצלם · תיאור במילים</b><small>בתחנה בוחרים "במילים", כותבים מה אכלת, ועונים על עד 3 שאלות קצרות לדיוק</small></span></a>
      <button class="path" data-paste>
        <span class="path-ic"><svg viewBox="0 0 24 24"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/></svg></span>
        <span><b>הדבקה מהתחנה</b><small>אם כבר העתקת תוצאה</small></span></button>
${D ? '' : `      <button class="path later" data-later>
        <span class="path-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></span>
        <span><b>אין עכשיו ניתוח · לשמור ולהשלים אחר כך</b><small>כשהמכסה של קלוד נגמרה: כותבים בקצרה מה אכלת, והארוחה נשמרת ביום ובארוחה האמיתיים עד שמשלימים</small></span></button>`}
    </div>
    <div class="later-box hidden" data-laterbox>
      <label class="fld"><span>מה אכלת? כמה מילים, כמו שתכתוב אחר כך בתחנה</span>
        <textarea class="ta" rows="3" data-later-t maxlength="400" placeholder="למשל: 2 פרוסות לחם מלא, 3 ביצים מקושקשות, סלט ירקות קטן עם כף שמן זית"></textarea></label>
      <p class="muted small">אם צילמת, התמונה נשארת בגלריה של הטלפון, ובתחנה בוחרים אותה משם. עד ההשלמה היום הזה לא נסגר כשלם, כדי שהחישוב לא יתבסס על יום חסר.</p>
      <div class="btn-row"><button class="btn" data-later-save>שמירה להשלמה</button><button class="btn ghost" data-later-x>ביטול</button></div>
    </div>
    <div class="paste-box hidden" data-pastebox>${PASTE_UI('data-code')}</div>
    ${fixed.length ? `<div class="fx-head mt"><h4>פריטים קבועים <span class="muted small num">${fixed.length}</span></h4><button class="link small-link" data-manage>עריכה</button></div>
      ${fixed.length > 6 ? `<input class="ta fx-search" data-fx-search placeholder="חיפוש פריט קבוע" aria-label="חיפוש פריט קבוע">` : ''}
      <div class="fx-grid">${byUse(fixed).map(f => `<button class="fx" data-fixed="${esc(f.id)}" data-fx-name="${esc(String(f.name).toLowerCase())}">
        <span class="fx-n">${esc(f.name)}</span>
        <span class="fx-m"><span><b class="num">${fmtNum(f.kcal)}</b> קק״ל</span><span><b class="num">${fmtNum(f.protein)}</b> ג׳ חלבון</span></span>
        <span class="fx-plus" aria-hidden="true">+</span></button>`).join('')}</div>`
      : `<p class="muted small mt">פריט שחוזר על עצמו (משקה חלבון, הבוקר הקבוע) שומרים כקבוע מתוך פריט קיים, ומאז הוא בלחיצה אחת.</p>`}
    <details class="quick"><summary>הערכה מהירה בלי צילום</summary>
      <input class="ta" data-qn placeholder="מה אכלת">
      <div class="inline-in"><input class="num-in num" inputmode="numeric" data-qk placeholder="קק״ל"><input class="num-in num" inputmode="numeric" data-qp placeholder="חלבון"></div>
      <button class="btn ghost" data-quick>הוספה</button></details>`, { onClose: () => {} });

  const retitle = () => { s.el.querySelector('[data-title]').textContent = titleFor(slot, day); };
  s.el.querySelectorAll('[data-slot] button').forEach(b => b.onclick = () => { slot = b.dataset.v; s.el.querySelectorAll('[data-slot] button').forEach(x => x.classList.toggle('on', x === b)); retitle(); });
  // Day picker: a quick chip, or a date (the date field sits on the "תאריך אחר" chip).
  const dp = s.el.querySelector('[data-daypick]');
  const setDay = (d) => {
    if (!d || d > iso()) { toast('אפשר לרשום רק עד היום', true); return; }
    day = d; retitle();
    dp.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x.dataset.d === d));
    const other = !dp.querySelector(`[data-d="${d}"]`);
    dp.querySelector('.dp-other').classList.toggle('on', other);
    dp.querySelector('[data-dp-label]').textContent = other ? ddmm(d) : 'תאריך אחר';
  };
  dp?.querySelectorAll('[data-d]').forEach(b => b.onclick = () => setDay(b.dataset.d));
  dp?.querySelector('[data-dp]').addEventListener('change', (e) => setDay(e.target.value));
  const add = async (meal, msg) => {
    try {
      const saved = await addMeal({ eaten_at: whenFor(day, slot), slot, ...meal });
      setPending(null);
      if (D) { try { await deleteDraft(D.id); } catch {} }
      s.close();
      setTimeout(() => afterAdd(day, slot, saved, meal.source !== 'fixed'), 300);
    } catch (e) { console.error('meal save', e); toast(navigator.onLine === false ? 'לא נשמר: אין רשת' : 'לא נשמר. הפריט לא נכנס, אפשר לנסות שוב', true); }
  };
  const fromCode = (txt) => {
    const p = clean(parse(txt));
    if (!p) { toast('לא נמצאה תוצאה מהתחנה. חוזרים לתחנה ולוחצים "העתק לג׳רני"', true); return false; }
    add({ source: p.src, kcal: p.kcal, kcal_low: p.lo ?? null, kcal_high: p.hi ?? null, protein: p.p ?? null, carbs: p.c ?? null, fat: p.f ?? null, fiber: p.fib ?? null, veg_g: p.veg ?? null,
      confidence: ['high', 'medium', 'low'].includes(p.conf) ? p.conf : null, items: p.items, hidden_fat: p.fat },
      `נוסף ל${SLOT_NAME[slot]}: ${fmtNum(p.kcal)} קק״ל, ${fmtNum(p.p)} ג׳ חלבון`);
    return true;
  };
  const tryClipboard = async () => {
    try { const t = await navigator.clipboard.readText(); if (parse(t)) { fromCode(t); return; } } catch {}
    s.el.querySelector('[data-pastebox]').classList.remove('hidden'); s.el.querySelector('[data-code]').focus();
  };
  s.el.querySelectorAll('[data-station]').forEach(a => a.onclick = () => setPending({ day, slot, draft: D?.id || null, t: Date.now() }));
  // Save for later (no analysis available now): a short description on the real day and meal.
  const lb = s.el.querySelector('[data-laterbox]');
  s.el.querySelector('[data-later]')?.addEventListener('click', () => { s.el.querySelector('.meal-paths').classList.add('hidden'); lb.classList.remove('hidden'); lb.querySelector('textarea').focus(); });
  s.el.querySelector('[data-later-x]')?.addEventListener('click', () => { lb.classList.add('hidden'); s.el.querySelector('.meal-paths').classList.remove('hidden'); });
  s.el.querySelector('[data-later-save]')?.addEventListener('click', async (e) => {
    const note = lb.querySelector('textarea').value.trim().replace(/[\u0000-\u001f<>]/g, ' ').slice(0, 400);
    if (note.length < 2) { toast('כמה מילים על מה שאכלת', true); return; }
    e.target.disabled = true;
    try { await addDraft({ day, slot, note }); s.close(); toast(`נשמר ל${SLOT_NAME[slot].split(' ')[0]} של ${dayName(day)}. משלימים כשהתחנה זמינה`); }
    catch { e.target.disabled = false; toast('לא נשמר, בדוק רשת', true); }
  });
  s.el.querySelector('[data-paste]').onclick = tryClipboard;
  s.el.querySelectorAll('[data-paste-now]').forEach(b => b.onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (parse(t)) { fromCode(t); return; } if (t) { toast('בלוח יש משהו אחר. חוזרים לתחנה ולוחצים "העתק לג׳רני"', true); return; } } catch {}
    const f = b.closest('.paste2').querySelector('textarea'); f.focus(); toast('נגיעה ארוכה בשדה ואז "הדבק"');
  });
  s.el.querySelector('[data-manage]')?.addEventListener('click', () => { s.close(); setTimeout(() => manageFixed(), 300); });
  // Paste anywhere it lands: as soon as a valid result is in the field, it is added.
  s.el.querySelectorAll('[data-code],[data-code-ret]').forEach(t => {
    const go = () => setTimeout(() => { if (parse(t.value)) fromCode(t.value); else if (t.value.trim().length > 20) toast('זה לא נראה כמו תוצאה מהתחנה. חוזרים לתחנה ולוחצים "העתק לג׳רני"', true); }, 30);
    t.addEventListener('paste', go); t.addEventListener('input', go);

  });
  s.el.querySelector('[data-cancel]')?.addEventListener('click', () => { setPending(null); s.el.querySelector('.return-box').remove(); s.el.querySelector('.meal-paths').classList.remove('hidden'); });
  s.el.querySelector('[data-fx-search]')?.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    s.el.querySelectorAll('.fx').forEach(b => { b.hidden = q && !b.dataset.fxName.includes(q); });
  });
  s.el.querySelectorAll('[data-fixed]').forEach(b => b.onclick = () => {
    b.classList.add('added');
    const f = store.fixedMeals.find(x => x.id === b.dataset.fixed);
    add({ source: 'fixed', fixed_meal_id: f.id, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fiber: f.fiber ?? null, veg_g: f.veg_g ?? null, items: f.items || [], note: f.name, confidence: 'high' }, `נוסף: ${f.name}`);
  });
  s.el.querySelector('[data-quick]').onclick = () => {
    const k = Number(s.el.querySelector('[data-qk]').value), p = Number(s.el.querySelector('[data-qp]').value || 0);
    if (!(k > 0 && k < 5000)) { toast('צריך מספר קלוריות', true); return; }
    add({ source: 'manual', kcal: k, protein: p || null, note: s.el.querySelector('[data-qn]').value.trim() || null, confidence: 'low', kcal_low: Math.round(k * 0.75), kcal_high: Math.round(k * 1.3) }, 'נוספה הערכה');
  };
}

// After an item is added: add another to the same meal, or keep it as a fixed item for next time.
function afterAdd(day, slot, m, canFix) {
  const name = SLOT_NAME[slot].split(' ')[0];
  const s = sheet(`<div class="done-mark"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg></div>
    <h2 class="center">נוסף ל${name}</h2>
    <p class="center"><b>${esc(titleOf(m))}</b></p>
    <div class="macro4 three"><div><b class="num">${fmtNum(m.kcal)}</b><small>קק״ל</small></div><div><b class="num">${fmtNum(m.protein)}</b><small>חלבון</small></div><div><b class="num">${fmtNum(m.carbs)}</b><small>פחמימה</small></div></div>
    <button class="btn" data-more>+ עוד פריט ל${name}</button>
    ${canFix ? `<div class="fix-box"><input class="ta" data-fname value="${esc(titleOf(m))}" aria-label="שם הפריט הקבוע"><button class="btn ghost" data-fix>שמירה כפריט קבוע</button><p class="muted small">מאז הוא יופיע כצ'יפ, ולחיצה אחת מכניסה אותו עם כל הערכים.</p></div>` : ''}
    <button class="link" data-done>סיום</button>`);
  s.el.querySelector('[data-more]').onclick = () => { s.close(); setTimeout(() => openMeals(day, slot), 300); };
  s.el.querySelector('[data-done]').onclick = s.close;
  s.el.querySelector('[data-fix]')?.addEventListener('click', async () => {
    const nm = s.el.querySelector('[data-fname]').value.trim(); if (!nm) { toast('צריך שם', true); return; }
    try { await addFixedMeal({ name: nm, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, items: Array.isArray(m.items) ? m.items : [] }); toast(`"${nm}" נשמר כפריט קבוע`); s.el.querySelector('.fix-box').remove(); }
    catch { toast('לא נשמר', true); }
  });
}

// ---------- completing a meal that waited for analysis ----------
// The description is copied, the station opens in "במילים", and the result pasted back lands on the draft's own day
// and meal. A fixed item or a hand estimate can complete it too. The draft is removed once the item is saved.
export function openDraft(d) {
  const s = sheet(`<h2>השלמת ארוחה</h2>
    <p class="muted small">${esc(SLOT_NAME[d.slot] || '')} · ${esc(dayName(d.day))} ${ddmm(d.day)}</p>
    <blockquote class="draft-note">${esc(d.note)}</blockquote>
    <div class="meal-paths">
      <a class="path main" href="${STATION_URL}#text" target="_blank" rel="noopener" data-go="text">
        <span class="path-ic"><svg viewBox="0 0 24 24"><path d="M5 19h14M7 15l9-9 3 3-9 9H7z"/></svg></span>
        <span><b>ניתוח במילים</b><small>התיאור מועתק, ובתחנה מדביקים אותו במצב "במילים"</small></span></a>
      <a class="path" href="${STATION_URL}" target="_blank" rel="noopener" data-go="photo">
        <span class="path-ic"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>
        <span><b>ניתוח מתמונה בגלריה</b><small>אם צילמת, בוחרים את התמונה מהגלריה בתחנה</small></span></a>
      <button class="path" data-here>
        <span class="path-ic"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></span>
        <span><b>הדבקה, פריט קבוע או הערכה ידנית</b><small>נכנס ישר לארוחה הזו</small></span></button>
    </div>`);
  s.el.querySelectorAll('[data-go]').forEach(a => a.onclick = () => {
    setPending({ day: d.day, slot: d.slot, draft: d.id, t: Date.now() });
    if (a.dataset.go === 'text') { try { navigator.clipboard.writeText(d.note); toast('התיאור הועתק'); } catch {} }
  });
  s.el.querySelector('[data-here]').onclick = () => { s.close(); setTimeout(() => openMeals(d.day, d.slot, { draft: d.id }), 280); };
}

// All meals still waiting, from any day: a slim card at the top of the today screen until they are done.
export function waitingHtml() {
  const list = store.drafts.slice().sort((a, b) => a.day.localeCompare(b.day));
  if (!list.length) return '';
  return `<section class="card waiting">
    <div class="card-h"><h2>ממתינות להשלמה</h2><span class="muted small"><span class="num">${list.length}</span> ${list.length === 1 ? 'ארוחה' : 'ארוחות'}</span></div>
    ${list.map(d => `<button class="wait-row" data-draft="${esc(d.id)}"><span class="wr-day">${esc(dayName(d.day))}<small>${esc((SLOT_NAME[d.slot] || '').split(' ')[0])}</small></span><span class="wr-note">${esc(d.note)}</span><span class="dr-go">השלמה</span></button>`).join('')}
    <p class="muted small">כל ארוחה נכנסת ליום ולארוחה שבהם נשמרה, גם אם משלימים אחרי כמה ימים.</p>
  </section>`;
}
