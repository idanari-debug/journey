// Journey — meals: photo via the meal station, paste back, fixed meals, quick estimate.
import { store, addMeal, deleteMeal, addFixedMeal } from './data.js';
import { esc, iso, fmtNum, sheet, toast } from './ui.js';

export const STATION_URL = 'https://claude.ai/artifact/RXTJ8c1gmmQAaEPUGsd22Q';
const CONF = { high: 'ביטחון גבוה', medium: 'ביטחון בינוני', low: 'ביטחון נמוך' };
const SRC = { photo: 'צילום', fixed: 'קבועה', manual: 'הערכה', barcode: 'ברקוד', label: 'תווית' };

const whenFor = (day) => day === iso() ? new Date().toISOString() : new Date(day + 'T13:00:00').toISOString();
const timeOf = (m) => new Date(m.eaten_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
const titleOf = (m) => m.note || (Array.isArray(m.items) && m.items.length ? m.items.map(i => i.n || i.name).filter(Boolean).slice(0, 3).join(', ') : 'ארוחה');

export function mealRow(m) {
  return `<button class="meal-row" data-meal="${esc(m.id)}">
    <span class="meal-time num">${esc(timeOf(m))}</span>
    <span class="meal-name">${esc(titleOf(m))}<small>${esc(SRC[m.source] || '')}${m.confidence ? ' · ' + esc(CONF[m.confidence]) : ''}</small></span>
    <span class="meal-k"><span class="num">${fmtNum(m.kcal)}</span><small><span class="num">${fmtNum(m.protein)}</span> ג׳ ח׳</small></span></button>`;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-meal]'); if (!b) return;
  const m = store.meals.find(x => x.id === b.dataset.meal); if (m) openMealDetail(m);
});

function openMealDetail(m) {
  const items = Array.isArray(m.items) ? m.items : [];
  const s = sheet(`<h2>${esc(titleOf(m))}</h2>
    <div class="macro4"><div><b class="num">${fmtNum(m.kcal)}</b><small>קק״ל</small></div><div><b class="num">${fmtNum(m.protein)}</b><small>חלבון</small></div><div><b class="num">${fmtNum(m.carbs)}</b><small>פחמימה</small></div><div><b class="num">${fmtNum(m.fat)}</b><small>שומן</small></div></div>
    ${m.kcal_low ? `<p class="muted small center">טווח סביר: <span class="num">${fmtNum(m.kcal_low)}–${fmtNum(m.kcal_high)}</span> קק״ל</p>` : ''}
    ${items.length ? `<ul class="items">${items.map(i => `<li><span>${esc(i.n || i.name)}</span><span class="num">${fmtNum(i.g || i.grams)} g</span></li>`).join('')}</ul>` : ''}
    ${m.hidden_fat ? `<p class="muted small">שמן ורוטב: ${esc(m.hidden_fat)}</p>` : ''}
    <div class="btn-row"><button class="btn ghost" data-fix>שמירה כארוחה קבועה</button><button class="btn danger" data-del>מחיקה</button></div>`);
  s.el.querySelector('[data-del]').onclick = async () => { try { await deleteMeal(m.id); s.close(); toast('נמחק'); } catch { toast('לא נמחק', true); } };
  s.el.querySelector('[data-fix]').onclick = async () => {
    const name = prompt('שם לארוחה הקבועה', titleOf(m)); if (!name) return;
    try { await addFixedMeal({ name, kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, items }); toast('נשמרה כארוחה קבועה'); s.close(); } catch { toast('לא נשמר', true); }
  };
}

export function openMeals(day = iso()) {
  const fixed = store.fixedMeals;
  const s = sheet(`<h2>ארוחה</h2>
    <div class="meal-paths">
      <a class="path main" href="${STATION_URL}" target="_blank" rel="noopener">
        <span class="path-ic"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>
        <span><b>צילום בתחנת הארוחות</b><small>נפתח בקלוד. מצלמים, מתקנים, ולוחצים "העתק"</small></span></a>
      <button class="path" data-paste>
        <span class="path-ic"><svg viewBox="0 0 24 24"><rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/></svg></span>
        <span><b>הדבקה מהתחנה</b><small>אחרי ההעתקה, חוזרים לכאן ולוחצים</small></span></button>
    </div>
    <div class="paste-box hidden" data-pastebox><textarea class="ta" rows="3" placeholder="מדביקים כאן את הקוד מהתחנה" data-code dir="ltr"></textarea><button class="btn" data-parse>הוספה</button></div>
    ${fixed.length ? `<h4 class="mt">ארוחות קבועות</h4><div class="fixed-list">${fixed.map(f => `<button class="fixed" data-fixed="${esc(f.id)}"><span>${esc(f.name)}</span><span class="num">${fmtNum(f.kcal)}</span></button>`).join('')}</div>` : `<p class="muted small mt">ארוחה שחוזרת על עצמה (למשל הבוקר הקבוע) אפשר לשמור כקבועה אחרי הצילום הראשון, ומאז היא בלחיצה אחת.</p>`}
    <details class="quick"><summary>הערכה מהירה בלי צילום</summary>
      <input class="ta" data-qn placeholder="מה אכלת">
      <div class="inline-in"><input class="num-in num" inputmode="numeric" data-qk placeholder="קק״ל"><input class="num-in num" inputmode="numeric" data-qp placeholder="חלבון"></div>
      <button class="btn ghost" data-quick>הוספה</button></details>`);

  const add = async (meal, msg) => {
    try { await addMeal({ eaten_at: whenFor(day), ...meal }); s.close(); toast(msg); }
    catch (e) { toast('לא נשמר, בדוק רשת', true); }
  };
  const parse = (txt) => {
    const m = String(txt).trim().match(/JRN1:([A-Za-z0-9+/=]+)/);
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(escape(atob(m[1])))); } catch { return null; }
  };
  const fromCode = (txt) => {
    const p = parse(txt);
    if (!p || !(p.kcal >= 0)) { toast('לא נמצא קוד תקין מהתחנה', true); return; }
    add({ source: p.src === 'label' ? 'label' : 'photo', kcal: p.kcal, kcal_low: p.lo ?? null, kcal_high: p.hi ?? null, protein: p.p ?? null, carbs: p.c ?? null, fat: p.f ?? null,
      confidence: ['high', 'medium', 'low'].includes(p.conf) ? p.conf : null, items: Array.isArray(p.items) ? p.items.slice(0, 20) : [], hidden_fat: p.fat || null },
      `נוספה ארוחה: ${fmtNum(p.kcal)} קק״ל, ${fmtNum(p.p)} ג׳ חלבון`);
  };
  s.el.querySelector('[data-paste]').onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (parse(t)) { fromCode(t); return; } } catch {}
    s.el.querySelector('[data-pastebox]').classList.remove('hidden'); s.el.querySelector('[data-code]').focus();
  };
  s.el.querySelector('[data-parse]').onclick = () => fromCode(s.el.querySelector('[data-code]').value);
  s.el.querySelectorAll('[data-fixed]').forEach(b => b.onclick = () => {
    const f = store.fixedMeals.find(x => x.id === b.dataset.fixed);
    add({ source: 'fixed', fixed_meal_id: f.id, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, items: f.items || [], note: f.name, confidence: 'high' }, `נוסף: ${f.name}`);
  });
  s.el.querySelector('[data-quick]').onclick = () => {
    const k = Number(s.el.querySelector('[data-qk]').value), p = Number(s.el.querySelector('[data-qp]').value || 0);
    if (!(k > 0 && k < 5000)) { toast('צריך מספר קלוריות', true); return; }
    add({ source: 'manual', kcal: k, protein: p || null, note: s.el.querySelector('[data-qn]').value.trim() || null, confidence: 'low', kcal_low: Math.round(k * 0.75), kcal_high: Math.round(k * 1.3) }, 'נוספה הערכה');
  };
}
