// Journey — "היום": opens in the world, supplies fill themselves, one "next thing" at a time.
import { store, patchLog, logFor, mealsFor, addNote, addWorkout } from './data.js';
import { journeyIndex, daySupplies, weighWeek, goals, targets, sleepHours, lastMeasureDate, REGIONS, isCompleteDay } from './engine.js';
import { esc, iso, shiftDay, daysBetween, fmtDay, fmtNum, hourNow, sheet, toast, reduced } from './ui.js';
import { openMeals, mealsHtml, slotOf } from './meals.js';
import { openMeasure } from './measure.js';
import { openTraining } from './training.js';
import { eveningHtml, bindEvening } from './evening.js';
import { pushState, enablePush } from './push.js';
import { summaryHtml, weekRowHtml, bindDaily } from './daily.js';

let day = iso();

export function renderToday(view, { go }) {
  const today = iso();
  if (day > today) day = today;
  const J = journeyIndex();
  const S = daySupplies(day);
  const region = J.region;
  const brief = store.briefings[0];
  const meals = mealsFor(day);

  view.innerHTML = `
    <header class="top">
      <div>
        <div class="eyebrow">${esc(new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(day + 'T12:00:00')))}</div>
        <h1 class="screen-title">${day === today ? greeting() : esc(fmtDay(day))}</h1>
      </div>
      <div class="top-actions">
        <button class="icon-btn" data-prev aria-label="יום קודם"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
        <button class="icon-btn" data-next aria-label="יום הבא" ${day >= today ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
        <button class="icon-btn" data-settings aria-label="הגדרות"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
      </div>
    </header>

    <button class="status-strip" data-hero aria-label="המסע שלי">
      <span class="ss-img"><img src="${region.img}" alt=""></span>
      <span class="ss-main"><span class="ss-region">${esc(region.name)} · תחנה <span class="num">${J.station}</span> מתוך <span class="num">12</span></span>
        <span class="trail" aria-hidden="true">${[...Array(12)].map((_, i) => `<i class="${i < J.station ? 'done' : i === J.station ? 'here' : ''}"></i>`).join('')}</span>
        <span class="ss-foot ${isCompleteDay(today) ? 'on' : ''}"><i></i>${isCompleteDay(today) ? 'היום השאיר עקבה על הדרך' : 'יום שנסגר כשלם משאיר עקבה על הדרך'}</span></span>
      <span class="ss-idx"><b class="num">${fmtNum(J.index, 1)}</b><small>מדד</small></span>
      <svg class="ss-go" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>
    </button>

    ${sumHtml(day, today)}

    ${eveningHtml(day)}

    <div class="quick-actions">
      <button class="qa" data-qa="food"><span class="qa-ic"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>אוכל</button>
      <button class="qa" data-qa="train"><span class="qa-ic"><svg viewBox="0 0 24 24"><path d="M4 10v4M20 10v4M7 8v8M17 8v8M7 12h10"/></svg></span>אימון</button>
      <button class="qa" data-qa="note"><span class="qa-ic"><svg viewBox="0 0 24 24"><path d="M5 5h14v10H9l-4 4z"/></svg></span>הערה למאמן</button>
    </div>

    ${boardHtml(day, S)}

    <section class="card">
      <div class="card-h"><h2>מה אכלת ${day === today ? 'היום' : ''}</h2>${meals.length ? `<span class="muted small"><span class="num">${fmtNum(S.kcal.v)}</span> קק״ל · <span class="num">${fmtNum(S.protein.v)}</span> ג׳ חלבון</span>` : ''}</div>
      ${mealsHtml(day, meals)}
      <p class="muted small target-line">יעד: <span class="num">${targets().kcal_lo}–${targets().kcal_hi}</span> קק״ל · <span class="num">${targets().protein_lo}</span>+ ג׳ חלבון</p>
    </section>

    <section class="card brief">
      <div class="card-h"><h2>תדריך השבוע</h2><button class="chip-btn" data-note>הערה למאמן</button></div>
      ${brief ? briefHtml(brief) : `<p class="muted small">התדריך הראשון יגיע ביום ראשון בבוקר: יעדי קלוריות וחלבון, תוכנית אימונים, דגש אחד וטיפים. עד אז היעדים הם <span class="num">${targets().kcal_lo}–${targets().kcal_hi}</span> קק״ל ו-<span class="num">${targets().protein_lo}</span>+ ג׳ חלבון ביום.</p>`}
    </section>

    ${weekRowHtml(day)}`;

  view.querySelector('[data-prev]').onclick = () => { day = shiftDay(day, -1); renderToday(view, { go }); };
  view.querySelector('[data-next]').onclick = () => { if (day < today) { day = shiftDay(day, 1); renderToday(view, { go }); } };
  view.querySelector('[data-settings]').onclick = () => go('settings');
  view.querySelector('[data-hero]').onclick = () => go('journey');
  view.querySelectorAll('[data-add-slot]').forEach(b => b.onclick = () => openMeals(day, b.dataset.addSlot));
  view.querySelector('[data-note]').onclick = openNote;
  view.querySelectorAll('[data-tile]').forEach(t => t.onclick = () => tileAction(t.dataset.tile, t));
  const wt = view.querySelector('[data-tile="water"]');
  if (wt) { let lp = null, long = false;
    const start = () => { long = false; lp = setTimeout(() => { long = true; openWater(); }, 550); };
    const stop = () => clearTimeout(lp);
    wt.addEventListener('touchstart', start, { passive: true }); wt.addEventListener('touchend', stop); wt.addEventListener('touchmove', stop, { passive: true });
    wt.addEventListener('contextmenu', e => { e.preventDefault(); });
    wt.onclick = (e) => { if (long) { e.preventDefault(); long = false; return; } tileAction('water', wt); };
  }
  view.querySelector('[data-qa="food"]').onclick = () => openMeals(day);
  view.querySelector('[data-qa="train"]').onclick = () => openTrainingFor(day);
  view.querySelector('[data-qa="note"]').onclick = openNote;
  bindEvening(view, day, { openMeals, openTrain: openTrainingFor, rerender: () => renderToday(view, { go }) });
  bindDaily(view, { openDay: (d) => { day = d; renderToday(view, { go }); window.scrollTo(0, 0); } });
  pushNudge(view);
}

// One gentle invitation to turn on reminders, until enabled or dismissed.
async function pushNudge(view) {
  try { if (localStorage.getItem('journey.pushNudge') === 'no') return; } catch {}
  if ((await pushState()) !== 'off') return;
  const qa = view.querySelector('.quick-actions');
  if (!qa || view.querySelector('.push-nudge')) return;
  qa.insertAdjacentHTML('afterend', `<section class="card push-nudge"><div><b>תזכורות בזמן הנכון</b><span class="muted small">שקילה, מדידה, לפני ארוחת הערב וסגירת היום. רק כשיש מה לעשות.</span></div>
    <div class="btn-row"><button class="btn" data-pn-on>הפעלה</button><button class="btn ghost" data-pn-no>לא עכשיו</button></div></section>`);
  const card = view.querySelector('.push-nudge');
  card.querySelector('[data-pn-no]').onclick = () => { try { localStorage.setItem('journey.pushNudge', 'no'); } catch {} card.remove(); };
  card.querySelector('[data-pn-on]').onclick = async (e) => {
    e.target.disabled = true;
    try { const r = await enablePush(); toast(r.ok ? 'ההתראות הופעלו. התראת בדיקה בדרך' : 'לא אישרת התראות', !r.ok); if (r.ok) card.remove(); else e.target.disabled = false; }
    catch { toast('לא הצלחתי להפעיל. נסה שוב', true); e.target.disabled = false; }
  };
}

// Daily summary: the viewed day when looking back; on today, yesterday's summary from midnight until 08:30.
function sumHtml(d, today) {
  if (d !== today) return summaryHtml(d, { title: 'סיכום היום' });
  const n = new Date(), m = n.getHours() * 60 + n.getMinutes();
  if (m < 8 * 60 + 30) return summaryHtml(shiftDay(today, -1), { title: 'סיכום אתמול' });
  return '';
}
function greeting() { const h = hourNow(); return h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב'; }

// ---------- the day board: every daily task visible, one tap each ----------
const IC = {
  sleep: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  steps: 'M5 19c2-6 4-9 7-9s5 3 7 9M9 5a2 2 0 1 0 0 .1M15 5a2 2 0 1 0 0 .1',
  protein: 'M7 4h10l-1 16H8zM7 9h10',
  kcal: 'M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3 0-3 0-5 0-7z',
  train: 'M4 10v4M20 10v4M7 8v8M17 8v8M7 12h10',
  creatine: 'M9 3h6M10 3v5l-4 9a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-4-9V3',
  weight: 'M5 20h14l-2-14H7zM9 10a3 3 0 0 1 6 0',
  measure: 'M3 12h18M6 9v6M10 10v4M14 10v4M18 9v6',
  water: 'M10 3h4v3l2 3v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V9l2-3zM8 13h8'
};
function tile(key, { title, value, status, state, p = null, wide = false }) {
  return `<button class="tile ${state} ${wide ? 'wide' : ''}" data-tile="${key}">
    <span class="tile-ic"><svg viewBox="0 0 24 24"><path d="${IC[key]}"/></svg></span>
    <span class="tile-t">${title}</span>
    <span class="tile-v">${value}</span>
    ${p != null ? `<span class="tile-bar"><i style="--w:${Math.round(Math.min(1, p) * 100)}%"></i></span>` : ''}
    <span class="tile-s">${state === 'done' ? '<span class="ck">✓</span>' : state === 'todo' ? '<span class="dot"></span>' : ''}${status}</span>
  </button>`;
}

function boardHtml(d, S) {
  const t = targets(), l = S.log || {}, isToday = d === iso(), h = hourNow();
  const dow = new Date(d + 'T12:00:00').getDay();
  const lastM = lastMeasureDate();
  const tiles = [];
  if (isToday && (!lastM || daysBetween(lastM, d) >= 7) && (dow === 0 || (lastM && daysBetween(lastM, d) >= 8)))
    tiles.push({ k: 'measure', o: { title: 'המדידה השבועית', value: 'הגיע הזמן', status: 'דקה אחת, עם הנחיה לכל מדידה', state: 'todo', wide: true } });
  tiles.push({ k: 'sleep', o: S.sleep.v != null
    ? { title: 'שינה', value: `<span class="num">${fmtNum(S.sleep.v, 1)}</span> שעות`, status: l.sleep_start ? `${l.sleep_start.slice(0, 5)}–${l.sleep_end.slice(0, 5)}` : 'נרשם', state: 'done' }
    : { title: 'שינה', value: 'מתי נרדמת?', status: 'שתי שעות, וזהו', state: 'todo' } });
  const steps = S.steps.v;
  tiles.push({ k: 'steps', o: { title: 'צעדים', value: steps != null ? `<span class="num">${fmtNum(steps)}</span>` : '—',
    status: S.activity.km != null ? `<span class="num">${fmtNum(S.activity.km, 1)}</span> ק״מ` : (isToday ? 'מתמלא לבד בלילה' : 'לא נקלט'),
    state: steps != null ? (steps >= t.steps ? 'done' : 'auto') : 'auto', p: steps != null ? steps / t.steps : 0 } });
  tiles.push({ k: 'protein', o: { title: 'חלבון', value: `<span class="num">${fmtNum(S.protein.v || 0)}</span><small> / ${t.protein_lo} ג׳</small>`,
    status: S.meals ? (S.protein.v >= t.protein_lo ? 'ביעד' : `חסרים <span class="num">${fmtNum(t.protein_lo - (S.protein.v || 0))}</span> ג׳`) : 'מתמלא מהאוכל', state: S.protein.v >= t.protein_lo ? 'done' : 'auto', p: (S.protein.v || 0) / t.protein_lo } });
  tiles.push({ k: 'kcal', o: { title: 'קלוריות', value: `<span class="num">${fmtNum(S.kcal.v || 0)}</span><small> / ${t.kcal_lo}–${t.kcal_hi}</small>`,
    status: S.meals ? (S.kcal.v > t.kcal_hi ? 'מעל היעד' : `נשארו כ-<span class="num">${fmtNum(Math.max(0, t.kcal_hi - S.kcal.v))}</span>`) : 'מתמלא מהאוכל', state: 'auto', p: (S.kcal.v || 0) / t.kcal_hi } });
  const wk = store.workouts.filter(w => w.day === d);
  const KIND = { strength: 'כוח', walk: 'הליכה', run: 'ריצה', treadmill: 'הליכון', other: 'אימון' };
  const walkHint = S.train.v == null && S.activity.km != null && S.activity.km >= 3;
  tiles.push({ k: 'train', o: S.train.v === true
    ? { title: 'אימון', value: wk.length ? KIND[wk[wk.length - 1].kind] || 'בוצע' : 'בוצע', status: (() => { const w = wk[wk.length - 1]; if (!w) return 'נרשם'; if (w.source === 'health') return `<span class="num">${fmtNum(w.distance_km, 1)}</span> ק״מ · אוטומטי`; return w.duration_min ? `<span class="num">${w.duration_min}</span> דק׳` : (wk.length > 1 ? `${wk.length} אימונים` : 'נרשם'); })(), state: 'done' }
    : S.train.v === 'rest' ? { title: 'אימון', value: 'יום חניה', status: 'חלק מהתוכנית', state: 'done' }
    : walkHint ? { title: 'אימון', value: 'הייתה הליכה?', status: `<span class="num">${fmtNum(S.activity.km, 1)}</span> ק״מ בבריאות. לחיצה לרישום`, state: 'todo' }
    : { title: 'אימון', value: 'עוד לא', status: 'לחיצה לרישום', state: (isToday && h < 15) ? 'auto' : 'todo' } });
  const wml = Number(l.water_ml) || 0, bml = Number(t.bottle_ml) || 750, wgoal = Math.round((Number(t.water_l) || 3) * 1000);
  tiles.push({ k: 'water', o: { title: 'מים', value: `<span class="num">${fmtNum(wml / 1000, 1)}</span><small> / ${fmtNum(wgoal / 1000, 1)} ל׳</small>`,
    status: wml >= wgoal ? 'ביעד' : `לחיצה = עוד בקבוק (<span class="num">${fmtNum(bml / 1000, 2)}</span> ל׳)`,
    state: wml >= wgoal ? 'done' : (isToday && h < 23 ? 'auto' : 'todo'), p: wml / wgoal } });
  tiles.push({ k: 'creatine', o: l.creatine === true
    ? { title: 'קריאטין', value: 'לקחתי', status: '5 גרם', state: 'done' }
    : { title: 'קריאטין', value: 'עוד לא', status: 'לחיצה אחת לסימון', state: 'todo' } });
  // Weighing: always one tap away today; counts as an open task only when it is needed to reach the week's commitment.
  const WW = weighWeek(d);
  const wkLine = `השבוע <span class="num">${WW.done}</span>/<span class="num">${WW.per}</span>`;
  if (l.weight_kg != null)
    tiles.push({ k: 'weight', o: { title: 'שקילה', value: `<span class="num">${fmtNum(l.weight_kg, 1)}</span> ק״ג`, status: `נרשם · ${wkLine}`, state: 'done' } });
  else if (isToday)
    tiles.push({ k: 'weight', o: WW.due
      ? { title: 'שקילה', value: 'תיעוד שקילה', status: `${wkLine} · היום צריך כדי להגיע ל־<span class="num">${WW.per}</span>`, state: 'todo' }
      : { title: 'שקילה', value: 'תיעוד שקילה', status: WW.missing ? `${wkLine} · בבוקר, לפני אוכל` : `${wkLine} · ההתחייבות נסגרה`, state: 'auto', optional: true } });
  const tasks = tiles.filter(x => ['sleep', 'water', 'train', 'creatine', 'weight', 'measure'].includes(x.k) && !x.o.optional);
  const done = tasks.filter(x => x.o.state === 'done').length;
  return `<section class="card board">
    <div class="card-h"><h2>${isToday ? 'היום שלך' : 'היום הזה'}</h2><span class="board-count"><span class="num">${done}/${tasks.length}</span> סגור</span></div>
    <div class="board-bar"><i style="--w:${Math.round(done / Math.max(1, tasks.length) * 100)}%"></i></div>
    <div class="tiles">${tiles.map(x => tile(x.k, x.o)).join('')}</div>
  </section>`;
}

function tileAction(k, el) {
  const l = logFor(day) || {};
  if (k === 'water') {
    const bml = Number(targets().bottle_ml) || 750, next = (Number(l.water_ml) || 0) + bml;
    el.classList.add('pop');
    patchLog(day, { water_ml: next });
    toast(`עוד בקבוק · ${fmtNum(next / 1000, 1)} ליטר היום. לחיצה ארוכה לתיקון`);
    return;
  }
  if (k === 'creatine') {
    const was = l.creatine === true;
    el.classList.add('pop');
    patchLog(day, { creatine: !was });
    toast(was ? 'הסימון בוטל' : 'קריאטין נרשם ✓');
    return;
  }
  if (k === 'protein' || k === 'kcal') { openMeals(day); return; }
  if (k === 'measure') { openMeasure(); return; }
  if (k === 'train') { openTrainingFor(day); return; }
  if (k === 'weight') {
    const s = sheet(`<h2>שקילה</h2>
      <div class="inline-in big"><input class="num-in num" inputmode="decimal" data-w value="${esc(l.weight_kg ?? '')}" placeholder="88.0" aria-label="משקל"><span>ק״ג</span></div>
      <ol class="how"><li>בבוקר, אחרי שירותים, לפני אוכל ושתייה.</li><li>בלי בגדים, או תמיד עם אותם בגדים.</li><li>אותו משקל, על רצפה קשה וישרה.</li><li>מספר אחד לא אומר כלום. מסתכלים על מגמה של שבוע.</li></ol>
      <button class="btn" data-ok>שמירה</button>`);
    s.el.querySelector('[data-ok]').onclick = () => {
      const n = Number(s.el.querySelector('[data-w]').value.replace(',', '.'));
      if (!(n >= 30 && n <= 250)) { toast('משקל לא תקין', true); return; }
      patchLog(day, { weight_kg: Math.round(n * 100) / 100 }); s.close(); toast('נשמר');
    };
    return;
  }
  if (k === 'sleep') {
    const y = logFor(shiftDay(day, -1)) || {};
    const s = sheet(`<h2>שינה</h2>
      <div class="sleep-row"><label class="time-f"><span>נרדמתי</span><input type="time" data-s value="${esc((l.sleep_start || y.sleep_start || '23:30').slice(0, 5))}"></label>
      <label class="time-f"><span>קמתי</span><input type="time" data-e value="${esc((l.sleep_end || y.sleep_end || '07:30').slice(0, 5))}"></label></div>
      <div class="sleep-calc muted small center" data-calc></div>
      <div class="btn-row"><button class="btn" data-ok>שמירה</button>${y.sleep_start && !l.sleep_start ? '<button class="btn ghost" data-same>כמו אתמול</button>' : ''}</div>`);
    const a = s.el.querySelector('[data-s]'), b = s.el.querySelector('[data-e]'), c = s.el.querySelector('[data-calc]');
    const upd = () => c.textContent = `${fmtNum(sleepHours(a.value, b.value), 1)} שעות שינה`; a.oninput = b.oninput = upd; upd();
    s.el.querySelector('[data-ok]').onclick = () => { patchLog(day, { sleep_start: a.value, sleep_end: b.value, sleep_h: sleepHours(a.value, b.value) }); s.close(); toast('נשמר'); };
    s.el.querySelector('[data-same]')?.addEventListener('click', () => { patchLog(day, { sleep_start: y.sleep_start, sleep_end: y.sleep_end, sleep_h: sleepHours(y.sleep_start.slice(0, 5), y.sleep_end.slice(0, 5)) }); s.close(); toast('כמו אתמול, נשמר'); });
    return;
  }
  if (k === 'steps') openSupply('steps');
}

function openTrainingFor(d) {
  const S = daySupplies(d);
  openTraining(d, { onDone: () => rerender(), activity: S.activity, brief: store.briefings.find(b => b.kind === 'weekly') || null });
}

let rerender = () => {};
export const setRerender = (fn) => { rerender = fn; };

// Tap a supply to see or fix it.
function openSupply(key) {
  const l = logFor(day) || {};
  if (key === 'protein' || key === 'kcal') { openMeals(day); return; }
  if (key === 'steps') {
    const s = sheet(`<h2>צעדים</h2><p class="muted small">מתמלאים לבד כל לילה מאפליקציית הבריאות, דרך קיצור הדרך. אפשר גם לתקן ידנית.</p>
      <div class="inline-in"><input class="num-in num" inputmode="numeric" value="${l.steps ?? ''}" placeholder="—" data-v><span>צעדים</span></div>
      <p class="muted small">היעד: <span class="num">8,000–10,000</span> ביום. מעבר לזה התועלת הבריאותית מתיישרת.</p>
      ${l.distance_km != null || l.active_kcal != null ? `<div class="macro4 three"><div><b class="num">${fmtNum(l.distance_km, 1)}</b><small>ק״מ</small></div><div><b class="num">${fmtNum(l.active_kcal)}</b><small>קק״ל פעילות</small></div><div><b class="num">${fmtNum(l.exercise_min)}</b><small>דקות פעילות</small></div></div>
      <p class="muted small">מאפליקציית הבריאות, כולל הליכות מנייקי. הקלוריות הן הערכה של הטלפון: לא "מחזירים" אותן באוכל. הכיול השבועי כבר מתחשב בכל הפעילות דרך מגמת המשקל.</p>` : ''}
      <button class="btn" data-ok>שמירה</button>`);
    s.el.querySelector('[data-ok]').onclick = () => { const v = s.el.querySelector('[data-v]').value.trim(); patchLog(day, { steps: v === '' ? null : Math.max(0, Math.min(100000, Math.round(Number(v)))) }); s.close(); };
  } else if (key === 'sleep') {
    const s = sheet(`<h2>שינה</h2>
      <div class="sleep-row"><label class="time-f"><span>נרדמתי</span><input type="time" data-s value="${esc(l.sleep_start?.slice(0, 5) || '23:30')}"></label>
      <label class="time-f"><span>קמתי</span><input type="time" data-e value="${esc(l.sleep_end?.slice(0, 5) || '07:30')}"></label></div>
      <div class="muted small" data-calc></div><button class="btn" data-ok>שמירה</button>`);
    const a = s.el.querySelector('[data-s]'), b = s.el.querySelector('[data-e]'), c = s.el.querySelector('[data-calc]');
    const upd = () => c.textContent = `${fmtNum(sleepHours(a.value, b.value), 1)} שעות`; a.oninput = b.oninput = upd; upd();
    s.el.querySelector('[data-ok]').onclick = () => { patchLog(day, { sleep_start: a.value, sleep_end: b.value, sleep_h: sleepHours(a.value, b.value) }); s.close(); };
  } else if (key === 'train') {
    const s = sheet(`<h2>אימון</h2><div class="btn-row three"><button class="btn" data-t="yes">התאמנתי</button><button class="btn ghost" data-t="rest">יום חניה</button><button class="btn ghost" data-t="no">לא</button></div>
      <p class="muted small">יום חניה הוא מנוחה מתוכננת, והוא נספר כחלק מהתוכנית.</p>`);
    s.el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const t = b.dataset.t; if (t === 'yes') { s.close(); setTimeout(() => openTraining(day), 280); return; } patchLog(day, t === 'yes' ? { trained: true, rest_day: false } : t === 'rest' ? { rest_day: true, trained: false } : { trained: false, rest_day: false }); s.close(); });
  }
}

function briefHtml(b) {
  const c = b.content || {};
  const list = (a) => Array.isArray(a) && a.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  return `<div class="brief-body">
    ${c.summary ? `<p>${esc(c.summary)}</p>` : ''}
    ${c.insights ? `<h4>תובנות מהנתונים שלך</h4>${list(c.insights)}` : ''}
    ${c.kcal ? `<div class="brief-targets"><div><span class="num">${esc(c.kcal)}</span><small>קק״ל ביום</small></div><div><span class="num">${esc(c.protein || '')}</span><small>ג׳ חלבון</small></div></div>` : ''}
    ${c.training ? `<h4>המלצות אימון לשבוע</h4>${list(c.training)}` : ''}
    ${c.focus ? `<h4>הדגש של השבוע</h4><p>${esc(c.focus)}</p>` : ''}
    ${c.meals ? `<h4>ארוחות מומלצות</h4>${list(c.meals)}` : ''}
    ${c.tips ? `<h4>טיפים</h4>${list(c.tips)}` : ''}
    ${c.experiment ? `<h4>הניסוי של השבועיים</h4><p>${esc(c.experiment)}</p>` : ''}
    ${c.event_plan ? `<h4>לקראת האירוע</h4>${Array.isArray(c.event_plan) ? list(c.event_plan) : `<p>${esc(c.event_plan)}</p>`}` : ''}
    ${c.shopping ? `<details class="quick"><summary>רשימת קניות לשבוע</summary>${list(c.shopping)}</details>` : ''}
    ${c.why ? `<details class="quick"><summary>למה היעדים האלה</summary><p class="small">${esc(c.why)}</p></details>` : ''}
    ${c.alert ? `<div class="alert">${esc(c.alert)}</div>` : ''}
    <p class="muted small brief-meta">${b.kind === 'midweek' ? 'בדיקת אמצע שבוע' : 'תדריך שבועי'} · ${esc(new Date(b.created_at).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' }))}</p>
  </div>`;
}

function openNote() {
  const recent = store.notes.slice(0, 5);
  const s = sheet(`<h2>הערה למאמן</h2>
    <p class="muted small">המאמן קורא את ההערות בכל תדריך. למשל: "חתונה ביום חמישי", "כואבת הברך", "רוצה שבוע קל", "בא לי לנסות ריצות". "אירוע" עם תאריך מפעיל מצב הכנה בריא לצילומים או אודישן, בלי הורדת מים ובלי רעב.</p>
    <div class="seg small" data-kind><button data-v="note" class="on">הערה</button><button data-v="wish">משאלה</button><button data-v="event">אירוע</button><button data-v="replan">תכנן מחדש</button></div>
    <label class="time-f hidden" data-evwrap><span>תאריך האירוע (צילומים, אודישן)</span><input type="date" data-ev></label>
    <textarea class="ta" rows="4" data-body placeholder="מה חשוב שהמאמן יידע?"></textarea>
    <button class="btn" data-ok>שליחה למאמן</button>
    ${recent.length ? `<h4 class="mt">אחרונות</h4><div class="notes">${recent.map(n => `<div class="note ${n.handled ? 'handled' : ''}"><span>${esc(n.body)}</span><small>${n.handled ? 'טופל' : 'ממתין לתדריך'}</small></div>`).join('')}</div>` : ''}`);
  let kind = 'note';
  s.el.querySelectorAll('[data-kind] button').forEach(b => b.onclick = () => { kind = b.dataset.v; s.el.querySelectorAll('[data-kind] button').forEach(x => x.classList.toggle('on', x === b)); s.el.querySelector('[data-evwrap]').classList.toggle('hidden', kind !== 'event'); });
  s.el.querySelector('[data-ok]').onclick = async () => {
    const body = s.el.querySelector('[data-body]').value.trim();
    if (!body) { toast('צריך לכתוב משהו', true); return; }
    const event_on = kind === 'event' ? (s.el.querySelector('[data-ev]').value || null) : null;
    if (kind === 'event' && !event_on) { toast('צריך תאריך לאירוע', true); return; }
    try { await addNote({ kind, body, event_on }); s.close(); toast(kind === 'replan' ? 'נשלח. התדריך יעודכן בריצה הבאה של המאמן' : kind === 'event' ? 'נרשם. המאמן יבנה שלושה ימי הכנה בריאים לפניו' : 'נשלח למאמן'); }
    catch (e) { toast('לא נשלח, בדוק רשת', true); }
  };
}

export const resetDay = () => { day = iso(); };

// Water: a tap adds a bottle; a long press opens this sheet to fix the total.
function openWater() {
  const t = targets(), bml = Number(t.bottle_ml) || 750;
  let v = Number((logFor(day) || {}).water_ml) || 0;
  const s = sheet(`<h2>מים היום</h2>
    <p class="muted small">כל לחיצה על הכרטיס מוסיפה בקבוק אחד. כאן מתקנים אם נלחץ בטעות. קפה, תה ומרק נספרים גם הם.</p>
    <div class="water-step"><button class="btn ghost" data-m aria-label="בקבוק אחד פחות">−</button><b class="num" data-v></b><button class="btn ghost" data-p aria-label="בקבוק אחד יותר">+</button></div>
    <button class="btn" data-ok>שמירה</button>`);
  const out = s.el.querySelector('[data-v]'), show = () => { out.textContent = `${fmtNum(v / 1000, 2)} ל׳`; };
  show();
  s.el.querySelector('[data-m]').onclick = () => { v = Math.max(0, v - bml); show(); };
  s.el.querySelector('[data-p]').onclick = () => { v = Math.min(10000, v + bml); show(); };
  s.el.querySelector('[data-ok]').onclick = () => { patchLog(day, { water_ml: v }); s.close(); toast('נשמר'); };
}
