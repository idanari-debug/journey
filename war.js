// Journey — "מצב מלחמה" (v52): a layer over the regular process for reserve duty. Saved targets and goals never change;
// the kind of day (green / yellow / red) only decides how that day is judged. Turning it off brings everything back.
import { saveWar, addWorkout, patchLog } from './data.js';
import { warDay, warPeriod, targetsOn, strengthDaysInWeek, WAR_SHORT_GOAL } from './engine.js';
import { iso, shiftDay, fmtDay, fmtNum, sheet, toast, esc } from './ui.js';

const LV = {
  g: { name: 'ירוק', when: '6 שעות שינה ומעלה, ויש קצת זמן' },
  y: { name: 'צהוב', when: '4 עד 6 שעות, או יום עמוס' },
  r: { name: 'אדום', when: 'פחות מ־4 שעות, או יום של פעילות' }
};
const n = (v) => `<span class="num">${fmtNum(v)}</span>`;
function lines(w, t) {
  if (w.lv === 'r') return [['אוכל', 'לפי הרעב, וחלבון כשיש. לא מצמצמים'], ['אימון', 'אין. הגוף צריך מנוחה'], ['תיעוד', 'אפשר לדלג. היום לא נמדד']];
  return [
    ['אוכל', `${n(t.protein_lo)} ג׳ חלבון ומעלה, עד ${n(t.kcal_hi)} קלוריות`],
    ['אימון', w.lv === 'g' ? '12 דקות, 2 סטים מכל תרגיל' : 'סט אחד מכל תרגיל, רק אם יש כוח'],
    ['תיעוד', w.lv === 'g' ? 'כרגיל, מתי שהטלפון איתך' : 'משפט אחד ביום מספיק']
  ];
}

export function warCard(day) {
  const w = warDay(day); if (!w) return '';
  const t = targetsOn(day), today = day === iso(), did = strengthDaysInWeek(day);
  return `<section class="card wm-card wm-${w.lv}" data-wm>
    <div class="card-h"><h2>מצב מלחמה</h2><span class="muted small">יום <span class="num">${w.n}</span></span></div>
    <div class="wm-seg" role="group" aria-label="סוג היום">${Object.entries(LV).map(([k, x]) => `<button class="wm-b wm-b-${k} ${w.lv === k ? 'on' : ''}" data-wm-lv="${k}" aria-pressed="${w.lv === k}"><i></i>${x.name}</button>`).join('')}</div>
    <p class="muted small wm-when">${LV[w.lv].when}${w.chosen ? '' : w.known ? ' · נקבע לפי השינה' : ' · עד שתבחר או תרשום שינה'}</p>
    <div class="wm-lines">${lines(w, t).map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
    <div class="wm-nap"><span>נמנום${w.nap ? `: ${n(w.nap)} דק׳` : ''}</span><div><button class="wm-chip" data-wm-nap="20">+20 דק׳</button><button class="wm-chip" data-wm-nap="90">+90 דק׳</button>${w.nap ? '<button class="wm-chip" data-wm-nap="0">איפוס</button>' : ''}</div></div>
    <div class="btn-row"><button class="btn ghost" data-wm-food>מה לקחת בחדר האוכל</button><button class="btn ghost" data-wm-train>אימון קצר · <bdi dir="ltr" class="num">${did}/${WAR_SHORT_GOAL}</bdi></button></div>
    ${today ? '<button class="link wm-end" data-wm-end>חזרתי לשגרה</button>' : ''}
  </section>`;
}

async function save(change, ok, rerender) {
  try { await saveWar(change); if (ok) toast(ok); rerender(); } catch { toast('לא נשמר. נסה שוב כשיש רשת', true); }
}
const setDay = (day, patch) => (war) => { const p = war.find(x => x.from <= day && (!x.to || day <= x.to)); if (p) { p.days = p.days || {}; p.days[day] = { ...p.days[day], ...patch }; } return war; };

export function bindWar(view, day, { rerender }) {
  const c = view.querySelector('[data-wm]'); if (!c) return;
  const w = warDay(day);
  c.querySelectorAll('[data-wm-lv]').forEach(b => b.onclick = () => save(setDay(day, { lv: b.dataset.wmLv }), `יום ${LV[b.dataset.wmLv].name}. היעדים של היום הותאמו`, rerender));
  c.querySelectorAll('[data-wm-nap]').forEach(b => b.onclick = () => { const v = Number(b.dataset.wmNap); save(setDay(day, { nap: v ? Math.min(480, w.nap + v) : 0 }), v ? 'הנמנום נוסף לשינה' : 'הנמנומים אופסו', rerender); });
  c.querySelector('[data-wm-food]').onclick = openFood;
  c.querySelector('[data-wm-train]').onclick = () => openShort(day, w, rerender);
  c.querySelector('[data-wm-end]')?.addEventListener('click', () => openEnd(rerender));
}

function openFood() {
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

function openShort(day, w, rerender) {
  const two = w.lv === 'g';
  const s = sheet(`<h2>אימון קצר</h2>
    <p class="muted small">12 דקות בלי ציוד. עוצרים חזרה או שתיים לפני כשל. לא לפני שמירה, נהיגה או פעילות.</p>
    <ol class="how wm-ex"><li><b>שכיבות סמיכה</b><br>קל? רגליים על כיסא.</li><li><b>חתירה עם תיק כבד</b><br>גב ישר, מושכים לכיוון המותן. או מתח, אם יש.</li><li><b>סקוואט מפוצל</b><br>כל רגל בנפרד, לאט בירידה.</li><li><b>פלאנק</b><br>עד שהאגן מתחיל לרדת.</li></ol>
    <div class="btn-row"><button class="btn" data-sets="2">עשיתי 2 סטים</button><button class="btn ghost" data-sets="1">עשיתי סט אחד</button></div>
    ${two ? '' : '<p class="muted small">היום סט אחד מספיק לגמרי.</p>'}`);
  s.el.querySelectorAll('[data-sets]').forEach(b => b.onclick = async () => {
    s.el.querySelectorAll('[data-sets]').forEach(x => x.disabled = true);
    const k = b.dataset.sets === '2' ? '2 סטים' : 'סט 1';
    try {
      await addWorkout({ day, kind: 'strength', duration_min: b.dataset.sets === '2' ? 12 : 7, intensity: 3, key_lifts: [], source: 'manual',
        note: `אימון קצר, מצב מלחמה\nשכיבות סמיכה, ${k}\nחתירה עם תיק, ${k}\nסקוואט מפוצל, ${k}\nפלאנק, ${k}` });
      patchLog(day, { trained: true, rest_day: false });
      s.close(); toast('האימון נרשם ✓'); rerender();
    } catch { toast('לא נשמר. נסה שוב כשיש רשת', true); s.el.querySelectorAll('[data-sets]').forEach(x => x.disabled = false); }
  });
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
