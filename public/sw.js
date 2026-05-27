/* ══════════════════════════════════════════════════════════════════
   SGCE — Service Worker
   Red-primero para HTML (siempre intenta actualizar),
   Caché-primero para assets estáticos.
   No intercepta Firebase / APIs externas.
   ══════════════════════════════════════════════════════════════════ */

const CACHE_NAME = 'sgce-shell-v3';
const SHELL_URLS = ['/', '/index.html', '/login.html'];

/* ── INSTALL: precachear app shell ─────────────────────────────── */
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL_URLS).catch(function (err) {
        console.warn('[SW] Pre-cache parcial:', err);
      });
    })
  );
  self.skipWaiting();
});

/* ── ACTIVATE: limpiar cachés anteriores ────────────────────────── */
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) { return k !== CACHE_NAME; })
          .map(function (k) {
            console.log('[SW] Eliminando caché antigua:', k);
            return caches.delete(k);
          })
      );
    })
  );
  self.clients.claim();
});

/* ── FETCH ──────────────────────────────────────────────────────── */
self.addEventListener('fetch', function (e) {
  var req = e.request;

  /* Solo GET */
  if (req.method !== 'GET') return;

  var url = req.url;

  /* Saltar todo lo externo o que no debe cachearse */
  var skipPatterns = [
    'firestore.googleapis.com',
    'firebase',
    'googleapis.com',
    'gstatic.com',
    'cloudflare.com',
    'formspree.io',
    'api.groq.com',
    'firebasestorage.googleapis.com',
    'chrome-extension://',
    '/.netlify/functions/',
    '/api/'
  ];
  if (skipPatterns.some(function (s) { return url.indexOf(s) !== -1; })) return;

  /* Saltar blob: y data: (no cacheables) */
  if (url.indexOf('blob:') === 0 || url.indexOf('data:') === 0) return;

  /* ── Documentos HTML: Red-primero con caché de respaldo ── */
  var acceptHeader = req.headers.get('accept') || '';
  if (acceptHeader.indexOf('text/html') !== -1) {
    e.respondWith(
      fetch(req)
        .then(function (resp) {
          if (resp && resp.status === 200) {
            var clone = resp.clone();
            caches.open(CACHE_NAME).then(function (c) { c.put(req, clone); });
          }
          return resp;
        })
        .catch(function () {
          return caches.match(req).then(function (cached) {
            return cached || caches.match('/');
          });
        })
    );
    return;
  }

  /* ── Assets estáticos: Caché-primero, red de respaldo ── */
  e.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (resp) {
        if (resp && resp.status === 200 && resp.type !== 'opaque') {
          var clone = resp.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, clone); });
        }
        return resp;
      }).catch(function () {
        /* Sin red ni caché: devolver 503 silencioso */
        return new Response('', { status: 503, statusText: 'Offline' });
      });
    })
  );
});

/* ── MENSAJES (ej: forzar actualización) ───────────────────────── */
self.addEventListener('message', function (e) {
  if (e.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
