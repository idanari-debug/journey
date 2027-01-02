// Journey — "היום": opens in the world, supplies fill themselves, one "next thing" at a time.
import { store, patchLog, logFor, mealsFor, addNote, addWorkout } from './data.js';
import { journeyIndex, daySupplies, weighWeek, goals, targets, sleepHours, lastMeasureDate, REGIONS, isCompleteDay, weekStart, targetsOn, weekSteps, morningEnd, warDay } from './engine.js';
import { esc, iso, shiftDay, daysBetween, fmtDay, fmtNum, hourNow, sheet, toast, reduced, savedOrder, bindOrderButton, ICON_ORDER } from './ui.js';
import { openMeals, mealsHtml, slotOf, waitingHtml } from './meals.js';
import { openMeasure } from './measure.js';
import { openTraining } from './training.js';
import { liveDraft, liveCard, bindLiveCard, openLive } from './live.js';
import { eveningHtml, bindEvening } from './evening.js';
import { pushState, enablePush } from './push.js';
import { summaryHtml, morningHtml, weekRowHtml, bindDaily } from './daily.js';
import { mixStrip } from './mix.js';
import { warCard, bindWar } from './war.js';

let day = iso();

export function renderToday(view, { go }) {
  const today = iso();
  if (day > today) day = today;
  const J = journeyIndex();
  const S = daySupplies(day);
  const region = J.region;
  const brief = store.briefings.find(b => b.kind === 'weekly') || null;
  // The mid-week check belongs to the same week as the weekly briefing (or a newer one) and shows above it until the next Sunday.
  const mid = store.briefings.find(b => b.kind === 'midweek' && (!brief || b.week_start >= brief.week_start)) || null;
  const meals = mealsFor(day);
  // A coach card is "new" only on the day it was written: then it glows at the top of the screen.
  // From the next day it moves down, below the meals card.
  const isNew = (b) => !!b && day === today && iso(new Date(b.created_at)) === today;
  const NEW = '<span class="brief-tag">חדש מהמאמן</span>';
  const midCard = mid ? `<section class="card brief mid ${isNew(mid) ? 'brief-new' : ''}">
      <div class="card-h"><h2>בדיקת אמצע השבוע</h2>${isNew(mid) ? NEW : '<span class="muted small">מהמאמן</span>'}</div>
      ${midHtml(mid)}
    </section>` : '';
  const briefCard = `<section class="card brief ${isNew(brief) ? 'brief-new' : ''}">
      <div class="card-h"><h2>תדריך השבוע</h2>${isNew(brief) ? NEW : '<button class="chip-btn" data-note>הערה למאמן</button>'}</div>
      ${brief ? briefHtml(brief) : `<p class="muted small">התדריך הראשון יגיע ביום ראשון בבוקר: יעדי קלוריות וחלבון, תוכנית אימונים, דגש אחד וטיפים. עד אז היעדים הם <span class="num">${targets().kcal_lo}–${targets().kcal_hi}</span> קק״ל ו-<span class="num">${targets().protein_lo}</span>+ ג׳ חלבון ביום.</p>`}
    </section>`;
  const top = (isNew(mid) ? midCard : '') + (isNew(brief) ? briefCard : '');

  view.innerHTML = `
    <header class="top">
      <div>
        <button class="eyebrow eb-btn" data-days aria-label="ימים אחורה: לבחור יום"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>${esc(new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(day + 'T12:00:00')))}<span class="eb-car" aria-hidden="true">▾</span></button>
        <h1 class="screen-title">${day === today ? greeting() : esc(fmtDay(day))}</h1>
      </div>
      <div class="top-actions">
        <button class="icon-btn" data-prev aria-label="יום קודם"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
        <button class="icon-btn" data-next aria-label="יום הבא" ${day >= today ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
        <button class="icon-btn" data-settings aria-label="הגדרות"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
      </div>
    </header>

    ${liveCard()}

    <button class="status-strip" data-hero aria-label="המסע שלי">
      <span class="ss-img"><img src="${region.img}" alt=""></span>
      <span class="ss-main"><span class="ss-region">${esc(region.name)} · תחנה <span class="num">${J.station}</span> מתוך <span class="num">12</span></span>
        <span class="trail" aria-hidden="true">${[...Array(12)].map((_, i) => `<i class="${i < J.station ? 'done' : i === J.station ? 'here' : ''}"></i>`).join('')}</span>
        <span class="ss-foot ${isCompleteDay(today) ? 'on' : ''}"><i></i>${isCompleteDay(today) ? 'היום השאיר עקבה על הדרך' : 'יום שנסגר כשלם משאיר עקבה על הדרך'}</span></span>
      <span class="ss-idx"><b class="num">${fmtNum(J.index, 1)}</b><small>מדד</small></span>
      <svg class="ss-go" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>
    </button>

    ${warCard(day)}

    ${day === today ? waitingHtml() : ''}

    ${top}

    ${day === today ? replyHtml() : ''}

    ${sumHtml(day, today)}

    ${day === today ? questionHtml(brief, mid) : ''}

    ${eveningHtml(day)}

    <div class="quick-actions">
      <button class="qa" data-qa="food"><span class="qa-ic"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></span>אוכל</button>
      <button class="qa ${liveDraft() ? 'live' : ''}" data-qa="train"><span class="qa-ic"><svg viewBox="0 0 24 24"><path d="M4 10v4M20 10v4M7 8v8M17 8v8M7 12h10"/></svg></span>${liveDraft() ? 'אימון פתוח' : 'אימון'}</button>
      <button class="qa" data-qa="measure"><span class="qa-ic"><svg viewBox="0 0 24 24"><path d="M3 12h18M6 9v6M10 10v4M14 10v4M18 9v6"/></svg></span>מדידה</button>
      <button class="qa" data-qa="note"><span class="qa-ic"><svg viewBox="0 0 24 24"><path d="M5 5h14v10H9l-4 4z"/></svg></span>הערה למאמן</button>
    </div>

    ${boardHtml(day, S)}

    <section class="card">
      <div class="card-h"><h2>מה אכלת ${day === today ? 'היום' : ''}</h2>${meals.length ? `<span class="muted small"><span class="num">${fmtNum(S.kcal.v)}</span> קק״ל · <span class="num">${fmtNum(S.protein.v)}</span> ג׳ חלבון</span>` : ''}</div>
      ${mixStrip(day)}
      ${mealsHtml(day, meals)}
      <p class="muted small target-line">יעד: <span class="num">${targetsOn(day).kcal_lo}–${targetsOn(day).kcal_hi}</span> קק״ל · <span class="num">${targetsOn(day).protein_lo}</span>+ ג׳ חלבון</p>
    </section>

    ${isNew(mid) ? '' : midCard}

    ${isNew(brief) ? '' : briefCard}

    ${weekRowHtml(day)}`;

  // the other day slides in from the side of the arrow (RTL: an earlier day comes from the right), readable from the first frame
  const dayIn = (dx) => { if (!reduced()) view.animate?.([{ transform: `translateX(${dx}px)`, opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
  view.querySelector('[data-prev]').onclick = () => { day = shiftDay(day, -1); renderToday(view, { go }); dayIn(16); };
  view.querySelector('[data-next]').onclick = () => { if (day < today) { day = shiftDay(day, 1); renderToday(view, { go }); dayIn(-16); } };
  view.querySelector('[data-settings]').onclick = () => go('settings');
  view.querySelector('[data-days]').onclick = () => openDays((d) => { const back = d < day; day = d; renderToday(view, { go }); window.scrollTo(0, 0); dayIn(back ? 16 : -16); });
  bindLiveCard(view, (end) => end ? openLive(day, { onDone: () => rerender(), end }) : openTrainingFor(day));
  view.querySelector('[data-hero]').onclick = () => go('journey');
  view.querySelectorAll('[data-add-slot]').forEach(b => b.onclick = () => openMeals(day, b.dataset.addSlot));
  view.querySelectorAll('[data-note]').forEach(b => b.onclick = openNote);
  view.querySelectorAll('[data-tile]').forEach(t => t.onclick = () => tileAction(t.dataset.tile, t));
  if (view.querySelector('[data-order-tiles]')) bindOrderButton(view.querySelector('[data-order-tiles]'), view.querySelector('[data-tiles]'), 'today', () => renderToday(view, { go }));
  view.querySelector('[data-qa="food"]').onclick = () => openMeals(day);
  view.querySelector('[data-qa="train"]').onclick = () => openTrainingFor(day);
  view.querySelector('[data-qa="note"]').onclick = openNote;
  view.querySelector('[data-qa="measure"]').onclick = () => openMeasure();
  view.querySelector('[data-reply-ok]')?.addEventListener('click', () => { try { localStorage.setItem('journey.repliesSeen', new Date().toISOString()); } catch {} rerender(); });
  bindEvening(view, day, { openMeals, openTrain: openTrainingFor, rerender: () => renderToday(view, { go }) });
  bindDaily(view, { openDay: (d) => { day = d; renderToday(view, { go }); window.scrollTo(0, 0); } });
  bindQuestion(view, [brief, mid]);
  bindWar(view, day, { rerender: () => renderToday(view, { go }), openDay: (d) => { day = d; renderToday(view, { go }); window.scrollTo(0, 0); } });
  pushNudge(view);
  boardFeedback(view);
}

// After a save the whole screen is rebuilt with the new numbers. So the eye finds what changed, the tile that
// changed answers once and its bar moves from the previous value to the new one. The numbers are final at once.
let lastBoard = null;
function boardFeedback(view) {
  const tiles = [...view.querySelectorAll('[data-tile]')];
  const pct = (el) => el ? parseFloat(el.style.getPropertyValue('--w')) || 0 : null;
  const now = { day, tiles: {}, board: pct(view.querySelector('.board-bar i')) };
  for (const t of tiles) now.tiles[t.dataset.tile] = { sig: t.className.replace(/\s*(pop|changed)\b/g, '') + '|' + t.querySelector('.tile-v')?.textContent + '|' + t.querySelector('.tile-st')?.textContent, p: pct(t.querySelector('.tile-bar i')) };
  const prev = lastBoard; lastBoard = now;
  if (!prev || prev.day !== day || reduced()) return;
  const slide = (el, a, b) => { if (el && a != null && b != null && Math.abs(a - b) >= 1) el.animate?.([{ width: a + '%' }, { width: b + '%' }], { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
  for (const t of tiles) {
    const k = t.dataset.tile, a = prev.tiles[k], b = now.tiles[k];
    if (!a || a.sig === b.sig) continue;
    t.classList.add('changed'); t.addEventListener('animationend', () => t.classList.remove('changed'), { once: true });
    slide(t.querySelector('.tile-bar i'), a.p, b.p);
  }
  slide(view.querySelector('.board-bar i'), prev.board, now.board);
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

// Daily summary: the viewed day when looking back. On today: yesterday's summary from midnight to 05:00 (before he sleeps),
// then the morning card until four hours after his usual wake-up.
function sumHtml(d, today) {
  if (d !== today) return summaryHtml(d, { title: 'סיכום היום' });
  const n = new Date(), m = n.getHours() * 60 + n.getMinutes();
  if (m < 5 * 60) return summaryHtml(shiftDay(today, -1), { title: 'סיכום אתמול' });
  if (m < morningEnd()) return morningHtml(today);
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
  return `<button class="tile ${state} ${wide ? 'wide' : ''}" data-tile="${key}" data-key="${key}">
    <span class="tile-ic"><svg viewBox="0 0 24 24"><path d="${IC[key]}"/></svg></span>
    <span class="tile-t">${title}</span>
    <span class="tile-v">${value}</span>
    ${p != null ? `<span class="tile-bar"><i style="--w:${Math.round(Math.min(1, p) * 100)}%"></i></span>` : ''}
    <span class="tile-s">${state === 'done' ? '<span class="ck">✓</span>' : state === 'todo' ? '<span class="dot"></span>' : ''}<span class="tile-st">${status}</span></span>
  </button>`;
}

function boardHtml(d, S) {
  const t = targetsOn(d), l = S.log || {}, isToday = d === iso(), h = hourNow(), war = warDay(d);
  const lastM = lastMeasureDate();
  const tiles = [];
  // Due on today's board whenever this week (Sunday to Saturday) has no measurement yet.
  if (isToday && (!lastM || lastM < weekStart(d)))
    tiles.push({ k: 'measure', o: war ? { title: 'מדידת מותניים', value: 'כשאתה בבית', status: 'לא חובה במצב מלחמה', state: 'auto', wide: true, optional: true }
      : { title: 'המדידה השבועית', value: 'הגיע הזמן', status: 'דקה אחת, עם הנחיה לכל מדידה', state: 'todo', wide: true } });
  tiles.push({ k: 'sleep', o: S.sleep.v != null
    ? { title: 'שינה', value: `<span class="num">${fmtNum(S.sleep.v, 1)}</span> שעות`, status: l.sleep_start ? `${l.sleep_start.slice(0, 5)}–${l.sleep_end.slice(0, 5)}` : 'נרשם', state: 'done' }
    : { title: 'שינה', value: 'מתי נרדמת?', status: 'שתי שעות, וזהו', state: 'todo' } });
  const steps = S.steps.v;
  tiles.push({ k: 'steps', o: { title: 'צעדים', value: steps != null ? `<span class="num">${fmtNum(steps)}</span>` : '—',
    status: isToday && steps != null && steps < t.steps ? budgetLine(d) : S.steps.tread ? `מזה <span class="num">${fmtNum(S.steps.tread)}</span> מההליכון` : S.activity.km != null ? `<span class="num">${fmtNum(S.activity.km, 1)}</span> ק״מ` : (isToday ? 'מתמלא לבד בלילה' : 'לא נקלט'),
    state: steps != null ? (steps >= t.steps ? 'done' : 'auto') : 'auto', p: steps != null ? steps / t.steps : 0 } });
  tiles.push({ k: 'protein', o: { title: 'חלבון', value: `<span class="num">${fmtNum(S.protein.v || 0)}</span><small> / ${t.protein_lo} ג׳</small>`,
    status: S.meals ? (S.protein.v >= t.protein_lo ? 'ביעד' : `חסרים <span class="num">${fmtNum(t.protein_lo - (S.protein.v || 0))}</span> ג׳`) : 'מתמלא מהאוכל', state: S.protein.v >= t.protein_lo ? 'done' : 'auto', p: (S.protein.v || 0) / t.protein_lo } });
  tiles.push({ k: 'kcal', o: { title: 'קלוריות', value: `<span class="num">${fmtNum(S.kcal.v || 0)}</span><small> / <span class="num">${t.kcal_lo}–${t.kcal_hi}</span></small>`,
    status: S.meals ? (S.kcal.v > t.kcal_hi ? 'מעל היעד' : `נשארו כ-<span class="num">${fmtNum(Math.max(0, t.kcal_hi - S.kcal.v))}</span>`) : 'מתמלא מהאוכל', state: 'auto', p: (S.kcal.v || 0) / t.kcal_hi } });
  const wk = store.workouts.filter(w => w.day === d);
  const KIND = { strength: 'כוח', walk: 'הליכה', run: 'ריצה', treadmill: 'הליכון', other: 'אימון' };
  const walkHint = !war && S.train.v == null && S.activity.phoneKm != null && S.activity.phoneKm >= 3;
  tiles.push({ k: 'train', o: S.train.v === true
    ? { title: 'אימון', value: wk.length ? KIND[wk[wk.length - 1].kind] || 'בוצע' : 'בוצע', status: (() => { const w = wk[wk.length - 1]; if (!w) return 'נרשם'; if (w.source === 'health') return `<span class="num">${fmtNum(w.distance_km, 1)}</span> ק״מ · אוטומטי`; return w.duration_min ? `<span class="num">${w.duration_min}</span> דק׳` : (wk.length > 1 ? `${wk.length} אימונים` : 'נרשם'); })(), state: 'done' }
    : S.train.v === 'rest' ? { title: 'אימון', value: 'יום חניה', status: 'חלק מהתוכנית', state: 'done' }
    : walkHint ? { title: 'אימון', value: 'הייתה הליכה?', status: `<span class="num">${fmtNum(S.activity.km, 1)}</span> ק״מ בבריאות. לחיצה לרישום`, state: 'todo' }
    : { title: 'אימון', value: 'עוד לא', status: 'לחיצה לרישום', state: (isToday && h < 15) ? 'auto' : 'todo' } });
  const wml = Number(l.water_ml) || 0, bml = Number(t.bottle_ml) || 750, wgoal = Math.round((Number(t.water_l) || 3) * 1000);
  tiles.push({ k: 'water', o: { title: 'מים', value: `<span class="num">${fmtNum(wml / 1000, 1)}</span><small> / ${fmtNum(wgoal / 1000, 1)} ל׳</small>`,
    status: wml >= wgoal ? 'ביעד' : 'לחיצה למילוי הבקבוק',
    state: wml >= wgoal ? 'done' : (isToday && h < 23 ? 'auto' : 'todo'), p: wml / wgoal } });
  tiles.push({ k: 'creatine', o: l.creatine === true
    ? { title: 'קריאטין', value: 'לקחתי', status: '5 גרם', state: 'done' }
    : { title: 'קריאטין', value: 'עוד לא', status: 'לחיצה אחת לסימון', state: 'todo' } });
  // Weighing: always one tap away today; counts as an open task only when it is needed to reach the week's commitment.
  const WW = weighWeek(d);
  const wkLine = `השבוע <span class="num">${WW.done}/${WW.per}</span>`;
  if (l.weight_kg != null)
    tiles.push({ k: 'weight', o: { title: 'שקילה', value: `<span class="num">${fmtNum(l.weight_kg, 1)}</span> ק״ג`, status: `נרשם · ${wkLine}`, state: 'done' } });
  else if (isToday)
    tiles.push({ k: 'weight', o: war ? { title: 'שקילה', value: 'תיעוד שקילה', status: 'בונוס, רק אם נוח', state: 'auto', optional: true } : WW.due
      ? { title: 'שקילה', value: 'תיעוד שקילה', status: WW.missing > WW.left ? `${wkLine} · כל שקילה עוזרת` : `${wkLine} · היום צריך כדי להגיע ל־<span class="num">${WW.per}</span>`, state: 'todo' }
      : { title: 'שקילה', value: 'תיעוד שקילה', status: WW.missing ? `${wkLine} · בבוקר, לפני אוכל` : `${wkLine} · ההתחייבות נסגרה`, state: 'auto', optional: true } });
  // In war mode sleep, food and training live in the war card, so the board keeps only what is not there.
  if (war) { const keep = tiles.filter(x => ['water', 'creatine', 'weight', 'measure'].includes(x.k)); tiles.length = 0; tiles.push(...keep); const w = tiles.find(x => x.k === 'water'); if (w) w.o.wide = true; }
  const tasks = tiles.filter(x => ['sleep', 'water', 'train', 'creatine', 'weight', 'measure'].includes(x.k) && !x.o.optional);
  const done = tasks.filter(x => x.o.state === 'done').length;
  const order = savedOrder('today', tiles.map(x => x.k));
  tiles.sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
  return `<section class="card board">
    <div class="card-h"><h2>${war ? 'עוד כמה דברים קטנים' : isToday ? 'היום שלך' : 'היום הזה'}</h2><span class="board-count"><span class="num">${done}/${tasks.length}</span> סגור</span></div>
    <div class="board-bar"><i style="--w:${Math.round(done / Math.max(1, tasks.length) * 100)}%"></i></div>
    <div class="tiles" data-tiles>${tiles.map(x => tile(x.k, x.o)).join('')}</div>
    ${war ? '' : `<div class="order-bar in-card"><button class="order-btn" data-order-tiles>${ICON_ORDER}<span>סידור הכרטיסים</span></button></div>`}
  </section>`;
}

// Steps tile: what is left of the week's budget, per remaining day.
function budgetLine(d) {
  const w = weekSteps(d);
  if (!w.rest) return 'תקציב השבוע הושלם';
  return w.realistic ? `לשבוע: עוד <span class="num">${fmtNum(w.perDay)}</span> ביום` : w.plan ? `לשבוע: ${w.plan === 1 ? 'הליכה ארוכה' : `<span class="num">${w.plan}</span> הליכות ארוכות`}` : 'לתקציב השבועי, לחיצה';
}
function budgetBox(d) {
  const w = weekSteps(d), p = Math.min(100, Math.round(w.done / w.budget * 100));
  const walks = w.walks > 0 && w.walks <= w.left ? ` זה בערך ${w.walks === 1 ? 'הליכה ארוכה אחת' : `<b class="num">${w.walks}</b> הליכות ארוכות`}, מעבר לתנועה הרגילה שלך.` : '';
  return `<div class="bud"><div class="bud-h"><b>התקציב השבועי</b><span class="muted small"><span class="num">${fmtNum(w.done)}</span> מתוך <span class="num">${fmtNum(w.budget)}</span></span></div>
    <div class="bud-bar"><i style="--w:${p}%"></i></div>
    <p class="small">${!w.rest ? 'הושלם. כל צעד מכאן הוא בונוס.' : w.realistic ? `נשארו <b class="num">${fmtNum(w.rest)}</b>, כלומר <b class="num">${fmtNum(w.perDay)}</b> ליום ב${w.left === 1 ? 'יום שנשאר' : `־<span class="num">${w.left}</span> הימים שנשארו`}.${walks}`
      : `כדי להשלים צריך <span class="num">${fmtNum(w.perDay)}</span> ביום${w.walks ? `, כלומר <span class="num">${w.walks}</span> הליכות ארוכות ב־<span class="num">${w.left}</span> ימים` : ''}, וזה לא ריאלי. ${w.plan ? (w.plan === 1 ? 'הליכה ארוכה אחת תסיים' : `<b class="num">${w.plan}</b> הליכות ארוכות יסיימו`) : '<b class="num">10,000</b> ביום יסיימו'} את השבוע בממוצע <b class="num">${fmtNum(w.reach)}</b>.`}</p>
    ${w.perWalk ? `<p class="muted small">יום עם הליכה ארוכה מוסיף אצלך בערך <span class="num">${fmtNum(Math.round(w.perWalk / 100) * 100)}</span> צעדים, לפי 28 הימים האחרונים.</p>` : ''}</div>`;
}

function tileAction(k, el) {
  const l = logFor(day) || {};
  if (k === 'water') { openWater(); return; }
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
  openTraining(d, { onDone: () => rerender(), activity: { ...S.activity, km: S.activity.phoneKm }, brief: store.briefings.find(b => b.kind === 'weekly') || null });
}

let rerender = () => {};
export const setRerender = (fn) => { rerender = fn; };

// Tap a supply to see or fix it.
const treadBox = (x) => !x.tread ? '' : `<div class="tread-sum"><div><span>האייפון ספר</span><b class="num">${fmtNum(x.phone || 0)}</b></div>
      <div><span>מההליכון, מה שהאייפון לא ספר</span><b class="num">+${fmtNum(x.tread)}</b></div>
      <div class="tot"><span>סך הכול היום</span><b class="num">${fmtNum(x.v)}</b></div></div>`;
function openSupply(key) {
  const l = logFor(day) || {};
  if (key === 'protein' || key === 'kcal') { openMeals(day); return; }
  if (key === 'steps') {
    const s = sheet(`<h2>צעדים</h2><p class="muted small">מתמלאים לבד כל לילה מאפליקציית הבריאות, דרך קיצור הדרך. אפשר גם לתקן ידנית.</p>
      <div class="inline-in"><input class="num-in num" inputmode="numeric" value="${l.steps ?? ''}" placeholder="—" data-v><span>צעדים${daySupplies(day).steps.tread ? ' שהאייפון ספר' : ''}</span></div>
      ${treadBox(daySupplies(day).steps)}
      ${day === iso() && !warDay(day) ? budgetBox(day) : ''}
      <p class="muted small">היעד: <span class="num">${fmtNum(targetsOn(day).steps)}</span> ביום בממוצע. ימי הליכה ארוכה מאזנים ימים רגועים.</p>
      ${l.distance_km != null || l.active_kcal != null ? `<div class="macro4 three"><div><b class="num">${fmtNum(daySupplies(day).activity.km, 1)}</b><small>ק״מ</small></div><div><b class="num">${fmtNum(l.active_kcal)}</b><small>קק״ל פעילות</small></div><div><b class="num">${fmtNum(l.exercise_min)}</b><small>דקות פעילות</small></div></div>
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

// number ranges and "30+" keep their order inside Hebrew text (otherwise 2,100–2,300 shows reversed)
const bidi = (t) => esc(t).replace(/(\d[\d,.]*\s*[–-]\s*\d[\d,.]*|\d+\+)/g, '<bdi dir="ltr">$1</bdi>');

function midHtml(b) {
  const c = b.content || {};
  const list = (a) => Array.isArray(a) && a.length ? `<ul>${a.map(x => `<li>${bidi(x)}</li>`).join('')}</ul>` : '';
  const STATE = { ok: 'ביעד', watch: 'לשים לב', off: 'סוטה' };
  const status = Array.isArray(c.status) ? c.status.filter(x => x && x.area) : [];
  const grid = status.length ? `<ul class="mid-status">${status.map(x => {
    const st = STATE[x.state] ? x.state : 'watch';
    return `<li class="${st}"><span class="ms-a"><i aria-hidden="true"></i>${esc(x.area)}<span class="sr">${STATE[st]}</span></span>
      <b>${bidi(x.now || '')}</b>${x.target ? `<small>יעד ${bidi(x.target)}</small>` : ''}${x.note ? `<em>${bidi(x.note)}</em>` : ''}</li>`;
  }).join('')}</ul>` : '';
  return `<div class="brief-body">
    ${c.alert ? `<div class="alert">${esc(c.alert)}</div>` : ''}
    ${c.summary ? `<p>${bidi(c.summary)}</p>` : ''}
    ${grid}
    ${c.focus ? `<div class="mid-focus"><h4>${status.length ? 'העדיפות לשאר השבוע' : 'התיקון לשאר השבוע'}</h4><p>${bidi(c.focus)}</p></div>` : ''}
    ${Array.isArray(c.plan) && c.plan.length ? `<h4>התוכנית לימים שנשארו</h4>${list(c.plan)}` : ''}
    ${Array.isArray(c.insights) && c.insights.length ? `<h4>מה הנתונים מראים</h4>${list(c.insights)}` : ''}
    ${Array.isArray(c.tips) && c.tips.length ? `${status.length ? '<h4>טיפים</h4>' : ''}${list(c.tips)}` : ''}
    <p class="muted small brief-meta">${esc(new Date(b.created_at).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' }))}</p>
  </div>`;
}

function briefHtml(b) {
  const c = b.content || {};
  // The briefing is a record of Sunday. If the targets moved since (a note he sent, a chat), the live ones are shown, with a word about it.
  const digits = (x) => String(x || '').replace(/[^\d]/g, ''), T = targets(), liveK = `${fmtNum(T.kcal_lo)}–${fmtNum(T.kcal_hi)}`;
  const moved = b.week_start === weekStart() && digits(c.kcal) && digits(c.kcal) !== digits(liveK);
  const cleared = store.calc && !store.calc.error && !(store.calc.guards || []).some(g => g.key !== 'outlier');
  const list = (a) => Array.isArray(a) && a.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  return `<div class="brief-body">
    ${c.summary ? `<p>${esc(c.summary)}</p>` : ''}
    ${c.insights ? `<h4>תובנות מהנתונים שלך</h4>${list(c.insights)}` : ''}
    ${c.kcal ? `<div class="brief-targets"><div><span class="num">${esc(moved ? liveK : c.kcal)}</span><small>קק״ל ביום</small></div><div><span class="num">${esc(c.protein || '')}</span><small>ג׳ חלבון</small></div></div>${moved ? `<p class="muted small">היעד עודכן אחרי שהתדריך נכתב. בתדריך היה <span class="num" style="white-space:nowrap">${esc(c.kcal)}</span>.</p>` : ''}` : ''}
    ${c.training ? `<h4>המלצות אימון לשבוע</h4>${list(c.training)}` : ''}
    ${c.focus ? `<h4>הדגש של השבוע</h4><p>${esc(c.focus)}</p>` : ''}
    ${c.meals ? `<h4>ארוחות מומלצות</h4>${list(c.meals)}` : ''}
    ${c.tips ? `<h4>טיפים</h4>${list(c.tips)}` : ''}
    ${c.experiment ? `<h4>הניסוי של השבועיים</h4><p>${esc(c.experiment)}</p>` : ''}
    ${c.event_plan ? `<h4>לקראת האירוע</h4>${Array.isArray(c.event_plan) ? list(c.event_plan) : `<p>${esc(c.event_plan)}</p>`}` : ''}
    ${c.shopping ? `<details class="quick"><summary>רשימת קניות לשבוע</summary>${list(c.shopping)}</details>` : ''}
    ${c.why ? `<details class="quick"><summary>למה היעדים האלה</summary><p class="small">${esc(c.why)}</p></details>` : ''}
    ${c.alert ? (cleared ? '<p class="muted small">האזהרה שהופיעה בתדריך הזה כבר לא פעילה לפי החישוב המעודכן.</p>' : `<div class="alert">${esc(c.alert)}</div>`) : ''}
    <p class="muted small brief-meta">${b.kind === 'midweek' ? 'בדיקת אמצע שבוע' : 'תדריך שבועי'} · ${esc(new Date(b.created_at).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' }))}</p>
  </div>`;
}

// Every note gets a visible answer: accepted, declined (and why), or waiting, with the day it will be answered.
const NOTE_ST = { accepted: 'התקבלה', declined: 'נדחתה', waiting: 'ממתינה' };
function nextCoach() {
  const n = new Date(), dow = n.getDay(), m = n.getHours() * 60 + n.getMinutes();
  if (dow === 0 && m < 383) return 'היום'; if (dow === 3 && m < 433) return 'היום';
  return dow < 3 ? 'ביום רביעי' : 'ביום ראשון';
}
const noteHtml = (n) => { const st = NOTE_ST[n.status] ? n.status : n.handled ? 'done' : 'open';
  return `<div class="note nt ${st}"><div class="nt-h"><small>${esc(new Date(n.created_at).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }))}</small><em>${NOTE_ST[n.status] || (n.handled ? 'טופלה' : 'נשלחה')}</em></div>
    <span>${esc(n.body)}</span>${n.reply ? `<p><b>המאמן:</b> ${bidi(n.reply)}</p>` : !n.handled ? `<p class="muted">תשובה ${nextCoach()} בבוקר</p>` : ''}</div>`; };
// The coach may ask him one question in a briefing. His answer goes back as a note, and the next briefing reads it.
const qOf = (b) => { const q = b?.content?.question; return q && typeof q.text === 'string' && q.text.trim() ? { text: q.text.trim().slice(0, 240), options: (Array.isArray(q.options) ? q.options : []).map(x => String(x).slice(0, 60)).filter(Boolean).slice(0, 4) } : null; };
const Q_PRE = 'תשובה לשאלת המאמן: ';
function questionHtml(...briefs) {
  const b = briefs.filter(Boolean).sort((x, y) => y.created_at.localeCompare(x.created_at))[0], q = qOf(b);
  if (!q || Date.now() - new Date(b.created_at) > 5 * 864e5 || store.notes.some(n => n.body?.startsWith(Q_PRE + q.text))) return '';
  let no = ''; try { no = localStorage.getItem('journey.qSkip') || ''; } catch {}
  if (no === b.id) return '';
  return `<section class="card ask" data-ask="${esc(b.id)}"><div class="card-h"><h2>המאמן שואל</h2><button class="chip-btn" data-ask-no>לדלג</button></div>
    <p class="ask-q">${bidi(q.text)}</p>
    ${q.options.length ? `<div class="chips">${q.options.map(o => `<button class="chip" data-ask-o="${esc(o)}">${bidi(o)}</button>`).join('')}</div>` : ''}
    <div class="ask-w"><input data-ask-t maxlength="300" placeholder="או במילים שלך" aria-label="תשובה למאמן"><button class="btn" data-ask-s>שליחה</button></div></section>`;
}
function bindQuestion(view, briefs) {
  const c = view.querySelector('[data-ask]'); if (!c) return;
  const b = briefs.find(x => x && x.id === c.dataset.ask), q = qOf(b);
  const send = async (a) => { a = a.trim(); if (!a) { toast('צריך לכתוב תשובה', true); return; }
    c.querySelectorAll('button').forEach(x => { x.disabled = true; });
    try { await addNote({ kind: 'note', body: `${Q_PRE}${q.text}\n${a}`, event_on: null }); document.activeElement?.blur?.(); toast('נשלח. המאמן ישקלל את זה בניתוח הבא'); rerender(); }
    catch { c.querySelectorAll('button').forEach(x => { x.disabled = false; }); toast('לא נשלח, בדוק רשת', true); } };
  c.querySelectorAll('[data-ask-o]').forEach(x => x.onclick = () => send(x.dataset.askO));
  c.querySelector('[data-ask-s]').onclick = () => send(c.querySelector('[data-ask-t]').value);
  c.querySelector('[data-ask-no]').onclick = () => { try { localStorage.setItem('journey.qSkip', b.id); } catch {} rerender(); };
}
// A new answer is shown once on Today, until he opens the notes or closes it.
function replyHtml() {
  let seen = ''; try { seen = localStorage.getItem('journey.repliesSeen') || ''; } catch {}
  const r = store.notes.find(n => n.reply && n.replied_at && new Date(n.replied_at) > new Date(seen || 0) && Date.now() - new Date(n.replied_at) < 4 * 864e5);
  return r ? `<section class="card reply"><div class="card-h"><h2>המאמן ענה לך</h2><button class="chip-btn" data-reply-ok>קראתי</button></div>
    <p class="rp-q muted small">${esc(r.body)}</p><p class="rp-a"><em class="${esc(r.status || '')}">${NOTE_ST[r.status] || 'תשובה'}.</em> ${bidi(r.reply)}</p></section>` : '';
}

function openNote() {
  const recent = store.notes.slice(0, 5);
  try { localStorage.setItem('journey.repliesSeen', new Date().toISOString()); } catch {}
  const s = sheet(`<h2>הערה למאמן</h2>
    <p class="muted small">המאמן קורא את ההערות בכל תדריך. למשל: "חתונה ביום חמישי", "כואבת הברך", "רוצה שבוע קל", "בא לי לנסות ריצות". "אירוע" עם תאריך מפעיל מצב הכנה בריא לצילומים או אודישן, בלי הורדת מים ובלי רעב.</p>
    <div class="seg small" data-kind><button data-v="note" class="on">הערה</button><button data-v="wish">משאלה</button><button data-v="event">אירוע</button><button data-v="replan">תכנן מחדש</button></div>
    <label class="time-f hidden" data-evwrap><span>תאריך האירוע (צילומים, אודישן)</span><input type="date" data-ev></label>
    <textarea class="ta" rows="4" data-body placeholder="מה חשוב שהמאמן יידע?"></textarea>
    <button class="btn" data-ok>שליחה למאמן</button>
    ${recent.length ? `<h4 class="mt">אחרונות</h4><div class="notes">${recent.map(n => noteHtml(n)).join('')}</div>` : ''}`);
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

// Water: a bottle you fill with your finger. Drag up or down for the exact amount, or use the quick buttons.
// Nothing is saved until "שמירה", so a wrong touch is never a problem.
function openWater() {
  const t = targets(), bml = Number(t.bottle_ml) || 750, goal = Math.round((Number(t.water_l) || 3) * 1000);
  const start = Number((logFor(day) || {}).water_ml) || 0;
  const MAX = Math.max(4000, Math.ceil((start + 500) / 1000) * 1000);
  let v = start;
  const s = sheet(`<h2>מים ${day === iso() ? 'היום' : 'ביום הזה'}</h2>
    <div class="wb">
      <div class="wb-side">
        <b class="wb-v"><span class="num" data-v></span><small> ליטר</small></b>
        <span class="muted small" data-left></span>
        <div class="wb-quick">
          <button class="chip" data-add="250">+<span class="num">250</span> מ״ל</button>
          <button class="chip" data-add="500">+<span class="num">500</span> מ״ל</button>
          <button class="chip" data-add="${bml}">+ בקבוק</button>
          <button class="chip ghost" data-add="-250">−<span class="num">250</span></button>
        </div>
      </div>
      <div class="wb-bottle" data-bottle aria-label="גרירה למעלה ולמטה קובעת את הכמות" role="slider" aria-valuemin="0" aria-valuemax="${MAX}">
        <svg viewBox="0 0 120 300" aria-hidden="true">
          <defs><clipPath id="wbClip"><path d="M44 8h32v26c0 8 20 16 20 34v206a18 18 0 0 1-18 18H42a18 18 0 0 1-18-18V68c0-18 20-26 20-34z"/></clipPath>
            <linearGradient id="wbWater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD3F7"/><stop offset="1" stop-color="#2F8FD8"/></linearGradient></defs>
          <g clip-path="url(#wbClip)"><rect x="0" y="0" width="120" height="300" fill="rgba(255,255,255,.05)"/>
            <rect data-fill x="0" width="120" height="300" fill="url(#wbWater)"/>
            <rect data-wave x="-10" width="140" height="6" rx="3" fill="rgba(255,255,255,.35)"/></g>
          <path d="M44 8h32v26c0 8 20 16 20 34v206a18 18 0 0 1-18 18H42a18 18 0 0 1-18-18V68c0-18 20-26 20-34z" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.5"/>
          <rect x="40" y="2" width="40" height="10" rx="3" fill="rgba(255,255,255,.55)"/>
          <line data-goal x1="18" x2="102" stroke="#FFC28A" stroke-width="1.5" stroke-dasharray="4 4"/>
        </svg>
        <span class="wb-goal small" data-goal-l>יעד <span class="num">${fmtNum(goal / 1000, 1)}</span></span>
      </div>
    </div>
    <p class="muted small">קפה, תה ומרק נספרים גם הם. שום דבר לא נשמר עד שלוחצים "שמירה".</p>
    <button class="btn" data-ok>שמירה</button>`);
  const TOP = 34, BOT = 292; // fillable height inside the bottle, in svg units
  const yOf = (ml) => BOT - (BOT - TOP) * Math.min(1, ml / MAX);
  const fill = s.el.querySelector('[data-fill]'), wave = s.el.querySelector('[data-wave]');
  const gl = s.el.querySelector('[data-goal]'), gll = s.el.querySelector('[data-goal-l]');
  gl.setAttribute('y1', yOf(goal)); gl.setAttribute('y2', yOf(goal)); gll.style.top = `${yOf(goal) / 300 * 100}%`;
  const wbox = s.el.querySelector('.wb'), bottleEl = s.el.querySelector('[data-bottle]');
  let atGoal = v >= goal;
  wbox.classList.toggle('at-goal', atGoal);
  const show = () => {
    const y = yOf(v); fill.setAttribute('y', y); wave.setAttribute('y', y - 3);
    bottleEl.setAttribute('aria-valuenow', v); bottleEl.setAttribute('aria-valuetext', `${fmtNum(v / 1000, 2)} ליטר`);
    if ((v >= goal) !== atGoal) {
      atGoal = v >= goal; wbox.classList.toggle('at-goal', atGoal);
      if (atGoal && !reduced()) { gll.classList.remove('hit'); void gll.offsetWidth; gll.classList.add('hit'); }
    }
    s.el.querySelector('[data-v]').textContent = fmtNum(v / 1000, 2);
    s.el.querySelector('[data-left]').textContent = v >= goal ? 'ביעד היומי' : `חסרים ${fmtNum((goal - v) / 1000, 2)} ליטר ליעד`;
  };
  show();
  const bottle = s.el.querySelector('[data-bottle]');
  const setFromY = (clientY) => {
    const r = bottle.getBoundingClientRect(), y = (clientY - r.top) / r.height * 300;
    v = Math.max(0, Math.min(MAX, Math.round((BOT - y) / (BOT - TOP) * MAX / 50) * 50)); show();
  };
  bottle.addEventListener('pointerdown', e => { e.preventDefault(); bottle.setPointerCapture(e.pointerId); setFromY(e.clientY); bottle.dataset.drag = '1'; });
  bottle.addEventListener('pointermove', e => { if (bottle.dataset.drag) setFromY(e.clientY); });
  const end = () => { delete bottle.dataset.drag; };
  bottle.addEventListener('pointerup', end); bottle.addEventListener('pointercancel', end);
  s.el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { v = Math.max(0, Math.min(MAX, v + Number(b.dataset.add))); show(); });
  s.el.querySelector('[data-ok]').onclick = () => { patchLog(day, { water_ml: v }); s.close(); toast(`נשמר · ${fmtNum(v / 1000, 2)} ליטר`); };
}

// ---------- days back: any day of the last 120 can be opened, completed and closed, however late ----------
function openDays(pick) {
  const today = iso();
  const rows = [...Array(14)].map((_, i) => shiftDay(today, -i)).map((d, i2) => {
    const l = logFor(d) || {}, ms = mealsFor(d), wait = (store.drafts || []).filter(x => x.day === d).length;
    const kc = ms.reduce((a, m) => a + (Number(m.kcal) || 0), 0), pr = ms.reduce((a, m) => a + (Number(m.protein) || 0), 0);
    const st = wait ? ['wait', `${wait} ממתינות`] : l.day_complete === true ? ['ok', 'יום מלא'] : l.day_complete === false ? ['part', 'חלקי'] : ms.length ? ['open', 'לא נסגר'] : ['none', 'ריק'];
    return `<button class="dl-row ${d === day ? 'cur' : ''}" data-go-day="${d}">
      <span class="dl-d"><b>${esc(i2 < 2 ? fmtDay(d) : new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(d + 'T12:00:00')))}</b><small class="num">${d.slice(8, 10)}.${d.slice(5, 7)}</small></span>
      <span class="dl-k">${ms.length ? `<span class="num">${fmtNum(kc)}</span> קק״ל · <span class="num">${fmtNum(pr)}</span> ג׳` : '<span class="muted">אין אוכל רשום</span>'}</span>
      <span class="dl-s ${st[0]}">${esc(st[1])}</span></button>`;
  }).join('');
  const s = sheet(`<h2>ימים אחורה</h2>
    <p class="muted small">כל יום אפשר לפתוח, להשלים אוכל ואימון, ולסגור כיום מלא, גם אחרי כמה ימים. מה שנרשם נכנס ליום עצמו.</p>
    <div class="dl-list">${rows}</div>
    <label class="time-f day-f"><span>יום מוקדם יותר</span><input type="date" data-older max="${shiftDay(today, -14)}" min="${shiftDay(today, -119)}"></label>`);
  s.el.querySelectorAll('[data-go-day]').forEach(b => b.onclick = () => { s.close(); pick(b.dataset.goDay); });
  s.el.querySelector('[data-older]').addEventListener('change', (e) => { const v = e.target.value; if (v && v <= today) { s.close(); pick(v); } });
}
