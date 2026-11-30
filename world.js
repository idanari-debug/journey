// Journey — "העולם": four regions; a region opens only when the body has really moved there.
import { journeyIndex, REGIONS } from './engine.js';
import { esc, reduced } from './ui.js';

export function renderWorld(view, { embedded = false } = {}) {
  const J = journeyIndex();
  let seen = 0;
  try { seen = Number(localStorage.getItem('journey.region') || 0); } catch {}
  const fresh = J.regionIdx > seen ? J.regionIdx : -1;

  view.innerHTML = `
    ${embedded ? '<h2 class="sec-title">ארבעת האזורים</h2><p class="muted small sec-sub">כל אזור נפתח כשהמדד מגיע אליו. אזור שנפתח לא נסגר.</p>' : `<h1 class="screen-title">העולם</h1>
    <p class="screen-sub">כל אזור נפתח כשהמדד מגיע אליו. אי אפשר לקפוץ, ואי אפשר לאבד אזור שנפתח.</p>`}
    <div class="regions">
      ${REGIONS.map((r, i) => {
        const open = i <= J.regionIdx, here = i === J.regionIdx;
        return `<article class="region ${open ? 'open' : 'locked'} ${here ? 'here' : ''} ${i === fresh ? 'unlocking' : ''}">
          <div class="region-img"><div class="dio-wrap" style="animation-delay:-${((performance.now() / 1000) % 6).toFixed(2)}s"><img src="${r.img}" alt="" class="dio"></div><div class="fog"></div></div>
          <div class="region-info">
            <h2>${esc(r.name)}</h2>
            <div class="muted small">${here ? 'אתה כאן' : open ? 'עברת' : i === 3 ? 'היעד: תחנה 12' : `נפתח בתחנה <span class="num">${r.from}</span>`}</div>
          </div>
          ${open ? '' : '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'}
        </article>`;
      }).join('')}
    </div>`;

  if (fresh >= 0) {
    const el = view.querySelector('.region.unlocking');
    el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
    try { localStorage.setItem('journey.region', String(J.regionIdx)); } catch {}
  }
}
