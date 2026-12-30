const D = 'lijst-20261230b', C = 'app-12', FILES = ['./', 'index.html', 'style.css', 'core.js', 'app.js', 'foods.js', 'recipes.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'vendor/zxing-reader.js', 'vendor/zxing_reader.wasm', 'fonts/figtree-latin-500-normal.woff2', 'fonts/figtree-latin-700-normal.woff2', 'fonts/figtree-latin-800-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => (x.startsWith('app-') && x !== C) || (x.startsWith('lijst-') && x !== D)).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Eerst het netwerk, zodat updates meteen werken; zonder internet uit de cache.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // De grote productlijst bewaart app.js zelf, die verandert alleen met een nieuw versienummer.
  if (e.request.url.includes('/data/producten.txt')) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
