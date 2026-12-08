// 앱 설치·푸시 알림용 서비스 워커
// 푸시가 오면 앱이 열려 있든 닫혀 있든 항상 알림을 띄웁니다.
// (알림 없이 받기만 하면 아이폰·안드로이드가 알림 권한을 끊을 수 있어서)
self.addEventListener('push', e => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j.notification || j || {}; } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title || '기도할 시간이에요', {
    body: d.body || '',
    tag: d.tag || 'prayer',
    renotify: true,
    requireInteraction: true,
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    data: { url: d.url || './?app=1&pray=1' }
  }));
});

const CACHE = 'maeum-prayer-v13';
const SHELL = ['./', './index.html', './library.js', './cloud.js', './firebase-config.js', './manifest.webmanifest', './icons/icon-192.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
// 알림을 누르면 앱을 열고 기도 팝업을 띄웁니다
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './?app=1&pray=1', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.navigate(target).catch(() => {}); return c.focus(); }
    }
    return self.clients.openWindow(target);
  }));
});
