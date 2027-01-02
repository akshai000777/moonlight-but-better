/* Moonlight Web service worker: offline shell only.
 *
 * The stream itself is a live WebRTC session, so nothing about it is ever
 * cached. Only the HTML/CSS/JS/icons are, network-first with a cache fallback,
 * which keeps the app installable and lets the shell load when the bridge is
 * momentarily unreachable.
 */

const CACHE = "moonlight-web-v4";
const SHELL = [
  "./",
  "./index.html",
  "./assets/styles.css",
  "./assets/js/app.js",
  "./assets/js/diagnose.js",
  "./assets/js/api.js",
  "./assets/js/rtc.js",
  "./assets/js/fullscreen.js",
  "./assets/js/input.js",
  "./assets/js/stats.js",
  "./assets/js/store.js",
  "./assets/js/ui.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Never touch the signalling socket or anything outside this origin.
  if (url.origin !== location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match("./index.html"))),
  );
});
