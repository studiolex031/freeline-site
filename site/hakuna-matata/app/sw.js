/* Hakuna Matata service worker — app-skal cache-first, offline efter första besöket. */
var CACHE = 'hakuna-matata-v5';
var ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg',
  '../assets/style.css', '../assets/core.js', '../assets/solle.js', '../assets/lion.js', '../assets/sprite.js', '../assets/solle-atlas.php',
  '../assets/audio.js', '../assets/commands.js', '../assets/app.js'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(function (hit) {
    return hit || fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () { return caches.match('./index.html'); });
  }));
});
