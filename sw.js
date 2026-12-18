/* Хөвсгөл Хүлэмж — Service Worker: офлайн ажиллагаа */
const CACHE = 'khh-v14';
const SHELL = [
  './', './index.html', './css/app.css', './css/fa.css', './js/vendor/supabase.js', './js/data.js', './js/cloud.js', './js/app.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './webfonts/fa-solid-900.woff2', './webfonts/fa-brands-400.woff2', './webfonts/fa-regular-400.woff2',
  ...[400, 500, 600, 700, 800].flatMap(w => ['latin', 'cyrillic', 'cyrillic-ext'].map(s => `./fonts/inter-${s}-${w}-normal.woff2`))
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Хуудас, JS, CSS: эхлээд сүлжээнээс (шинэ хувилбар шууд гарна), интернэтгүй үед кэшээс.
// Фонт, дүрс зэрэг өөрчлөгддөггүй файл: кэшээс.
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const fresh = req.mode === 'navigate' || /\.(html|js|css|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
  e.respondWith(caches.open(CACHE).then(async cache => {
    if (fresh) {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') return (await cache.match('./index.html')) || new Response('Офлайн', { status: 503 });
        return new Response('', { status: 504 });
      }
    }
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try { const res = await fetch(req); if (res.ok) cache.put(req, res.clone()); return res; }
    catch (err) { return new Response('', { status: 504 }); }
  }));
});
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'cache-all') caches.open(CACHE).then(c => c.addAll(SHELL));
});
