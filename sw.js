// Guarda o app para abrir sem internet. As filas ficam no localStorage (app.js); o mapa precisa de rede.
const CACHE = 'dia-de-parque-1';
const BASE = ['./', 'index.html', 'estilo.css', 'app.js', 'dados.js', 'manifest.webmanifest', 'icone-192.png', 'leaflet/leaflet.js', 'leaflet/leaflet.css', 'fontes/gabarito-500.woff2', 'fontes/atkinson-400.woff2', 'fontes/atkinson-700.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dia-de-parque-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copia))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
