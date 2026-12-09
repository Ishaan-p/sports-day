/* Keeps the website usable with no internet once it has been opened once (HQ dashboard and backup station).
   Bump VERSION whenever the site changes so browsers fetch the new files. */
const VERSION = 'jcsd-web-13';
const FILES = ['./', 'index.html', 'entry.html', 'manifest.webmanifest', 'entry.webmanifest', 'js/entry-app.js', 'js/entry-flag.js', 'css/styles.css', 'vendor/qrcode.min.js', 'vendor/jsQR.min.js', 'js/core.js', 'data/default-config.js', 'data/connection.js', 'js/ui.js', 'js/data.js', 'js/entry.js', 'js/league.js', 'js/station.js', 'js/hq.js', 'js/app.js', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // never cache the Google Sheet
  e.respondWith(fetch(e.request).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return res; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
