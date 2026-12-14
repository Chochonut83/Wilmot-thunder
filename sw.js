// Network-first service worker: always tries for fresh files, falls back to the
// last copy so the app still opens at a field with no signal.
const CACHE = 'thunder-v5';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Always check the server for a newer file (skip the phone's 10-minute HTTP cache)
  const req = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(req)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))),
  );
});

// Push notifications sent by the team's Firebase functions.
self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch { p = { data: { title: 'Wilmot Thunder', body: e.data && e.data.text() } }; }
  const d = p.data || p.notification || p;
  const title = d.title || 'Wilmot Thunder';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: 'assets/icon-192.png',      // full-colour Thunder icon inside the notification
    badge: 'assets/badge-96.png',     // Android status bar: must be a white shape on transparent
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { link: d.link || (p.fcmOptions && p.fcmOptions.link) || './' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || './';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope)) { await c.focus(); try { await c.navigate(link); } catch { /* cross-origin */ } return; }
    }
    await self.clients.openWindow(link);
  })());
});
