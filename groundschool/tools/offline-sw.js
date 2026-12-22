/* Stores the whole app on the first visit, then always opens from that copy. tools/static.py fills in the version and file list. */
const CACHE = 'ground-school-web-__VERSION__', FILES = __FILES__;
self.addEventListener('install', e => {
  // addAll is all or nothing, so a dropped connection never leaves half an app; the browser tries again on the next visit.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('ground-school-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
