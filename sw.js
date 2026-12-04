// Guarda la app en el móvil para que abra rápido. Las fotos y los datos vienen de Firebase.
const V = 'gustavo-v14', SHELL = ['./', 'index.html', 'fb.js', 'config.js', 'manifest.webmanifest', 'icons/icon-192.png', 'img/luna-nasa.jpg', 'img/cielo.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;  // Firebase va directo
  const page = e.request.mode === 'navigate' || /\.(html|js)$/.test(u.pathname) || u.pathname.endsWith('/');
  e.respondWith(page
    ? fetch(u.href, {cache: 'no-cache', credentials: 'same-origin'}).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html')))
    : caches.match(e.request).then(r => r || fetch(e.request).then(r2 => { const c = r2.clone(); caches.open(V).then(x => x.put(e.request, c)); return r2; })));
});
