// Network first; the last good copy of the page and scorecard is served when offline.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('authorization')) return;
  event.respondWith(fetch(request).then((response) => {
    const copy = response.clone();
    caches.open('krikbuzz-v1').then((cache) => cache.put(request, copy));
    return response;
  }).catch(() => caches.match(request)));
});
