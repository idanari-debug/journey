// Journey — "הרכב הצלחת": what share of the day's calories came from protein, carbs and fat, against his targets.
// One slim bar inside the food card (never a card of its own), and a sheet with the depth: today against the last
// 7 days, protein spread across the meals, vegetables, and which meal moved the fat share most.
// All numbers come from engine.js (macroMix / mealStructure); nothing here is AI.
import { mealsFor } from './data.js';
import { macroMix, mealStructure } from './engine.js';
import { esc, iso, shiftDay, fmtNum, sheet } from './ui.js';
import { SLOTS, slotOf } from './meals.js';

function bar(M, { marks = true } = {}) {
  const B = M.bar;
  // RTL: protein starts at the right edge, fat ends at the left edge, so the fat limit sits at FAT_OK% from the left
  // and the protein band sits at p_lo..p_hi% from the right.
  return `<div class="mix-bar" aria-hidden="true">
    <i class="mx-p" style="--w:${B.p.toFixed(1)}%"></i><i class="mx-c" style="--w:${B.c.toFixed(1)}%"></i><i class="mx-f" style="--w:${B.f.toFixed(1)}%"></i>
    ${marks ? `<span class="mx-band" style="--a:${M.T.p_lo}%;--b:${M.T.p_hi}%"></span><span class="mx-lim" style="--at:${M.T.fat_ok}%"></span>` : ''}
  </div>`;
}
const legend = (M) => `<div class="mix-legend">
    <span class="mx-l p ${M.pState || ''}"><i></i>חלבון <b class="num">${M.p ?? '—'}%</b><small>יעד <span class="num">${M.T.p_lo}–${M.T.p_hi}</span></small></span>
    <span class="mx-l c"><i></i>פחמימה <b class="num">${M.c ?? '—'}%</b><small>היתר</small></span>
    <span class="mx-l f ${M.fState || ''}"><i></i>שומן <b class="num">${M.f ?? '—'}%</b><small>עד <span class="num">${M.T.fat_ok}</span></small></span>
  </div>`;

// The strip in the food card: the day on screen, plus one quiet line for the last 7 days.
// A day without meals yet (morning) shows the 7 days instead, so the picture is there all week.
const week7 = (day) => [...Array(7)].map((_, i) => shiftDay(day, -i));
export function mixStrip(day) {
  const D = macroMix(day), W = macroMix(week7(day));
  const M = D && D.bar ? D : W && W.bar ? W : null;
  if (!M) return '';
  const isWeek = M === W;
  const st = [M.pState, M.fState];
  const sum = st.includes('low') || st.includes('high') ? 'off' : st.includes('near') ? 'near' : 'ok';
  const wline = !isWeek && W && W.bar ? `<span class="mix-w muted small">7 ימים: חלבון <b class="num">${W.p}%</b> · פחמימה <b class="num">${W.c}%</b> · שומן <b class="num">${W.f}%</b></span>` : '';
  return `<button class="mix ${sum}" data-mix="${esc(day)}" aria-label="הרכב הצלחת${isWeek ? ' ב-7 הימים האחרונים' : ''}: חלבון ${M.p} אחוז, פחמימה ${M.c} אחוז, שומן ${M.f} אחוז מהקלוריות. לחיצה לפירוט">
    <span class="mix-h"><span>הרכב הצלחת${isWeek ? ' · 7 ימים' : ''}</span><span class="muted small">אחוז מהקלוריות ›</span></span>
    ${bar(M)}${legend(M)}${wline}
  </button>`;
}

document.addEventListener('click', (e) => { const b = e.target.closest('[data-mix]'); if (b) openMix(b.dataset.mix); });

export function openMix(day = iso()) {
  const M = macroMix(day);
  const W = macroMix(week7(day));
  const S = mealStructure(day);
  const ms = mealsFor(day);
  const row = (label, X) => X && X.bar ? `<div class="mxw-row"><div class="mxw-t"><b>${label}</b><span class="muted small"><span class="num">${fmtNum(X.kcal)}</span> קק״ל${X.days > 1 ? ' ביום, בממוצע' : ''}</span></div>${bar(X)}${legend(X)}</div>` : '';
  // Protein by meal of the day: a meal with 30 g+ counts toward the spread (3 = full).
  const bySlot = SLOTS.map(([k, n]) => { const l = ms.filter(m => slotOf(m) === k); return { k, n: n.split(' ')[0], p: l.reduce((s, m) => s + (Number(m.protein) || 0), 0), has: l.length }; }).filter(x => x.has);
  // Which item pushed the fat share up most: fat calories above 35% of its own calories.
  const heavy = ms.filter(m => m.fat != null && Number(m.kcal) > 0).map(m => ({ m, extra: Number(m.fat) * 9 - 0.35 * Number(m.kcal), share: Math.round(Number(m.fat) * 9 / Number(m.kcal) * 100) }))
    .filter(x => x.extra > 40).sort((a, b) => b.extra - a.extra).slice(0, 2);
  const nm = (m) => m.note || (Array.isArray(m.items) && m.items.length ? m.items.map(i => i.n || i.name).filter(Boolean).slice(0, 2).join(', ') : 'פריט');
  const veg = S?.parts?.veg;
  sheet(`<h2>הרכב הצלחת</h2>
    <p class="muted small">איזה חלק מהקלוריות הגיע מכל רכיב. החלבון והקלוריות קודמים לכול; ההרכב הוא השכבה שמעליהם.</p>
    ${row(day === iso() ? 'היום' : 'ביום הזה', M) || '<p class="muted small">אין עדיין מספיק ארוחות עם ערכי חלבון ושומן ביום הזה.</p>'}
    ${row('7 ימים', W)}
    ${bySlot.length ? `<h4>חלבון לפי ארוחה</h4><div class="mxw-slots">${bySlot.map(x => `<div class="${x.p >= 30 ? 'hit' : ''}"><b class="num">${fmtNum(x.p)}</b><small>${esc(x.n)}</small></div>`).join('')}</div>
      <p class="muted small">ארוחה עם 30 גרם ומעלה נספרת. 3 ארוחות כאלה ביום = פיזור מלא, וזה מה ששומר על השריר בגירעון.</p>` : ''}
    ${veg ? `<h4>ירקות</h4><div class="mxw-veg"><span class="tile-bar"><i style="--w:${Math.min(100, Math.round(veg.v / 4))}%"></i></span><span><b class="num">${fmtNum(veg.v)}</b> מתוך <span class="num">400</span> ג׳</span></div>` : ''}
    ${heavy.length ? `<h4>מה הרים את השומן</h4><ul class="mxw-heavy">${heavy.map(x => `<li><span>${esc(nm(x.m))}</span><span><b class="num">${x.share}%</b> שומן · <span class="num">${fmtNum(x.m.fat)}</span> ג׳</span></li>`).join('')}</ul>` : ''}
    <details class="quick"><summary>איך נקבעו היעדים</summary><p class="small">חלבון: יעד הגרמים שלך כחלק מטווח הקלוריות (<span class="num">${M?.T.p_lo ?? W?.T.p_lo}–${M?.T.p_hi ?? W?.T.p_hi}%</span>), ולכן הוא זז יחד עם היעדים של המאמן. שומן: עד <span class="num">35%</span> מלא, ומ-<span class="num">45%</span> בלי זיכוי במבנה האכילה, בלי רצפה (ההחלטה שלך). פחמימה: מה שנשאר, בלי יעד משלה. אחוז מוצג רק כשארוחות עם הנתון מכסות לפחות <span class="num">60%</span> מהקלוריות.</p></details>`);
}

