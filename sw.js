/* Хөвсгөл Хүлэмж — Service Worker: офлайн ажиллагаа */
const CACHE = 'khh-v6';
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
// Stale-while-revalidate: кэшээс шууд өгч, ард нь шинэчилнэ
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (cached) { e.waitUntil(network); return cached; }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') return cache.match('./index.html');
    return new Response('', { status: 504 });
  }));
});
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'cache-all') caches.open(CACHE).then(c => c.addAll(SHELL));
});
