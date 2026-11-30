// Journey — app shell. Screens are placeholders until data and cloud are wired in.
const view = document.getElementById('view');
const tabs = [...document.querySelectorAll('.tabbar button')];

const screens = {
  today: {
    title: 'היום',
    sub: 'ההזנה היומית, הטבעת והתדריך של השבוע',
    empty: 'כאן תופיע ההזנה היומית: צעדים, שינה, חלבון, לחם, אימון ומשקל.',
    icon: '<circle cx="28" cy="28" r="20" stroke="#4A4C52" stroke-width="5" fill="none"/><path d="M28 8 A20 20 0 0 1 48 28" stroke="#FF7A2F" stroke-width="5" fill="none" stroke-linecap="round"/>',
    topo: true
  },
  world: {
    title: 'העולם',
    sub: 'החוף, הגבעות, המכתש והפסגה',
    empty: 'העולם המאויר ייבנה כאן, אזור אחרי אזור, לפי ההתקדמות האמיתית.',
    icon: '<path d="M6 46 L22 22 L30 32 L38 14 L50 46 Z" fill="#F2F0EC"/><circle cx="38" cy="14" r="3.5" fill="#FF7A2F"/>'
  },
  route: {
    title: 'המסלול',
    sub: 'מדד המסע, המדידות והמגמות',
    empty: 'כאן יופיעו 12 התחנות, הגרפים והמדידות השבועיות.',
    icon: '<path d="M8 46 C20 46 18 30 30 30 S40 14 48 12" stroke="#FF7A2F" stroke-width="3" fill="none" stroke-dasharray="5 4" stroke-linecap="round"/><circle cx="48" cy="12" r="4" fill="#FF7A2F"/>',
    topo: true
  },
  cards: {
    title: 'גלויות',
    sub: 'תמונות ההתקדמות, מוצפנות בטלפון',
    empty: 'כאן יופיעו תמונות ההתקדמות כגלויות מכל נקודת תצפית.',
    icon: '<rect x="8" y="12" width="40" height="32" rx="5" stroke="#A9A59E" stroke-width="3" fill="none"/><path d="M8 36 L20 26 L30 34 L38 28 L48 36" stroke="#FF7A2F" stroke-width="3" fill="none" stroke-linejoin="round"/>'
  }
};

function render(name) {
  const s = screens[name] || screens.today;
  view.className = 'view enter' + (s.topo ? ' topo' : '');
  view.innerHTML = `
    <h1 class="screen-title">${s.title}</h1>
    <p class="screen-sub">${s.sub}</p>
    <section class="card empty">
      <svg viewBox="0 0 56 56" aria-hidden="true">${s.icon}</svg>
      <div>${s.empty}</div>
    </section>`;
  tabs.forEach(t => {
    const on = t.dataset.tab === name;
    t.classList.toggle('on', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  try { localStorage.setItem('journey.tab', name); } catch (e) {}
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

tabs.forEach(t => t.addEventListener('click', () => render(t.dataset.tab)));

let start = 'today';
try { start = localStorage.getItem('journey.tab') || 'today'; } catch (e) {}
render(start);

requestAnimationFrame(() => setTimeout(() => document.getElementById('splash').classList.add('gone'), 600));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
