// Journey — food: items grouped into meals (breakfast, lunch, dinner, snacks).
// A meal can hold several items: two plates photographed apart, a protein shake added later, a fixed item.
import { store, addMeal, deleteMeal, addFixedMeal, updateMeal, updateFixedMeal, removeFixedMeal, sb } from './data.js';
import { esc, iso, fmtNum, sheet, toast, hourNow, shiftDay } from './ui.js';
// Local calendar day of a timestamp (the phone's clock, Israel).
const isoOf = (ts) => { const d = new Date(ts); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export const STATION_URL = 'https://claude.ai/artifact/5FUPfTohNMTnUkYxhyJShq';
export const SLOTS = [['breakfast', 'בוקר'], ['lunch', 'צהריים'], ['dinner', 'ערב'], ['snack', 'נשנושים ותוספות']];
const SLOT_NAME = Object.fromEntries(SLOTS);
const CONF = { high: 'ביטחון גבוה', medium: 'ביטחון בינוני', low: 'ביטחון נמוך' };
const SRC = { photo: 'צילום', fixed: 'קבוע', manual: 'הערכה', barcode: 'ברקוד', label: 'תווית', text: 'תיאור במילים' };

export const slotNow = () => { const h = hourNow(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : 'dinner'; };
export const slotOf = (m) => m.slot || (() => { const h = new Date(m.eaten_at).getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : 'dinner'; })();
const whenFor = (day) => day === iso() ? new Date().toISOString() : new Date(day + 'T13:00:00').toISOString();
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
export function mealsHtml(day, items) {
  const groups = SLOTS.map(([k, name]) => ({ k, name, list: items.filter(m => slotOf(m) === k) }));
  return groups.map(g => `<div class="meal-group ${g.list.length ? '' : 'is-empty'}" data-drop="${g.k}">
      <div class="mg-h"><b>${g.name}</b>${g.list.length ? `<span class="muted small"><span class="num">${fmtNum(g.list.reduce((s, m) => s + (m.kcal || 0), 0))}</span> קק״ל · <span class="num">${fmtNum(g.list.reduce((s, m) => s + (m.protein || 0), 0))}</span> ג׳ חלבון</span>` : ''}
        <button class="mg-add" data-add-slot="${g.k}" aria-label="הוספת פריט ל${g.name}">+ פריט</button></div>
      ${g.list.map(mealRow).join('')}</div>`).join('');
}

document.addEventListener('click', (e) => {
  const ed = e.target.closest('[data-edit-meal]'), dl = e.target.closest('[data-del-meal]'), b = e.target.closest('[data-meal]');
  const find = (id) => store.meals.find(x => x.id === id);
  if (ed) { const m = find(ed.dataset.editMeal); if (m) editItem(m, 'meal'); return; }
  if (dl) { const m = find(dl.dataset.delMeal); if (m) confirmDelete(titleOf(m), async () => { await deleteMeal(m.id); }); return; }
  if (b) { const m = find(b.dataset.meal); if (m) openMealDetail(m); }
});

// Drag a meal by its grip onto another meal of the day (e.g. dinner → lunch). Saved on release.
let mdrag = null;
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('[data-grip]'); if (!g) return;
  const row = g.closest('.meal-row'), r = row.getBoundingClientRect();
  e.preventDefault(); g.setPointerCapture(e.pointerId);
  mdrag = { id: g.dataset.grip, row, g, y0: e.clientY, x0: e.clientX, from: row.closest('[data-drop]')?.dataset.drop, over: null };
  row.classList.add('dragging'); document.body.classList.add('meal-dragging');
});
document.addEventListener('pointermove', (e) => {
  if (!mdrag) return;
  mdrag.row.style.transform = `translate(${e.clientX - mdrag.x0}px, ${e.clientY - mdrag.y0}px)`;
  mdrag.row.style.pointerEvents = 'none';
  const grp = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]');
  mdrag.row.style.pointerEvents = '';
  document.querySelectorAll('[data-drop].drop-on').forEach(x => x !== grp && x.classList.remove('drop-on'));
  if (grp && grp.dataset.drop !== mdrag.from) grp.classList.add('drop-on');
  mdrag.over = grp?.dataset.drop || null;
});
const mend = async () => {
  if (!mdrag) return;
  const { id, row, over, from } = mdrag; mdrag = null;
  row.classList.remove('dragging'); row.style.transform = ''; document.body.classList.remove('meal-dragging');
  document.querySelectorAll('[data-drop].drop-on').forEach(x => x.classList.remove('drop-on'));
  if (!over || over === from) return;
  const target = document.querySelector(`[data-drop="${over}"]`); target?.append(row); // move now, the save follows
  try { await updateMeal(id, { slot: over }); toast(`הועבר ל${SLOT_NAME[over].split(' ')[0]}`); }
  catch { toast('לא הועבר, בדוק רשת', true); }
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
    ${kind === 'meal' ? `<h4>שייך ל</h4><div class="seg small" data-move>${SLOTS.map(([k, n]) => `<button data-v="${k}" class="${slotOf(m) === k ? 'on' : ''}">${n.split(' ')[0]}</button>`).join('')}</div>` : ''}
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
        await updateMeal(m.id, { ...patch, note: nm || null, slot });
      } else await updateFixedMeal(m.id, { ...patch, name: nm || m.name });
      s.close(); toast('נשמר');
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
    ${items.length ? `<ul class="items">${items.map(i => `<li><span>${esc(i.n || i.name)}</span><span class="num">${fmtNum(i.g || i.grams)} g</span></li>`).join('')}</ul>` : ''}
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

// When you go to the station, the app remembers where the item belongs and offers the paste on return.
const PENDING = 'journey.pending';
const setPending = (v) => { try { v ? localStorage.setItem(PENDING, JSON.stringify(v)) : localStorage.removeItem(PENDING); } catch {} };
const getPending = () => { try { const v = JSON.parse(localStorage.getItem(PENDING) || 'null'); return v && Date.now() - v.t < 2 * 3600e3 ? v : null; } catch { return null; } };
export function checkPendingPaste() { const p = getPending(); if (p && !document.querySelector('.sheet-back')) openMeals(p.day, p.slot, { returning: true }); }

// Distinct meals from the last 3 weeks in this part of the day (not fixed items: those have their own grid), newest first.
function recentFor(slot, day) {
  const from = shiftDay(day, -21), seen = new Set(), out = [];
  for (const m of store.meals.slice().reverse()) {
    const d = isoOf(m.eaten_at); if (d >= day || d < from || m.fixed_meal_id || slotOf(m) !== slot) continue;
    const key = titleOf(m).trim(); if (seen.has(key)) continue;
    seen.add(key); out.push(m); if (out.length >= 4) break;
  }
  return out;
}

// Fixed items, the ones he uses most first.
const byUse = (list) => {
  const n = {}; for (const m of store.meals) if (m.fixed_meal_id) n[m.fixed_meal_id] = (n[m.fixed_meal_id] || 0) + 1;
  return list.slice().sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0) || String(a.name).localeCompare(String(b.name), 'he'));
};

export function openMeals(day = iso(), slot = null, { returning = false } = {}) {
  slot = slot || (day === iso() ? slotNow() : 'lunch');
  const fixed = store.fixedMeals;
  const s = sheet(`<h2 data-title>הוספת פריט ל${SLOT_NAME[slot].split(' ')[0]}</h2>
    <div class="seg small" data-slot>${SLOTS.map(([k, n]) => `<button data-v="${k}" class="${k === slot ? 'on' : ''}">${n.split(' ')[0]}</button>`).join('')}</div>
    ${returning ? `<div class="return-box">
      <b>חזרת מהתחנה. נשאר צעד אחד:</b>
      <label class="paste-zone" data-zone>
        <textarea data-code-ret rows="2" dir="ltr" aria-label="הדבקת התוצאה"></textarea>
        <span class="pz-hint"><span class="pz-ic"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#24252A" stroke-width="2" stroke-linejoin="round"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/></svg></span>נגיעה ארוכה כאן, ואז <b>הדבק</b></span>
      </label>
      <p class="muted small center">הפריט נכנס לבד ברגע שמדביקים. אין צורך בכפתור נוסף.</p>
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
    </div>
    <div data-recent></div>
    <div class="paste-box hidden" data-pastebox><label class="paste-zone"><textarea data-code rows="2" dir="ltr" aria-label="הדבקת התוצאה"></textarea><span class="pz-hint"><span class="pz-ic"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#24252A" stroke-width="2" stroke-linejoin="round"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/></svg></span>נגיעה ארוכה כאן, ואז <b>הדבק</b></span></label><button class="btn ghost" data-parse>הוספה</button></div>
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

  s.el.querySelectorAll('[data-slot] button').forEach(b => b.onclick = () => { slot = b.dataset.v; s.el.querySelectorAll('[data-slot] button').forEach(x => x.classList.toggle('on', x === b)); s.el.querySelector('[data-title]').textContent = `הוספת פריט ל${SLOT_NAME[slot].split(' ')[0]}`; drawRecent(); });
  const add = async (meal, msg) => {
    try {
      const saved = await addMeal({ eaten_at: whenFor(day), slot, ...meal });
      setPending(null); s.close();
      setTimeout(() => afterAdd(day, slot, saved, meal.source !== 'fixed'), 300);
    } catch (e) { toast('לא נשמר, בדוק רשת', true); }
  };
  const fromCode = (txt) => {
    const p = parse(txt);
    if (!p || !(p.kcal >= 0)) { toast('לא נמצאה תוצאה מהתחנה. חוזרים לתחנה ולוחצים "העתק לג׳רני"', true); return false; }
    add({ source: p.src === 'label' ? 'label' : p.src === 'text' ? 'text' : 'photo', kcal: p.kcal, kcal_low: p.lo ?? null, kcal_high: p.hi ?? null, protein: p.p ?? null, carbs: p.c ?? null, fat: p.f ?? null, fiber: p.fib ?? null, veg_g: p.veg ?? null,
      confidence: ['high', 'medium', 'low'].includes(p.conf) ? p.conf : null, items: Array.isArray(p.items) ? p.items.slice(0, 20) : [], hidden_fat: p.fat || null },
      `נוסף ל${SLOT_NAME[slot]}: ${fmtNum(p.kcal)} קק״ל, ${fmtNum(p.p)} ג׳ חלבון`);
    return true;
  };
  const tryClipboard = async () => {
    try { const t = await navigator.clipboard.readText(); if (parse(t)) { fromCode(t); return; } } catch {}
    s.el.querySelector('[data-pastebox]').classList.remove('hidden'); s.el.querySelector('[data-code]').focus();
  };
  s.el.querySelectorAll('[data-station]').forEach(a => a.onclick = () => setPending({ day, slot, t: Date.now() }));
  // Memory aid: meals he logged before in this part of the day. One tap repeats one exactly, with all its values.
  const drawRecent = () => {
    const box = s.el.querySelector('[data-recent]'); if (!box) return;
    const list = recentFor(slot, day);
    box.innerHTML = list.length ? `<div class="fx-head mt"><h4>אכלת שוב משהו מאלה?</h4><span class="muted small">מ${SLOT_NAME[slot].split(' ')[0]} בשבועות האחרונים</span></div>
      <div class="fx-grid">${list.map(m => `<button class="fx" data-again="${esc(m.id)}"><span class="fx-n">${esc(titleOf(m))}</span>
        <span class="fx-m"><span><b class="num">${fmtNum(m.kcal)}</b> קק״ל</span><span><b class="num">${fmtNum(m.protein)}</b> ג׳ חלבון</span></span><span class="fx-plus" aria-hidden="true">+</span></button>`).join('')}</div>` : '';
    box.querySelectorAll('[data-again]').forEach(b => b.onclick = () => {
      const m = store.meals.find(x => x.id === b.dataset.again); if (!m) return;
      b.classList.add('added');
      const copy = {}; for (const k of ['source', 'kcal', 'kcal_low', 'kcal_high', 'protein', 'carbs', 'fat', 'fiber', 'veg_g', 'confidence', 'items', 'hidden_fat', 'note', 'fixed_meal_id']) if (m[k] != null) copy[k] = m[k];
      if (!copy.note) copy.note = titleOf(m);
      add(copy, `נוסף שוב: ${titleOf(m)}`);
    });
  };
  drawRecent();
  s.el.querySelector('[data-paste]').onclick = tryClipboard;
  s.el.querySelector('[data-manage]')?.addEventListener('click', () => { s.close(); setTimeout(() => manageFixed(), 300); });
  // Paste anywhere it lands: as soon as a valid result is in the field, it is added.
  s.el.querySelectorAll('[data-code],[data-code-ret]').forEach(t => {
    const go = () => setTimeout(() => { if (parse(t.value)) fromCode(t.value); else if (t.value.trim().length > 20) toast('זה לא נראה כמו תוצאה מהתחנה. חוזרים לתחנה ולוחצים "העתק לג׳רני"', true); }, 30);
    t.addEventListener('paste', go); t.addEventListener('input', go);
    t.addEventListener('focus', () => t.closest('.paste-zone')?.classList.add('active'));
    t.addEventListener('blur', () => { if (!t.value) t.closest('.paste-zone')?.classList.remove('active'); });
  });
  s.el.querySelector('[data-cancel]')?.addEventListener('click', () => { setPending(null); s.el.querySelector('.return-box').remove(); s.el.querySelector('.meal-paths').classList.remove('hidden'); });
  s.el.querySelector('[data-parse]').onclick = () => fromCode(s.el.querySelector('[data-code]').value);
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
