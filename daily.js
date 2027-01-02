// Journey — daily summary: the score of a day, its week, and a sheet to browse past weeks and days.
// All numbers come from engine.js (dayScore / weekReport). This file only shows them.
import { dayScore, weekReport, weekStart, SCORE_W, SCORE_LABEL, structureSummary, morningStatus } from './engine.js';
import { esc, iso, shiftDay, fmtDay, fmtNum, sheet } from './ui.js';

const DOW = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const tone = (s) => s >= 80 ? 'hi' : s >= 60 ? 'mid' : 'lo';

// Average of the scored days in the 7 days before `day` (not including it).
function rolling(day) {
  const xs = [...Array(7)].map((_, i) => dayScore(shiftDay(day, -(i + 1)))).filter(d => !d.partial);
  return xs.length ? Math.round(xs.reduce((s, d) => s + d.score, 0) / xs.length) : null;
}

function ring(score, size = 64) {
  const r = size / 2 - 5, c = 2 * Math.PI * r, p = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  return `<svg class="ring ${score == null ? 'none' : tone(score)}" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="50%" dy=".35em" text-anchor="middle">${score == null ? 'ח' : score}</text></svg>`;
}

function dots(start, selected) {
  const W = weekReport(start);
  const t = iso();
  return `<div class="wk-dots">${W.days.map((d, i) => { const now = d.day === t && d.partial;
    return `<button class="wk-dot ${d.future ? 'future' : now ? 'now' : d.partial ? 'partial' : tone(d.score)} ${d.day === selected ? 'sel' : ''}" data-day="${d.day}" ${d.future ? 'disabled' : ''}>
      <b class="num">${d.future ? '' : now ? '•' : d.red ? '–' : d.partial ? 'ח' : d.score}</b><small>${DOW[i]}</small></button>`; }).join('')}</div>`;
}

// The morning card (v45): how yesterday ended, where the week stands, one thing for today. Shown when he is up, not at a
// fixed early hour. Everything is computed (morningStatus); no AI, no Claude usage.
export function morningHtml(day) {
  const M = morningStatus(day), d = M.score, n = (v, x = 0) => `<span class="num">${fmtNum(v, x)}</span>`;
  const cell = (label, value, sub, st) => `<div class="mo-c ${st || ''}"><small>${label}</small><b>${value}</b><span>${sub}</span></div>`;
  const y = d.red ? '<div class="mo-y"><b>אתמול היה יום אדום</b><span class="muted small">לא נמדד, ואין מה להשלים.</span></div>' : d.partial
    ? '<div class="mo-y"><b>אתמול עוד לא נסגר</b><span class="muted small">הציון יופיע אחרי הסגירה. השאלה מחכה ממש כאן מתחת.</span></div>'
    : `<div class="mo-y"><b>אתמול</b><span class="small"><span class="up">חזק:</span> ${esc(d.strong)}</span>${d.fix ? `<span class="small"><span class="acc">לשפר:</span> ${esc(d.fix.split('. ')[0])}</span>` : ''}</div>`;
  const s = M.steps, W = M.war, wk = M.fresh ? '7 הימים האחרונים' : 'השבוע עד עכשיו';
  return `<section class="card morning" data-sum="${M.y}">
    <div class="card-h"><h2>הבוקר שלך</h2>${M.rate ? `<span class="muted small">קצב <bdi dir="ltr" class="num">${M.rate.now > 0 ? '+' : ''}${M.rate.now.toFixed(1)}%</bdi> בשבוע</span>` : ''}</div>
    <div class="ds-row">${ring(d.partial ? null : d.score, 58)}${y}</div>
    <div class="mo-act"><small>הדבר האחד להיום</small><b>${esc(M.act.title)}</b><p>${esc(M.act.text)}</p></div>
    <div class="mo-h muted small">${wk}</div>
    <div class="mo-g">
      ${cell('קלוריות', M.kcal == null ? '—' : n(M.kcal), M.kcal == null ? 'אין ימים שלמים' : `<bdi dir="ltr" class="num">${fmtNum(M.t.kcal_lo)}–${fmtNum(M.t.kcal_hi)}</bdi>`, M.kState)}
      ${cell('חלבון', M.protein == null ? '—' : `${n(M.protein)} ג׳`, `יעד <span class="num">${M.t.protein_lo}</span>+`, M.pState)}
      ${W ? cell('אימונים', `<bdi dir="ltr" class="num">${M.warStrength}/2</bdi>`, M.warStrength >= 2 ? 'הושלם' : 'עד שבת', M.warStrength >= 1 ? 'ok' : '')
        + cell('שינה', M.warSleep == null ? '—' : `${n(M.warSleep, 1)} ש׳`, 'בממוצע', '') : `${cell('אימוני כוח', `<bdi dir="ltr" class="num">${M.strength}/3</bdi>`, M.strength >= 3 ? 'הושלם' : M.fresh ? 'ב־7 ימים' : 'עד שבת', M.strength >= 3 ? 'ok' : '')}
      ${cell('צעדים', n(s.done), `מתוך <span class="num">${fmtNum(s.budget)}</span>`, '')}`}
    </div>
  </section>`;
}

// The card at the top of Today: yesterday from midnight until 05:00, or the day being viewed.
export function summaryHtml(day, { title }) {
  const d = dayScore(day);
  if (d.partial) {
    if (d.red && day === iso()) return '';
    return `<section class="card day-sum" data-sum="${day}">
      <div class="card-h"><h2>${esc(title)}</h2><span class="muted small">${esc(fmtDay(day))}</span></div>
      <div class="ds-row">${ring(null)}<p class="muted small">${day === iso()
        ? 'היום עוד לא נסגר. הציון יופיע אחרי שתסגור את היום בכרטיס הערב, ויתעדכן בלילה עם הצעדים והאימון.'
        : d.red ? 'יום אדום. הוא לא נמדד ולא מקבל ציון, וזה חלק מהתוכנית.'
        : 'היום הזה לא נסגר כיום שלם, ולכן אין לו ציון. ציון בלי כל האוכל היה מטעה. אפשר להשלים את הארוחות החסרות ולסגור אותו.'}</p></div>
      ${dots(weekStart(day), day)}
    </section>`;
  }
  const avg = rolling(day), diff = avg != null ? d.score - avg : null;
  return `<section class="card day-sum" data-sum="${day}">
    <div class="card-h"><h2>${esc(title)}</h2><span class="muted small">${esc(fmtDay(day))}</span></div>
    <div class="ds-row">${ring(d.score)}
      <div class="ds-cmp">${avg != null ? `ממוצע 7 הימים שלפני: <b class="num">${avg}</b><br><span class="${diff >= 0 ? 'up' : 'down'}">${diff === 0 ? 'בדיוק כמו הממוצע' : diff > 0 ? `גבוה ב־<span class="num">${diff}</span> מהממוצע` : `נמוך ב־<span class="num">${-diff}</span> מהממוצע`}</span>` : '<span class="muted small">ההשוואה תופיע כשיהיו ימים קודמים עם ציון</span>'}</div>
    </div>
    <div class="ds-lines">
      <div><span class="up">חזק:</span> ${esc(d.strong)}</div>
      ${d.fix ? `<div><span class="acc">להיום:</span> ${esc(d.fix)}</div>` : d.meal ? '' : '<div><span class="up">הכול ביעד.</span> יום שכדאי לחזור עליו</div>'}
      ${d.meal ? `<div><span class="acc">מבנה:</span> ${esc(d.meal)}</div>` : ''}
    </div>
    ${dots(weekStart(day), day)}
  </section>`;
}

// A compact week row at the bottom of Today.
export function weekRowHtml(day) {
  const W = weekReport(weekStart(day));
  return `<section class="card wk-row" data-week="${W.start}">
    <div class="card-h"><h2>השבוע שלך</h2><span class="muted small">${W.avg != null ? `ממוצע <b class="num">${W.avg}</b> · ` : ''}כל הימים והתחומים ›</span></div>
    ${dots(W.start, null)}
  </section>`;
}

export function bindDaily(view, { openDay }) {
  view.querySelectorAll('.day-sum, .morning, .wk-row').forEach(card => {
    card.querySelectorAll('.wk-dot[data-day]').forEach(b => b.onclick = (e) => { e.stopPropagation(); openWeek(b.dataset.day, { openDay }); });
    card.onclick = () => openWeek(card.dataset.sum || iso(), { openDay });
  });
}

const fmtComp = (k, x) => {
  if (!x) return '—';
  switch (k) {
    case 'protein': return `<span class="num">${fmtNum(x.v)}</span> ג׳`;
    case 'kcal': return `<span class="num">${fmtNum(x.v)}</span>`;
    case 'sleep': return `<span class="num">${fmtNum(x.v, 1)}</span> ש׳`;
    case 'train': return x.v === 'rest' ? 'מנוחה' : x.v ? 'אימון' : 'לא';
    case 'steps': return `<span class="num">${fmtNum(x.v)}</span>`;
    case 'water': return `<span class="num">${fmtNum(x.v / 1000, 1)}</span> ל׳`;
    case 'structure': return esc(structureSummary(x.v)) || '—';
  }
};
const fmtAvg = (k, v) => v == null ? '—' : k === 'water' ? `<span class="num">${fmtNum(v / 1000, 1)}</span> ל׳` : k === 'sleep' ? `<span class="num">${fmtNum(v, 1)}</span> ש׳` : k === 'train' ? '' : `<span class="num">${fmtNum(v)}</span>`;

// The weeks sheet: browse weeks, open any day, and see the success rate of each domain.
export function openWeek(day, { openDay } = {}) {
  let sel = day, start = weekStart(day);
  const s = sheet('<div data-wk></div>');
  const draw = () => {
    const W = weekReport(start), P = weekReport(shiftDay(start, -7)), d = dayScore(sel);
    const isThis = start === weekStart(iso());
    s.el.querySelector('[data-wk]').innerHTML = `
      <div class="wk-nav"><button class="icon-btn" data-wprev aria-label="שבוע קודם"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
        <div><h2>${isThis ? 'השבוע' : `שבוע ${esc(fmtDay(start, { day: 'numeric', month: 'numeric' }))}`}</h2>
        <span class="muted small">${W.avg != null ? `ממוצע <b class="num">${W.avg}</b>` : 'עוד אין ימים עם ציון'}${W.avg != null && P.avg != null ? ` · שבוע קודם <b class="num">${P.avg}</b>` : ''}</span></div>
        <button class="icon-btn" data-wnext aria-label="שבוע הבא" ${isThis ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button></div>
      ${dots(start, sel)}
      ${sel >= start && sel < shiftDay(start, 7) ? `<section class="wk-day">
        <div class="card-h"><h3>${esc(fmtDay(sel))}</h3><span class="score-pill ${d.partial ? 'none' : tone(d.score)}">${d.red ? 'יום אדום' : d.partial ? 'חלקי' : `<span class="num">${d.score}</span>`}</span></div>
        ${Object.keys(SCORE_W).filter(k => (k !== 'structure' || d.day >= '2026-12-02') && !(d.war && ['steps', 'structure'].includes(k)) && !(d.war && k === 'train' && !d.comps.train)).map(k => { const x = d.comps[k]; return `<div class="wk-comp ${x ? '' : 'miss'}"><span>${SCORE_LABEL[k]}</span><span class="bar"><i style="--w:${x ? Math.round(x.s * 100) : 0}%"></i></span><span class="v">${x ? fmtComp(k, x) : 'לא נרשם'}</span></div>`; }).join('')}
        ${d.red ? '<p class="muted small">מצב מלחמה, יום אדום: לא נמדד.</p>' : d.partial ? '<p class="muted small">יום שלא נסגר כשלם לא מקבל ציון, כדי שיום טוב שחסרה בו ארוחה לא ייראה כמו יום גרוע.</p>' : `<p class="small"><span class="up">חזק:</span> ${esc(d.strong)}${d.fix ? `<br><span class="acc">לשפר:</span> ${esc(d.fix)}` : ''}${d.meal ? `<br><span class="acc">מבנה:</span> ${esc(d.meal)}` : ''}</p>`}
        ${openDay ? '<button class="btn ghost" data-open-day>פתיחת היום הזה</button>' : ''}
      </section>` : ''}
      <h3 class="wk-h">הצלחה לפי תחום</h3>
      <div class="wk-dom">${W.domains.map(x => `<div class="wk-comp ${x.of ? '' : 'miss'}"><span>${x.label}</span><span class="bar"><i style="--w:${x.of ? Math.round(x.hit / x.of * 100) : 0}%"></i></span><span class="v">${x.of ? `<span class="num">${x.hit}/${x.of}</span> ימים` : 'אין נתונים'}</span></div>
        ${x.avg != null && x.k !== 'train' ? `<div class="wk-avg muted small">ממוצע: ${fmtAvg(x.k, x.avg)}</div>` : ''}`).join('')}</div>
      <p class="muted small">יום ביעד = לפחות 90% מהיעד באותו תחום. החלבון והקלוריות נספרים רק בימים שנסגרו כשלמים. הציון מודד הרגלים בלבד, לא את הגוף, ולא משפיע על המיקום במסע.</p>`;
    const q = (x) => s.el.querySelector(x);
    q('[data-wprev]').onclick = () => { start = shiftDay(start, -7); sel = shiftDay(start, 6); draw(); };
    q('[data-wnext]').onclick = () => { if (!isThis) { start = shiftDay(start, 7); const t = iso(); sel = shiftDay(start, 6) > t ? t : shiftDay(start, 6); draw(); } };
    s.el.querySelectorAll('.wk-dot[data-day]').forEach(b => b.onclick = () => { sel = b.dataset.day; draw(); });
    q('[data-open-day]')?.addEventListener('click', () => { s.close(); openDay(sel); });
  };
  draw();
}
