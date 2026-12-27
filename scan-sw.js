/* سلتي — service worker: keeps the app and its libraries usable with no connection */
var C = 'salty-v1';
var SHELL = ['./scan.html', './scan.css', './scan.js', './scan.webmanifest', './scan-icon.svg'];
var ZX = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
var CDN_HOSTS = ['cdn.jsdelivr.net', 'unpkg.com', 'tessdata.projectnaptha.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(function (c) {
    return c.addAll(SHELL).catch(function () {}).then(function () {
      return fetch(ZX, { mode: 'cors' }).then(function (r) {
        if (r && r.ok) return c.put(ZX, r.clone());
      }).catch(function () {});
    });
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === C ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function isShell(path) {
  return /\/scan\.(html|css|js|webmanifest|svg)$/.test(path) || /\/scan-sw\.js$/.test(path);
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  if (CDN_HOSTS.indexOf(url.hostname) !== -1) {
    e.respondWith(caches.open(C).then(function (c) {
      return c.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
          return res;
        });
      });
    }));
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (!isShell(url.pathname)) return;

  e.respondWith(caches.open(C).then(function (c) {
    return c.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) c.put(req, res.clone());
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});
