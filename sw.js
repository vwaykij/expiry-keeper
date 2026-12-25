// 서비스워커: 오프라인 실행 + 백그라운드 유통기한 확인 + 알림 클릭 처리
importScripts('config.js', 'notify-core.js');

const CACHE = 'expiry-v4';
const ASSETS = [
  './', './index.html', './styles.css', './app.js', './config.js', './notify-core.js', './voice-parse.js',
  './food-dict.js', './food-ai.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 같은 도메인 파일만 캐시 (유튜브 API, 광고는 항상 네트워크)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // 브라우저 HTTP 캐시를 건너뛰고 항상 최신 파일 확인 (업데이트 즉시 반영)
  const fresh = e.request.mode === 'navigate'
    ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })
    : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(fresh)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});

// 설치된 PWA: 브라우저가 주기적으로 깨워서 유통기한 확인
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'expiry-check') e.waitUntil(self.ExpiryCore.checkAndNotify(self.registration));
});

// 서버 푸시(선택 기능)를 붙일 경우에도 동일하게 확인
self.addEventListener('push', (e) => {
  e.waitUntil(self.ExpiryCore.checkAndNotify(self.registration));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './#recipe', self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) { c.navigate(target).catch(() => {}); return c.focus(); }
      }
      return self.clients.openWindow(target);
    })
  );
});
