// Journey — the observation point: a full-screen moment after the weekly measurement.
// Shows where you were, where you are now, and what actually moved in the body. Honest when nothing moved.
import { REGIONS, STATIONS } from './engine.js';
import { fmtNum, reduced } from './ui.js';

const sign = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), d);

export function showObservation({ before, after, prev, now, weightNow, weightWeekAgo, weekNo }) {
  const regionUp = after.regionIdx > before.regionIdx;
  const stUp = after.station - before.station;
  const first = !prev;
  const title = first ? 'נקודת הפתיחה'
    : regionUp ? `הגעת ל${after.region.name}`
    : stUp > 0 ? (stUp === 1 ? `הגעת לתחנה ${after.station}` : `התקדמת ${stUp} תחנות`)
    : after.index > before.index ? 'מתקרבים לתחנה הבאה'
    : 'מחזיקים את הקו';
  const rows = [];
  const d = (k) => prev && now[k] != null && prev[k] != null ? now[k] - prev[k] : null;
  const dw = d('waist'), db = d('belly');
  const dWt = weightNow != null && weightWeekAgo != null ? weightNow - weightWeekAgo : null;
  if (dw != null) rows.push(['מותניים', dw, 'ס״מ', 1]);
  if (db != null) rows.push(['בטן תחתונה', db, 'ס״מ', 1]);
  if (dWt != null) rows.push(['מגמת משקל', dWt, 'ק״ג', 1]);
  const toNext = Math.max(0, after.nextStationAt - after.index);
  // when the body moved, the map is where you see it: the line runs there from where you were
  const moved = !first && after.index > before.index;
  const note = first
    ? 'מכאן נמדד הכול. מהשבוע הבא כל מדידה תזיז אותך במסלול.'
    : (dw != null && dw <= -0.3) || (db != null && db <= -0.3)
      ? `הגוף זז. עוד <span class="num">${fmtNum(toNext, 1)}</span> נקודות מדד לתחנה הבאה.`
      : 'שבוע בלי תזוזה הוא חלק רגיל מהדרך: מים, מלח ושינה מזיזים את המטר בכמה מילימטרים. המגמה של שלושה שבועות היא מה שקובע.';

  const el = document.createElement('div');
  el.className = 'obs';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="obs-bg" style="background-image:url('${after.region.img}')"></div>
    <div class="obs-in">
      <div class="obs-eyebrow">נקודת תצפית${weekNo ? ` · שבוע <span class="num">${weekNo}</span>` : ''}</div>
      <h1 class="obs-title">${title}</h1>
      <div class="obs-idx"><b class="num" data-count>${fmtNum(before.index, 1)}</b><small>מדד המסע${!first && after.index !== before.index ? ` · <span class="num">${sign(after.index - before.index)}</span>` : ''}</small></div>
      <div class="obs-trail" aria-label="תחנה ${after.station} מתוך ${STATIONS}">
        ${[...Array(STATIONS)].map((_, i) => `<i class="${i < before.station ? 'done' : ''} ${i >= before.station && i < after.station ? 'new' : ''} ${REGIONS.some(r => r.from === i) ? 'gate' : ''}" style="--i:${i - before.station}"></i>`).join('')}
      </div>
      <div class="obs-region">${after.region.name} · תחנה <span class="num">${after.station}</span> מתוך <span class="num">${STATIONS}</span></div>
      ${rows.length ? `<div class="obs-rows">${rows.map(([l, v, u, dd]) => `<div class="${v < -0.05 ? 'good' : v > 0.05 ? 'up' : ''}"><span>${l}</span><b><span class="num">${sign(v, dd)}</span> ${u}</b></div>`).join('')}</div>` : ''}
      <p class="obs-note">${note}</p>
      ${moved ? '<button class="btn" data-obs-map>לראות על המפה</button>' : ''}
      <button class="btn ${moved ? 'ghost' : ''}" data-obs-close>המשך</button>
    </div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const n = el.querySelector('[data-count]');
  if (!reduced() && after.index !== before.index) {
    const t0 = performance.now() + 450, dur = 1300;
    const tick = (t) => { const p = Math.min(1, Math.max(0, (t - t0) / dur)); const e = 1 - Math.pow(1 - p, 3); n.textContent = fmtNum(before.index + (after.index - before.index) * e, 1); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  } else n.textContent = fmtNum(after.index, 1);
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); };
  el.querySelector('[data-obs-close]').onclick = close;
  const toMap = el.querySelector('[data-obs-map]');
  if (toMap) toMap.onclick = () => { close(); setTimeout(() => document.dispatchEvent(new CustomEvent('journey-go', { detail: 'journey' })), 320); };
  (toMap || el.querySelector('[data-obs-close]')).focus({ preventScroll: true });
}
