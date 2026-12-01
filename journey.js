// Journey — "המסע": the living map first, then the cards under it in the order he chose (drag in "סידור").
import { journeyIndex, forecast } from './engine.js';
import { esc, fmtNum, fmtDay, savedOrder, bindOrderButton, ICON_ORDER } from './ui.js';
import { renderRoute } from './route.js';
import { mapHtml, bindMap, journeyCards } from './map.js';

const LABEL = { next: 'התחנה הבאה', week: 'קטע הדרך של השבוע', trust: 'דיוק היעדים', stats: 'מספרים', route: 'מה מניע את הדרך' };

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
    route: `<div><h2 class="sec-title">מה מניע את הדרך</h2><div data-route></div></div>`
  };
  const order = savedOrder('journey', ['next', 'week', 'trust', 'stats', 'route']).filter(k => cards[k]);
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

