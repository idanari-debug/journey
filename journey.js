// Journey — "המסע": the living map first, then the numbers behind it (index parts, charts, calibration).
import { journeyIndex, forecast } from './engine.js';
import { esc, fmtNum, fmtDay } from './ui.js';
import { renderRoute } from './route.js';
import { mapHtml, bindMap } from './map.js';

export function renderJourney(view) {
  const J = journeyIndex(), fc = forecast();
  view.innerHTML = `
    <header class="j-top">
      <div><h1 class="screen-title">המסע</h1><div class="muted small">${esc(J.region.name)} · תחנה <span class="num">${J.station}</span> מתוך <span class="num">12</span></div></div>
      <div class="j-idx"><b class="num">${fmtNum(J.index, 1)}</b><small>מדד המסע</small></div>
    </header>
    ${mapHtml()}
    <div class="j-stats card">
      <div><b class="num">${J.station}</b><span>תחנה</span></div>
      <div><b class="num">${fmtNum(J.index, 1)}</b><span>מתוך 100</span></div>
      <div><b>${fc?.eta ? `<span class="num">${esc(fmtDay(fc.eta, { day: 'numeric', month: 'numeric' }))}</span>` : '—'}</b><span>צפי ליעד</span></div>
    </div>
    <h2 class="sec-title">מה מניע את הדרך</h2>
    <div data-route></div>`;
  bindMap(view, { entering: view.dataset.anim !== '0' });
  renderRoute(view.querySelector('[data-route]'), { embedded: true });
}
