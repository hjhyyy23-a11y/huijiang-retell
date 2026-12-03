/* Service Worker：页面/脚本网络优先，数据缓存优先 + 后台更新。
 * 改数据或脚本后必须把 VERSION 加一，否则浏览器会一直读旧缓存。
 */
const VERSION = '20261203-1';
const CACHE = 'diag-' + VERSION;
const CORE = [
  './',
  './index.html',
  './diagnose/',
  './diagnose/index.html',
  './diagnose/app.js',
  './diagnose/engine.js',
  './diagnose/style.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 数据：缓存优先，同时后台更新
  if (url.pathname.indexOf('/data/') >= 0) {
    event.respondWith(
      caches.open(CACHE).then((cache) => cache.match(req).then((hit) => {
        const network = fetch(req).then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || network;
      }))
    );
    return;
  }

  // 页面与脚本：网络优先，断网回退缓存
  event.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('./diagnose/')))
  );
});
