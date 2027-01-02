// Journey — "מצב מלחמה" (v53): a layer over the regular process for reserve duty. Saved targets and goals never change;
// the kind of day (green / yellow / red) only decides how that day is judged. Turning it off brings everything back.
// Everything he logs in this mode is here, in taps: sleep in blocks, food in portions, a short workout in sets.
import { saveWar, patchWar, patchLog, addMeal, mealsFor } from './data.js';
import { warDay, warPeriod, targetsOn, daySupplies, strengthDaysInWeek, sleepHours, WAR_SHORT_GOAL } from './engine.js';
import { iso, shiftDay, fmtDay, fmtNum, sheet, toast, esc } from './ui.js';
import { openMeals, whenFor, SLOTS } from './meals.js';
import { queueWorkout } from './live.js';
import { figHtml, playFigs } from './figs.js';

const LV = { g: 'ירוק', y: 'צהוב', r: 'אדום' };
const SAY = { g: 'יש קצת אוויר. שומרים על הקצב הרגיל.', y: 'יום עמוס. חלבון קודם, השאר בונוס.', r: 'לאכול ולישון כשאפשר. היום לא נמדד.' };
const n = (v, d = 0) => `<span class="num">${fmtNum(v, d)}</span>`;
const dur = (m) => m < 60 ? `${m} דק׳` : m === 60 ? 'שעה' : m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} ש׳` : m === 120 ? 'שעתיים' : `${m / 60} שעות`;

// ---------- the card ----------
export function warCard(day) {
  const w = warDay(day); if (!w) return '';
  const t = targetsOn(day), today = day === iso(), S = daySupplies(day), red = w.lv === 'r';
  const why = !w.chosen ? (w.known ? 'לפי השינה' : '') : '';
  const y = shiftDay(day, -1), yw = today ? warDay(y) : null, yEmpty = yw && yw.lv !== 'r' && !mealsFor(y).length;
  return `<section class="card wm-card wm-${w.lv}" data-wm>
    <div class="card-h"><h2>מצב מלחמה</h2><span class="muted small">יום ${n(w.n)}</span></div>
    ${yEmpty ? '<button class="wm-yest" data-wm-yest><span>אתמול עוד ריק</span><b>השלמה מהירה</b></button>' : ''}
    <div class="wm-seg" role="group" aria-label="סוג היום">${Object.entries(LV).map(([k, x]) => `<button class="wm-b wm-b-${k} ${w.lv === k ? 'on' : ''}" data-wm-lv="${k}" aria-pressed="${w.lv === k}"><i></i>${x}</button>`).join('')}</div>
    <div class="wm-say"><span>${SAY[w.lv]}</span>${w.chosen && w.known && w.auto !== w.lv ? `<button class="link" data-wm-auto>לפי השינה: ${LV[w.auto]}</button>` : why ? `<span class="muted small">${why}</span>` : ''}</div>
    ${sleepSec(w)}
    ${foodSec(S, t, red)}
    ${trainSec(day, red, S)}
    ${today ? '<button class="link wm-end" data-wm-end>חזרתי לשגרה</button>' : ''}
  </section>`;
}

function sleepSec(w) {
  return `<div class="wm-sec"><div class="wm-h"><h3>שינה ביממה האחרונה</h3><span>${w.known ? `<b class="num">${Math.floor(w.min / 60)}:${String(w.min % 60).padStart(2, '0')}</b> שעות` : 'עוד לא נרשם'}</span></div>
    <div class="wm-bar" aria-hidden="true">${w.blocks.map(b => `<i style="--w:${Math.min(100, b.m / 4.8)}%"></i>`).join('')}</div>
    <div class="wm-scale" aria-hidden="true"><span style="--x:50%">4 ש׳</span><span style="--x:75%">6 ש׳</span></div>
    <div class="wm-chips">${[30, 60, 120, 180].map(m => `<button class="wm-chip" data-wm-add="${m}" aria-label="להוסיף ${dur(m)} שינה">+ ${dur(m)}</button>`).join('')}</div>
    ${w.blocks.length ? `<div class="wm-blocks">${w.blocks.map((b, i) => `<button class="wm-blk" data-wm-del="${i}" aria-label="להסיר ${dur(b.m)}"><span>${dur(b.m)}${b.s ? ` · <bdi dir="ltr" class="num">${esc(b.s)}–${esc(b.e)}</bdi>` : ''}</span><span aria-hidden="true">×</span></button>`).join('')}</div>` : ''}
    <div class="wm-two"><button class="link" data-wm-hours>הוספה לפי שעות</button>${w.known ? '' : '<button class="link" data-wm-none>לא ישנתי</button>'}</div></div>`;
}

function foodSec(S, t, red) {
  const p = S.protein.v || 0, k = S.kcal.v || 0;
  return `<div class="wm-sec"><div class="wm-h"><h3>אוכל</h3><span><b class="num">${fmtNum(p)}</b>${red ? '' : ` / ${n(t.protein_lo)}`} ג׳ חלבון</span></div>
    ${red ? '' : `<div class="wm-pbar"><i style="--w:${Math.min(100, Math.round(p / t.protein_lo * 100))}%"></i></div>`}
    <p>${red ? `${k ? `${n(k)} קלוריות עד עכשיו. ` : ''}לפי הרעב, לא מצמצמים.` : `${n(k)} קלוריות מתוך עד ${n(t.kcal_hi)}`}</p>
    <div class="btn-row"><button class="btn" data-wm-eat>רישום מהיר</button><button class="btn ghost" data-wm-food>מדריך חדר אוכל</button></div></div>`;
}

function trainSec(day, red, S) {
  const did = strengthDaysInWeek(day), done = did >= WAR_SHORT_GOAL, now = S.train.v === true;
  const text = now ? 'היום כבר התאמנת.' : red ? 'היום נחים. הגוף צריך את זה יותר.' : done ? 'היעד השבועי הושלם. אימון נוסף הוא בונוס.' : did ? 'נשאר אימון קצר אחד עד שבת, כשיש חלון.' : 'שני אימונים קצרים עד שבת. גם אחד שומר על הכוח.';
  return `<div class="wm-sec"><div class="wm-h"><h3>אימוני כוח השבוע</h3><span class="wm-dots" role="img" aria-label="${Math.min(did, WAR_SHORT_GOAL)} מתוך ${WAR_SHORT_GOAL}">${[...Array(WAR_SHORT_GOAL)].map((_, i) => `<i class="${i < did ? 'on' : ''}">${i < did ? '✓' : ''}</i>`).join('')}</span></div>
    <p>${text}</p>
    ${now ? '' : red || done ? '<div class="wm-two"><button class="link" data-wm-train>רישום אימון בכל זאת</button></div>' : '<div class="btn-row"><button class="btn ghost" data-wm-train>אימון של 12 דקות, בלי ציוד</button></div>'}</div>`;
}

// The blocks belong to the war day; the total goes to the daily log, where the score, the server and the coach read it.
function setSleep(day, blocks) {
  const sl = blocks && blocks.slice(0, 12), one = sl?.length === 1 && sl[0].s ? sl[0] : null;
  patchWar(day, { sl, nap: null });
  patchLog(day, { sleep_h: sl ? Math.round(sl.reduce((a, b) => a + b.m, 0) / 6) / 10 : null, sleep_start: one ? one.s : null, sleep_end: one ? one.e : null });
}

export function bindWar(view, day, { rerender, openDay }) {
  const c = view.querySelector('[data-wm]'); if (!c) return;
  const w = warDay(day), q = (s) => c.querySelector(s);
  const sleep = (b) => { setSleep(day, b); rerender(); };
  const add = (b) => { if (w.min + b.m > 1440) { toast('יותר מ־24 שעות ביממה', true); return; } sleep([...w.blocks, b]); };
  c.querySelectorAll('[data-wm-lv]').forEach(b => b.onclick = () => { patchWar(day, { lv: b.dataset.wmLv }); rerender(); });
  q('[data-wm-auto]')?.addEventListener('click', () => { patchWar(day, { lv: null }); rerender(); });
  c.querySelectorAll('[data-wm-add]').forEach(b => b.onclick = () => add({ m: Number(b.dataset.wmAdd) }));
  c.querySelectorAll('[data-wm-del]').forEach(b => b.onclick = () => { const r = w.blocks.filter((_, i) => i !== Number(b.dataset.wmDel)); sleep(r.length ? r : null); });
  q('[data-wm-none]')?.addEventListener('click', () => sleep([]));
  q('[data-wm-hours]').onclick = () => openHours(add);
  q('[data-wm-eat]').onclick = () => openEat(day, rerender);
  q('[data-wm-food]').onclick = openGuide;
  q('[data-wm-train]')?.addEventListener('click', () => openShort(day, w, rerender));
  q('[data-wm-yest]')?.addEventListener('click', () => openDay(shiftDay(day, -1)));
  q('[data-wm-end]')?.addEventListener('click', () => openEnd(rerender));
}

function openHours(add) {
  const s = sheet(`<h2>שינה לפי שעות</h2><p class="muted small">פרק זמן אחד בכל פעם. ישנת בכמה חלקים? מוסיפים כל אחד בנפרד.</p>
    <div class="sleep-row"><label class="time-f"><span>נרדמתי</span><input type="time" data-s value="01:00"></label><label class="time-f"><span>קמתי</span><input type="time" data-e value="05:00"></label></div>
    <div class="sleep-calc muted small center" data-calc></div><button class="btn" data-ok>הוספה</button>`);
  const a = s.el.querySelector('[data-s]'), b = s.el.querySelector('[data-e]'), m = () => a.value && b.value ? Math.round(sleepHours(a.value, b.value) * 60) : 0;
  const up = () => { s.el.querySelector('[data-calc]').textContent = m() ? dur(m()) : ''; }; a.oninput = b.oninput = up; up();
  s.el.querySelector('[data-ok]').onclick = () => { if (!m() || a.value === b.value) { toast('צריך שתי שעות שונות', true); return; } s.close(); add({ m: m(), s: a.value, e: b.value }); };
}

// ---------- quick food: typical cooked portions, rough on purpose (saved as a low-confidence estimate with a wide range) ----------
const FOOD = [
  ['חלבון', [['עוף או הודו', 'מנה בגודל כף יד', 270, 43, 0, 10], ['בקר או קציצות', 'מנה בגודל כף יד', 330, 33, 4, 20], ['שניצל', 'יחידה בינונית', 320, 24, 18, 17], ['דג', 'נתח אחד', 220, 33, 0, 9], ['ביצה', 'יחידה', 75, 6.5, 0.5, 5], ['קוטג׳', 'גביע', 240, 27, 7, 12], ['טונה', 'קופסה מסוננת', 120, 26, 0, 1.5], ['משקה חלבון', 'בקבוק', 140, 25, 8, 1], ['יוגורט חלבון', 'גביע', 120, 20, 8, 0.5]]],
  ['ליד', [['אורז, פסטה או תפוח אדמה', 'כוס', 200, 4, 43, 1], ['לחם', 'פרוסה', 80, 3, 15, 1], ['קטניות', 'כוס', 230, 15, 40, 1], ['ירקות או סלט', 'צלחת קטנה', 50, 2, 10, 0.5, 200], ['פרי', 'יחידה', 80, 1, 20, 0]]],
  ['נשנושים', [['אגוזים', 'חופן', 180, 5, 6, 16], ['חטיף או משהו מתוק', 'יחידה', 220, 3, 27, 11]]]
];
const OIL = [['מעט שמן', 0], ['שמן רגיל', 10], ['הרבה שמן', 25]];
function openEat(day, rerender) {
  const all = FOOD.flatMap(g => g[1]), q = all.map(() => 0), h = new Date().getHours();
  let oil = 0, slot = day === iso() ? (h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 18 ? 'snack' : 'dinner') : 'lunch', i = 0;
  const s = sheet(`<h2>רישום מהיר</h2><p class="muted small">הערכה גסה, וזה מספיק כאן. אפשר לרשום יום שלם בבת אחת.</p>
    <div class="seg small" data-slot>${SLOTS.map(([k, x]) => `<button data-v="${k}" class="${k === slot ? 'on' : ''}">${x.split(' ')[0]}</button>`).join('')}</div>
    ${FOOD.map(([g, xs]) => `<div class="wm-gt">${g}</div>${xs.map(x => { const k = i++; return `<div class="wm-row" data-r="${k}"><div><b>${x[0]}</b><small>${x[1]} · ${g === 'חלבון' ? `${n(x[3])} ג׳ חלבון` : `${n(x[2])} קק״ל`}</small></div><div class="wm-st"><button data-m="${k}" aria-label="פחות ${x[0]}" disabled>−</button><b class="num">0</b><button data-p="${k}" aria-label="עוד ${x[0]}">+</button></div></div>`; }).join('')}`).join('')}
    <div class="wm-gt">כמה שמן היה באוכל?</div><div class="seg small wm-oil" data-oil>${OIL.map(([x], j) => `<button data-v="${j}" class="${j ? '' : 'on'}">${x}</button>`).join('')}</div>
    <div class="wm-foot"><div class="wm-sum" data-sum></div><button class="btn" data-ok disabled>הוספה ליום</button><button class="link" data-full>צילום או רישום מדויק</button></div>`);
  const el = s.el, sum = () => { const r = [0, 0, 0, 0, 0]; all.forEach((x, k) => { for (let j = 0; j < 5; j++) r[j] += (x[j + 2] || 0) * q[k]; }); r[3] += OIL[oil][1]; r[0] += OIL[oil][1] * 9; return r; };
  const up = () => { const any = q.some(Boolean), [k, p] = any ? sum() : [0, 0]; el.querySelector('[data-sum]').innerHTML = `<span><b class="num">${fmtNum(p)}</b> ג׳ חלבון</span><span>בערך <b class="num">${fmtNum(Math.round(k / 10) * 10)}</b> קק״ל</span>`; el.querySelector('[data-ok]').disabled = !any; };
  const step = (k, d) => { q[k] = Math.max(0, Math.min(12, q[k] + d)); const r = el.querySelector(`[data-r="${k}"]`); r.classList.toggle('on', q[k] > 0); r.querySelector('.wm-st b').textContent = q[k]; r.querySelector('[data-m]').disabled = !q[k]; up(); };
  el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => step(Number(b.dataset.p), 1));
  el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => step(Number(b.dataset.m), -1));
  const seg = (sel, f) => el.querySelectorAll(`${sel} button`).forEach(b => b.onclick = () => { f(b.dataset.v); el.querySelectorAll(`${sel} button`).forEach(x => x.classList.toggle('on', x === b)); up(); });
  seg('[data-slot]', v => { slot = v; }); seg('[data-oil]', v => { oil = Number(v); }); up();
  el.querySelector('[data-full]').onclick = () => { s.close(); setTimeout(() => openMeals(day, slot), 300); };
  el.querySelector('[data-ok]').onclick = async (e) => {
    e.target.disabled = true;
    const [k, p, c, f, veg] = sum(), R = Math.round;
    const items = all.map((x, j) => q[j] ? { n: q[j] > 1 ? `${x[0]} ×${q[j]}` : x[0], k: R(x[2] * q[j]), p: R(x[3] * q[j]) } : null).filter(Boolean);
    if (OIL[oil][1]) items.push({ n: OIL[oil][0], k: OIL[oil][1] * 9, p: 0 });
    try {
      await addMeal({ eaten_at: whenFor(day, slot), slot, source: 'manual', kcal: R(k), kcal_low: R(k * 0.75), kcal_high: R(k * 1.25), protein: R(p), carbs: R(c), fat: R(f), fiber: null, veg_g: R(veg), confidence: 'low', items, hidden_fat: OIL[oil][0] });
      s.close(); toast(`נוספו ${fmtNum(p)} ג׳ חלבון`); rerender();
    } catch { e.target.disabled = false; toast('לא נשמר. הבחירה נשארה כאן, נסה שוב כשיש רשת', true); }
  };
}

function openGuide() {
  sheet(`<h2>מה לקחת בחדר האוכל</h2>
    <div class="wm-guide">
      <h3>1. חלבון ראשון</h3><p>צלוי, אפוי או מבושל לפני מטוגן. מנה בגודל של כף יד עד שתיים. אין? ביצים, קוטג׳, טונה או יוגורט.</p>
      <h3>2. להוריד שמן</h3><p>להרים מהתבנית ולתת לשמן לטפטף. רוטב בצד. בשניצל, להוריד חלק מהציפוי. אורז וירקות לקחת מלמעלה, לא מהתחתית.</p>
      <h3>3. ירק בנפח</h3><p>ירק חתוך או סלט בלי רוטב, חצי צלחת אם יש.</p>
      <h3>4. פחמימה אחת</h3><p>אורז, תפוח אדמה או לחם. לא שניים יחד.</p>
      <h3>הכול בשמן?</h3><p>לקחת מנה אחת, לא שתיים, ולהשלים במשקה חלבון. ברישום לכתוב "מטוגן" או "הרבה שמן", כדי שההערכה תהיה כנה.</p>
      <h3>תיק מהבית</h3><p>משקאות חלבון, טונה, פרי, שקית קטנה של אגוזים וקריאטין. למלא בכל יציאה.</p>
    </div>`);
}

// ---------- the short workout: what was done, in sets ----------
const EX = [['pushup', 'שכיבות סמיכה', 'קל מדי? רגליים על כיסא'], ['bagrow', 'חתירה עם תיק כבד', 'גב ישר, מושכים אל המותן'], ['lunge', 'סקוואט מפוצל', 'כל רגל בנפרד, יורדים לאט'], ['plank', 'פלאנק', 'עד שהאגן מתחיל לרדת'], ['benchdip', 'מקבילים על כיסא', 'תוספת, אם נשאר כוח'], ['crunch', 'כפיפות בטן', 'תוספת, אם נשאר כוח']];
function openShort(day, w, rerender) {
  const base = w.lv === 'g' ? 2 : 1, sets = EX.map((_, i) => i < 4 ? base : 0);
  const s = sheet(`<h2>אימון קצר</h2><p class="muted small">עוצרים חזרה או שתיים לפני כשל. לא לפני שמירה, נהיגה או פעילות. אחרי האימון מסמנים כמה סטים עשית.</p>
    ${EX.map(([f, x, tip], i) => `<div class="wm-exr">${figHtml(f)}<div><b>${x}</b><small>${tip}</small><div class="wm-sets" role="group" aria-label="סטים, ${x}">${[0, 1, 2, 3].map(k => `<button data-i="${i}" data-s="${k}" class="${sets[i] === k ? 'on' : ''}">${k ? k === 1 ? 'סט 1' : `${k} סטים` : 'בלי'}</button>`).join('')}</div></div></div>`).join('')}
    <div class="wm-foot"><div class="wm-sum" data-sum></div><button class="btn" data-ok>סיימתי, לשמור</button></div>`);
  const el = s.el, tot = () => sets.reduce((a, b) => a + b, 0), min = () => Math.max(3, Math.round(tot() * 1.5));
  const up = () => { el.querySelector('[data-sum]').innerHTML = `<span><b class="num">${tot()}</b> סטים</span><span>בערך <b class="num">${tot() ? min() : 0}</b> דקות</span>`; el.querySelector('[data-ok]').disabled = !tot(); };
  el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { sets[b.dataset.i] = Number(b.dataset.s); b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); up(); });
  up(); playFigs(el);
  el.querySelector('[data-ok]').onclick = async (e) => {
    e.target.disabled = true;
    const note = ['אימון קצר, מצב מלחמה', ...EX.map(([, x], i) => sets[i] ? `${x}, ${sets[i] === 1 ? 'סט 1' : `${sets[i]} סטים`}` : '').filter(Boolean)].join('\n');
    try {
      const ok = await queueWorkout({ id: crypto.randomUUID(), day, kind: 'strength', source: 'manual', duration_min: min(), intensity: 3, key_lifts: [], note });
      patchLog(day, { trained: true, rest_day: false });
      s.close(); toast(ok ? 'האימון נרשם ✓' : 'נשמר בטלפון. יעלה לבד כשיהיה חיבור'); rerender();
    } catch { e.target.disabled = false; toast('לא נשמר. נסה שוב', true); }
  };
}

function openEnd(rerender) {
  const s = sheet(`<h2>חזרה לשגרה</h2>
    <p>מהיום היעדים, הציון והמשימות חוזרים בדיוק כמו שהיו. ימי המלחמה נשארים מסומנים ולא נשפטים לאחור.</p>
    <div class="wm-guide"><h3>שבוע ראשון</h3><p>2 אימוני כוח לכל הגוף, בערך ב־80% מהמשקלים האחרונים.</p><h3>שבוע שני</h3><p>3 אימונים, וחזרה הדרגתית למשקלים.</p><h3>אחרי 10 עד 14 ימים מלאים</h3><p>אפשר לסמוך שוב על המספרים. קפיצה במשקל לפני כן היא בעיקר מים.</p></div>
    <button class="btn" data-ok>סיום מצב מלחמה</button>`);
  s.el.querySelector('[data-ok]').onclick = async (e) => {
    e.target.disabled = true;
    const y = shiftDay(iso(), -1);
    try { await saveWar(war => { const p = war.find(x => !x.to); if (p) p.to = p.from > y ? p.from : y; return war; }); s.close(); toast('ברוך שובך. חזרנו לשגרה'); rerender(); }
    catch { e.target.disabled = false; toast('לא נשמר. נסה שוב כשיש רשת', true); }
  };
}

export function warSettings() {
  const p = warPeriod(), open = p && !p.to;
  return `<section class="card" data-wm-set><div class="card-h"><h2>מצב מלחמה</h2><span class="muted small">${open ? `פעיל מ־${esc(fmtDay(p.from, { day: 'numeric', month: 'numeric' }))}` : 'כבוי'}</span></div>
    <p class="muted small">לתקופת מילואים: בוחרים יום ירוק, צהוב או אדום, והציון והמשימות מתאימים את עצמם. היעדים הקבועים לא משתנים.</p>
    ${open ? '<button class="btn ghost" data-wm-off>חזרתי לשגרה</button>' : '<button class="btn" data-wm-on>הפעלה מהיום</button>'}</section>`;
}
export function bindWarSettings(view, { rerender, go }) {
  view.querySelector('[data-wm-on]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    const d = iso();
    try { await saveWar(war => { const same = war.find(x => x.to && x.to >= d); if (same) same.to = null; else if (!war.some(x => !x.to)) war.push({ from: d, to: null, days: {} }); return war; }); toast('מצב מלחמה פעיל'); go('today'); }
    catch { e.target.disabled = false; toast('לא נשמר. נסה שוב כשיש רשת', true); }
  });
  view.querySelector('[data-wm-off]')?.addEventListener('click', () => openEnd(rerender));
}
