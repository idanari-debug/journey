// Journey — "המסע": the living map first, then the cards under it in the order he chose (drag in "סידור").
import { journeyIndex, forecast, bodyStatus } from './engine.js';
import { esc, fmtNum, fmtDay, savedOrder, bindOrderButton, ICON_ORDER } from './ui.js';
import { renderRoute } from './route.js';
import { mapHtml, bindMap, journeyCards } from './map.js';

const LABEL = { body: 'המצב שלי', next: 'התחנה הבאה', week: 'קטע הדרך של השבוע', trust: 'דיוק היעדים', stats: 'מספרים', route: 'מה מניע את הדרך' };

export function renderJourney(view) {
  const J = journeyIndex(), fc = forecast();
  const C = journeyCards();
  const cards = {
    ...C,
    stats: `<div class="j-stats card">
      <div><b class="num">${J.station}</b><span>תחנה</span></div>
      <div><b class="num">${fmtNum(J.index, 1)}</b><span>מתוך 100</span></div>
      <div><b>${fc?.eta ? `<span class="num">${esc(fmtDay(fc.eta, { day: 'numeric', month: 'numeric' }))}</span>` : '—'}</b><span>צפי ליעד</span></div>
    </div>`,
    body: bodyCard(),
    route: `<div><h2 class="sec-title">מה מניע את הדרך</h2><div data-route></div></div>`
  };
  const order = savedOrder('journey', ['body', 'next', 'week', 'trust', 'stats', 'route']).filter(k => cards[k]);
  view.innerHTML = `
    <header class="j-top">
      <div><h1 class="screen-title">המסע</h1><div class="muted small">${esc(J.region.name)} · תחנה <span class="num">${J.station}</span> מתוך <span class="num">12</span></div></div>
      <div class="j-idx"><b class="num">${fmtNum(J.index, 1)}</b><small>מדד המסע</small></div>
    </header>
    ${mapHtml()}
    <div class="order-bar"><button class="order-btn" data-order>${ICON_ORDER}<span>סידור הכרטיסים</span></button></div>
    <div class="sortable j-cards" data-cards>${order.map(k => `<div class="sort-item" data-key="${k}"><span class="sort-tag">${LABEL[k]}</span>${cards[k]}</div>`).join('')}</div>`;
  bindMap(view, { entering: view.dataset.anim !== '0' });
  renderRoute(view.querySelector('[data-route]'), { embedded: true });
  bindOrderButton(view.querySelector('[data-order]'), view.querySelector('[data-cards]'), 'journey');
}


// "המצב שלי": the honest numbers, each with where it started and where it is going.
function bodyCard() {
  const { rows, date } = bodyStatus();
  const shown = rows.filter(r => r.now != null);
  if (!shown.length) return '';
  const sgn = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), d);
  return `<section class="card body-card">
    <div class="card-h"><h2>המצב שלי</h2>${date ? `<span class="muted small">מדידה <span class="num">${esc(fmtDay(date, { day: 'numeric', month: 'numeric' }))}</span></span>` : ''}</div>
    <div class="bs">${shown.map(r => {
      const d = r.digits ?? 1;
      const ch = r.from != null ? r.now - r.from : null;
      const left = r.now - (r.edge ?? r.goal);
      const span = r.from != null && r.from !== r.goal ? Math.max(0, Math.min(1, (r.from - r.now) / (r.from - r.goal))) : 0;
      return `<div class="bs-row">
        <div class="bs-l"><span>${esc(r.label)}</span>${r.note ? `<small>${esc(r.note)}</small>` : ''}</div>
        <div class="bs-v"><b class="num">${fmtNum(r.now, d)}</b><small>${esc(r.unit)}</small></div>
        <div class="bs-g"><span>יעד <span class="num">${esc(r.goalText || fmtNum(r.goal, d))}</span></span>
          <small>${left > 0.05 ? `עוד <span class="num">${fmtNum(left, d)}</span>` : 'ביעד'}${ch != null && Math.abs(ch) >= 0.05 ? ` · <span class="num ${ch < 0 ? 'good' : 'up'}">${sgn(ch, d)}</span>` : ''}</small></div>
        <i class="bs-bar"><i style="width:${Math.round(span * 100)}%"></i></i>
      </div>`;
    }).join('')}</div>
  </section>`;
}
