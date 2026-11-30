// Journey — "המסע": where you are. The region, the index, the road, the numbers behind it, and the four regions.
import { journeyIndex, forecast } from './engine.js';
import { esc, fmtNum, fmtDay } from './ui.js';
import { renderRoute } from './route.js';
import { renderWorld } from './world.js';

export function renderJourney(view) {
  const J = journeyIndex(), fc = forecast();
  const toNext = J.station < 12 ? Math.max(0, J.nextStationAt - J.index) : 0;
  view.innerHTML = `
    <h1 class="screen-title">המסע</h1>
    <section class="j-hero">
      <div class="hero-img tall"><div class="dio-wrap float" style="animation-delay:-${((performance.now() / 1000) % 6).toFixed(2)}s"><img src="${J.region.img}" alt="" class="dio"></div></div>
      <div class="j-hero-info">
        <div class="hero-region">${esc(J.region.name)}</div>
        <div class="j-index"><span class="num" data-count="${J.index}">${fmtNum(J.index, 1)}</span><small>מדד המסע<br>מתוך <span class="num">100</span></small></div>
        <div class="j-stats">
          <div><b class="num">${J.station}</b><span>תחנה מתוך 12</span></div>
          <div><b class="num">${J.station < 12 ? fmtNum(toNext, 1) : '—'}</b><span>עד התחנה הבאה</span></div>
          <div><b>${fc?.eta ? `<span class="num">${esc(fmtDay(fc.eta, { day: 'numeric', month: 'numeric' }))}</span>` : '—'}</b><span>צפי ליעד</span></div>
        </div>
      </div>
    </section>
    <div data-route></div>
    <div data-world class="j-world"></div>`;
  renderRoute(view.querySelector('[data-route]'), { embedded: true });
  renderWorld(view.querySelector('[data-world]'), { embedded: true });
}
