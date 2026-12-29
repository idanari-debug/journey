// Journey — app shell and router. Data loads once, then every screen re-renders live when data changes.
import { ensureSignedIn } from './auth.js';
import { loadAll, onChange } from './data.js';
import { renderToday, setRerender, resetDay } from './today.js';
import { renderJourney } from './journey.js';
import { renderCards } from './cards.js';
import { renderSettings } from './settings.js';
import { checkPendingPaste } from './meals.js';
import { openMeasure } from './measure.js';
import { refreshPush } from './push.js';
// Security: never run inside another site's frame (a fake page around the app could capture the sign-in).
if (window.top !== window.self) { document.documentElement.innerHTML = ''; throw new Error('framed'); }
// Pictures are not saved, copied or dragged out of the app (long press, right click, drag).
const isField = (t) => t && t.closest && t.closest('input,textarea,select,[contenteditable]');
document.addEventListener('contextmenu', (e) => { if (!isField(e.target)) e.preventDefault(); });
document.addEventListener('dragstart', (e) => { if (e.target && (e.target.tagName === 'IMG' || e.target.closest?.('svg'))) e.preventDefault(); });
import { flushLive, liveDraft } from './live.js';
import { sorting } from './ui.js';
import { revealing } from './map.js';

const view = document.getElementById('view');
const tabbar = document.querySelector('.tabbar');
const tabs = [...tabbar.querySelectorAll('button')];
let current = 'today', dirty = false, userId = null;

const SCREENS = {
  today: { fn: renderToday, topo: false, tab: 'today' },
  journey: { fn: renderJourney, topo: true, tab: 'journey' },
  world: { fn: renderJourney, topo: true, tab: 'journey' },
  route: { fn: renderJourney, topo: true, tab: 'journey' },
  cards: { fn: renderCards, topo: false, tab: 'cards' },
  settings: { fn: renderSettings, topo: true, tab: 'today' }
};

function go(name, { keepScroll } = {}) {
  const s = SCREENS[name] || SCREENS.today;
  if (name !== current && name === 'today') resetDay();
  current = name;
  const y = window.scrollY;
  view.className = 'view' + (keepScroll ? '' : ' enter') + (s.topo ? ' topo' : '');
  view.dataset.anim = keepScroll ? '0' : '1';
  s.fn(view, { go, rerender });
  tabs.forEach(t => { const on = t.dataset.tab === s.tab; t.classList.toggle('on', on); on ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current'); });
  if (keepScroll) window.scrollTo(0, y); else { window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
  try { if (name !== 'settings') localStorage.setItem('journey.tab', name); } catch {}
}
function rerender() { go(current, { keepScroll: true }); }
setRerender(rerender);

// Live: re-render when data changes, but never under the user's fingers (open sheet or focused field).
const busy = () => sorting || revealing || document.querySelector('.sheet-back') || (document.activeElement && view.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName));
let t;
onChange(() => { clearTimeout(t); t = setTimeout(() => { if (busy()) dirty = true; else rerender(); }, 380); });
document.addEventListener('sheet-closed', () => { if (dirty) { dirty = false; rerender(); } });
document.addEventListener('reveal-done', () => { if (dirty && !busy()) { dirty = false; rerender(); } });
view.addEventListener('focusout', () => setTimeout(() => { if (dirty && !busy()) { dirty = false; rerender(); } }, 50));

tabs.forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));
// Another part of the app can ask to open a screen (the observation point opens the map). Only known screens.
document.addEventListener('journey-go', (e) => { if (userId && Object.hasOwn(SCREENS, e.detail)) go(e.detail); });

// Refresh from the cloud when the app comes back to the foreground (the coach may have written a briefing).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && userId) { loadAll(userId).then(flushLive).catch(() => {}); setTimeout(checkPendingPaste, 400); } });

async function boot() {
  tabbar.hidden = true;
  setTimeout(() => document.getElementById('splash').classList.add('gone'), 700);
  try {
    const session = await ensureSignedIn(view);
    userId = session.user.id;
    view.innerHTML = '<div class="loading"><div class="scan"><i></i></div></div>';
    await loadAll(userId); flushLive();
  } catch (e) {
    console.error(e);
    view.innerHTML = '<section class="card empty">אין חיבור לענן כרגע. בדוק רשת ופתח שוב.</section>';
    return;
  }
  tabbar.hidden = false;
  let start = 'today';
  try { start = localStorage.getItem('journey.tab') || 'today'; } catch {}
  if (liveDraft()) start = 'today'; // an open workout waits on the home screen
  clearTimeout(t); // the first screen is drawn from the data just loaded; no second render on top of it
  if (location.hash) { openLink(location.hash); history.replaceState(null, '', location.pathname); } else go(start);
  refreshPush();
}

// A tapped notification opens the app on the right spot.
function openLink(hash) {
  go('today');
  if (hash === '#measure') setTimeout(openMeasure, 350);
  else if (hash === '#evening' || hash === '#close') setTimeout(() => (document.getElementById('close-yesterday') || document.getElementById('evening'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
}
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'open' && userId) openLink(e.data.hash); });
boot();

if ('serviceWorker' in navigator) {
  // When a new version takes over, load it once, so updates appear without closing the app twice.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !document.querySelector('.sheet-back')) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
}

// Opening the app clears the reminder badge on the icon.
const clearBadge = () => { try { navigator.clearAppBadge?.(); } catch {} };
clearBadge(); document.addEventListener('visibilitychange', () => { if (!document.hidden) clearBadge(); });
