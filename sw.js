// Journey service worker — caches the app shell so it opens instantly and offline.
const CACHE = 'journey-shell-v13';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'auth.js', 'today.js', 'data.js', 'engine.js', 'ui.js', 'meals.js', 'measure.js', 'route.js', 'world.js', 'cards.js', 'settings.js', 'journey.js', 'training.js', 'assets/world/1-coast.jpg', 'assets/world/2-hills.jpg', 'assets/world/3-crater.jpg', 'assets/world/4-summit.jpg', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first for the shell (always fresh when online), cache as fallback.
// Cloud data requests (other origins) are never cached here.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
