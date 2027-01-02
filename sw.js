// Journey service worker — caches the app shell so it opens instantly and offline.
const CACHE = 'journey-shell-v53';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'auth.js', 'today.js', 'data.js', 'engine.js', 'ui.js', 'meals.js', 'measure.js', 'measure-fig.js', 'route.js', 'world.js', 'cards.js', 'settings.js', 'journey.js', 'training.js', 'live.js', 'figs.js', 'push.js', 'evening.js', 'observe.js', 'daily.js', 'map.js', 'mix.js', 'backup.js', 'war.js', 'lib/gsap.min.js', 'assets/world/1-coast.jpg', 'assets/world/2-hills.jpg', 'assets/world/3-crater.jpg', 'assets/world/4-summit.jpg', 'assets/world/map.webp', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('journey-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first for the shell, revalidated with the server every time (an update shows on the next open),
// cache as fallback offline.
// Cloud data requests (other origins) are never cached here.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    // A navigation request cannot be re-fetched with options in Safari, so fetch its URL instead.
    (e.request.mode === 'navigate' ? fetch(url.href, { cache: 'no-cache' }) : fetch(e.request, { cache: 'no-cache' }))
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});

// Push: show the reminder. Tapping it opens (or focuses) the app on the right spot.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  // The icon keeps a badge until the app is opened, so a reminder that slipped by is still visible.
  const badge = self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge(1).catch(() => {}) : Promise.resolve();
  e.waitUntil(Promise.all([badge, self.registration.showNotification(d.title || 'ג׳רני', {
    body: d.body || '', tag: d.tag || 'journey', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    data: { url: d.url || '#today' }, lang: 'he', dir: 'rtl'
  })]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const hash = (e.notification.data && e.notification.data.url) || '#today';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(x => x.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ type: 'open', hash }); return c.focus(); }
    return self.clients.openWindow(self.registration.scope + hash);
  }));
});
