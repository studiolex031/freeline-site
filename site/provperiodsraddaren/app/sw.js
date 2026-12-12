/* Provperiodsräddaren service worker: app-skal cache-first.
   All data är lokal (localStorage), så appen fungerar helt offline
   efter första laddningen. Ikonen är SVG (PNG följer inte med vid
   snapshot-deploy, så inget här pekar på PNG). */
var SHELL = "provperiodsraddaren-shell-v1";
var SHELL_FILES = ["./", "./index.html", "./core.js", "./manifest.webmanifest",
  "./icon.svg"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) {
    return Promise.all(SHELL_FILES.map(function (f) { return c.add(f).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== SHELL; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request).then(function (hit) {
    var network = fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(SHELL).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () { return hit || caches.match("./index.html"); });
    return hit || network;
  }));
});
