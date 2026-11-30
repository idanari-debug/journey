// Journey — "היום": opens in the world, supplies fill themselves, one "next thing" at a time.
import { store, patchLog, logFor, mealsFor, addNote, addWorkout } from './data.js';
import { journeyIndex, daySupplies, goals, targets, sleepHours, lastMeasureDate, REGIONS } from './engine.js';
import { esc, iso, shiftDay, daysBetween, fmtDay, fmtNum, hourNow, sheet, toast, reduced } from './ui.js';
import { openMeals, mealsHtml, slotOf } from './meals.js';
import { openMeasure } from './measure.js';
import { openTraining } from './training.js';

let day = iso();

export function renderToday(view, { go }) {
  const today = iso();
  if (day > today) day = today;
  const J = journeyIndex();
  const S = daySupplies(day);
  const region = J.region;
  const moments = buildMoments(day, S);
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

    <button class="hero" data-hero aria-label="המסלול שלי">
      <div class="hero-img"><div class="dio-wrap float" style="animation-delay:-${((performance.now() / 1000) % 6).toFixed(2)}s"><img src="${region.img}" alt="" class="dio"></div></div>
      <div class="hero-info">
        <div class="hero-region">${esc(region.name)}</div>
        <div class="hero-index"><span class="num">${fmtNum(J.index, 1)}</span><small>מדד המסע</small></div>
        <div class="trail" aria-hidden="true">${[...Array(12)].map((_, i) => `<i class="${i < J.station ? 'done' : i === J.station ? 'here' : ''}"></i>`).join('')}</div>
        <div class="hero-sub">תחנה <span class="num">${J.station}</span> מתוך <span class="num">12</span>${J.station < 12 ? ` · הבאה במדד <span class="num">${fmtNum(J.nextStationAt, 1)}</span>` : ''}</div>
      </div>
    </button>

    <section class="supplies" aria-label="הצידה של היום">
      ${supply('steps', 'צעדים', S.steps.v != null ? fmtNum(S.steps.v) : '—', S.steps.p, 'M5 19c2-6 4-9 7-9s5 3 7 9M9 5a2 2 0 1 0 0 .1M15 5a2 2 0 1 0 0 .1')}
      ${supply('sleep', 'שינה', S.sleep.v != null ? fmtNum(S.sleep.v, 1) + 'ש׳' : '—', S.sleep.p, 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z')}
      ${supply('protein', 'חלבון', S.protein.v != null ? fmtNum(S.protein.v) + 'ג׳' : '—', S.protein.p, 'M7 4h10l-1 16H8zM7 9h10')}
      ${supply('kcal', 'קלוריות', S.kcal.v != null ? fmtNum(S.kcal.v) : '—', S.kcal.p, 'M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3 0-3 0-5 0-7z')}
      ${supply('train', 'אימון', S.train.v === 'rest' ? 'חניה' : S.train.v === true ? 'בוצע' : S.train.v === false ? 'לא' : '—', S.train.p, 'M4 10v4M20 10v4M7 8v8M17 8v8M7 12h10')}
    </section>

    <section class="moments" data-moments>
      ${moments.length ? moments.map((m, i) => momentCard(m, i)).join('') + (moments.length > 1 ? `<button class="more-btn" data-more>${moments.length === 2 ? 'עוד דבר אחד שאפשר כבר עכשיו' : `עוד <span class="num">${moments.length - 1}</span> דברים שאפשר כבר עכשיו`}</button>` : '') :`<div class="card calm"><div class="calm-t">אין כרגע מה להוסיף.</div><div class="calm-s">הכול נאסף. הצעד הבא יופיע כשיגיע הזמן שלו.</div></div>`}
    </section>

    <section class="card">
      <div class="card-h"><h2>מה אכלת ${day === today ? 'היום' : ''}</h2>${meals.length ? `<span class="muted small"><span class="num">${fmtNum(S.kcal.v)}</span> קק״ל · <span class="num">${fmtNum(S.protein.v)}</span> ג׳ חלבון</span>` : ''}</div>
      ${mealsHtml(day, meals)}
      <p class="muted small target-line">יעד: <span class="num">${targets().kcal_lo}–${targets().kcal_hi}</span> קק״ל · <span class="num">${targets().protein_lo}</span>+ ג׳ חלבון</p>
    </section>

    <section class="card brief">
      <div class="card-h"><h2>תדריך השבוע</h2><button class="chip-btn" data-note>הערה למאמן</button></div>
      ${brief ? briefHtml(brief) : `<p class="muted small">התדריך הראשון יגיע ביום ראשון בבוקר: יעדי קלוריות וחלבון, תוכנית אימונים, דגש אחד וטיפים. עד אז היעדים הם <span class="num">${targets().kcal_lo}–${targets().kcal_hi}</span> קק״ל ו-<span class="num">${targets().protein_lo}</span>+ ג׳ חלבון ביום.</p>`}
    </section>`;

  view.querySelector('[data-prev]').onclick = () => { day = shiftDay(day, -1); renderToday(view, { go }); };
  view.querySelector('[data-next]').onclick = () => { if (day < today) { day = shiftDay(day, 1); renderToday(view, { go }); } };
  view.querySelector('[data-settings]').onclick = () => go('settings');
  view.querySelector('[data-hero]').onclick = () => go('route');
  view.querySelectorAll('[data-add-slot]').forEach(b => b.onclick = () => openMeals(day, b.dataset.addSlot));
  view.querySelector('[data-note]').onclick = openNote;
  view.querySelectorAll('[data-supply]').forEach(b => b.onclick = () => openSupply(b.dataset.supply));
  view.querySelectorAll('[data-moment]').forEach(card => wireMoment(card, moments[+card.dataset.moment]));
  view.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { view.querySelector('[data-moments]').classList.add('all'); b.remove(); });
}

function greeting() { const h = hourNow(); return h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב'; }

function supply(key, label, value, p, path) {
  const C = 2 * Math.PI * 21;
  return `<button class="supply ${p >= 1 ? 'full' : ''}" data-supply="${key}">
    <span class="sup-ring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" class="sr-track"/><circle cx="24" cy="24" r="21" class="sr-fill" stroke-dasharray="${C}" style="--off:${C * (1 - p)}" stroke-dashoffset="${C}"/></svg>
      <svg viewBox="0 0 24 24" class="sup-ic"><path d="${path}"/></svg></span>
    <span class="sup-v num">${esc(value)}</span><span class="sup-l">${label}</span></button>`;
}

// ---------- moments: what the app needs from you right now ----------
function buildMoments(d, S) {
  const out = [], h = hourNow(), isToday = d === iso(), l = S.log || {};
  const { weighDays } = goals();
  const dow = new Date(d + 'T12:00:00').getDay();
  const lastM = lastMeasureDate();
  if (isToday && (!lastM || daysBetween(lastM, d) >= 7) && (dow === 0 || (lastM && daysBetween(lastM, d) >= 8)))
    out.push({ kind: 'measure', title: 'המדידה השבועית', text: 'מותניים, בטן תחתונה וצוואר. דקה אחת, עם הנחיה לכל מדידה.', cta: 'מתחילים' });
  if (isToday && h >= 5 && h < 12 && weighDays.includes(dow) && l.weight_kg == null)
    out.push({ kind: 'weight', title: 'שקילת בוקר', text: 'אחרי שירותים, לפני אוכל ושתייה.' });
  if (S.sleep.v == null && (!isToday || h >= 5))
    out.push({ kind: 'sleep', title: isToday ? 'איך ישנת הלילה?' : 'איך ישנת?', text: '' });
  if (isToday) {
    const expected = h < 11 ? 0 : h < 16 ? 1 : h < 21 ? 2 : 3;
    const slotsDone = new Set(mealsFor(d).map(slotOf).filter(x => x !== 'snack')).size;
    const names = { 0: 'ארוחת הבוקר', 1: 'ארוחת הצהריים', 2: 'ארוחת הערב' };
    if (slotsDone < expected) out.push({ kind: 'meal', title: names[slotsDone] || 'הארוחה הבאה', text: 'צילום או תמונה מהגלריה. שתי צלחות? מוסיפים כל אחת בנפרד לאותה ארוחה.', cta: 'הוספה', slot: ['breakfast', 'lunch', 'dinner'][Math.min(2, slotsDone)] });
  } else if (S.meals === 0) out.push({ kind: 'meal', title: 'ארוחות חסרות', text: 'אפשר להוסיף ארוחה קבועה או הערכה מהירה.', cta: 'הוספה' });
  const act = S.activity;
  if (S.train.v == null && act.km != null && act.km >= 3)
    out.push({ kind: 'walk', title: 'נראה שהייתה הליכה', text: `${fmtNum(act.km, 1)} ק״מ${act.min ? `, ${act.min} דקות פעילות` : ''} לפי אפליקציית הבריאות. לרשום כאימון הליכה?` });
  else if (S.train.v == null && (!isToday || h >= 15))
    out.push({ kind: 'train', title: isToday ? 'האימון של היום' : 'אימון ביום הזה?', text: '' });
  if (l.creatine == null && (!isToday || h >= 8))
    out.push({ kind: 'creatine', title: 'קריאטין', text: '5 גרם, בכל שעה ביום.' });
  return out;
}

function momentCard(m, i) {
  let body = '';
  const y = logFor(shiftDay(day, -1)) || {};
  if (m.kind === 'sleep') body = `
    <div class="sleep-row">
      <label class="time-f"><span>נרדמתי</span><input type="time" data-s value="${esc(y.sleep_start?.slice(0, 5) || '23:30')}"></label>
      <label class="time-f"><span>קמתי</span><input type="time" data-e value="${esc(y.sleep_end?.slice(0, 5) || '07:30')}"></label>
    </div>
    <div class="sleep-calc muted small" data-calc></div>
    <div class="btn-row"><button class="btn" data-save>שמירה</button>${y.sleep_start ? '<button class="btn ghost" data-same>כמו אתמול</button>' : ''}</div>`;
  else if (m.kind === 'weight') body = `
    <div class="inline-in"><input class="num-in num" inputmode="decimal" placeholder="88.0" data-w aria-label="משקל"><span>ק״ג</span><button class="btn small" data-save>שמירה</button></div>
    <button class="link" data-skip>לא שוקל היום</button>`;
  else if (m.kind === 'train') body = `<div class="btn-row three"><button class="btn" data-t="yes">התאמנתי</button><button class="btn ghost" data-t="rest">יום חניה</button><button class="btn ghost" data-t="no">לא היום</button></div>`;
  else if (m.kind === 'walk') body = `<div class="btn-row"><button class="btn" data-w2="yes">כן, אימון הליכה</button><button class="btn ghost" data-w2="other">אימון אחר</button></div>`;
  else if (m.kind === 'creatine') body = `<div class="btn-row"><button class="btn" data-c="yes">לקחתי</button><button class="btn ghost" data-c="no">לא היום</button></div>`;
  else body = `<button class="btn" data-go>${esc(m.cta)}</button>`;
  return `<article class="card moment ${i === 0 ? 'lead' : 'rest'}" data-moment="${i}">
      <div class="moment-h"><span class="moment-dot"></span><h3>${esc(m.title)}</h3>${i === 0 ? '<span class="moment-tag">הדבר הבא</span>' : ''}</div>
      ${m.text ? `<p class="moment-t">${esc(m.text)}</p>` : ''}${body}</article>`;
}

function wireMoment(card, m) {
  const done = (msg) => { toast(msg); card.classList.add('done'); };
  if (m.kind === 'sleep') {
    const s = card.querySelector('[data-s]'), e = card.querySelector('[data-e]'), calc = card.querySelector('[data-calc]');
    const upd = () => { const hrs = sleepHours(s.value, e.value); calc.textContent = hrs ? `${fmtNum(hrs, 1)} שעות שינה` : ''; };
    s.oninput = e.oninput = upd; upd();
    card.querySelector('[data-save]').onclick = () => { patchLog(day, { sleep_start: s.value, sleep_end: e.value, sleep_h: sleepHours(s.value, e.value) }); done('השינה נשמרה'); };
    card.querySelector('[data-same]')?.addEventListener('click', () => { const y = logFor(shiftDay(day, -1)); patchLog(day, { sleep_start: y.sleep_start, sleep_end: y.sleep_end, sleep_h: sleepHours(y.sleep_start.slice(0, 5), y.sleep_end.slice(0, 5)) }); done('כמו אתמול, נשמר'); });
  } else if (m.kind === 'weight') {
    const w = card.querySelector('[data-w]');
    card.querySelector('[data-save]').onclick = () => {
      const n = Number(w.value.replace(',', '.'));
      if (!(n >= 30 && n <= 250)) { toast('משקל לא תקין', true); return; }
      patchLog(day, { weight_kg: Math.round(n * 100) / 100 }); done('השקילה נשמרה. מסתכלים על מגמה של שבוע, לא על יום');
    };
    card.querySelector('[data-skip]').onclick = () => { card.remove(); };
  } else if (m.kind === 'train') {
    card.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
      const t = b.dataset.t;
      if (t === 'yes') { openTraining(day, { onDone: () => rerender() }); return; }
      patchLog(day, t === 'yes' ? { trained: true, rest_day: false } : t === 'rest' ? { rest_day: true, trained: false } : { trained: false, rest_day: false });
      done(t === 'yes' ? 'אימון נרשם' : t === 'rest' ? 'יום חניה, חלק מהתוכנית' : 'נרשם');
    });
  } else if (m.kind === 'walk') {
    card.querySelector('[data-w2="yes"]').onclick = async () => {
      const a = daySupplies(day).activity;
      try { await addWorkout({ day, kind: 'walk', duration_min: a.min || null, key_lifts: [], note: a.km ? `${a.km} ק״מ, ${a.kcal ?? '?'} קק״ל פעילות (מאפליקציית הבריאות)` : null }); } catch {}
      patchLog(day, { trained: true, rest_day: false }); done('אימון הליכה נרשם');
    };
    card.querySelector('[data-w2="other"]').onclick = () => openTraining(day, { onDone: () => rerender() });
  } else if (m.kind === 'creatine') {
    card.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { patchLog(day, { creatine: b.dataset.c === 'yes' }); done('נרשם'); });
  } else if (m.kind === 'meal') card.querySelector('[data-go]').onclick = () => openMeals(day, m.slot);
  else if (m.kind === 'measure') card.querySelector('[data-go]').onclick = () => openMeasure();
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
    ${c.kcal ? `<div class="brief-targets"><div><span class="num">${esc(c.kcal)}</span><small>קק״ל ביום</small></div><div><span class="num">${esc(c.protein || '')}</span><small>ג׳ חלבון</small></div></div>` : ''}
    ${c.training ? `<h4>אימונים</h4>${list(c.training)}` : ''}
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
