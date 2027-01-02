// Journey — the evening card (from 18:30, before dinner) and the end-of-day question "רשמת הכול?".
// All numbers are computed by the engine; nothing here is AI.
import { logFor, mealsFor, patchLog, draftsFor } from './data.js';
import { eveningPlan, warDay } from './engine.js';
import { esc, iso, shiftDay, fmtNum, toast } from './ui.js';

const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

// Which day (if any) still needs the "did you log everything" answer, as seen from the day on screen.
// Today: from 21:00. A past day on screen: always, so any day can be completed later.
function closeTarget(day) {
  const today = iso(), m = nowMin();
  if (day === today) return m >= 21 * 60 ? today : null;
  return (mealsFor(day).length || logFor(day) || draftsFor(day).length) ? day : null;
}
// Yesterday stays open for the whole next day (until midnight), with or without meals logged,
// because some days there is no time to log everything before midnight.
function yesterdayOpen() {
  const y = shiftDay(iso(), -1), l = logFor(y);
  if (warDay(y)?.lv === 'r') return null; // a red day is not chased
  return l?.day_complete == null && (mealsFor(y).length > 0 || !!l) ? y : null;
}

function closeHtml(target, day) {
  const l = logFor(target) || {}, n = mealsFor(target).length, isToday = target === iso();
  const label = isToday ? 'היום' : target === shiftDay(iso(), -1) && day === iso() ? 'אתמול' : 'ביום הזה';
  const waiting = draftsFor(target).length;
  if (waiting) {
    return `<div class="close-q" data-close-day="${target}"><h3>${label === 'היום' ? 'היום' : label === 'אתמול' ? 'אתמול' : 'היום הזה'} עוד לא שלם</h3>
      <p class="close-wait small"><b class="num">${waiting}</b> ${waiting === 1 ? 'ארוחה ממתינה' : 'ארוחות ממתינות'} להשלמה. בינתיים היום נשמר כחלקי, כדי שהחישוב לא יתבסס על יום חסר. אחרי ההשלמה אפשר לסגור כיום מלא.</p></div>`;
  }
  if (l.day_complete === true || l.day_complete === false) {
    return `<div class="close-done ${l.day_complete ? 'ok' : ''}"><span>${l.day_complete ? '✓ יום מלא · נכנס לכיול' : 'יום חלקי · לא נכנס לכיול, וזה בסדר'}</span><button class="link" data-close-reset="${target}">שינוי</button></div>`;
  }
  return `<div class="close-q" data-close-day="${target}">
    <h3>רשמת הכול ${label}?</h3>
    <p class="muted small">${n ? `<span class="num">${n}</span> ${n === 1 ? 'פריט רשום' : 'פריטים רשומים'}. ` : 'עוד לא נרשם אוכל. '}${label === 'אתמול' ? 'אפשר להשלים את מה שחסר ולסגור עד סוף היום. ' : ''}רק ימים מלאים נכנסים לכיול, כדי שהמאמן לא יחשוב שאתה אוכל פחות ממה שאתה אוכל.</p>
    <div class="close-btns">
      <button class="btn" data-close="yes">כן, הכול רשום</button>
      <button class="btn ghost" data-close="add">חסר משהו</button>
      <button class="btn ghost" data-close="no">יום חלקי</button>
    </div>
  </div>`;
}

export function eveningHtml(day) {
  const y = day === iso() ? yesterdayOpen() : null;
  const yCard = y ? `<section class="card evening slim" id="close-yesterday">${closeHtml(y, day)}</section>` : '';
  return yCard + todayEvening(day);
}

function todayEvening(day) {
  const today = iso(), m = nowMin();
  const war = warDay(day), red = war?.lv === 'r';
  const showPlan = day === today && m >= 18 * 60 + 30 && !red;
  const target = red && day === today ? null : closeTarget(day);
  if (!showPlan && !target) return '';
  if (!showPlan) {
    // Morning question about yesterday, or a past day on screen: a small card with the question only.
    return `<section class="card evening slim" id="evening">${closeHtml(target, day)}</section>`;
  }
  const P = eveningPlan(day);
  const late = m >= 21 * 60;
  let main;
  if (P.state === 'empty') {
    main = `<p class="ev-lead">עוד לא נרשם אוכל היום. רשום קודם את מה שכבר נאכל, ואז ההצעה לערב תהיה מדויקת.</p><button class="btn" data-ev="food">רישום אוכל</button>`;
  } else if (P.state === 'over') {
    main = `<div class="ev-nums"><div><b class="num">+${fmtNum(-P.roomHi)}</b><small>קק״ל מעל היעד</small></div><div>${P.needP > 0 ? `<b class="num">${fmtNum(P.needP)}</b><small>ג׳ חלבון חסרים</small>` : '<b class="ok-t">✓</b><small>חלבון ביעד</small>'}</div></div>
      <p class="ev-lead">יום אחד לא משנה כיוון. לא מפצים מחר ולא מדלגים על ארוחה: אם רעב, ערב קל של ירקות וחלבון רזה, וממשיכים כרגיל.</p>`;
  } else {
    const range = P.roomLo > 0 ? `${fmtNum(P.roomLo)}–${fmtNum(P.roomHi)}` : `עד ${fmtNum(P.roomHi)}`;
    main = `<div class="ev-nums"><div><b class="num">${range}</b><small>קק״ל נשארו להיום</small></div><div>${P.needP > 0 ? `<b class="num">${fmtNum(P.needP)}</b><small>ג׳ חלבון חסרים</small>` : '<b class="ok-t">✓</b><small>חלבון ביעד</small>'}</div></div>
      ${P.state === 'tight' ? '<p class="ev-lead">נשאר מעט. אם רעב: ירקות, או יוגורט חלבון.</p>' : P.pick ? `<div class="ev-pick"><span class="ev-pick-t">הצעה לארוחת הערב</span>
        <b>${P.pick.items.map(x => esc(x.name)).join(' + ')}</b>
        <span class="muted small">בערך <span class="num">${fmtNum(P.pick.kcal)}</span> קק״ל · <span class="num">${fmtNum(P.pick.protein)}</span> ג׳ חלבון${P.pick.items.some(x => x.fixed) ? ' · מהפריטים הקבועים שלך' : ''}</span></div>` : ''}`;
  }
  const open = [];
  if (!war && P.train !== true && P.train !== 'rest') open.push(`<button class="ev-chip" data-ev="train">אימון עוד לא נרשם</button>`);
  if (!P.creatine) open.push(`<button class="ev-chip" data-ev="creatine">קריאטין · לחיצה לסימון</button>`);
  if (!war && P.steps != null && P.steps < P.stepsGoal) { const miss = P.stepsGoal - P.steps; open.push(`<span class="ev-chip info">חסרים <span class="num">${fmtNum(miss)}</span> צעדים · הליכה של כ-<span class="num">${Math.ceil(miss / 110)}</span> דק׳ אחרי האוכל</span>`); }
  return `<section class="card evening" id="evening">
    <div class="card-h"><h2>${late ? 'סוף היום' : 'לפני ארוחת הערב'}</h2><span class="muted small">נכון לעכשיו</span></div>
    ${main}
    ${open.length ? `<div class="ev-open"><span class="muted small">עוד פתוח היום</span><div>${open.join('')}</div></div>` : ''}
    ${target ? closeHtml(target, day) : ''}
  </section>`;
}

export function bindEvening(view, day, { openMeals, openTrain, rerender }) {
  view.querySelector('[data-ev="food"]')?.addEventListener('click', () => openMeals(day));
  view.querySelector('[data-ev="train"]')?.addEventListener('click', () => openTrain(day));
  view.querySelector('[data-ev="creatine"]')?.addEventListener('click', () => { patchLog(day, { creatine: true }); toast('קריאטין נרשם ✓'); });
  view.querySelectorAll('[data-close-day]').forEach(q => {
    const target = q.dataset.closeDay;
    q.querySelectorAll('[data-close]').forEach(b => b.onclick = () => {
      const v = b.dataset.close;
      if (v === 'add') { openMeals(target); return; }
      patchLog(target, { day_complete: v === 'yes' });
      toast(v === 'yes' ? 'יום מלא. נכנס לכיול ✓' : 'נרשם כיום חלקי. הכיול ידלג עליו');
      rerender();
    });
  });
  view.querySelectorAll('[data-close-reset]').forEach(b => b.addEventListener('click', (e) => { patchLog(e.target.dataset.closeReset, { day_complete: null }); rerender(); }));
}

